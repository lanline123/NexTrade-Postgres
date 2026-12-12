//! 聚合支付协议层（payment::aggpay）：易支付 / 码支付 / 支付宝当面付。
//!
//! 易支付 / 码支付为我方新增（原版 Tigshop 无此二通道）；支付宝当面付
//! 原版有付款码形态（`alipay.trade.pay` FACE_TO_FACE_PAYMENT），我方
//! 新增主扫形态（`alipay.trade.precreate` 出二维码，独立配置 `alipayF2f*`）：
//!
//! - **易支付**（彩虹易支付 V1 协议）：网关可配，`pid` + `key`，MD5 签名
//!   （参数名 ASCII 升序、剔除 `sign`/`sign_type`/空值、拼 `k=v&…` 后直接
//!   追加 key 做 MD5 小写）。下单 `POST {gateway}/mapi.php`，查单/退款走
//!   `{gateway}/api.php?act=order|refund`。
//! - **码支付**（CodePay `creat_order` 协议）：网关可配，商户 ID `id` + `key`，
//!   签名拼法与易支付同族但**无 `sign_type`**，`type` 为数字（1=支付宝、
//!   2=QQ钱包、3=微信），`pay_id` 为商户订单号。官方协议无退款接口，
//!   退款走人工。市面另有易支付兼容协议的「码支付」变体，与本通道不通用，
//!   接入前须确认网关走的是 `creat_order` 协议。
//! - **支付宝当面付**（官方）：独立于现有支付宝网站支付，使用独立配置键
//!   `alipayF2f*`，`alipay.trade.precreate` 出二维码，RSA2 加签复用
//!   [`super::channels`] 的实现。
//!
//! 本模块只负责协议与配置读取；下单分发在 [`super::pay`]，回调在
//! public API 的 `paylog` 路由，支付成功一律走统一链
//! `mark_paid_by_pay_sn` + `settle_order_by_pay_sn`。

use std::collections::{BTreeMap, HashMap};

use md5::{Digest, Md5};
use serde_json::Value;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

use super::channels::{alipay_gateway_sign_content, alipay_rsa2_sign, alipay_verify_rsa2};

// —————————————————————————————— 子方式码 ——————————————————————————————

/// 易支付子方式码。
pub const EPAY_TYPES: [&str; 3] = ["epayAlipay", "epayWechat", "epayQq"];
/// 码支付子方式码。
pub const CODEPAY_TYPES: [&str; 3] = ["codepayAlipay", "codepayWechat", "codepayQq"];
/// 支付宝当面付方式码。
pub const ALIPAY_F2F_TYPE: &str = "alipayF2f";

/// 是否三个新通道之一的方式码。
#[must_use]
pub fn is_new_pay_type(pay_type: &str) -> bool {
    EPAY_TYPES.contains(&pay_type)
        || CODEPAY_TYPES.contains(&pay_type)
        || pay_type == ALIPAY_F2F_TYPE
}

/// 易支付子方式 → 协议 `type` 参数。
#[must_use]
pub fn epay_sub_type(pay_type: &str) -> Option<&'static str> {
    match pay_type {
        "epayAlipay" => Some("alipay"),
        "epayWechat" => Some("wxpay"),
        "epayQq" => Some("qqpay"),
        _ => None,
    }
}

/// 码支付子方式 → 协议 `type` 数字（1=支付宝、2=QQ钱包、3=微信）。
#[must_use]
pub fn codepay_sub_type(pay_type: &str) -> Option<&'static str> {
    match pay_type {
        "codepayAlipay" => Some("1"),
        "codepayQq" => Some("2"),
        "codepayWechat" => Some("3"),
        _ => None,
    }
}

// —————————————————————————————— MD5 签名 ——————————————————————————————

/// 易支付/码支付共用签名串：参数名升序、剔除 `sign`/`sign_type`/空值，`k=v` 以 `&` 连接。
#[must_use]
pub fn md5_sign_content(params: &BTreeMap<String, String>) -> String {
    params
        .iter()
        .filter(|(k, _)| k.as_str() != "sign" && k.as_str() != "sign_type")
        .filter(|(_, v)| !v.is_empty())
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("&")
}

/// MD5 签名：`md5(签名串 + key)`，32 位小写十六进制。
#[must_use]
pub fn md5_sign(params: &BTreeMap<String, String>, key: &str) -> String {
    let raw = format!("{}{}", md5_sign_content(params), key);
    hex::encode(Md5::digest(raw.as_bytes()))
}

