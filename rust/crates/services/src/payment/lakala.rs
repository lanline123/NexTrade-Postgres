//! 拉卡拉支付协议实现（payment::lakala，**原版有** · 按官方协议迁移）。
//!
//! 对应原版 `LakalaServiceImpl`（官方 Java SDK `com.lkl.laop.sdk` 的调用方）。
//! 此前拉卡拉与 huifu/yeepay/yabandpay/yunpay 共用我方自创的通用网关 +
//! `payChannelNotifySecret` 共享密钥等值核对，本模块按拉卡拉开放平台
//! 官方协议（LKLAPI-SHA256withRSA）把它拆为专属通道：
//!
//! - **通知验签**：`Authorization: LKLAPI-SHA256withRSA timestamp="..",
//!   nonce_str="..",signature=".."`（仅三分量）；待签串 =
//!   `timestamp\n + nonce_str\n + 原始 body 字节 + \n`，平台证书公钥
//!   做 SHA256withRSA 验签。body 必须用收到的原始字节，不得重序列化。
//! - **请求签名**（下单/退款/查单同一套）：Authorization 五分量
//!   （appid/serial_no/timestamp/nonce_str/signature），待签串 5 行，
//!   商户私钥签名；响应验签两头兼容（先 Authorization 头、缺失再查
//!   `Lklapi-*` 独立头，联调以沙箱实测为准）。
//! - **报文**：labs（聚合扫码）与 ccss（收银台）两条产品线字段不同，
//!   分别建模，不可混读：labs 看 `trade_state`/`out_trade_no`，ccss 看
//!   `order_status`（数字码，2 为支付成功）/`out_order_no`。
//! - **核对口径照原版**：验签之外只核交易状态与单号、做幂等；
//!   **不核金额、不核商户号/终端号**（加验属另一裁定，未获批）。
//! - **时间戳容差（我方暂行口径，如实标注）**：官方《安全统一接入
//!   规范》原文未公开获取（需商户签约账号登录），官方 SDK 与第三方
//!   实现均只验签、不校时间窗口；本实现对偏差超过 300 秒的通知仅
//!   告警不硬拒，待官方数值回填后收紧。防重放靠 out_trade_no 幂等。
//! - **金额一律分**（整数），禁止浮点中转；元转分按原版 HALF_UP。
//!
//! 规范依据：`~/workspace/lakala-research/LAKALA_NOTIFY_SPEC.md`
//! （V1 通知验签 / V2 请求签名测试向量已在单测中钉死）。

use std::sync::Arc;

use base64::Engine;
use rsa::pkcs1::{DecodeRsaPrivateKey, DecodeRsaPublicKey};
use rsa::pkcs8::{DecodePrivateKey, DecodePublicKey};
use rsa::{Pkcs1v15Sign, RsaPrivateKey, RsaPublicKey};
use rust_decimal::Decimal;
use serde_json::Value;
use sha2::{Digest, Sha256};

use nextrade_core::models::payment::paylog::RefundStatus;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 拉卡拉生产网关（配置缺省值，与原版 `DEFAULT_GATEWAY` 一致）。
pub const DEFAULT_GATEWAY: &str = "https://s2.lakala.com";

/// 拉卡拉测试（沙箱）网关（v6 `SANDBOX_GATEWAY`）。
pub const SANDBOX_GATEWAY: &str = "https://test.wsmsd.cn/sit";

/// 授权方案标识（Authorization 头前缀）。
pub const LKLAPI_SCHEME: &str = "LKLAPI-SHA256withRSA";

/// 通知时间戳偏差告警阈值（秒）。我方暂行口径：仅告警、不拒绝
/// （官方容差数值未公开获取，见模块头注）。
const TIMESTAMP_WARN_SKEW_SECONDS: i64 = 300;

/// 风控 `location_info.request_ip`：原版取 HttpServletRequest 远端地址，
/// 本服务层无请求上下文时回退 `127.0.0.1`（与原版空值回退一致，待联调透传）。
pub const FALLBACK_REQUEST_IP: &str = "127.0.0.1";

/// 拉卡拉 pay_code 家族（原版 registry 注册的三个编码）。
#[must_use]
pub fn is_lakala_pay_code(code: &str) -> bool {
    matches!(code, "lakala" | "lakalaWechat" | "lakalaAlipay")
}

// —————————————————————————————— 配置 ——————————————————————————————

/// 拉卡拉渠道配置（`config` 表 `lakala*`，键名与原版 SettingsEnum 一致）。
#[derive(Debug, Clone, Default)]
pub struct LakalaConfig {
    /// `lakalaAppId`
    pub app_id: String,
    /// `lakalaSerialNo`（商户证书序列号）
    pub serial_no: String,
    /// `lakalaMerchantPrivateKey`（商户私钥，PKCS#8）
    pub merchant_private_key: String,
    /// `lakalaPlatformCert`（拉卡拉平台证书 X.509 PEM；亦兼容裸公钥）
    pub platform_cert: String,
    /// `lakalaMerchantNo`
    pub merchant_no: String,
    /// `lakalaTermNo`
    pub term_no: String,
    /// `lakalaGatewayUrl`
    pub gateway_url: String,
    /// `lakalaSandbox`（1=沙箱/测试环境，0=生产）
    pub sandbox: bool,
    /// `lakalaWxSubAppid`
    pub wx_sub_appid: String,
    /// `lakalaWxMiniAppid`
    pub wx_mini_appid: String,
}

impl LakalaConfig {
    /// 缺失的必填配置键（原版 `ensureInit` 口径：appId / serialNo /
    /// 商户私钥 / 平台证书四项齐备才算可联调）。
    #[must_use]
    pub fn missing(&self) -> Vec<&'static str> {
        let mut missing = Vec::new();
        if self.app_id.trim().is_empty() {
            missing.push("lakalaAppId");
        }
        if self.serial_no.trim().is_empty() {
            missing.push("lakalaSerialNo");
        }
        if self.merchant_private_key.trim().is_empty() {
            missing.push("lakalaMerchantPrivateKey");
        }
        if self.platform_cert.trim().is_empty() {
            missing.push("lakalaPlatformCert");
        }
        missing
    }

    #[must_use]
    pub fn is_configured(&self) -> bool {
        self.missing().is_empty()
    }

    /// 网关地址（v6 `resolveGateway` 口径）：沙箱开启且网关为空或仍是
    /// 生产默认值时走测试网关；其余尊重显式配置，未配置走生产。
    #[must_use]
    pub fn gateway(&self) -> &str {
        resolve_gateway(self.sandbox, &self.gateway_url)
    }
}

/// 按沙箱开关解析网关（v6 `LakalaServiceImpl.resolveGateway` 同口径）。
#[must_use]
pub fn resolve_gateway(sandbox: bool, gateway_url: &str) -> &str {
    let url = gateway_url.trim().trim_end_matches('/');
    let unset_or_prod = url.is_empty() || url.eq_ignore_ascii_case(DEFAULT_GATEWAY);
    if sandbox && unset_or_prod {
        SANDBOX_GATEWAY
    } else if url.is_empty() {
        DEFAULT_GATEWAY
    } else {
        // SAFETY of lifetime: url borrows gateway_url；但 trim_end_matches
        // 可能缩短，返回子串仍借自入参，生命周期一致。
        url
    }
}

