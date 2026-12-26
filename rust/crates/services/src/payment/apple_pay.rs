//! Apple Pay 前台服务（payment::apple_pay，4 个 `optional` 端点）。
//!
//! 对应原 Java `com.nextrade.api.controller.order.ApplePayController`。
//! 本地完成 paylog 归属校验后，走可配置收单适配器：
//! - `validateMerchant`：用商户证书向 Apple 申请 merchant session（双向 TLS）；
//! - `confirm` / `confirmByPaymentMethod`：把 token 提交到配置的收单地址。
//!
//! 真实联调依赖：Apple 商户证书/私钥、收单机构地址与密钥。

use std::collections::BTreeMap;
use std::str::FromStr;
use std::sync::Arc;

use rust_decimal::Decimal;
use serde_json::Value;
use sha2::{Digest, Sha256};

use nextrade_core::models::payment::apple_pay::{
    pay_sn_from_body, MSG_ORDER_NOT_FOUND, MSG_PARAM_MISSING, MSG_PAYLOG_NOT_FOUND,
    MSG_USER_NOT_LOGIN,
};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

pub struct ApplePayService {
    repos: Arc<Repositories>,
}

/// Apple Pay merchant validation 官方域名精确 allowlist（禁止 substring/suffix 匹配）。
/// - 生产：`apple-pay-gateway.apple.com`
/// - 沙盒：`apple-pay-gateway-cert.apple.com`
const APPLE_VALIDATION_HOSTS: [&str; 2] = [
    "apple-pay-gateway.apple.com",
    "apple-pay-gateway-cert.apple.com",
];

/// merchant session 响应大小上限（正常报文为小 JSON，256 KiB 足够）。
const APPLE_VALIDATION_RESPONSE_LIMIT: usize = 256 * 1024;

/// 解析并严格校验 Apple Pay validationUrl（PR6-2 SSRF 清单的同步部分）：
/// 必须可解析、HTTPS、hostname 精确命中官方 allowlist、端口 443、
/// 无 userinfo、无 fragment。
fn parse_apple_validation_url(raw: &str) -> Result<reqwest::Url> {
    let url = reqwest::Url::parse(raw.trim())
        .map_err(|_| Error::biz(1001, "Apple Pay 商户校验地址非法"))?;
    if url.scheme() != "https" {
        return Err(Error::biz(1001, "Apple Pay 商户校验地址必须为 HTTPS"));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(Error::biz(1001, "Apple Pay 商户校验地址非法"));
    }
    if url.fragment().is_some() {
        return Err(Error::biz(1001, "Apple Pay 商户校验地址非法"));
    }
    let host = url
        .host_str()
        .ok_or_else(|| Error::biz(1001, "Apple Pay 商户校验地址非法"))?;
    if !APPLE_VALIDATION_HOSTS.contains(&host.to_ascii_lowercase().as_str()) {
        return Err(Error::biz(1001, "Apple Pay 商户校验地址非法"));
    }
    // 显式端口必须为 443；无显式端口时 https 的默认端口即 443。
    if let Some(port) = url.port() {
        if port != 443 {
            return Err(Error::biz(1001, "Apple Pay 商户校验地址端口必须为 443"));
        }
    }
    Ok(url)
}

/// IP 是否为可路由的公网地址：阻断 loopback / private / link-local /
/// multicast / unspecified / broadcast / documentation 等非公网段。
fn ip_is_public(ip: &std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => {
            !(v4.is_private()
                || v4.is_loopback()
                || v4.is_link_local()
                || v4.is_multicast()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_documentation())
        }
        std::net::IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return ip_is_public(&std::net::IpAddr::V4(v4));
            }
            let seg = v6.segments();
            let unique_local = seg[0] & 0xfe00 == 0xfc00;
            let link_local = seg[0] & 0xffc0 == 0xfe80;
            !(v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || unique_local
                || link_local)
        }
    }
}