/// 验签：重算签名并与参数中的 `sign` 常量时间近似比较（长度+逐字节）。
#[must_use]
pub fn md5_verify(params: &BTreeMap<String, String>, key: &str) -> bool {
    let Some(sign) = params.get("sign") else {
        return false;
    };
    let expected = md5_sign(params, key);
    let a = expected.as_bytes();
    let b = sign.to_ascii_lowercase();
    let b = b.as_bytes();
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// URL 查询串编码（值做 percent-encode，键为 ASCII 直接拼）。
#[must_use]
pub fn form_encode(params: &BTreeMap<String, String>) -> String {
    params
        .iter()
        .filter(|(_, v)| !v.is_empty())
        .map(|(k, v)| format!("{}={}", k, url_encode(v)))
        .collect::<Vec<_>>()
        .join("&")
}

/// percent-encode（与 pay.rs 的 `url_encode` 同口径：仅保留 RFC3986 unreserved）。
#[must_use]
pub fn url_encode(input: &str) -> String {
    let mut out = String::new();
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

// —————————————————————————————— 配置 ——————————————————————————————

/// 易支付配置（`config` 表 `epay*`）。
#[derive(Debug, Clone, Default)]
pub struct EpayConfig {
    /// `epayGatewayUrl`（填到域名，程序拼 `/mapi.php` 等路径）
    pub gateway_url: String,
    /// `epayPid`
    pub pid: String,
    /// `epayKey`
    pub key: String,
}

impl EpayConfig {
    #[must_use]
    pub fn missing(&self) -> Vec<&'static str> {
        let mut missing = Vec::new();
        if self.gateway_url.trim().is_empty() {
            missing.push("epayGatewayUrl");
        }
        if self.pid.trim().is_empty() {
            missing.push("epayPid");
        }
        if self.key.trim().is_empty() {
            missing.push("epayKey");
        }
        missing
    }

    #[must_use]
    pub fn is_configured(&self) -> bool {
        self.missing().is_empty()
    }

    /// 网关域名（去尾 `/`）。
    #[must_use]
    pub fn base(&self) -> &str {
        self.gateway_url.trim().trim_end_matches('/')
    }
}

/// 码支付配置（`config` 表 `codepay*`）。
#[derive(Debug, Clone, Default)]
pub struct CodepayConfig {
    /// `codepayGatewayUrl`
    pub gateway_url: String,
    /// `codepayId`（商户 ID）
    pub merchant_id: String,
    /// `codepayKey`
    pub key: String,
    /// `codepayQueryUrl`（可配查单地址模板，含 `{pay_id}` 占位；各网关不统一，可空）
    pub query_url: String,
}

impl CodepayConfig {
    #[must_use]
    pub fn missing(&self) -> Vec<&'static str> {
        let mut missing = Vec::new();
        if self.gateway_url.trim().is_empty() {
            missing.push("codepayGatewayUrl");
        }
        if self.merchant_id.trim().is_empty() {
            missing.push("codepayId");
        }
        if self.key.trim().is_empty() {
            missing.push("codepayKey");
        }
        missing
    }

    #[must_use]
    pub fn is_configured(&self) -> bool {
        self.missing().is_empty()
    }

    #[must_use]
    pub fn base(&self) -> &str {
        self.gateway_url.trim().trim_end_matches('/')
    }
}

/// 支付宝当面付配置（`config` 表 `alipayF2f*`，与网站支付的 `alipay*` 完全独立）。
#[derive(Debug, Clone, Default)]
pub struct AlipayF2fConfig {
    /// `alipayF2fAppid`
    pub app_id: String,
    /// `alipayF2fPrivateKey`（应用私钥）
    pub private_key: Option<String>,
    /// `alipayF2fPublicKey`（支付宝公钥）
    pub public_key: Option<String>,
    /// `alipayF2fSellerId`（签约账号 PID，可空；非空时回调强校验）
    pub seller_id: String,
}

