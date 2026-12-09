//! Apple Pay 前台服务（payment::apple_pay，4 个 `optional` 端点）。
//!
//! 对应原 Java `com.nextrade.api.controller.order.ApplePayController`。
//! 本地完成 paylog 归属校验后，走可配置收单适配器：
//! - `validateMerchant`：用商户证书向 Apple 申请 merchant session（双向 TLS）；
//! - `confirm` / `confirmByPaymentMethod`：把 token 提交到配置的收单地址。
//!
//! 真实联调依赖：Apple 商户证书/私钥、收单机构地址与密钥。

use std::sync::Arc;

use rust_decimal::Decimal;
use serde_json::Value;

use nextrade_core::models::payment::apple_pay::{
    body_is_empty, pay_sn_from_body, MSG_ORDER_NOT_FOUND, MSG_PARAM_MISSING, MSG_PAYLOG_NOT_FOUND,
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
            .mark_paid_by_pay_sn(&paylog.pay_sn, &tx, &text)
            .await?;
        if let Err(e) = crate::payment::paylog::PaylogService::new(self.repos.clone()).settle_order_by_pay_sn(&paylog.pay_sn, &tx).await {
            tracing::warn!("Apple Pay 推进订单失败: pay_sn={}, err={e}", paylog.pay_sn);
        }
        Ok(serde_json::json!({"status": "success", "transactionId": tx}))
    }

    /// `POST /api/order/pay/notify/ums`：银联商务异步通知。
    ///
    /// 安全状态（PR6-1，P0）：本入口历史上仅凭 paySn+transactionId 即标记已支付，
    /// 全链无任何验签。仓库内可据以落地的证据只有后台配置
    /// `applePayUmsSignType`（SHA256/SM3 算法名）、`applePayAcquirerMerchantNo`
    /// 与 `applePayAcquirerKey`——UMS 官方协议的签名字段名、待签串构造与密钥
    /// 用法在仓库内无据可依，不得凭猜测编造签名算法。因此当前实现为
    /// **fail-closed**：先做仓库证据可判定的核对（paylog 存在、pay_code 必须
    /// 为 Apple Pay 渠道、报文若带金额/币种/商户号则必须与本地及配置精确
    /// 一致），最终一律拒绝并告警，绝不标记已支付、不推进结算。待取得 UMS
    /// 官方验签协议资料后，再在本函数核对通过的基础上补正式验签并放行。
    pub async fn notify_ums(&self, body: &Value) -> Result<()> {
        if body_is_empty(body) {
            return Err(Error::biz_msg(MSG_PARAM_MISSING));
        }
        let pay_sn = body
            .get("paySn")
            .or_else(|| body.get("outTradeNo"))
            .and_then(Value::as_str)
            .unwrap_or("");
        let tx = body
            .get("transactionId")
            .or_else(|| body.get("tradeNo"))
            .and_then(Value::as_str)
            .unwrap_or("");
        if pay_sn.is_empty() || tx.is_empty() {
            return Err(Error::biz_msg(MSG_PARAM_MISSING));
        }
        // —— 仓库证据可判定的核对（拒绝式：字段出现且不符即拒绝）——
        let paylog = self
            .repos
            .payment
            .apple_pay
            .find_paylog_by_pay_sn(pay_sn)
            .await?
            .ok_or_else(|| Error::biz_msg(MSG_PAYLOG_NOT_FOUND))?;
        // pay_code 渠道校验：UMS 在本系统内是 Apple Pay 的收单机构，合法
        // paylog 的 pay_code 只能是 applepay；跨渠道 pay_sn 打本入口直接拒绝。
        if !matches!(paylog.pay_code.as_str(), "applepay" | "applePay") {
            tracing::warn!(
                "UMS 通知 pay_code 不匹配被拒绝: pay_sn={pay_sn}, pay_code={}",
                paylog.pay_code
            );
            return Err(Error::biz(1001, "UMS 通知与支付渠道不匹配"));
        }
        // 金额核对：报文带金额字段时必须与本地 paylog 应付金额精确相等。
        let amount_raw = body
            .get("amount")
            .or_else(|| body.get("totalAmount"))
            .or_else(|| body.get("payAmount"));
        if let Some(amount_raw) = amount_raw {
            let amount_str = match amount_raw {
                Value::String(v) => v.clone(),
                Value::Number(v) => v.to_string(),
                _ => String::new(),
            };
            let parsed = amount_str
                .trim()
                .parse::<Decimal>()
                .ok()
                .filter(|v| *v == paylog.pay_amount);
            if parsed.is_none() {
                tracing::warn!("UMS 通知金额不匹配被拒绝: pay_sn={pay_sn}");
                return Err(Error::biz(1001, "UMS 通知金额与支付单不匹配"));
            }
        }
        // 币种核对：报文带字母币种码时必须与配置 applePayCurrency（默认 CNY）一致。
        let currency_raw = body
            .get("currency")
            .or_else(|| body.get("currencyCode"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| v.len() == 3 && v.chars().all(|c| c.is_ascii_alphabetic()));
        if let Some(currency) = currency_raw {
            let expected = self
                .config_value("applePayCurrency")
                .await?
                .unwrap_or_else(|| "CNY".into());
            if !currency.eq_ignore_ascii_case(&expected) {
                tracing::warn!("UMS 通知币种不匹配被拒绝: pay_sn={pay_sn}");
                return Err(Error::biz(1001, "UMS 通知币种与支付单不匹配"));
            }
        }
        // 商户号核对：报文带商户号且后台已配置收单商户号时必须精确相等。
        let merchant_raw = body
            .get("merchantNo")
            .or_else(|| body.get("merchId"))
            .or_else(|| body.get("merchantId"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty());
        if let Some(merchant) = merchant_raw {
            if let Some(expected) = self.config_value("applePayAcquirerMerchantNo").await? {
                if merchant != expected {
                    tracing::warn!("UMS 通知商户号不匹配被拒绝: pay_sn={pay_sn}");
                    return Err(Error::biz(1001, "UMS 通知商户号不匹配"));
                }
            }
        }
        // —— fail-closed 验签门 ——
        // UMS 验签协议细节（签名字段、待签串构造、applePayUmsSignType 的
        // SHA256/SM3 具体用法、验签密钥/证书形态）在仓库内无据可依，正式
        // 验签未落地前一律拒绝：不得标记已支付、不得推进结算。
        tracing::warn!(
            "UMS 通知被 fail-closed 拒绝（验签协议未落地）: pay_sn={pay_sn}, tx={tx}"
        );
        Err(Error::biz(
            1001,
            "UMS 通知验签未落地：缺少银联商务官方验签协议资料，入口已按 fail-closed 拒绝",
        ))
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
}