/// DNS 解析 validation host：任一解析结果落入非公网段即整体拒绝
/// （防 DNS rebinding 的第一道）；返回首个公网地址供调用方钉到请求上，
/// 使实际连接不再二次解析（关 TOCTOU 窗口）。
async fn resolve_public_addr(host: &str) -> Result<std::net::SocketAddr> {
    let addrs: Vec<std::net::SocketAddr> = tokio::net::lookup_host((host, 443))
        .await
        .map_err(|_| Error::biz(1001, "Apple Pay 商户校验地址解析失败"))?
        .collect();
    if addrs.is_empty() || addrs.iter().any(|a| !ip_is_public(&a.ip())) {
        return Err(Error::biz(
            1001,
            "Apple Pay 商户校验地址解析到非公网地址",
        ));
    }
    Ok(addrs[0])
}

impl ApplePayService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    async fn config_value(&self, code: &str) -> Result<Option<String>> {
        let v: Option<String> = sqlx::query_scalar("SELECT biz_val FROM config WHERE biz_code=$1 LIMIT 1")
            .bind(code)
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        Ok(v.filter(|s| !s.trim().is_empty()))
    }

    /// `POST /api/order/pay/applepay/validateMerchant`：商户校验。
    pub async fn validate_merchant(&self, user_id: Option<i32>, body: &Value) -> Result<Value> {
        let paylog = self.find_owned_paylog(user_id, body).await?;
        if paylog.pay_status == 1 {
            return Err(Error::biz(1001, "订单已支付"));
        }
        let validation_url = body
            .get("validationUrl")
            .or_else(|| body.get("validationURL"))
            .and_then(Value::as_str)
            .unwrap_or("");
        // SSRF 防护（PR6-2）：URL 解析 + HTTPS 强制 + 官方 hostname 精确 allowlist
        // + 端口 443 + 拒 userinfo/fragment；DNS 解析后私网地址阻断并把解析结果
        // 钉到本次请求（防 DNS rebinding），禁止重定向，响应大小设上限。
        let validation_url_parsed = parse_apple_validation_url(validation_url)?;
        let validation_host = validation_url_parsed
            .host_str()
            .unwrap_or_default()
            .to_string();
        let validation_addr = resolve_public_addr(&validation_host).await?;
        let cert = self
            .config_value("applePayMerchantCert")
            .await?
            .ok_or_else(|| Error::biz(1001, "Apple Pay 商户证书未配置"))?;
        let key = self
            .config_value("applePayMerchantKey")
            .await?
            .ok_or_else(|| Error::biz(1001, "Apple Pay 商户私钥未配置"))?;
        let identity = reqwest::Identity::from_pem(format!("{cert}\n{key}").as_bytes())
            .map_err(|e| Error::biz(1001, format!("Apple Pay 商户证书加载失败: {e}")))?;
        let client = reqwest::Client::builder()
            .identity(identity)
            .timeout(std::time::Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .resolve(&validation_host, validation_addr)
            .build()
            .map_err(|e| Error::Internal(e.to_string()))?;
        let merchant_id = self
            .config_value("applePayMerchantId")
            .await?
            .unwrap_or_default();
        let display_name = self
            .config_value("applePayDisplayName")
            .await?
            .unwrap_or_else(|| "NexTrade".into());
        let domain = match body.get("displayDomain").and_then(Value::as_str) {
            Some(v) => v.to_string(),
            None => self.config_value("pcDomain").await?.unwrap_or_default(),
        };
        let req = serde_json::json!({
            "merchantIdentifier": merchant_id,
            "displayName": display_name,
            "initiative": "web",
            "initiativeContext": domain
        });
        let mut resp = client
            .post(validation_url_parsed)
            .header("Content-Type", "application/json")
            .body(req.to_string())
            .send()
            .await
            .map_err(|_| Error::biz(1001, "Apple Pay 商户校验网络异常"))?;
        let status = resp.status();
        if !status.is_success() {
            // 错误信息脱敏：不回显上游响应体，避免 SSRF 探测回带内网服务内容。
            return Err(Error::biz(
                1001,
                format!("Apple Pay 商户校验失败: HTTP {status}"),
            ));
        }
        let mut buf: Vec<u8> = Vec::new();
        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|_| Error::biz(1001, "Apple Pay 商户校验响应读取失败"))?
        {
            if buf.len() + chunk.len() > APPLE_VALIDATION_RESPONSE_LIMIT {
                return Err(Error::biz(1001, "Apple Pay 商户校验响应过大"));
            }
            buf.extend_from_slice(&chunk);
        }
        let text = String::from_utf8_lossy(&buf).to_string();
        serde_json::from_str(&text)
            .map_err(|e| Error::biz(1001, format!("Apple Pay 商户校验响应非法: {e}")))
    }

    /// `POST /api/order/pay/applepay/confirm`：支付确认。
    pub async fn confirm(&self, user_id: Option<i32>, body: &Value) -> Result<Value> {
        self.confirm_common(user_id, body, None).await
    }

    /// `POST /api/order/pay/applepay/confirmByPaymentMethod`：按支付方式确认。
    pub async fn confirm_by_payment_method(&self, user_id: Option<i32>, body: &Value) -> Result<Value> {
        let pm = body
            .get("paymentMethodId")
            .and_then(Value::as_str)
            .filter(|v| !v.trim().is_empty())
            .ok_or_else(|| Error::biz_msg(MSG_PARAM_MISSING))?;
        self.confirm_common(user_id, body, Some(pm)).await
    }

    async fn confirm_common(
        &self,
        user_id: Option<i32>,
        body: &Value,
        payment_method_id: Option<&str>,
    ) -> Result<Value> {
        let paylog = self.find_owned_paylog(user_id, body).await?;
        if paylog.pay_status == 1 {
            return Ok(serde_json::json!({
                "status": "success",
                "transactionId": paylog.transaction_id,
                "message": "订单已支付"
            }));
        }
        let endpoint = match self.config_value("applePayAcquirerUrl").await? {
            Some(v) => v,
            None => self
                .config_value("applePayGateway")
                .await?
                .ok_or_else(|| Error::biz(1001, "Apple Pay 收单地址未配置：applePayAcquirerUrl"))?,
        };
        let key = self.config_value("applePayAcquirerKey").await?.unwrap_or_default();
        let currency = self
            .config_value("applePayCurrency")
            .await?
            .unwrap_or_else(|| "CNY".into());
        let payment_token = body
            .get("paymentToken")
            .cloned()
            .or_else(|| body.get("token").cloned())
            .unwrap_or(Value::Null);
        let req = serde_json::json!({
            "paySn": paylog.pay_sn,
            "amount": paylog.pay_amount.to_string(),
            "currency": currency,
            "paymentToken": payment_token,
            "paymentMethodId": payment_method_id
        });
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(25))
            .build()
            .map_err(|e| Error::Internal(e.to_string()))?;
        let mut builder = client.post(&endpoint).header("Content-Type", "application/json");
        if !key.trim().is_empty() {
            builder = builder.header("Authorization", format!("Bearer {}", key.trim()));
        }
        let resp = builder
            .body(req.to_string())
            .send()
            .await
            .map_err(|e| Error::biz(1001, format!("Apple Pay 收单网络异常: {e}")))?;
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if !status.is_success() {
            return Err(Error::biz(1001, format!("Apple Pay 收单失败: {text}")));
        }
        let tx = v
            .get("transactionId")
            .or_else(|| v.get("id"))
            .and_then(Value::as_str)
            .unwrap_or("");
        let ok = v
            .get("status")
            .and_then(Value::as_str)
            .is_some_and(|s| matches!(s.to_ascii_lowercase().as_str(), "success" | "succeeded" | "completed" | "captured"));
        if !ok || tx.is_empty() {
            return Ok(serde_json::json!({
                "status": "processing",
                "message": v.get("message").and_then(Value::as_str).unwrap_or("收单处理中")
            }));
        }
        let tx = tx.to_string();
        self.repos
            .payment
            .paylog
            .mark_paid_by_pay_sn_with_settle_event(&paylog.pay_sn, &tx, &text)
            .await?;
        if let Err(e) = crate::payment::paylog::PaylogService::new(self.repos.clone()).settle_claimed(&paylog.pay_sn, &tx).await {
            tracing::warn!("Apple Pay 推进订单失败: pay_sn={}, err={e}", paylog.pay_sn);
        }
        Ok(serde_json::json!({"status": "success", "transactionId": tx}))
    }

    /// `POST /api/order/pay/notify/ums`：银联商务异步通知（正式验签，原版有）。
    ///
    /// 对应原版 `ApplePayServiceImpl#payNotify` + `UmsAcquirerProvider#parseNotify`：
    /// 通知全部字段（`sign` 除外、null 跳过）String 化后按键名升序拼
    /// `k=v&...`、尾接配置 `applePayAcquirerKey` 原文，SHA-256 大写 hex 与
    /// 通知 `sign` 忽略大小写比对；`signType` 取通知字段、缺省取配置
    /// `applePayUmsSignType`、再缺省 SHA256（SM3 本轮不实现，拒绝+告警）。
    /// 验签通过后按原版核对交易状态、金额（分转元比对 paylog 应付金额）
    /// 与 paylog 存在性，已支付则幂等跳过入账；商户号/终端号照原版不校验。
    ///
    /// 返回 `Ok(true)` = 应答纯文本 `SUCCESS`，`Ok(false)` = 应答 `FAIL`
    /// （失败不做任何落库）；仅基础设施错误（DB 等）向上抛错。
    pub async fn notify_ums(&self, body: &Value) -> Result<bool> {
        // 密钥未配置 → FAIL（原版 config.key 为空即 fail，fail-closed）。
        let key = match self.config_value("applePayAcquirerKey").await? {
            Some(k) => k,
            None => {
                tracing::warn!("UMS 通知被拒绝：applePayAcquirerKey 未配置（fail-closed）");
                return Ok(false);
            }
        };
        let config_sign_type = self.config_value("applePayUmsSignType").await?;
        let verified = match ums_parse_and_verify(body, &key, config_sign_type.as_deref()) {
            Some(v) => v,
            None => {
                tracing::warn!("UMS 通知验签或状态核对未通过，已拒绝（不落库）");
                return Ok(false);
            }
        };
        let paylog = self
            .repos
            .payment
            .apple_pay
            .find_paylog_by_pay_sn(&verified.pay_sn)
            .await?;
        match ums_decide(&verified, paylog.as_ref().map(|p| (p.pay_status, p.pay_amount))) {
            UmsDecision::Fail => {
                tracing::warn!(
                    "UMS 通知被拒绝（支付单不存在或金额不符）: pay_sn={}",
                    verified.pay_sn
                );
                Ok(false)
            }
            // 已支付：跳过重复入账，仍回 SUCCESS（原版幂等口径）。
            UmsDecision::AlreadyPaid => Ok(true),
            UmsDecision::Settle => {
                self.repos
                    .payment
                    .paylog
                    .mark_paid_by_pay_sn_with_settle_event(
                        &verified.pay_sn,
                        &verified.transaction_id,
                        &body.to_string(),
                    )
                    .await?;
                if let Err(e) = crate::payment::paylog::PaylogService::new(self.repos.clone())
                    .settle_claimed(&verified.pay_sn, &verified.transaction_id)
                    .await
                {
                    tracing::warn!(
                        "UMS 通知推进订单失败: pay_sn={}, err={e}",
                        verified.pay_sn
                    );
                }
                Ok(true)
            }
        }
    }

    async fn find_owned_paylog(
        &self,
        user_id: Option<i32>,
        body: &Value,
    ) -> Result<nextrade_core::entities::Paylog> {
        let user_id = user_id
            .filter(|id| *id > 0)
            .ok_or_else(|| Error::biz_msg(MSG_USER_NOT_LOGIN))?;
        let pay_sn =
            pay_sn_from_body(body).ok_or_else(|| Error::biz_msg(MSG_PARAM_MISSING))?;
        let paylog = self
            .repos
            .payment
            .apple_pay
            .find_paylog_by_pay_sn(&pay_sn)
            .await?
            .ok_or_else(|| Error::biz_msg(MSG_PAYLOG_NOT_FOUND))?;
        if paylog.pay_code != "applepay" || body.get("id").and_then(Value::as_i64)
            .is_some_and(|id| id != i64::from(paylog.order_id)) {
            return Err(Error::biz_msg(MSG_PAYLOG_NOT_FOUND));
        }
        let owner = if paylog.order_type == 1 {
            self.repos
                .payment
                .apple_pay
                .recharge_owner(paylog.order_id)
                .await?
        } else {
            self.repos
                .payment
                .apple_pay
                .order_owner(paylog.order_id)
                .await?
        };
        match owner {
            Some(id) if id == user_id => Ok(paylog),
            _ => Err(Error::biz_msg(MSG_ORDER_NOT_FOUND)),
        }
    }
}