impl AlipayF2fConfig {
    #[must_use]
    pub fn missing(&self) -> Vec<&'static str> {
        let mut missing = Vec::new();
        if self.app_id.trim().is_empty() {
            missing.push("alipayF2fAppid");
        }
        if self.private_key.as_deref().unwrap_or("").trim().is_empty() {
            missing.push("alipayF2fPrivateKey");
        }
        if self.public_key.as_deref().unwrap_or("").trim().is_empty() {
            missing.push("alipayF2fPublicKey");
        }
        missing
    }

    #[must_use]
    pub fn is_configured(&self) -> bool {
        self.missing().is_empty()
    }
}

async fn load_map(repos: &Repositories, codes: &[&str]) -> Result<HashMap<String, String>> {
    Ok(repos
        .system
        .config_basic
        .find_by_codes(codes)
        .await?
        .into_iter()
        .collect())
}

/// 读取易支付配置。
pub async fn load_epay_config(repos: &Repositories) -> Result<EpayConfig> {
    let map = load_map(repos, &["epayGatewayUrl", "epayPid", "epayKey"]).await?;
    let get = |k: &str| map.get(k).cloned().unwrap_or_default();
    Ok(EpayConfig {
        gateway_url: get("epayGatewayUrl"),
        pid: get("epayPid"),
        key: get("epayKey"),
    })
}

/// 读取码支付配置。
pub async fn load_codepay_config(repos: &Repositories) -> Result<CodepayConfig> {
    let map = load_map(
        repos,
        &["codepayGatewayUrl", "codepayId", "codepayKey", "codepayQueryUrl"],
    )
    .await?;
    let get = |k: &str| map.get(k).cloned().unwrap_or_default();
    Ok(CodepayConfig {
        gateway_url: get("codepayGatewayUrl"),
        merchant_id: get("codepayId"),
        key: get("codepayKey"),
        query_url: get("codepayQueryUrl"),
    })
}

/// 读取支付宝当面付配置。
pub async fn load_alipay_f2f_config(repos: &Repositories) -> Result<AlipayF2fConfig> {
    let map = load_map(
        repos,
        &[
            "alipayF2fAppid",
            "alipayF2fPrivateKey",
            "alipayF2fPublicKey",
            "alipayF2fSellerId",
        ],
    )
    .await?;
    let get = |k: &str| map.get(k).cloned();
    Ok(AlipayF2fConfig {
        app_id: get("alipayF2fAppid").unwrap_or_default(),
        private_key: get("alipayF2fPrivateKey"),
        public_key: get("alipayF2fPublicKey"),
        seller_id: get("alipayF2fSellerId").unwrap_or_default(),
    })
}

// —————————————————————————————— 易支付协议 ——————————————————————————————

fn http_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| Error::Internal(e.to_string()))
}

/// 易支付下单（`POST {gateway}/mapi.php`）。
///
/// 返回 `(codeUrl, payUrl)`：`qrcode` 作扫码内容、`payurl` 作收银台跳转地址，
/// 网关只给其一时另一为空串。
pub async fn epay_create(
    cfg: &EpayConfig,
    sub_type: &str,
    pay_sn: &str,
    subject: &str,
    money: &str,
    notify_url: &str,
    return_url: &str,
    client_type: &str,
) -> Result<(String, String)> {
    let mut params: BTreeMap<String, String> = BTreeMap::new();
    params.insert("pid".into(), cfg.pid.clone());
    params.insert("type".into(), sub_type.into());
    params.insert("out_trade_no".into(), pay_sn.into());
    params.insert("notify_url".into(), notify_url.into());
    params.insert("return_url".into(), return_url.into());
    params.insert("name".into(), subject.into());
    params.insert("money".into(), money.into());
    params.insert(
        "device".into(),
        if client_type == "pc" { "pc".into() } else { "mobile".into() },
    );
    params.insert("sign".into(), md5_sign(&params, &cfg.key));
    params.insert("sign_type".into(), "MD5".into());
    let resp = http_client()?
        .post(format!("{}/mapi.php", cfg.base()))
        .form(&params)
        .send()
        .await
        .map_err(|e| Error::biz(1001, format!("易支付下单网络异常: {e}")))?;
    let text = resp.text().await.unwrap_or_default();
    let v: Value = serde_json::from_str(&text)
        .map_err(|_| Error::biz(1001, format!("易支付下单响应解析失败: {text}")))?;
    let code = v.get("code").and_then(Value::as_i64).unwrap_or(0);
    if code != 1 {
        let msg = v
            .get("msg")
            .and_then(Value::as_str)
            .unwrap_or("易支付下单失败");
        return Err(Error::biz(1001, msg.to_string()));
    }
    let qrcode = v.get("qrcode").and_then(Value::as_str).unwrap_or_default().to_string();
    let payurl = v
        .get("payurl")
        .and_then(Value::as_str)
        .or_else(|| v.get("urlscheme").and_then(Value::as_str))
        .unwrap_or_default()
        .to_string();
    if qrcode.is_empty() && payurl.is_empty() {
        return Err(Error::biz(1001, "易支付下单响应缺少 qrcode/payurl"));
    }
    Ok((qrcode, payurl))
}