/// 从 `config` 表加载拉卡拉配置（与 `LakalaConfigService` 同一键集）。
pub async fn load_lakala_config(repos: &Repositories) -> Result<LakalaConfig> {
    let codes: Vec<&str> = crate::payment::lakala_config::LAKALA_FIELDS
        .iter()
        .map(|f| f.biz)
        .collect();
    let rows = repos.payment.lakala_config.load(&codes).await?;
    let get = |code: &str| {
        rows.get(code)
            .cloned()
            .flatten()
            .unwrap_or_default()
    };
    Ok(LakalaConfig {
        app_id: get("lakalaAppId"),
        serial_no: get("lakalaSerialNo"),
        merchant_private_key: get("lakalaMerchantPrivateKey"),
        platform_cert: get("lakalaPlatformCert"),
        merchant_no: get("lakalaMerchantNo"),
        term_no: get("lakalaTermNo"),
        gateway_url: get("lakalaGatewayUrl"),
        sandbox: get("lakalaSandbox").trim() == "1",
        wx_sub_appid: get("lakalaWxSubAppid"),
        wx_mini_appid: get("lakalaWxMiniAppid"),
    })
}

// —————————————————————————————— 签名串与 Authorization ——————————————————————————————

/// 已解析的 `LKLAPI-SHA256withRSA` Authorization 头。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LklAuthorization {
    /// 请求方向才有（通知方向为空）。
    pub appid: Option<String>,
    /// 请求方向才有（通知方向为空）。
    pub serial_no: Option<String>,
    pub timestamp: String,
    pub nonce_str: String,
    pub signature: String,
}

/// 解析 Authorization 头（`key="value"` 逗号分隔；通知三分量、请求五分量共用）。
pub fn parse_authorization(header: &str) -> Result<LklAuthorization> {
    let rest = header
        .trim()
        .strip_prefix(LKLAPI_SCHEME)
        .ok_or_else(|| Error::Validation("Authorization 头不是 LKLAPI-SHA256withRSA 方案".into()))?
        .trim();
    let mut auth = LklAuthorization::default();
    for part in rest.split(',') {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        let Some((key, value)) = part.split_once('=') else {
            return Err(Error::Validation(format!(
                "Authorization 头分量非法: {part}"
            )));
        };
        let value = value.trim().trim_matches('"').to_string();
        match key.trim() {
            "appid" => auth.appid = Some(value),
            "serial_no" => auth.serial_no = Some(value),
            "timestamp" => auth.timestamp = value,
            "nonce_str" => auth.nonce_str = value,
            "signature" => auth.signature = value,
            _ => {}
        }
    }
    if auth.timestamp.is_empty() || auth.nonce_str.is_empty() || auth.signature.is_empty() {
        return Err(Error::Validation(
            "Authorization 头缺少 timestamp/nonce_str/signature".into(),
        ));
    }
    Ok(auth)
}

/// 通知验签待签串：`timestamp\n + nonce_str\n + 原始 body + \n`（3 行）。
#[must_use]
pub fn notify_sign_message(timestamp: &str, nonce_str: &str, body: &[u8]) -> Vec<u8> {
    let mut msg = Vec::with_capacity(timestamp.len() + nonce_str.len() + body.len() + 3);
    msg.extend_from_slice(timestamp.as_bytes());
    msg.push(b'\n');
    msg.extend_from_slice(nonce_str.as_bytes());
    msg.push(b'\n');
    msg.extend_from_slice(body);
    msg.push(b'\n');
    msg
}

/// 请求签名/响应验签待签串：appid、serial_no、timestamp、nonce_str、body 各一行（5 行）。
#[must_use]
pub fn request_sign_message(
    appid: &str,
    serial_no: &str,
    timestamp: &str,
    nonce_str: &str,
    body: &[u8],
) -> Vec<u8> {
    let mut msg = Vec::with_capacity(
        appid.len() + serial_no.len() + timestamp.len() + nonce_str.len() + body.len() + 5,
    );
    for line in [appid, serial_no, timestamp, nonce_str] {
        msg.extend_from_slice(line.as_bytes());
        msg.push(b'\n');
    }
    msg.extend_from_slice(body);
    msg.push(b'\n');
    msg
}

// —————————————————————————————— RSA 与证书 ——————————————————————————————

fn b64_decode(input: &str) -> Result<Vec<u8>> {
    base64::engine::general_purpose::STANDARD
        .decode(input.trim())
        .map_err(|e| Error::Validation(format!("Base64 解码失败: {e}")))
}

/// 提取 DER 字节：PEM 时剥头尾行，裸 Base64 直接解码。
fn der_bytes(raw: &str) -> Result<Vec<u8>> {
    if raw.contains("-----BEGIN") {
        let body: String = raw
            .lines()
            .filter(|line| !line.trim_start().starts_with("-----"))
            .collect();
        b64_decode(&body)
    } else {
        b64_decode(raw.trim())
    }
}

/// 解析商户私钥（PEM PKCS#8 / PKCS#1 或裸 Base64 DER 均可）。
fn parse_merchant_private_key(raw: &str) -> Result<RsaPrivateKey> {
    let raw = raw.trim();
    if raw.contains("BEGIN RSA PRIVATE KEY") {
        if let Ok(key) = RsaPrivateKey::from_pkcs1_pem(raw) {
            return Ok(key);
        }
    }
    if raw.contains("BEGIN PRIVATE KEY") {
        if let Ok(key) = RsaPrivateKey::from_pkcs8_pem(raw) {
            return Ok(key);
        }
    }
    if let Ok(der) = der_bytes(raw) {
        if let Ok(key) = RsaPrivateKey::from_pkcs8_der(&der) {
            return Ok(key);
        }
        if let Ok(key) = RsaPrivateKey::from_pkcs1_der(&der) {
            return Ok(key);
        }
    }
    Err(Error::Validation("拉卡拉商户私钥解析失败".into()))
}

/// 读一个 DER TLV，返回 (tag, 内容起始偏移, 内容长度)；越界返回 None。
fn der_tlv(data: &[u8], offset: usize) -> Option<(u8, usize, usize)> {
    if offset + 2 > data.len() {
        return None;
    }
    let tag = data[offset];
    let first = data[offset + 1];
    let (len, header_len) = if first & 0x80 == 0 {
        (usize::from(first), 2usize)
    } else {
        let n = usize::from(first & 0x7f);
        if n == 0 || n > 4 || offset + 2 + n > data.len() {
            return None;
        }
        let mut len = 0usize;
        for i in 0..n {
            len = (len << 8) | usize::from(data[offset + 2 + i]);
        }
        (len, 2 + n)
    };
    let start = offset.checked_add(header_len)?;
    if start.checked_add(len)? > data.len() {
        return None;
    }
    Some((tag, start, len))
}

/// 从 X.509 证书 DER 中提取 subjectPublicKeyInfo 的完整 TLV 字节。
///
/// 只做结构定位（Certificate → tbsCertificate → 第 6 个元素 SPKI，
/// 前置可选 [0] 版本号），不做证书链/有效期校验——验签本身即真实性
/// 证明，证书由商户后台配置而非报文携带。此实现替代新增 x509 解析
/// 依赖：结构固定、边界全检，单测以真实自签证书钉死。
fn extract_spki_der(cert_der: &[u8]) -> Result<Vec<u8>> {
    let invalid = || Error::Validation("平台证书解析失败".into());
    let (tag, cert_body, _) = der_tlv(cert_der, 0).ok_or_else(invalid)?;
    if tag != 0x30 {
        return Err(invalid());
    }
    let (tag, mut pos, tbs_len) = der_tlv(cert_der, cert_body).ok_or_else(invalid)?;
    if tag != 0x30 {
        return Err(invalid());
    }
    let tbs_end = pos + tbs_len;
    let mut children: Vec<(u8, usize, usize)> = Vec::new();
    while pos < tbs_end {
        let (child_tag, content_start, content_len) =
            der_tlv(cert_der, pos).ok_or_else(invalid)?;
        let total = (content_start - pos) + content_len;
        children.push((child_tag, pos, total));
        pos += total;
    }
    if pos != tbs_end {
        return Err(invalid());
    }
    // tbsCertificate 子元素：[0]版本(可选) 序列号 签名算法 颁发者 有效期 主体 SPKI
    let base = if children.first().map(|c| c.0) == Some(0xa0) {
        1
    } else {
        0
    };
    let spki_index = base + 5;
    if children.len() <= spki_index || children[base].0 != 0x02 || children[spki_index].0 != 0x30 {
        return Err(invalid());
    }
    let (_, start, total) = children[spki_index];
    Ok(cert_der[start..start + total].to_vec())
}

