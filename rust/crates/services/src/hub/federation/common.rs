//! 联邦服务共享自由函数：令牌生成、签名/验签、对端 HTTP 客户端等。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use base64::Engine;
use hmac::{Hmac, Mac};
use rust_decimal::Decimal;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use nextrade_common::utils;
use nextrade_core::models::hub::federation::*;
use nextrade_core::{Error, Result};

// ———————————————————— 自由函数 ————————————————————

/// 生成 accessKey：`hk_` + 20 位 hex。
pub(super) fn gen_access_key() -> String {
    format!("hk_{}", utils::random_hex(20))
}

/// 生成 secret：48 位 hex（192 bit）。
pub(super) fn gen_secret() -> String {
    utils::random_hex(48)
}

/// 生成 claim token：48 位 hex。
pub(super) fn gen_claim_token() -> String {
    utils::random_hex(48)
}

/// 生成配对码：24 位 hex，分组展示 `XXXXXX-XXXXXX-XXXXXX-XXXXXX`。
pub(super) fn gen_pairing_code() -> String {
    let raw = utils::random_hex(24).to_uppercase();
    raw.as_bytes()
        .chunks(6)
        .map(|c| std::str::from_utf8(c).unwrap_or_default())
        .collect::<Vec<_>>()
        .join("-")
}

/// 配对码归一化（去分隔符/空白、转大写）后取哈希——展示形态不影响校验。
pub(super) fn normalize_pairing_code(code: &str) -> String {
    code.chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect::<String>()
        .to_uppercase()
}

/// 恒定时间比较（哈希串等长比较，防时序侧信道）。
pub(super) fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// 由批准模块推导上行钥 scopes（设计 §4.3 上行集合与模块取交集）。
pub(super) fn up_scopes_for_modules(modules: i64) -> i64 {
    let mut scopes = SCOPE_META_READ | SCOPE_STATS_REPORT | SCOPE_CONFIG_PULL;
    if modules & MODULE_PRODUCT != 0 {
        scopes |= SCOPE_PRODUCT_PUSH;
    }
    if modules & MODULE_ORDER != 0 {
        scopes |= SCOPE_ORDER_REPORT;
    }
    if modules & MODULE_MEMBER != 0 {
        scopes |= SCOPE_MEMBER_SYNC | SCOPE_MEMBER_AUTH | SCOPE_WALLET_POST;
    }
    scopes
}

/// 连接行 → VO（带心跳在线状态）。
pub(super) fn link_to_vo(link: &HubLink, now: i64) -> HubLinkVO {
    HubLinkVO {
        link_id: link.link_id,
        role: i32::from(link.role),
        peer_instance_uuid: link.peer_instance_uuid.clone(),
        peer_name: link.peer_name.clone(),
        peer_base_url: link.peer_base_url.clone(),
        peer_version: link.peer_version.clone(),
        status: i32::from(link.status),
        heartbeat_state: heartbeat_state(link.last_heartbeat_time, now).to_string(),
        approved_modules: link.approved_modules,
        up_credential_id: link.up_credential_id,
        down_credential_id: link.down_credential_id,
        partner_user_id: link.partner_user_id,
        settle_mode: link.settle_mode.clone(),
        settle_cycle: link.settle_cycle.clone(),
        fund_channel: link.fund_channel.clone(),
        rate_source: link.rate_source.clone(),
        rate_override: link.rate_override,
        reject_reason: link.reject_reason.clone(),
        last_heartbeat_time: link.last_heartbeat_time,
        claim_expire_time: link.claim_expire_time,
        add_time: link.add_time,
        update_time: link.update_time,
    }
}

/// JSON 数值/字符串 → Decimal（聚合价格解析容错）。
pub(super) fn decimal_of(v: Option<&Value>) -> Decimal {
    match v {
        Some(Value::Number(n)) => n
            .to_string()
            .parse::<Decimal>()
            .unwrap_or(Decimal::ZERO),
        Some(Value::String(s)) => s.parse::<Decimal>().unwrap_or(Decimal::ZERO),
        _ => Decimal::ZERO,
    }
}

/// 出站调用主密钥：env `NEXTTRADE_FED_SECRET_KEY`（32 字节，hex 64 位或 base64）。
pub(super) fn fed_master_key() -> Result<[u8; 32]> {
    let raw = std::env::var("NEXTTRADE_FED_SECRET_KEY").map_err(|_| {
        Error::Internal(
            "未配置 NEXTTRADE_FED_SECRET_KEY（出站凭证加密主密钥），无法处理出站凭证".to_string(),
        )
    })?;
    let raw = raw.trim();
    if raw.len() == 64 && raw.bytes().all(|b| b.is_ascii_hexdigit()) {
        let mut key = [0u8; 32];
        for (i, b) in key.iter_mut().enumerate() {
            *b = u8::from_str_radix(&raw[i * 2..i * 2 + 2], 16).unwrap_or(0);
        }
        return Ok(key);
    }
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(raw)
        .map_err(|_| Error::Internal("NEXTTRADE_FED_SECRET_KEY 格式非法".to_string()))?;
    if decoded.len() != 32 {
        return Err(Error::Internal(
            "NEXTTRADE_FED_SECRET_KEY 必须为 32 字节".to_string(),
        ));
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&decoded);
    Ok(key)
}

/// 对端联邦面 GET（带钥头），解开统一信封回 `data`。
pub(super) async fn hub_get_json(base: &str, path: &str, access_key: &str, secret: &str) -> Result<Value> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| Error::Internal(format!("HTTP 客户端初始化失败: {e}")))?;
    let resp = client
        .get(format!("{}{}", base.trim_end_matches('/'), path))
        .header("X-Fed-Access-Key", access_key)
        .header("X-Fed-Secret", secret)
        .send()
        .await
        .map_err(|e| Error::Validation(format!("连接对端失败: {e}")))?;
    parse_hub_response(resp).await
}