/// 易支付 `submit.php` 跳转兜底 URL（mapi 无响应时的页面跳转下单地址）。
#[must_use]
pub fn epay_submit_url(
    cfg: &EpayConfig,
    sub_type: &str,
    pay_sn: &str,
    subject: &str,
    money: &str,
    notify_url: &str,
    return_url: &str,
) -> String {
    let mut params: BTreeMap<String, String> = BTreeMap::new();
    params.insert("pid".into(), cfg.pid.clone());
    params.insert("type".into(), sub_type.into());
    params.insert("out_trade_no".into(), pay_sn.into());
    params.insert("notify_url".into(), notify_url.into());
    params.insert("return_url".into(), return_url.into());
    params.insert("name".into(), subject.into());
    params.insert("money".into(), money.into());
    params.insert("sign".into(), md5_sign(&params, &cfg.key));
    params.insert("sign_type".into(), "MD5".into());
    format!("{}/submit.php?{}", cfg.base(), form_encode(&params))
}

/// 易支付查单（`GET {gateway}/api.php?act=order`）。
///
/// 返回 `Some((paid, trade_no))`；网关不可达/响应异常返回 `Err`，由调用方决定回退口径。
pub async fn epay_query(cfg: &EpayConfig, pay_sn: &str) -> Result<(bool, String)> {
    let url = format!(
        "{}/api.php?act=order&pid={}&key={}&out_trade_no={}",
        cfg.base(),
        url_encode(&cfg.pid),
        url_encode(&cfg.key),
        url_encode(pay_sn)
    );
    let text = http_client()?
        .get(url)
        .send()
        .await
        .map_err(|e| Error::biz(1001, format!("易支付查单网络异常: {e}")))?
        .text()
        .await
        .unwrap_or_default();
    let v: Value = serde_json::from_str(&text)
        .map_err(|_| Error::biz(1001, format!("易支付查单响应解析失败: {text}")))?;
    // act=order 成功响应含 status：1=已支付，0=未支付（部分网关用 trade_status）
    let paid = v.get("status").and_then(Value::as_i64) == Some(1)
        || v.get("trade_status").and_then(Value::as_str) == Some("TRADE_SUCCESS");
    let trade_no = v
        .get("trade_no")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    Ok((paid, trade_no))
}

/// 易支付退款（`GET {gateway}/api.php?act=refund`，部分网关支持）。
///
/// 不支持的网关会返回非成功 `code`/报错文案，统一转业务错误由上层提示人工处理。
pub async fn epay_refund(
    cfg: &EpayConfig,
    pay_sn: &str,
    refund_sn: &str,
    money: &str,
) -> Result<String> {
    let url = format!(
        "{}/api.php?act=refund&pid={}&key={}&trade_no=&out_trade_no={}&money={}&out_refund_no={}",
        cfg.base(),
        url_encode(&cfg.pid),
        url_encode(&cfg.key),
        url_encode(pay_sn),
        url_encode(money),
        url_encode(refund_sn)
    );
    let text = http_client()?
        .get(url)
        .send()
        .await
        .map_err(|e| Error::biz(1001, format!("易支付退款网络异常: {e}")))?
        .text()
        .await
        .unwrap_or_default();
    let v: Value = serde_json::from_str(&text)
        .map_err(|_| Error::biz(1001, format!("易支付退款响应解析失败（网关可能不支持 act=refund，请人工退款）: {text}")))?;
    let code = v.get("code").and_then(Value::as_i64).unwrap_or(0);
    if code != 1 {
        let msg = v
            .get("msg")
            .and_then(Value::as_str)
            .unwrap_or("易支付退款失败（网关可能不支持，请人工退款）");
        return Err(Error::biz(1001, msg.to_string()));
    }
    Ok("SUCCESS".to_string())
}

// —————————————————————————————— 码支付协议 ——————————————————————————————