/// 解析平台公钥：接受 X.509 证书（PEM/DER）、SPKI 公钥（PEM/DER）、
/// PKCS#1 公钥。生产形态是平台证书，裸公钥形态供测试向量使用。
pub fn platform_public_key(raw: &str) -> Result<RsaPublicKey> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Err(Error::Validation("拉卡拉平台证书未配置".into()));
    }
    if raw.contains("BEGIN CERTIFICATE") {
        let der = der_bytes(raw)?;
        let spki = extract_spki_der(&der)?;
        return RsaPublicKey::from_public_key_der(&spki)
            .map_err(|e| Error::Validation(format!("平台证书公钥解析失败: {e}")));
    }
    if raw.contains("BEGIN RSA PUBLIC KEY") {
        return RsaPublicKey::from_pkcs1_pem(raw)
            .map_err(|e| Error::Validation(format!("平台公钥解析失败: {e}")));
    }
    if raw.contains("BEGIN PUBLIC KEY") {
        return RsaPublicKey::from_public_key_pem(raw)
            .map_err(|e| Error::Validation(format!("平台公钥解析失败: {e}")));
    }
    if let Ok(der) = der_bytes(raw) {
        if let Ok(spki) = extract_spki_der(&der) {
            if let Ok(key) = RsaPublicKey::from_public_key_der(&spki) {
                return Ok(key);
            }
        }
        if let Ok(key) = RsaPublicKey::from_public_key_der(&der) {
            return Ok(key);
        }
        if let Ok(key) = RsaPublicKey::from_pkcs1_der(&der) {
            return Ok(key);
        }
    }
    Err(Error::Validation("拉卡拉平台证书/公钥格式无法识别".into()))
}

fn sha256(data: &[u8]) -> Vec<u8> {
    Sha256::digest(data).to_vec()
}

fn rsa_sign_sha256(key: &RsaPrivateKey, message: &[u8]) -> Result<String> {
    let signature = key
        .sign(Pkcs1v15Sign::new::<Sha256>(), &sha256(message))
        .map_err(|e| Error::Internal(format!("拉卡拉签名失败: {e}")))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(signature))
}

fn rsa_verify_sha256(key: &RsaPublicKey, message: &[u8], signature_b64: &str) -> Result<()> {
    let signature = b64_decode(signature_b64)?;
    key.verify(Pkcs1v15Sign::new::<Sha256>(), &sha256(message), &signature)
        .map_err(|_| Error::biz(1001, "拉卡拉签名验证失败"))
}

// —————————————————————————————— 验签（通知 / 响应） ——————————————————————————————

/// 通知验签：解析 Authorization（三分量）→ 平台证书公钥验签原始 body。
///
/// 时间戳偏差超过阈值仅告警（我方暂行口径，见模块头注）。
///
/// # Errors
/// 头格式非法、证书不可用或签名不符。
pub fn verify_notify(
    cfg: &LakalaConfig,
    authorization: &str,
    raw_body: &[u8],
) -> Result<LklAuthorization> {
    let auth = parse_authorization(authorization)?;
    let key = platform_public_key(&cfg.platform_cert)?;
    let message = notify_sign_message(&auth.timestamp, &auth.nonce_str, raw_body);
    rsa_verify_sha256(&key, &message, &auth.signature)
        .map_err(|_| Error::biz(1001, "拉卡拉通知验签失败"))?;
    if let Ok(ts) = auth.timestamp.parse::<i64>() {
        let now = chrono::Utc::now().timestamp();
        let skew = (now - ts).abs();
        if skew > TIMESTAMP_WARN_SKEW_SECONDS {
            tracing::warn!(
                "拉卡拉通知时间戳与本机偏差 {skew}s（超过 {TIMESTAMP_WARN_SKEW_SECONDS}s；\
                 我方暂行口径仅告警不拒绝，待官方容差数值回填）"
            );
        }
    }
    Ok(auth)
}

/// 组请求方向 Authorization 头（五分量，商户私钥签名）。
///
/// # Errors
/// 商户私钥不可用或签名失败。
pub fn build_request_authorization(
    cfg: &LakalaConfig,
    body: &[u8],
    timestamp: &str,
    nonce_str: &str,
) -> Result<String> {
    let key = parse_merchant_private_key(&cfg.merchant_private_key)?;
    let message = request_sign_message(&cfg.app_id, &cfg.serial_no, timestamp, nonce_str, body);
    let signature = rsa_sign_sha256(&key, &message)?;
    Ok(format!(
        "{LKLAPI_SCHEME} appid=\"{}\",serial_no=\"{}\",timestamp=\"{}\",nonce_str=\"{}\",signature=\"{}\"",
        cfg.app_id, cfg.serial_no, timestamp, nonce_str, signature
    ))
}

/// 响应验签（两头兼容）：优先响应的 Authorization 头（五分量走 5 行串、
/// 三分量走 3 行串），缺失时查 `Lklapi-*` 独立头；两者皆无时仅告警
/// 放行（载体形态以沙箱联调实测为准，规范 §3.3 备注）。
///
/// # Errors
/// 携带了签名头但验签不通过。
pub fn verify_response(
    cfg: &LakalaConfig,
    headers: &reqwest::header::HeaderMap,
    raw_body: &[u8],
) -> Result<()> {
    if let Some(authz) = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .filter(|v| v.starts_with(LKLAPI_SCHEME))
    {
        let auth = parse_authorization(authz)?;
        let key = platform_public_key(&cfg.platform_cert)?;
        let message = match (&auth.appid, &auth.serial_no) {
            (Some(appid), Some(serial)) => {
                request_sign_message(appid, serial, &auth.timestamp, &auth.nonce_str, raw_body)
            }
            _ => notify_sign_message(&auth.timestamp, &auth.nonce_str, raw_body),
        };
        return rsa_verify_sha256(&key, &message, &auth.signature)
            .map_err(|_| Error::biz(1001, "拉卡拉响应验签失败"));
    }
    let get = |name: &str| {
        headers
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string)
    };
    if let (Some(ts), Some(nonce), Some(sig)) = (
        get("lklapi-timestamp"),
        get("lklapi-nonce"),
        get("lklapi-signature"),
    ) {
        let key = platform_public_key(&cfg.platform_cert)?;
        let message = match (get("lklapi-appid"), get("lklapi-serial")) {
            (Some(appid), Some(serial)) => {
                request_sign_message(&appid, &serial, &ts, &nonce, raw_body)
            }
            _ => notify_sign_message(&ts, &nonce, raw_body),
        };
        return rsa_verify_sha256(&key, &message, &sig)
            .map_err(|_| Error::biz(1001, "拉卡拉响应验签失败"));
    }
    tracing::warn!("拉卡拉响应未携带验签头（Authorization/Lklapi-*），跳过响应验签（待联调确认载体）");
    Ok(())
}

// —————————————————————————————— 出站请求 ——————————————————————————————

fn random_nonce() -> String {
    use rand::Rng;
    rand::thread_rng()
        .sample_iter(&rand::distributions::Alphanumeric)
        .take(12)
        .map(char::from)
        .collect()
}