/// 对端联邦面 POST（带钥头），解开统一信封回 `data`。
pub(super) async fn hub_post_json(
    base: &str,
    path: &str,
    access_key: &str,
    secret: &str,
    body: &Value,
) -> Result<Value> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| Error::Internal(format!("HTTP 客户端初始化失败: {e}")))?;
    let resp = client
        .post(format!("{}{}", base.trim_end_matches('/'), path))
        .header("X-Fed-Access-Key", access_key)
        .header("X-Fed-Secret", secret)
        .json(body)
        .send()
        .await
        .map_err(|e| Error::Validation(format!("连接对端失败: {e}")))?;
    parse_hub_response(resp).await
}

/// 推送验签核心（与服务状态无关，便于单测）：窗口检查 + 常量时间比对。
pub(super) fn verify_signature_with_hash(
    secret_hash_hex: &str,
    timestamp: i64,
    signature: &str,
    body: &str,
) -> Result<()> {
    let now = utils::now_seconds();
    if (now - timestamp).abs() > HUB_SIGNATURE_WINDOW_SECONDS {
        return Err(Error::Forbidden(MSG_HUB_SIGNATURE_INVALID.to_string()));
    }
    let key = hex_decode(secret_hash_hex)
        .filter(|k| k.len() == 32)
        .ok_or_else(|| Error::Internal("入站凭证缺少 secret 哈希，无法验签".to_string()))?;
    let expected = hub_signature(&key, timestamp, body);
    if !constant_time_eq(
        expected.as_bytes(),
        signature.trim().to_ascii_lowercase().as_bytes(),
    ) {
        return Err(Error::Forbidden(MSG_HUB_SIGNATURE_INVALID.to_string()));
    }
    Ok(())
}

/// hex 解码（签名密钥 / 哈希比对用）；非法字符 → None。
pub(super) fn hex_decode(s: &str) -> Option<Vec<u8>> {
    let s = s.trim();
    if s.len() % 2 != 0 {
        return None;
    }
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(s.len() / 2);
    let mut i = 0;
    while i < bytes.len() {
        let hi = (bytes[i] as char).to_digit(16)?;
        let lo = (bytes[i + 1] as char).to_digit(16)?;
        out.push(u8::try_from(hi * 16 + lo).ok()?);
        i += 2;
    }
    Some(out)
}

/// 配置包签名（三期②）：HMAC-SHA256(key, "{packageId}.{version}.{contentHash}")。
/// key = SHA-256(下行 secret) 摘要——中枢以密文解密值派生、成员以入站钥
/// secret_hash 解码，双方同值且都不需要对方明文（与推送验签同一 trick）。
pub(super) fn config_package_signature(key: &[u8], package_id: i32, version: i32, content_hash: &str) -> String {
    let mut mac =
        <Hmac<Sha256> as Mac>::new_from_slice(key).expect("HMAC 接受任意长度密钥");
    mac.update(format!("{package_id}.{version}.{content_hash}").as_bytes());
    mac.finalize()
        .into_bytes()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

pub(super) fn hub_signature(key: &[u8], timestamp: i64, body: &str) -> String {
    let mut mac =
        <Hmac<Sha256> as Mac>::new_from_slice(key).expect("HMAC 接受任意长度密钥");
    mac.update(format!("{timestamp}.").as_bytes());
    mac.update(body.as_bytes());
    mac.finalize()
        .into_bytes()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// 带签名的出站 POST（会员同步 / 订单上报）：body 只序列化一次，签名与
/// 发送用同一字节串，避免「签的和发的不是同一份」。
pub(super) async fn hub_post_json_signed(
    base: &str,
    path: &str,
    access_key: &str,
    secret: &str,
    body: &Value,
) -> Result<Value> {
    let text = serde_json::to_string(body)
        .map_err(|e| Error::Internal(format!("联邦签名请求序列化失败: {e}")))?;
    let ts = utils::now_seconds();
    let key = Sha256::digest(secret.as_bytes());
    let signature = hub_signature(&key, ts, &text);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| Error::Internal(format!("联邦 HTTP 客户端构建失败: {e}")))?;
    let resp = client
        .post(format!("{}{}", base.trim_end_matches('/'), path))
        .header("Content-Type", "application/json")
        .header("X-Fed-Access-Key", access_key)
        .header("X-Fed-Secret", secret)
        .header("X-Fed-Timestamp", ts.to_string())
        .header("X-Fed-Signature", signature)
        .body(text)
        .send()
        .await
        .map_err(|e| Error::Validation(format!("连接对端失败: {e}")))?;
    parse_hub_response(resp).await
}

/// 统一信封解析：HTTP 非 2xx 或业务 code 非 0 → 错误（带对端 msg）。
async fn parse_hub_response(resp: reqwest::Response) -> Result<Value> {
    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| Error::Internal(format!("读取对端响应失败: {e}")))?;
    let parsed: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if !status.is_success() {
        let msg = parsed
            .get("msg")
            .and_then(Value::as_str)
            .unwrap_or("对端返回错误");
        return Err(Error::Validation(format!("对端拒绝（HTTP {status}）：{msg}")));
    }
    if let Some(code) = parsed.get("code").and_then(Value::as_i64) {
        if code != 0 {
            let msg = parsed
                .get("msg")
                .and_then(Value::as_str)
                .unwrap_or("对端业务错误");
            return Err(Error::Validation(format!("对端拒绝：{msg}")));
        }
    }
    Ok(parsed.get("data").cloned().unwrap_or(Value::Null))
}