/// 码支付下单：生成带签名的 `creat_order` URL（作支付地址/二维码内容）。
#[must_use]
pub fn codepay_create_url(
    cfg: &CodepayConfig,
    sub_type: &str,
    pay_sn: &str,
    price: &str,
    notify_url: &str,
    return_url: &str,
) -> String {
    let mut params: BTreeMap<String, String> = BTreeMap::new();
    params.insert("id".into(), cfg.merchant_id.clone());
    params.insert("type".into(), sub_type.into());
    params.insert("pay_id".into(), pay_sn.into());
    params.insert("price".into(), price.into());
    params.insert("notify_url".into(), notify_url.into());
    params.insert("return_url".into(), return_url.into());
    params.insert("sign".into(), md5_sign(&params, &cfg.key));
    format!("{}/creat_order/?{}", cfg.base(), form_encode(&params))
}

/// 码支付查单（best-effort）：`codepayQueryUrl` 模板以 `{pay_id}` 占位。
///
/// 各网关查单接口不统一：未配置模板时返回 `Ok(None)`（只靠回调置已付）；
/// 配置后按响应 JSON 的 `status`/`trade_status`/`paid` 字段判读，判读不出返回 `Ok(None)`。
pub async fn codepay_query(cfg: &CodepayConfig, pay_sn: &str) -> Result<Option<bool>> {
    if cfg.query_url.trim().is_empty() {
        return Ok(None);
    }
    let url = cfg.query_url.replace("{pay_id}", &url_encode(pay_sn));
    let text = http_client()?
        .get(url)
        .send()
        .await
        .map_err(|e| Error::biz(1001, format!("码支付查单网络异常: {e}")))?
        .text()
        .await
        .unwrap_or_default();
    let Ok(v) = serde_json::from_str::<Value>(&text) else {
        return Ok(None);
    };
    let paid = v.get("status").and_then(Value::as_i64) == Some(1)
        || v.get("trade_status").and_then(Value::as_str) == Some("TRADE_SUCCESS")
        || v.get("paid").and_then(Value::as_bool) == Some(true);
    let known = v.get("status").is_some() || v.get("trade_status").is_some() || v.get("paid").is_some();
    Ok(if known { Some(paid) } else { None })
}

// —————————————————————————————— 支付宝当面付协议 ——————————————————————————————

/// 支付宝网关通用调用（form POST + RSA2 签名），返回 `{method}_response` 节点。
pub async fn alipay_gateway_call(
    cfg: &AlipayF2fConfig,
    method: &str,
    biz: &Value,
    notify_url: Option<&str>,
) -> Result<Value> {
    let mut params: BTreeMap<String, String> = BTreeMap::new();
    params.insert("app_id".into(), cfg.app_id.clone());
    params.insert("method".into(), method.into());
    params.insert("format".into(), "JSON".into());
    params.insert("charset".into(), "utf-8".into());
    params.insert("sign_type".into(), "RSA2".into());
    params.insert(
        "timestamp".into(),
        nextrade_core::time::platform_now().format("%Y-%m-%d %H:%M:%S").to_string(),
    );
    params.insert("version".into(), "1.0".into());
    if let Some(url) = notify_url {
        params.insert("notify_url".into(), url.into());
    }
    params.insert("biz_content".into(), biz.to_string());
    let content = alipay_gateway_sign_content(&params);
    let private_key = cfg.private_key.as_deref().unwrap_or_default();
    let sign = alipay_rsa2_sign(private_key, &content)?;
    params.insert("sign".into(), sign);
    let body = form_encode(&params);
    let text = http_client()?
        .post("https://openapi.alipay.com/gateway.do")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(|e| Error::biz(1001, format!("支付宝当面付网络异常: {e}")))?
        .text()
        .await
        .unwrap_or_default();
    let v: Value = serde_json::from_str(&text)
        .map_err(|_| Error::Internal(format!("支付宝当面付响应解析失败: {text}")))?;
    let key = format!("{}_response", method.replace('.', "_"));
    // 同步响应验签（硬化，2026-12-10）：支付宝以 `{method}_response` 节点的
    // 原始 JSON 文本为待签串。配置了支付宝公钥时必须带 sign 且验签通过，
    // 否则整单拒绝（fail-closed），不采信未验签的出码/查单结果。
    let public_key = cfg.public_key.as_deref().unwrap_or_default().trim();
    if !public_key.is_empty() {
        let sign = v
            .get("sign")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| Error::biz(1001, "支付宝当面付响应缺少 sign"))?;
        let node_text = extract_json_node_text(&text, &key)
            .ok_or_else(|| Error::biz(1001, "支付宝当面付响应节点提取失败"))?;
        alipay_verify_rsa2(public_key, &node_text, sign)
            .map_err(|_| Error::biz(1001, "支付宝当面付响应验签失败"))?;
    }
    let result = v
        .get(&key)
        .cloned()
        .ok_or_else(|| Error::biz(1001, format!("支付宝当面付响应缺少 {key}")))?;
    let code = result.get("code").and_then(Value::as_str).unwrap_or("");
    if code != "10000" {
        let msg = result
            .get("sub_msg")
            .or_else(|| result.get("msg"))
            .and_then(Value::as_str)
            .unwrap_or("支付宝当面付调用失败");
        return Err(Error::biz(1001, msg.to_string()));
    }
    Ok(result)
}