/// 元 → 分（整数）：原版 `multiply(100).setScale(0, HALF_UP)`。
#[must_use]
pub fn to_fen(amount: Decimal) -> i64 {
    use rust_decimal::prelude::ToPrimitive;
    (amount * Decimal::from(100))
        .round_dp_with_strategy(0, rust_decimal::RoundingStrategy::MidpointAwayFromZero)
        .to_i64()
        .unwrap_or(i64::MAX)
}

/// 拉卡拉统一出站：信封 `{req_time, version:"3.0", req_data}` → 对最终
/// 发送字节签名 → POST → 响应验签 → 返回响应 JSON 全量。
async fn post_lkl(cfg: &LakalaConfig, path: &str, req_data: Value) -> Result<Value> {
    let envelope = serde_json::json!({
        "req_time": nextrade_core::time::platform_now().format("%Y%m%d%H%M%S").to_string(),
        "version": "3.0",
        "req_data": req_data,
    });
    let body = serde_json::to_vec(&envelope).map_err(|e| Error::Internal(e.to_string()))?;
    let timestamp = chrono::Utc::now().timestamp().to_string();
    let nonce = random_nonce();
    let authorization = build_request_authorization(cfg, &body, &timestamp, &nonce)?;
    let url = format!("{}{}", cfg.gateway(), path);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| Error::Internal(e.to_string()))?;
    let resp = client
        .post(&url)
        .header("Authorization", authorization)
        .header("Content-Type", "application/json")
        .body(body)
        .send()
        .await
        .map_err(|e| Error::biz(1001, format!("拉卡拉请求网络异常: {e}")))?;
    let status = resp.status();
    let headers = resp.headers().clone();
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| Error::biz(1001, format!("拉卡拉响应读取异常: {e}")))?;
    if !status.is_success() {
        return Err(Error::biz(
            1001,
            format!(
                "拉卡拉请求失败 HTTP {status}: {}",
                String::from_utf8_lossy(&bytes)
            ),
        ));
    }
    verify_response(cfg, &headers, &bytes)?;
    serde_json::from_slice(&bytes)
        .map_err(|e| Error::Validation(format!("拉卡拉响应解析失败: {e}")))
}

/// 校验响应 `code == "000000"` 并取 `resp_data`（原版 `execute` 口径）。
fn expect_resp_data(resp: &Value, action: &str) -> Result<Value> {
    let code = resp.get("code").and_then(Value::as_str).unwrap_or("");
    if code != "000000" {
        let msg = resp.get("msg").and_then(Value::as_str).unwrap_or("未知错误");
        return Err(Error::biz(1001, format!("拉卡拉{action}失败: {msg}")));
    }
    Ok(resp.get("resp_data").cloned().unwrap_or(Value::Null))
}

/// 收银台订单创建结果（ccss special_create）。
#[derive(Debug, Clone)]
pub struct CounterCreated {
    /// 收银台跳转地址。
    pub counter_url: String,
    /// 拉卡拉支付订单号（回写 paylog.transaction_id，同原版）。
    pub pay_order_no: String,
}

/// ccss 收银台订单创建（`/api/v3/ccss/counter/order/special_create`）。
///
/// 原版 `counterPay`：out_order_no=paySn、support_refund=1、
/// support_repeat_pay=0；`order_efficient_time` 为接口必填（Go 模型
/// 校验 required），原版 SDK 请求类自带缺省，此处取下单后 2 小时。
pub async fn counter_create(
    cfg: &LakalaConfig,
    out_order_no: &str,
    total_fen: i64,
    notify_url: &str,
    order_info: &str,
) -> Result<CounterCreated> {
    let efficient_time = (nextrade_core::time::platform_now() + chrono::Duration::hours(2))
        .format("%Y%m%d%H%M%S")
        .to_string();
    let req_data = serde_json::json!({
        "out_order_no": out_order_no,
        "merchant_no": cfg.merchant_no,
        "term_no": cfg.term_no,
        "total_amount": total_fen,
        "order_efficient_time": efficient_time,
        "notify_url": notify_url,
        "support_refund": 1,
        "support_repeat_pay": 0,
        "order_info": order_info,
    });
    let resp = post_lkl(cfg, "/api/v3/ccss/counter/order/special_create", req_data).await?;
    let data = expect_resp_data(&resp, "收银台下单")?;
    let counter_url = data
        .get("counter_url")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    if counter_url.is_empty() {
        return Err(Error::biz(1001, "拉卡拉收银台创建失败：counter_url 为空"));
    }
    let pay_order_no = data
        .get("pay_order_no")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    Ok(CounterCreated {
        counter_url,
        pay_order_no,
    })
}

/// labs 预下单（`/api/v3/labs/trans/preorder`）：微信 trans_type 恒 51
/// （JSAPI，原版口径）；支付宝 h5 为 81、其余 41（NATIVE）。
/// 返回 `resp_data` 全量（acc_resp_fields 由调用方按原版规则拆解）。
#[allow(clippy::too_many_arguments)]
pub async fn preorder(
    cfg: &LakalaConfig,
    account_type: &str,
    trans_type: &str,
    out_trade_no: &str,
    total_fen: i64,
    notify_url: &str,
    subject: &str,
    request_ip: &str,
    sub_appid: Option<&str>,
    openid: Option<&str>,
) -> Result<Value> {
    let acc_busi_fields = if account_type == "WECHAT" {
        let mut bus = serde_json::Map::new();
        if let Some(appid) = sub_appid.filter(|v| !v.trim().is_empty()) {
            bus.insert("sub_appid".into(), Value::String(appid.to_string()));
        }
        if let Some(oid) = openid.filter(|v| !v.trim().is_empty()) {
            bus.insert("user_id".into(), Value::String(oid.to_string()));
        }
        Value::Object(bus)
    } else {
        Value::Object(serde_json::Map::new())
    };
    let req_data = serde_json::json!({
        "merchant_no": cfg.merchant_no,
        "term_no": cfg.term_no,
        "out_trade_no": out_trade_no,
        "account_type": account_type,
        "trans_type": trans_type,
        "total_amount": total_fen.to_string(),
        "notify_url": notify_url,
        "subject": subject,
        "location_info": { "request_ip": request_ip },
        "acc_busi_fields": acc_busi_fields,
    });
    let resp = post_lkl(cfg, "/api/v3/labs/trans/preorder", req_data).await?;
    expect_resp_data(&resp, "预下单")
}

/// labs 被扫（`/api/v3/labs/trans/micropay`），同步返回交易结果。
pub async fn micropay(
    cfg: &LakalaConfig,
    out_trade_no: &str,
    auth_code: &str,
    total_fen: i64,
    notify_url: &str,
    subject: &str,
    request_ip: &str,
) -> Result<Value> {
    let req_data = serde_json::json!({
        "merchant_no": cfg.merchant_no,
        "term_no": cfg.term_no,
        "out_trade_no": out_trade_no,
        "auth_code": auth_code,
        "total_amount": total_fen.to_string(),
        "notify_url": notify_url,
        "subject": subject,
        "location_info": { "request_ip": request_ip },
    });
    let resp = post_lkl(cfg, "/api/v3/labs/trans/micropay", req_data).await?;
    expect_resp_data(&resp, "被扫支付")
}