// ————————————————— UMS 通知验签（原版 UmsAcquirerProvider 口径） —————————————————

/// 验签通过后的通知要素（原版 `AcquirerNotifyResult.success`）。
#[derive(Debug, Clone, PartialEq)]
struct UmsVerified {
    /// 商户订单号（通知 `merOrderId`）= 本地 pay_sn。
    pay_sn: String,
    /// 渠道交易号（通知 `seqId`，缺省回退 `targetOrderId`）。
    transaction_id: String,
    /// 通知金额（`totalAmount` 分转元；缺失/不可解析为 None，原版同口径跳过比对）。
    amount: Option<Decimal>,
}

/// 验签与字段核对后的入账裁决（原版 `payNotify` 后半段）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum UmsDecision {
    /// paylog 不存在或金额不符 → FAIL，不落库。
    Fail,
    /// 已支付 → 跳过重复入账，仍回 SUCCESS。
    AlreadyPaid,
    /// 标记已付并推进结算 → SUCCESS。
    Settle,
}

/// JSON 值 String 化（对齐 Java `String.valueOf` 于 fastjson 解析结果）。
fn ums_value_to_string(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

/// `signType` 解析（原版 `blankToDefault` 两级回退）：通知字段 → 配置 → SHA256。
fn ums_resolve_sign_type(field: Option<&str>, config: Option<&str>) -> String {
    field
        .filter(|v| !v.trim().is_empty())
        .or_else(|| config.filter(|v| !v.trim().is_empty()))
        .unwrap_or("SHA256")
        .to_string()
}

/// 原版 `UmsAcquirerProvider#sign`：键名升序（入参即 BTreeMap）、跳过
/// `sign` 与空值、`k=v` 以 `&` 拼接后**直接尾接密钥原文**，SHA-256 → 大写 hex。
fn ums_sign(params: &BTreeMap<String, String>, key: &str) -> String {
    let mut sb = String::new();
    for (k, v) in params {
        if k == "sign" || v.trim().is_empty() {
            continue;
        }
        if !sb.is_empty() {
            sb.push('&');
        }
        sb.push_str(k);
        sb.push('=');
        sb.push_str(v);
    }
    sb.push_str(key);
    Sha256::digest(sb.as_bytes())
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect()
}

/// 原版 `parseFenToYuan`：分（整数串）转元；空白/不可解析 → None。
fn ums_parse_fen_to_yuan(fen: Option<&str>) -> Option<Decimal> {
    let fen = fen?.trim();
    if fen.is_empty() {
        return None;
    }
    Decimal::from_str(fen).ok().map(|d| d / Decimal::ONE_HUNDRED)
}

/// 原版 `UmsAcquirerProvider#parseNotify`：组待签集合 → 验签 → 状态核对。
/// 任一步不过返回 None（调用方回 FAIL 且不落库）。
fn ums_parse_and_verify(
    body: &Value,
    key: &str,
    config_sign_type: Option<&str>,
) -> Option<UmsVerified> {
    let obj = body.as_object()?;
    if obj.is_empty() {
        return None;
    }
    // 待签集合：全部字段（null 跳过），`sign` 单独取出不入集合。
    let mut sign_params: BTreeMap<String, String> = BTreeMap::new();
    let mut notify_sign: Option<String> = None;
    for (k, v) in obj {
        if v.is_null() {
            continue;
        }
        let s = ums_value_to_string(v);
        if k == "sign" {
            notify_sign = Some(s);
        } else {
            sign_params.insert(k.clone(), s);
        }
    }
    let sign_type = ums_resolve_sign_type(
        sign_params.get("signType").map(String::as_str),
        config_sign_type,
    );
    if sign_type.eq_ignore_ascii_case("SM3") {
        // SM3 本轮不实现（原版依赖 bouncycastle）；拒绝+告警，不放行。
        tracing::warn!("UMS 通知被拒绝：signType=SM3 暂未实现验签（fail-closed）");
        return None;
    }
    let notify_sign = notify_sign?;
    let expect = ums_sign(&sign_params, key);
    if !expect.eq_ignore_ascii_case(&notify_sign) {
        tracing::warn!("UMS 通知验签失败");
        return None;
    }
    // 状态核对（原版）：status 须 TRADE_SUCCESS/SUCCESS（忽略大小写）；
    // errCode 出现时须为 SUCCESS。
    let status = sign_params.get("status").map(String::as_str).unwrap_or("");
    let status_ok =
        status.eq_ignore_ascii_case("TRADE_SUCCESS") || status.eq_ignore_ascii_case("SUCCESS");
    let err_ok = sign_params
        .get("errCode")
        .map_or(true, |c| c.eq_ignore_ascii_case("SUCCESS"));
    if !status_ok || !err_ok {
        return None;
    }
    let pay_sn = sign_params
        .get("merOrderId")
        .filter(|v| !v.trim().is_empty())?
        .clone();
    let transaction_id = sign_params
        .get("seqId")
        .filter(|v| !v.trim().is_empty())
        .or_else(|| sign_params.get("targetOrderId").filter(|v| !v.trim().is_empty()))
        .cloned()
        .unwrap_or_default();
    let amount = ums_parse_fen_to_yuan(sign_params.get("totalAmount").map(String::as_str));
    Some(UmsVerified {
        pay_sn,
        transaction_id,
        amount,
    })
}

/// 原版 `payNotify` 后半段裁决：paylog 不存在 → Fail；金额（通知带且可解析时）
/// 与 paylog 应付金额不符 → Fail；已支付 → AlreadyPaid（幂等）；否则 Settle。
fn ums_decide(verified: &UmsVerified, paylog: Option<(i32, Decimal)>) -> UmsDecision {
    let Some((pay_status, pay_amount)) = paylog else {
        return UmsDecision::Fail;
    };
    if let Some(amount) = verified.amount {
        if amount != pay_amount {
            return UmsDecision::Fail;
        }
    }
    if pay_status == 1 {
        UmsDecision::AlreadyPaid
    } else {
        UmsDecision::Settle
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn param_messages_are_stable() {
        assert!(MSG_PARAM_MISSING.contains("参数"));
        assert!(MSG_PAYLOG_NOT_FOUND.contains("支付"));
    }

    #[test]
    fn validation_url_accepts_official_hosts() {
        for ok in [
            "https://apple-pay-gateway.apple.com/paymentservices/startSession",
            "https://apple-pay-gateway-cert.apple.com/paymentservices/startSession",
            "https://apple-pay-gateway.apple.com:443/paymentservices/startSession",
        ] {
            assert!(parse_apple_validation_url(ok).is_ok(), "{ok}");
        }
    }

    #[test]
    fn validation_url_rejects_ssrf_shapes() {
        for bad in [
            // host 是内网/攻击者，apple.com 只出现在路径或查询参数
            "http://127.0.0.1/apple.com",
            "https://attacker.example/path/apple.com",
            "https://attacker.example/?next=apple.com",
            // 后缀伪装 host
            "https://apple.com.attacker.example/",
            "https://apple-pay-gateway.apple.com.attacker.example/",
            // 非 HTTPS / 非 443 端口
            "http://apple-pay-gateway.apple.com/paymentservices/startSession",
            "https://apple-pay-gateway.apple.com:8443/paymentservices/startSession",
            // userinfo / fragment
            "https://user@apple-pay-gateway.apple.com/paymentservices/startSession",
            "https://apple-pay-gateway.apple.com/paymentservices/startSession#frag",
            // IP 直连与不可解析
            "https://127.0.0.1/paymentservices/startSession",
            "not a url",
            "",
        ] {
            assert!(parse_apple_validation_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn ip_public_check_blocks_non_public_ranges() {
        use std::net::IpAddr;
        for bad in [
            "127.0.0.1",
            "10.0.0.8",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.1.1",
            "0.0.0.0",
            "224.0.0.1",
            "::1",
            "fe80::1",
            "fd00::1",
        ] {
            assert!(!ip_is_public(&bad.parse::<IpAddr>().unwrap()), "{bad}");
        }
        for good in ["8.8.8.8", "17.253.0.1", "2606:4700:4700::1111"] {
            assert!(ip_is_public(&good.parse::<IpAddr>().unwrap()), "{good}");
        }
    }

    // ————— UMS 验签测试向量（离线构造：固定参数集 + 测试密钥） —————
    // 待签串（V1）：errCode=SUCCESS&merOrderId=P202612100001&mid=898310060514001
    //   &seqId=UMS202612100001&signType=SHA256&status=TRADE_SUCCESS&tid=12345678
    //   &totalAmount=12345 后直接尾接密钥原文（无 &、无 key= 前缀），
    // SHA-256 大写 hex。空值字段 extData="" 不入待签串。
    const UMS_TEST_KEY: &str = "test-ums-key-123456";
    const UMS_V1_SIGN: &str =
        "B64D999F3DD60D7CB43C9C70781604D05F572831D18F4A484D2A10017E48639E";

    fn ums_v1_body(sign: &str) -> Value {
        serde_json::json!({
            "mid": "898310060514001",
            "tid": "12345678",
            "merOrderId": "P202612100001",
            "seqId": "UMS202612100001",
            "totalAmount": "12345",
            "status": "TRADE_SUCCESS",
            "errCode": "SUCCESS",
            "signType": "SHA256",
            "extData": "",
            "sign": sign,
        })
    }

    #[test]
    fn ums_sign_matches_original_vector() {
        let mut params: BTreeMap<String, String> = BTreeMap::new();
        for (k, v) in [
            ("mid", "898310060514001"),
            ("tid", "12345678"),
            ("merOrderId", "P202612100001"),
            ("seqId", "UMS202612100001"),
            ("totalAmount", "12345"),
            ("status", "TRADE_SUCCESS"),
            ("errCode", "SUCCESS"),
            ("signType", "SHA256"),
            ("extData", ""),
        ] {
            params.insert(k.to_string(), v.to_string());
        }
        // 钉死：键名升序拼接、尾接密钥、大写 hex、空值跳过。
        assert_eq!(ums_sign(&params, UMS_TEST_KEY), UMS_V1_SIGN);
        // 签名与密钥绑定：换密钥结果必变。
        assert_ne!(ums_sign(&params, "another-key"), UMS_V1_SIGN);
    }

    #[test]
    fn ums_sign_type_resolution_follows_original() {
        assert_eq!(ums_resolve_sign_type(Some("SHA256"), Some("SM3")), "SHA256");
        assert_eq!(ums_resolve_sign_type(Some("  "), Some("SM3")), "SM3");
        assert_eq!(ums_resolve_sign_type(None, Some("SM3")), "SM3");
        assert_eq!(ums_resolve_sign_type(None, None), "SHA256");
        assert_eq!(ums_resolve_sign_type(Some(""), Some("")), "SHA256");
    }

    #[test]
    fn ums_fen_to_yuan_parsing() {
        assert_eq!(
            ums_parse_fen_to_yuan(Some("12345")),
            Some(Decimal::from_str("123.45").unwrap())
        );
        assert_eq!(
            ums_parse_fen_to_yuan(Some(" 100 ")),
            Some(Decimal::from_str("1.00").unwrap())
        );
        assert_eq!(ums_parse_fen_to_yuan(Some("")), None);
        assert_eq!(ums_parse_fen_to_yuan(Some("abc")), None);
        assert_eq!(ums_parse_fen_to_yuan(None), None);
    }

    #[test]
    fn ums_verify_accepts_valid_notification() {
        let v = ums_parse_and_verify(&ums_v1_body(UMS_V1_SIGN), UMS_TEST_KEY, None)
            .expect("valid notification must verify");
        assert_eq!(v.pay_sn, "P202612100001");
        assert_eq!(v.transaction_id, "UMS202612100001");
        assert_eq!(v.amount, Some(Decimal::from_str("123.45").unwrap()));
        // 决策：未付 → Settle；已付 → AlreadyPaid（重复通知幂等）；无 paylog → Fail。
        let pay_amount = Decimal::from_str("123.45").unwrap();
        assert_eq!(ums_decide(&v, Some((0, pay_amount))), UmsDecision::Settle);
        assert_eq!(
            ums_decide(&v, Some((1, pay_amount))),
            UmsDecision::AlreadyPaid
        );
        assert_eq!(ums_decide(&v, None), UmsDecision::Fail);
    }

    #[test]
    fn ums_verify_rejects_tampered_sign() {
        // V2 的 sign 对应 totalAmount=99999 的参数集，套到 V1 报文上必不符。
        const V2_SIGN: &str =
            "7F7B96BF20622E1080C029D4B583209F27DC76FA75F6F2A4273EC856360D35FC";
        assert!(ums_parse_and_verify(&ums_v1_body(V2_SIGN), UMS_TEST_KEY, None).is_none());
        // 密钥错误同样拒绝。
        assert!(ums_parse_and_verify(&ums_v1_body(UMS_V1_SIGN), "wrong-key", None).is_none());
        // 缺 sign 拒绝。
        let mut no_sign = ums_v1_body(UMS_V1_SIGN);
        no_sign.as_object_mut().unwrap().remove("sign");
        assert!(ums_parse_and_verify(&no_sign, UMS_TEST_KEY, None).is_none());
    }

    #[test]
    fn ums_verify_rejects_non_success_status() {
        // status=WAIT_PAYING（该参数集自身的合法签名）。
        const V3_SIGN: &str =
            "5A011B99990296469E9EC28DBAE1D7EBBBD9ED3B0353FC82B7916A6408EA314F";
        let body = serde_json::json!({
            "mid": "898310060514001",
            "tid": "12345678",
            "merOrderId": "P202612100001",
            "seqId": "UMS202612100001",
            "totalAmount": "12345",
            "status": "WAIT_PAYING",
            "signType": "SHA256",
            "sign": V3_SIGN,
        });
        assert!(ums_parse_and_verify(&body, UMS_TEST_KEY, None).is_none());
        // errCode=FAIL 而 status 成功（该参数集自身的合法签名）同样拒绝。
        const V6_SIGN: &str =
            "B5C39A63FE8A66D17F9E4D15FB087CED43B0D75F4E73329AC794654881F9E97F";
        let body = serde_json::json!({
            "mid": "898310060514001",
            "tid": "12345678",
            "merOrderId": "P202612100001",
            "seqId": "UMS202612100001",
            "totalAmount": "12345",
            "status": "TRADE_SUCCESS",
            "errCode": "FAIL",
            "signType": "SHA256",
            "sign": V6_SIGN,
        });
        assert!(ums_parse_and_verify(&body, UMS_TEST_KEY, None).is_none());
    }

    #[test]
    fn ums_verify_defaults_sign_type_and_rejects_sm3() {
        // 无 signType 字段：回退配置/缺省 SHA256，该参数集自身的合法签名可过。
        const V4_SIGN: &str =
            "0F0186BE10B79EE088D08D2883BB760DAA5A1DAEA08BEB87304EC6E3B258EF54";
        let body = serde_json::json!({
            "mid": "898310060514001",
            "tid": "12345678",
            "merOrderId": "P202612100001",
            "seqId": "UMS202612100001",
            "totalAmount": "12345",
            "status": "TRADE_SUCCESS",
            "errCode": "SUCCESS",
            "sign": V4_SIGN,
        });
        assert!(ums_parse_and_verify(&body, UMS_TEST_KEY, None).is_some());
        // signType=SM3：本轮不实现，一律拒绝（与签名内容无关）。
        let mut sm3_body = ums_v1_body(UMS_V1_SIGN);
        sm3_body
            .as_object_mut()
            .unwrap()
            .insert("signType".to_string(), Value::String("SM3".to_string()));
        assert!(ums_parse_and_verify(&sm3_body, UMS_TEST_KEY, None).is_none());
    }

    #[test]
    fn ums_decide_rejects_amount_mismatch() {
        // totalAmount=99999 分 = 999.99 元（该参数集自身的合法签名 V2）。
        const V2_SIGN: &str =
            "7F7B96BF20622E1080C029D4B583209F27DC76FA75F6F2A4273EC856360D35FC";
        let mut body = ums_v1_body(V2_SIGN);
        body.as_object_mut()
            .unwrap()
            .insert("totalAmount".to_string(), Value::String("99999".to_string()));
        let v = ums_parse_and_verify(&body, UMS_TEST_KEY, None)
            .expect("self-consistent notification must verify");
        assert_eq!(v.amount, Some(Decimal::from_str("999.99").unwrap()));
        // 与 paylog 应付 123.45 不符 → Fail（不落库）。
        assert_eq!(
            ums_decide(&v, Some((0, Decimal::from_str("123.45").unwrap()))),
            UmsDecision::Fail
        );
    }
}