/// 从网关响应原文提取指定节点的原始 JSON 文本（支付宝同步验签的待签串
/// 必须是节点原文，重新序列化会改变空白/键序导致验签失败）。
fn extract_json_node_text(text: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\":");
    let start = text.find(&needle)? + needle.len();
    let rest = text[start..].trim_start();
    let bytes = rest.as_bytes();
    if bytes.first() != Some(&b'{') {
        return None;
    }
    let mut depth = 0i32;
    let mut in_str = false;
    let mut escaped = false;
    for (i, &b) in bytes.iter().enumerate() {
        if in_str {
            if escaped {
                escaped = false;
            } else if b == b'\\' {
                escaped = true;
            } else if b == b'"' {
                in_str = false;
            }
            continue;
        }
        match b {
            b'"' => in_str = true,
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(rest[..=i].to_string());
                }
            }
            _ => {}
        }
    }
    None
}

/// 核对网关响应回显的商户订单号与请求一致（硬化，2026-12-10）：
/// 缺失或不一致一律拒绝，防止串单结果被采信。
fn check_out_trade_no_echo(result: &Value, pay_sn: &str) -> Result<()> {
    match result.get("out_trade_no").and_then(Value::as_str) {
        Some(echo) if echo == pay_sn => Ok(()),
        _ => Err(Error::biz(1001, "支付宝当面付响应订单号回显不一致")),
    }
}

/// 当面付预下单（`alipay.trade.precreate`），返回二维码内容 `qr_code`。
pub async fn alipay_f2f_precreate(
    cfg: &AlipayF2fConfig,
    pay_sn: &str,
    subject: &str,
    total_amount: &str,
    notify_url: &str,
) -> Result<String> {
    let biz = serde_json::json!({
        "out_trade_no": pay_sn,
        "total_amount": total_amount,
        "subject": subject,
    });
    let result = alipay_gateway_call(cfg, "alipay.trade.precreate", &biz, Some(notify_url)).await?;
    check_out_trade_no_echo(&result, pay_sn)?;
    result
        .get("qr_code")
        .and_then(Value::as_str)
        .filter(|v| !v.trim().is_empty())
        .map(ToString::to_string)
        .ok_or_else(|| Error::biz(1001, "支付宝当面付响应缺少 qr_code"))
}

/// 当面付查单（`alipay.trade.query`）：已付返回 `(trade_no, total_amount)`。
pub async fn alipay_f2f_query(
    cfg: &AlipayF2fConfig,
    pay_sn: &str,
) -> Result<Option<(String, String)>> {
    let biz = serde_json::json!({ "out_trade_no": pay_sn });
    let result = alipay_gateway_call(cfg, "alipay.trade.query", &biz, None).await?;
    check_out_trade_no_echo(&result, pay_sn)?;
    let status = result.get("trade_status").and_then(Value::as_str).unwrap_or_default();
    if matches!(status, "TRADE_SUCCESS" | "TRADE_FINISHED") {
        let trade_no = result.get("trade_no").and_then(Value::as_str).unwrap_or_default().to_string();
        let total = result.get("total_amount").and_then(Value::as_str).unwrap_or_default().to_string();
        return Ok(Some((trade_no, total)));
    }
    Ok(None)
}