/// labs 退款（`/api/v3/labs/relation/refund`）：同步 `code == "000000"`
/// 即受理成功（原版口径），最终结果以退款通知为准。
pub async fn relation_refund(
    cfg: &LakalaConfig,
    out_refund_no: &str,
    origin_out_trade_no: &str,
    origin_trade_no: Option<&str>,
    refund_fen: i64,
    request_ip: &str,
) -> Result<()> {
    let mut req_data = serde_json::json!({
        "merchant_no": cfg.merchant_no,
        "term_no": cfg.term_no,
        "out_trade_no": out_refund_no,
        "origin_out_trade_no": origin_out_trade_no,
        "refund_amount": refund_fen.to_string(),
        "refund_reason": format!("NexTrade refund {out_refund_no}"),
        "location_info": { "request_ip": request_ip },
    });
    if let Some(trade_no) = origin_trade_no.filter(|v| !v.trim().is_empty()) {
        req_data["origin_trade_no"] = Value::String(trade_no.to_string());
    }
    let resp = post_lkl(cfg, "/api/v3/labs/relation/refund", req_data).await?;
    let code = resp.get("code").and_then(Value::as_str).unwrap_or("");
    if code != "000000" {
        let msg = resp.get("msg").and_then(Value::as_str).unwrap_or("未知错误");
        return Err(Error::biz(1001, format!("拉卡拉退款失败: {msg}")));
    }
    Ok(())
}

/// 查单结果（labs tradequery）。
#[derive(Debug, Clone)]
pub struct TradeQueryResult {
    /// 交易状态（SUCCESS 为成功；缺失时为 UNKNOWN）。
    pub trade_state: String,
    /// 拉卡拉交易流水号（trade_no，回退 log_no）。
    pub trade_no: String,
}

/// labs 查单（`/api/v3/labs/query/tradequery`）。
///
/// 响应码口径：原版 `execute` 只认 `000000`，官方文档口径查询线成功
/// 码为 `BBS00000`（仅表示查到交易）——两者都接受、成败看 trade_state
/// （施工线裁量，报告点名）。查无此单等业务失败返回 Ok(None)
/// （原版 `payPlatformStatus` 失败回 null 口径）。
pub async fn trade_query(
    cfg: &LakalaConfig,
    out_trade_no: &str,
    trade_no: Option<&str>,
) -> Result<Option<TradeQueryResult>> {
    let mut req_data = serde_json::json!({
        "merchant_no": cfg.merchant_no,
        "term_no": cfg.term_no,
        "out_trade_no": out_trade_no,
    });
    if let Some(no) = trade_no.filter(|v| !v.trim().is_empty()) {
        req_data["trade_no"] = Value::String(no.to_string());
    }
    let resp = post_lkl(cfg, "/api/v3/labs/query/tradequery", req_data).await?;
    let code = resp.get("code").and_then(Value::as_str).unwrap_or("");
    if code != "000000" && code != "BBS00000" {
        tracing::warn!("拉卡拉查单未命中: out_trade_no={out_trade_no} code={code}");
        return Ok(None);
    }
    let data = resp.get("resp_data").cloned().unwrap_or(Value::Null);
    let trade_state = data
        .get("trade_state")
        .and_then(Value::as_str)
        .unwrap_or("UNKNOWN")
        .to_string();
    let trade_no = data
        .get("trade_no")
        .and_then(Value::as_str)
        .filter(|v| !v.is_empty())
        .or_else(|| data.get("log_no").and_then(Value::as_str))
        .unwrap_or_default()
        .to_string();
    Ok(Some(TradeQueryResult {
        trade_state,
        trade_no,
    }))
}

/// 预下单交易号（trade_no 回退 log_no），供回写 paylog.transaction_id。
#[must_use]
pub fn resp_trade_no(resp_data: &Value) -> Option<String> {
    field_str(resp_data, "trade_no").or_else(|| field_str(resp_data, "log_no"))
}

/// 预下单 pay_info 组装（原版 `fillWechatInvokeParams` /
/// `fillAlipayInvokeParams`）：`acc_resp_fields` 为 JSON 串，微信取
/// `pay_info` 内的调起参数（appId/timeStamp/nonceStr/package/signType/
/// paySign/prepayId），支付宝取 qr_code/code_url 与 pay_url/h5_url；
/// 缺失或解析失败时以 resp_data 原文透传 orderInfo。
#[must_use]
pub fn build_preorder_pay_info(
    pay_sn: &str,
    pay_type: &str,
    resp_data: &Value,
    alipay: bool,
) -> Value {
    let acc = resp_data
        .get("acc_resp_fields")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let mut info = serde_json::json!({
        "paySn": pay_sn,
        "payType": pay_type,
        "orderInfo": if acc.is_empty() {
            resp_data.to_string()
        } else {
            acc.to_string()
        },
    });
    if alipay {
        info["provider"] = Value::String("alipay".to_string());
    }
    if acc.is_empty() {
        return info;
    }
    let Ok(parsed) = serde_json::from_str::<Value>(acc) else {
        return info;
    };
    let src = parsed.get("pay_info").cloned().unwrap_or(parsed);
    let pick = |a: &str, b: &str| field_str(&src, a).or_else(|| field_str(&src, b));
    if alipay {
        if let Some(qr) = pick("qr_code", "code_url") {
            info["codeUrl"] = Value::String(qr);
        }
        if let Some(url) = pick("pay_url", "h5_url") {
            info["url"] = Value::String(url);
        }
    } else {
        for (out, a, b) in [
            ("appId", "appId", "app_id"),
            ("timeStamp", "timeStamp", "timestamp"),
            ("nonceStr", "nonceStr", "nonce_str"),
            ("package", "package", "packageValue"),
            ("signType", "signType", "sign_type"),
            ("paySign", "paySign", "pay_sign"),
            ("prepayId", "prepayId", "prepay_id"),
        ] {
            if let Some(v) = pick(a, b) {
                info[out] = Value::String(v);
            }
        }
    }
    info
}

// —————————————————————————————— 通知报文 ——————————————————————————————