/// 当面付退款（`alipay.trade.refund`）。
pub async fn alipay_f2f_refund(
    cfg: &AlipayF2fConfig,
    pay_sn: &str,
    refund_sn: &str,
    refund_amount: &str,
) -> Result<String> {
    let biz = serde_json::json!({
        "out_trade_no": pay_sn,
        "refund_amount": refund_amount,
        "out_request_no": refund_sn,
        "refund_reason": "退款",
    });
    let result = alipay_gateway_call(cfg, "alipay.trade.refund", &biz, None).await?;
    check_out_trade_no_echo(&result, pay_sn)?;
    Ok("SUCCESS".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs.iter().map(|(k, v)| ((*k).to_string(), (*v).to_string())).collect()
    }

    #[test]
    fn md5_sign_matches_epay_doc_example() {
        // 彩虹易支付文档示例口径：排序拼串后直接追加 key 再 MD5
        let p = params(&[
            ("pid", "1001"),
            ("type", "alipay"),
            ("out_trade_no", "SN1"),
            ("money", "1.00"),
            ("sign", "ignored"),
            ("sign_type", "MD5"),
            ("empty", ""),
        ]);
        assert_eq!(md5_sign_content(&p), "money=1.00&out_trade_no=SN1&pid=1001&type=alipay");
        let expected = hex::encode(Md5::digest(
            "money=1.00&out_trade_no=SN1&pid=1001&type=alipayKEY".as_bytes(),
        ));
        assert_eq!(md5_sign(&p, "KEY"), expected);
        let mut signed = p.clone();
        signed.insert("sign".into(), expected);
        assert!(md5_verify(&signed, "KEY"));
        assert!(!md5_verify(&signed, "WRONG"));
    }

    #[test]
    fn extract_node_text_keeps_raw_json() {
        let text = r#"{"alipay_trade_precreate_response":{"code":"10000","msg":"Success","out_trade_no":"PAY1","qr_code":"https://qr.alipay.com/a{b}c\"c"},"sign":"abc"}"#;
        let node = extract_json_node_text(text, "alipay_trade_precreate_response").expect("节点");
        assert_eq!(
            node,
            r#"{"code":"10000","msg":"Success","out_trade_no":"PAY1","qr_code":"https://qr.alipay.com/a{b}c\"c"}"#
        );
        assert!(extract_json_node_text(text, "missing_response").is_none());
        let v: Value = serde_json::json!({"out_trade_no": "PAY1"});
        assert!(check_out_trade_no_echo(&v, "PAY1").is_ok());
        assert!(check_out_trade_no_echo(&v, "PAY2").is_err());
        assert!(check_out_trade_no_echo(&serde_json::json!({}), "PAY1").is_err());
    }

    #[test]
    fn sub_type_mappings() {
        assert_eq!(epay_sub_type("epayAlipay"), Some("alipay"));
        assert_eq!(epay_sub_type("epayWechat"), Some("wxpay"));
        assert_eq!(epay_sub_type("epayQq"), Some("qqpay"));
        assert_eq!(codepay_sub_type("codepayAlipay"), Some("1"));
        assert_eq!(codepay_sub_type("codepayQq"), Some("2"));
        assert_eq!(codepay_sub_type("codepayWechat"), Some("3"));
        assert!(is_new_pay_type("alipayF2f"));
        assert!(!is_new_pay_type("alipay"));
    }

    #[test]
    fn codepay_url_carries_sign_and_pay_id() {
        let cfg = CodepayConfig {
            gateway_url: "https://pay.example.com/".into(),
            merchant_id: "1001".into(),
            key: "K".into(),
            query_url: String::new(),
        };
        let url = codepay_create_url(&cfg, "1", "PAYSN1", "9.90", "https://shop/notify", "https://shop/return");
        assert!(url.starts_with("https://pay.example.com/creat_order/?"));
        assert!(url.contains("pay_id=PAYSN1"));
        assert!(url.contains("type=1"));
        assert!(url.contains("sign="));
    }

    #[test]
    fn config_missing_lists() {
        assert_eq!(EpayConfig::default().missing().len(), 3);
        assert_eq!(CodepayConfig::default().missing().len(), 3);
        assert_eq!(AlipayF2fConfig::default().missing().len(), 3);
        let f2f = AlipayF2fConfig {
            app_id: "2021".into(),
            private_key: Some("pk".into()),
            public_key: Some("pub".into()),
            seller_id: String::new(),
        };
        assert!(f2f.is_configured());
    }
}