fn field_str(data: &Value, name: &str) -> Option<String> {
    match data.get(name) {
        Some(Value::String(s)) if !s.trim().is_empty() => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

/// 已验签的拉卡拉通知（labs 与 ccss 分别建模，见模块头注）。
///
/// 原版分流：body 含 `refund_amount` 或 `origin_out_trade_no` → 退款
/// 处理；否则支付处理。若 body 带 `resp_data` 信封先拆信封（原版口径）。
#[derive(Debug, Clone)]
pub struct LakalaNotifyData {
    data: Value,
}

impl LakalaNotifyData {
    /// 解析通知 body（须已验签；此处只做结构解析）。
    pub fn parse(body: &str) -> Result<Self> {
        let root: Value = serde_json::from_str(body)
            .map_err(|e| Error::Validation(format!("拉卡拉通知报文非法: {e}")))?;
        let data = root
            .get("resp_data")
            .filter(|v| v.is_object())
            .cloned()
            .unwrap_or(root);
        Ok(Self { data })
    }

    /// 字段读取（字符串或数字，空串视为缺失）。
    #[must_use]
    pub fn field(&self, name: &str) -> Option<String> {
        field_str(&self.data, name)
    }

    /// 是否退款通知（原版分流规则）。
    #[must_use]
    pub fn is_refund(&self) -> bool {
        self.field("refund_amount").is_some() || self.field("origin_out_trade_no").is_some()
    }

    /// 支付是否成功：labs 看 `trade_state == SUCCESS`（忽略大小写）；
    /// ccss 看 `order_status == 2`。字段缺失视为不成功（任务口径：
    /// 必须核到 SUCCESS；原版对 trade_state 为 null 时偏宽容，本实现
    /// 按「核 SUCCESS」收紧，报告点名）。
    #[must_use]
    pub fn payment_success(&self) -> bool {
        if let Some(state) = self.field("trade_state") {
            return state.eq_ignore_ascii_case("SUCCESS");
        }
        if let Some(status) = self.field("order_status") {
            return status == "2";
        }
        false
    }

    /// 退款是否成功：`refund_state`（回退 `trade_state`）须为 SUCCESS。
    #[must_use]
    pub fn refund_success(&self) -> bool {
        match self
            .field("refund_state")
            .or_else(|| self.field("trade_state"))
        {
            Some(state) => state.eq_ignore_ascii_case("SUCCESS"),
            None => false,
        }
    }

    /// 商户支付单号：labs `out_trade_no`，回退 ccss `out_order_no`（原版口径）。
    #[must_use]
    pub fn pay_sn(&self) -> Option<String> {
        self.field("out_trade_no")
            .or_else(|| self.field("out_order_no"))
    }

    /// 拉卡拉交易号：`trade_no`，回退 `log_no`；ccss 再回退
    /// `order_trade_info.trade_no` / `log_no`。
    #[must_use]
    pub fn trade_no(&self) -> Option<String> {
        self.field("trade_no")
            .or_else(|| self.field("log_no"))
            .or_else(|| {
                self.data.get("order_trade_info").and_then(|info| {
                    field_str(info, "trade_no").or_else(|| field_str(info, "log_no"))
                })
            })
    }

    /// 退款单号（退款通知的 `out_trade_no` 即下单时的退款流水号）。
    #[must_use]
    pub fn refund_sn(&self) -> Option<String> {
        self.field("out_trade_no")
    }
}

/// 退款通知落库：按 refund_sn 定位 `paylog_refund` 置终态（幂等）。
///
/// 结算走服务层统一落点 `PaylogService::update_refund_status`
/// （与通用退款回调臂同一口径）：仓储 CAS 只允许处理中流转到
/// 终态，流转到成功时同事务落 `refund_settle` 事件、由其恰好
/// 一次累加 `paylog.refund_amount`（outbox 表未就绪时降级为
/// 服务层在流转后直累加）。**不得**直调仓储原语
/// `PaylogRepository::update_refund_status`——那是无条件更新、
/// 不累加（2026-12-10 核实：本函数曾直调该原语，拉卡拉退款
/// 成功后 `paylog.refund_amount` 漏累加）。本地无此退款单时
/// 返回 Ok(false)（调用方据此回 FAIL 让渠道重试/告警）；状态
/// 已达目标终态时直接 Ok(true)，不重复流转、不重复累加。
pub async fn apply_refund_notify(
    repos: Arc<Repositories>,
    refund_sn: &str,
    success: bool,
) -> Result<bool> {
    let row: Option<(i32, i32)> = sqlx::query_as(
        "SELECT paylog_refund_id, status FROM paylog_refund \
         WHERE refund_sn = $1 ORDER BY paylog_refund_id DESC LIMIT 1",
    )
    .bind(refund_sn)
    .fetch_optional(&repos.pool)
    .await
    .map_err(|e| Error::Database(e.to_string()))?;
    let Some((refund_id, status)) = row else {
        return Ok(false);
    };
    // RefundStatus：0 处理中 / 1 成功 / 2 失败
    let target = if success {
        RefundStatus::Success
    } else {
        RefundStatus::Failed
    };
    if status == target as i32 {
        return Ok(true);
    }
    crate::payment::paylog::PaylogService::new(repos)
        .update_refund_status(refund_id, target)
        .await?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    // —— 规范测试向量（~/workspace/lakala-research/vector/，本地生成、openssl 自验） ——

    const V1_TIMESTAMP: &str = "1765330200";
    const V1_NONCE: &str = "a1b2c3d4e5f6";
    const V1_BODY: &str = "{\"merchant_no\":\"822100041120001\",\"out_trade_no\":\"P202612100001\",\"trade_no\":\"2026121009988776655\",\"log_no\":\"12345678901234\",\"trade_state\":\"SUCCESS\",\"total_amount\":\"12345\",\"trade_time\":\"20261210093000\",\"account_type\":\"WECHAT\"}";
    const V1_SIGNATURE: &str = "SJAxyzvQPB7+vxJrG/glPcLID9ZZa2A8yHUpqQpx+csUGeoxG7LlXnZnG9iAJejuiKtb8TRh2e+hjU70IfwRq20gn8Rp8UJWwJbrYiPoM2m6uarA3Sd1moxdF4dZWkLGSZJMbbH07WL0z61rybGyPEsulYTb/Hoy1X4FxNCm/JOT2u2db0k4PS+7oifVKXuoUlyOwa6jtfccR6HHc2t3tXuKkVyYjkgIaoI7lKRUD3ndMl0k8re4W+RdBGUzijbAy6MgNpQC6G8yNdI+qLKOLsxpMdMny4kyaigpMBYuNgEBp/oBQ/aXlfyjvXH10gGEL285guHgLHQHiafYSPnS7g==";
    const V2_SIGNATURE: &str = "gMiMV6/eyOq18elBjmazkMlJBtP/AI6szSZa3xNOZoqt+vrCULKRdnpKcgbhYRKWaqschBputo+AXmVYP8qVBnT4ZyE2SSzm7ytRIjPG8SNEvRjObG9SiVjaWqmdW6zCb68Oy62RWPz0YyvryfRqR3v0OXjhYD6hzNVawB4jrf6vOuuCCVTvYEMgn7P/Qucr5pKxovw207082ygh4+jvvqGshH+7QIdY5MSusvY04TMs0N6lb/0MJhRhF5mLTZ1qlcZMDUbUrqWxCH9ayKdU4sIzp1YGtLlA3qvuyw1twO09V3+hg6FNaCbFTt6MtL1QVf59KVvrw8sMN4SDjokCUA==";

    const TEST_PUBLIC_KEY_PEM: &str = "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAy+BrJLN0MMC2TB7LcFcb\nW5IFtxgtFXqawypcgh8lBJqHdTsmWSLzpZHwcr+aXK+EQSPLsiL6nGwkIVtblbXD\nBDQAhxTCme5w5hUHSu90a1jmFEKoSPGi5/AadHQliLtlkf/qlkDtITySnyRWaHFu\nl76nj6oV7VRFmhR546glLz1glSbHm8XhUZC4aW+QaSuolBVGhX3CFuZrZnIW0VF0\njDIAog+e4qv67AehxGosgCcYB2i5P1HZGkHBjQqj+duasDdFXLr/BQDH7NoTPh5c\nLMFjHoLCLAfplpStZ30A/V1LrmwuRGIKy+3f+MTLNAr/XhGYqq10HN8Qa7Gy8Fpu\nnQIDAQAB\n-----END PUBLIC KEY-----";

    const TEST_PRIVATE_KEY_PEM: &str = "-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDL4Gsks3QwwLZM\nHstwVxtbkgW3GC0VeprDKlyCHyUEmod1OyZZIvOlkfByv5pcr4RBI8uyIvqcbCQh\nW1uVtcMENACHFMKZ7nDmFQdK73RrWOYUQqhI8aLn8Bp0dCWIu2WR/+qWQO0hPJKf\nJFZocW6XvqePqhXtVEWaFHnjqCUvPWCVJsebxeFRkLhpb5BpK6iUFUaFfcIW5mtm\nchbRUXSMMgCiD57iq/rsB6HEaiyAJxgHaLk/UdkaQcGNCqP525qwN0Vcuv8FAMfs\n2hM+HlwswWMegsIsB+mWlK1nfQD9XUuubC5EYgrL7d/4xMs0Cv9eEZiqrXQc3xBr\nsbLwWm6dAgMBAAECggEAQpO/OWV24ILWJSZ7RezULMOTJTb6ZgS7LFeVjRKRmp7B\n9HkD7WDaEuwFCtviEzln5YPEfaApmdJAvDnivxFzpVg8AeC4Kd9xM9mTH5fxuyp1\nPBGGdgeerMI+SWAyb6POp+5cE4QRS+TFdr29j+7W8Cvc+S/QaEe4UPg106+xsOpy\n/uSd4CIwlVpD+8a/jQsAtddt/SpOUaiMf0c9uS0sdkvp37W6mw+QNK6r92BkNgTR\nnVHx4I+r3yuYI4bgD7zoERJnvONq6QpHSJaT1DI6GxUGLUbA4q+F/27UvNea/NSA\nhgC5rqno16qFlSqjnfQKf/gGh/ERXkkHwqnwggG6OwKBgQD31ZPpu3hOk1kvHsWg\nwiHYOtPsvMQ/BDSAJj2qRNEs6FrXNtuGVCx3v/SiHu6OKUcdqjt1ywMid9f6FxY9\nwqcIG0HT0iMyhzobERQxHzdjZSekZ0mhewtGYgBx9VsrUe2OFdGfqC7SP5Fa6ggO\nVKJsJxkT5GudyV0inSiiiKhM3wKBgQDSmBGOgb0HzOz+EWl2102wHQ/a20SS56Vp\nOnRMxfqKHjFpT6X34St+4wyMqEJ87mHnvOHdtRX90JwokKWwkZbE58O29sqXRhwU\nFZFm57dFRYVJiNeZ9GFv7obkjauI4b46xSP0Lc9JQINtrpeA2/3UJi0XNf835nJ9\n4Mrsb8d4AwKBgHjdDtKJG6XuVCsXrbe1lT3XiqzEbkxxJ41rmN0lzIFDG7IjTbHX\n8QvBcHNz9FEeLlF4SKEsjW3M1mZfxff+qujYKiU8MPAeZKb4kElYePGfTlLuEEmR\nMTF079SjnH+m59xIJb/gDF16pM+anK0od0GZW7CI0DbWEfakgEGrtbAvAoGBAJgh\nUHWA1XxAFmfHTkeSa0WxCNYSFeyFuKFWn9MiJcYG36zy47M4j0I/ZL5rgnRbhJBy\nizus6DENtPE85OSzl5Ww01pl154GAJylo/8RnvxEp2+ikhVeS9EfH4UVrnfYk6JC\n7aEkQpzpJMhkGn/0692IooQk9rR8HfM/I3g/m3nfAoGBAJF2/qQ8iImBJNgh6/TR\n2XQ9acGnrFtZtPyAwXvH3R0sezOaxcW/77PhBMCDFCvLdZ8zKdTjMiiM0XRFkpsD\n3mbtm9mHvTPjJEahsxHoo5k4cgsAaZSd8nwB0tNriZ773+GVeSDVTQEk0YZwySCD\ne7Ea62YODjZWm1g3UFoJwM8w\n-----END PRIVATE KEY-----";

    /// 与测试密钥对同源的自签证书（openssl 生成），钉死证书 SPKI 提取路径。
    const TEST_CERT_PEM: &str = "-----BEGIN CERTIFICATE-----\nMIIDHzCCAgegAwIBAgIUNZmOViEShbW+5xWX+vibOk3RHmswDQYJKoZIhvcNAQEL\nBQAwHzEdMBsGA1UEAwwUbGFrYWxhLXRlc3QtcGxhdGZvcm0wHhcNMjYxMjEwMDE0\nNDQyWhcNMzYxMjA3MDE0NDQyWjAfMR0wGwYDVQQDDBRsYWthbGEtdGVzdC1wbGF0\nZm9ybTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAMvgaySzdDDAtkwe\ny3BXG1uSBbcYLRV6msMqXIIfJQSah3U7Jlki86WR8HK/mlyvhEEjy7Ii+pxsJCFb\nW5W1wwQ0AIcUwpnucOYVB0rvdGtY5hRCqEjxoufwGnR0JYi7ZZH/6pZA7SE8kp8k\nVmhxbpe+p4+qFe1URZoUeeOoJS89YJUmx5vF4VGQuGlvkGkrqJQVRoV9whbma2Zy\nFtFRdIwyAKIPnuKr+uwHocRqLIAnGAdouT9R2RpBwY0Ko/nbmrA3RVy6/wUAx+za\nEz4eXCzBYx6CwiwH6ZaUrWd9AP1dS65sLkRiCsvt3/jEyzQK/14RmKqtdBzfEGux\nsvBabp0CAwEAAaNTMFEwHQYDVR0OBBYEFPQVqqcn8G90KtkWAp3izOUxjCgOMB8G\nA1UdIwQYMBaAFPQVqqcn8G90KtkWAp3izOUxjCgOMA8GA1UdEwEB/wQFMAMBAf8w\nDQYJKoZIhvcNAQELBQADggEBAELTbzO7Qyz4e48S6jIBGUYs/tZhZljm5/S3IlPs\nCZi03arYh1BIi78LnYX1PoOphCnb63XjoeLlOUSVhCn8tnqeGaI58zaFa8jkwoim\nnfHN6b82OAmf5Te1TAPmoWzes+kJDpIjUmBfZlIv45oveqh9bf/OPaO0COjvfOqc\nKgxpb50p/NtPjRVIFeZaBwgI2OoV7Cjb/RSky1QJFN8Cc/dCKoSibb6K1GYsCn/w\nvq+EVC9RVdzl9fau6MQBHw4f//GzkVuWBemHy7hLekzkYqeLC0anCEJAFMXMh5iF\ndyMIQQqhwe+hekVb+bpvvii+5MuSYn/MMD63ci4I1+RO+04=\n-----END CERTIFICATE-----";

    fn test_cfg(platform_cert: &str) -> LakalaConfig {
        LakalaConfig {
            app_id: "OP10001001".to_string(),
            serial_no: "17e30881f5e9447a9e6c".to_string(),
            merchant_private_key: TEST_PRIVATE_KEY_PEM.to_string(),
            platform_cert: platform_cert.to_string(),
            merchant_no: "822100041120001".to_string(),
            term_no: "12345678".to_string(),
            gateway_url: DEFAULT_GATEWAY.to_string(),
            sandbox: false,
            wx_sub_appid: String::new(),
            wx_mini_appid: String::new(),
        }
    }

    fn v1_authorization() -> String {
        format!(
            "{LKLAPI_SCHEME} timestamp=\"{V1_TIMESTAMP}\",nonce_str=\"{V1_NONCE}\",signature=\"{V1_SIGNATURE}\""
        )
    }

    #[test]
    fn v1_notify_verifies_with_bare_public_key() {
        let cfg = test_cfg(TEST_PUBLIC_KEY_PEM);
        let auth = verify_notify(&cfg, &v1_authorization(), V1_BODY.as_bytes())
            .expect("V1 向量验签必须通过");
        assert_eq!(auth.timestamp, V1_TIMESTAMP);
        assert_eq!(auth.nonce_str, V1_NONCE);
        assert!(auth.appid.is_none());
    }

    #[test]
    fn v1_notify_verifies_with_platform_certificate() {
        let cfg = test_cfg(TEST_CERT_PEM);
        verify_notify(&cfg, &v1_authorization(), V1_BODY.as_bytes())
            .expect("证书形态公钥提取后 V1 验签必须通过");
    }

    #[test]
    fn v1_tampered_body_rejected() {
        let cfg = test_cfg(TEST_PUBLIC_KEY_PEM);
        let tampered = V1_BODY.replace("12345", "99999");
        assert!(verify_notify(&cfg, &v1_authorization(), tampered.as_bytes()).is_err());
    }

    #[test]
    fn v1_tampered_timestamp_rejected() {
        let cfg = test_cfg(TEST_PUBLIC_KEY_PEM);
        let header = v1_authorization().replace(V1_TIMESTAMP, "1765330201");
        assert!(verify_notify(&cfg, &header, V1_BODY.as_bytes()).is_err());
    }

    #[test]
    fn v1_message_without_trailing_newline_rejected() {
        // 待签串最后一行也必须以 \n 结尾：去掉尾 \n 后同一签名必须验不过。
        let key = platform_public_key(TEST_PUBLIC_KEY_PEM).expect("公钥解析");
        let mut msg = notify_sign_message(V1_TIMESTAMP, V1_NONCE, V1_BODY.as_bytes());
        msg.truncate(msg.len() - 1);
        assert!(rsa_verify_sha256(&key, &msg, V1_SIGNATURE).is_err());
    }

    #[test]
    fn v2_request_signature_matches_vector_exactly() {
        let cfg = test_cfg(TEST_PUBLIC_KEY_PEM);
        let header = build_request_authorization(&cfg, V1_BODY.as_bytes(), V1_TIMESTAMP, V1_NONCE)
            .expect("V2 请求签名必须成功");
        let expected = format!(
            "{LKLAPI_SCHEME} appid=\"OP10001001\",serial_no=\"17e30881f5e9447a9e6c\",timestamp=\"{V1_TIMESTAMP}\",nonce_str=\"{V1_NONCE}\",signature=\"{V2_SIGNATURE}\""
        );
        assert_eq!(header, expected);
    }

    #[test]
    fn authorization_parse_rejects_wrong_scheme_and_missing_parts() {
        assert!(parse_authorization("Bearer abc").is_err());
        assert!(parse_authorization(&format!("{LKLAPI_SCHEME} timestamp=\"1\"")).is_err());
        let auth = parse_authorization(&v1_authorization()).expect("V1 头解析");
        assert_eq!(auth.signature, V1_SIGNATURE);
    }

    #[test]
    fn platform_public_key_rejects_garbage() {
        assert!(platform_public_key("not-a-key").is_err());
        assert!(platform_public_key("").is_err());
        assert!(platform_public_key("-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----").is_err());
    }

    #[test]
    fn notify_parse_labs_payment() {
        let data = LakalaNotifyData::parse(V1_BODY).expect("解析");
        assert!(!data.is_refund());
        assert!(data.payment_success());
        assert_eq!(data.pay_sn().as_deref(), Some("P202612100001"));
        assert_eq!(data.trade_no().as_deref(), Some("2026121009988776655"));
    }

    #[test]
    fn notify_parse_labs_refund() {
        let body = "{\"merchant_no\":\"822100041120001\",\"out_trade_no\":\"R202612100001\",\"origin_out_trade_no\":\"P202612100001\",\"refund_state\":\"SUCCESS\",\"refund_amount\":\"500\",\"total_amount\":\"12345\"}";
        let data = LakalaNotifyData::parse(body).expect("解析");
        assert!(data.is_refund());
        assert!(data.refund_success());
        assert_eq!(data.refund_sn().as_deref(), Some("R202612100001"));
        // refund_state 缺失时回退 trade_state
        let body2 = "{\"out_trade_no\":\"R2\",\"origin_out_trade_no\":\"P2\",\"trade_state\":\"SUCCESS\",\"refund_amount\":\"1\"}";
        let data2 = LakalaNotifyData::parse(body2).expect("解析");
        assert!(data2.refund_success());
    }

    #[test]
    fn notify_parse_ccss_order() {
        let body = "{\"merchant_no\":\"822100041120001\",\"out_order_no\":\"P202612100002\",\"pay_order_no\":\"LKL202612100002\",\"order_status\":2,\"total_amount\":12345,\"order_trade_info\":{\"trade_no\":\"T9988\",\"log_no\":\"L7766\",\"trade_status\":\"SUCCESS\"}}";
        let data = LakalaNotifyData::parse(body).expect("解析");
        assert!(!data.is_refund());
        assert!(data.payment_success());
        assert_eq!(data.pay_sn().as_deref(), Some("P202612100002"));
        assert_eq!(data.trade_no().as_deref(), Some("T9988"));
        let unpaid = LakalaNotifyData::parse("{\"out_order_no\":\"P3\",\"order_status\":1}")
            .expect("解析");
        assert!(!unpaid.payment_success());
    }

    #[test]
    fn notify_non_success_states_fail() {
        let body = "{\"out_trade_no\":\"P9\",\"trade_state\":\"FAIL\",\"total_amount\":\"100\"}";
        let data = LakalaNotifyData::parse(body).expect("解析");
        assert!(!data.payment_success());
        let no_state = LakalaNotifyData::parse("{\"out_trade_no\":\"P9\"}").expect("解析");
        assert!(!no_state.payment_success());
    }

    #[test]
    fn to_fen_uses_half_up() {
        assert_eq!(to_fen(Decimal::new(12345, 2)), 12345);
        assert_eq!(to_fen(Decimal::new(1, 2)), 1);
        assert_eq!(to_fen(Decimal::new(5, 3)), 1);
        assert_eq!(to_fen(Decimal::new(10004, 3)), 1000);
        assert_eq!(to_fen(Decimal::ZERO), 0);
    }

    #[test]
    fn preorder_pay_info_extracts_invoke_params() {
        let data = serde_json::json!({
            "trade_no": "T1",
            "acc_resp_fields": "{\"pay_info\":{\"appId\":\"wx123\",\"timeStamp\":\"1700000000\",\"nonceStr\":\"n1\",\"package\":\"prepay_id=p1\",\"signType\":\"RSA\",\"paySign\":\"s1\",\"prepayId\":\"p1\"}}",
        });
        assert_eq!(resp_trade_no(&data).as_deref(), Some("T1"));
        let info = build_preorder_pay_info("P1", "lakalaWechat", &data, false);
        assert_eq!(info["appId"], "wx123");
        assert_eq!(info["package"], "prepay_id=p1");
        assert_eq!(info["paySign"], "s1");
        assert_eq!(info["prepayId"], "p1");

        let ali = serde_json::json!({
            "log_no": "L9",
            "acc_resp_fields": "{\"pay_info\":{\"qr_code\":\"https://qr.example/x\",\"pay_url\":\"https://pay.example/y\"}}",
        });
        assert_eq!(resp_trade_no(&ali).as_deref(), Some("L9"));
        let info = build_preorder_pay_info("P2", "lakalaAlipay", &ali, true);
        assert_eq!(info["provider"], "alipay");
        assert_eq!(info["codeUrl"], "https://qr.example/x");
        assert_eq!(info["url"], "https://pay.example/y");
    }

    #[test]
    fn sandbox_gateway_resolution_follows_v6() {
        // 沙箱开 + 网关空/生产默认（含尾斜杠/大小写）→ 测试网关
        assert_eq!(resolve_gateway(true, ""), SANDBOX_GATEWAY);
        assert_eq!(resolve_gateway(true, DEFAULT_GATEWAY), SANDBOX_GATEWAY);
        assert_eq!(
            resolve_gateway(true, "https://S2.LAKALA.COM/"),
            SANDBOX_GATEWAY
        );
        // 沙箱开 + 显式自定义网关 → 尊重配置
        assert_eq!(
            resolve_gateway(true, "https://custom.example/"),
            "https://custom.example"
        );
        // 沙箱关：空→生产，显式→显式
        assert_eq!(resolve_gateway(false, ""), DEFAULT_GATEWAY);
        assert_eq!(
            resolve_gateway(false, "https://custom.example"),
            "https://custom.example"
        );
        // 配置对象贯通：sandbox=true 且网关为设置页默认值（生产）时走沙箱
        let mut cfg = test_cfg("unused");
        cfg.sandbox = true;
        assert_eq!(cfg.gateway(), SANDBOX_GATEWAY);
        cfg.sandbox = false;
        assert_eq!(cfg.gateway(), DEFAULT_GATEWAY);
    }

    #[test]
    fn pay_code_family() {
        assert!(is_lakala_pay_code("lakala"));
        assert!(is_lakala_pay_code("lakalaWechat"));
        assert!(is_lakala_pay_code("lakalaAlipay"));
        assert!(!is_lakala_pay_code("huifu"));
        assert!(!is_lakala_pay_code("lakalaApp"));
    }
}
