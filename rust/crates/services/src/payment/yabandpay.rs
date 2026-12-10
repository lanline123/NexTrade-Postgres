//! YabandPay 支付协议实现（payment::yabandpay，**我方新增** · 按官方协议新接入）。
//!
//! 原版 tigshop 对 YabandPay **只有配置面**：`YaBandPaySettingsVO`
//! （UID + Secret Key + 支付货币 + 微信/支付宝两子开关）与支付列表的
//! `yabanpayWechat` / `yabanpayAlipay` 两子项，registry 未注册、
//! 下单返回空、回调返回 null，无任何协议实现。本模块按 YabandPay
//! 官方文档从零实现 create / notify / refund / refundNotify / query
//! 全链，取代此前我方自创通用网关（`generic_channel_create` /
//! `generic_channel_refund` + `payChannelNotifySecret` 共享密钥回调）
//! ——该自创口径与官方协议无一处对应，本模块落地后 yabandpay 从
//! pay.rs generic 臂与 paylog.rs 共享回调中摘除（yeepay/yunpay 不动）。
//!
//! 规范依据：`~/workspace/yabandpay-research/YABANDPAY_API_SPEC.md`
//! （源自 docs.yabandpay.com 官方文档，2026-12-10 调研）。
//!
//! 协议要点（不可走样）：
//! - 统一端点 `POST https://mapi.yabandpay.com/Payments`，信封
//!   `{user, sign, method, time, data}` 靠 method 分发；网关地址固定，
//!   配置零新增（复用 `yabandpayUid` / `yabandpaySecretKey` /
//!   `yabanpayCurrency`，自创的 `*GatewayUrl` / `*GatewayKey` /
//!   `payChannelCurrency` 等键对 yabandpay 停读、数据不删）。
//! - 签名 = 信封字段（user/method/time）与 data 业务字段打平合并
//!   （不含 sign），参数名 ASCII 升序拼 `k=v&k=v`（值不做 URL 编码），
//!   HMAC-SHA256(secret_key) 输出小写 hex。通知验签排除传送来的
//!   sign 与 data 两字段本身、对 data 全部字段同法拼串；嵌套对象
//!   按 JSON 字符串整体参与、不展开。
//! - 下单 `v3.CreatePayments`：pay_method=online、amount 为主货币
//!   单位字符串；响应 `data.trade_id` 必须落 paylog.transaction_id
//!   （退款与查单的唯一凭据），`data.url` 为托管支付页。
//! - 通知应答 **HTTP 200 + body `ok`** 才算成功；支付 state 仅
//!   `paid` 入账（大小写不敏感——官方文档两处大小写不一致，我方
//!   口径按不敏感处理，见规范 §10.3），`verify` 等中间态只记录；
//!   入账前以通知的支付币种金额与 paylog 比对（UMS 口径）。
//! - 退款 `v3.CreateRefund`（trade_id 必填、m_refund_id=我方
//!   refund_sn、金额币种与原单一致）；终态靠退款通知或
//!   `v3.QueryRefundOrder`（文档参数表误写 v3.CreateRefund，以其
//!   示例为准，规范 §10.4）；退款成功落点走服务层
//!   `PaylogService::update_refund_status`（CAS + 恰好一次累加），
//!   禁止直调仓储原语。
//! - 查单 `v3.QueryOrder`（仅 trade_id）接入 check_status 兜底。

use std::collections::HashMap;
use std::str::FromStr;
use std::sync::Arc;

use hmac::{Hmac, Mac};
use rust_decimal::Decimal;
use serde_json::Value;
use sha2::Sha256;

use nextrade_core::models::payment::paylog::RefundStatus;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

type HmacSha256 = Hmac<Sha256>;

/// YabandPay 统一网关（官方固定地址，无沙箱域名、无配置项）。
pub const GATEWAY_URL: &str = "https://mapi.yabandpay.com/Payments";

const CONFIG_KEYS: [&str; 3] = ["yabandpayUid", "yabandpaySecretKey", "yabanpayCurrency"];

/// YabandPay pay_code 家族（支付列表下发的两子码 + 家族名本身）。
///
/// 注意拼写：子码沿用原版 `yabanpay*`（无 d），家族名沿用现行
/// 分发口径 `yabandpay`（有 d），三者都认。
#[must_use]
pub fn is_yabandpay_pay_code(code: &str) -> bool {
    matches!(code, "yabandpay" | "yabanpayWechat" | "yabanpayAlipay")
}

/// pay_code → 官方 `sub_pay_method`（统一收单口径）。
#[must_use]
pub fn sub_pay_method(pay_code: &str) -> &'static str {
    match pay_code {
        "yabanpayAlipay" => "Alipay",
        "yabanpayWechat" => "WeChat Pay",
        _ => "YabandPay",
    }
}

// —————————————————————————————— 配置 ——————————————————————————————

/// YabandPay 渠道配置（`config` 表既有键，零新增）。
#[derive(Debug, Clone, Default)]
pub struct YabandpayConfig {
    /// `yabandpayUid`（收银员账号 UID，即信封 `user`）
    pub cashier_uid: String,
    /// `yabandpaySecretKey`（收银员账号密钥，HMAC-SHA256 的 key）
    pub secret_key: String,
    /// `yabanpayCurrency`（支付币种，ISO 4217）
    pub currency: String,
}

impl YabandpayConfig {
    /// 缺失的必填配置键（UID / Secret 两项齐备才可调用网关）。
    #[must_use]
    pub fn missing(&self) -> Vec<&'static str> {
        let mut missing = Vec::new();
        if self.cashier_uid.trim().is_empty() {
            missing.push("yabandpayUid");
        }
        if self.secret_key.trim().is_empty() {
            missing.push("yabandpaySecretKey");
        }
        missing
    }

    #[must_use]
    pub fn is_configured(&self) -> bool {
        self.missing().is_empty()
    }

    /// 支付币种（未配置时回退 EUR——官方示例主币种；后台下拉沿用
    /// 原版 11 币种，实际以商户签约开通为准）。
    #[must_use]
    pub fn currency(&self) -> &str {
        let c = self.currency.trim();
        if c.is_empty() {
            "EUR"
        } else {
            c
        }
    }
}

/// 从 `config` 表加载 YabandPay 配置（既有三键）。
pub async fn load_yabandpay_config(repos: &Repositories) -> Result<YabandpayConfig> {
    let map: HashMap<String, String> = repos
        .system
        .config_basic
        .find_by_codes(&CONFIG_KEYS)
        .await?
        .into_iter()
        .collect();
    let get = |key: &str| map.get(key).cloned().unwrap_or_default();
    Ok(YabandpayConfig {
        cashier_uid: get("yabandpayUid"),
        secret_key: get("yabandpaySecretKey"),
        currency: get("yabanpayCurrency"),
    })
}

// —————————————————————————————— 签名 ——————————————————————————————

/// 签名值字符串化：字符串原样、数值/布尔按其 JSON 字面形态、
/// 嵌套对象/数组按 JSON 字符串整体参与（官方 cardinfo 口径）。
fn value_to_sign_string(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// 把一组键值对按参数名 ASCII 升序拼成 stringA（`k=v&k=v`，值不编码）。
#[must_use]
pub fn build_string_a(mut pairs: Vec<(String, String)>) -> String {
    pairs.sort_by(|a, b| a.0.cmp(&b.0));
    pairs
        .iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("&")
}

/// HMAC-SHA256(secret, stringA) 小写 hex。
///
/// # Errors
/// 密钥为空等 HMAC 初始化失败时返回内部错误（Hmac 接受任意长度
/// 密钥，实际不会失败，保留签名以便调用方统一处理）。
pub fn sign_string_a(secret: &str, string_a: &str) -> Result<String> {
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes())
        .map_err(|e| Error::Internal(format!("HMAC 初始化失败: {e}")))?;
    mac.update(string_a.as_bytes());
    Ok(hex::encode(mac.finalize().into_bytes()))
}

/// 请求方向待签键值对：信封字段（user/method/time）与 data 字段打平。
fn request_pairs(user: &str, method: &str, time: i64, data: &Value) -> Vec<(String, String)> {
    let mut pairs = vec![
        ("user".to_string(), user.to_string()),
        ("method".to_string(), method.to_string()),
        ("time".to_string(), time.to_string()),
    ];
    if let Some(obj) = data.as_object() {
        for (k, v) in obj {
            pairs.push((k.clone(), value_to_sign_string(v)));
        }
    }
    pairs
}

/// 请求签名（信封 sign 字段）。
///
/// # Errors
/// HMAC 初始化失败。
pub fn sign_request(secret: &str, user: &str, method: &str, time: i64, data: &Value) -> Result<String> {
    sign_string_a(secret, &build_string_a(request_pairs(user, method, time, data)))
}

/// 通知/响应方向验签：对 data 全部字段同法拼串（sign 与 data 两
/// 字段本身不入串——调用方传入的即 data 对象），HMAC 比对用
/// `Mac::verify_slice`（常数时间）。
#[must_use]
pub fn verify_data_sign(secret: &str, sign: &str, data: &Value) -> bool {
    let Some(obj) = data.as_object() else {
        return false;
    };
    let pairs: Vec<(String, String)> = obj
        .iter()
        .map(|(k, v)| (k.clone(), value_to_sign_string(v)))
        .collect();
    let string_a = build_string_a(pairs);
    let Ok(sig_bytes) = hex::decode(sign.trim()) else {
        return false;
    };
    let Ok(mut mac) = HmacSha256::new_from_slice(secret.as_bytes()) else {
        return false;
    };
    mac.update(string_a.as_bytes());
    mac.verify_slice(&sig_bytes).is_ok()
}

// —————————————————————————————— 网关调用 ——————————————————————————————

/// 金额主单位字符串（两位小数，与汇付金额格式修复同口径）。
fn format_amount(amount: Decimal) -> String {
    format!("{amount:.2}")
}

/// 信封 POST：组 `{user, sign, method, time, data}` → 发送 →
/// 校验 `status == true` → 返回响应 data 对象。
async fn post_method(cfg: &YabandpayConfig, method: &str, data: Value) -> Result<Value> {
    let time = nextrade_common::utils::now_seconds() as i64;
    let sign = sign_request(&cfg.secret_key, &cfg.cashier_uid, method, time, &data)?;
    let body = serde_json::json!({
        "user": cfg.cashier_uid,
        "sign": sign,
        "method": method,
        "time": time,
        "data": data,
    });
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| Error::Internal(e.to_string()))?;
    let resp = client
        .post(GATEWAY_URL)
        .header("Content-Type", "application/json")
        .body(body.to_string())
        .send()
        .await
        .map_err(|e| Error::biz(1001, format!("YabandPay 网关请求异常: {e}")))?;
    let text = resp.text().await.unwrap_or_default();
    if text.trim().is_empty() {
        return Err(Error::biz(1001, "YabandPay 网关无响应"));
    }
    let v: Value = serde_json::from_str(&text)
        .map_err(|e| Error::Internal(format!("YabandPay 响应解析失败: {e}")))?;
    if v.get("status").and_then(Value::as_bool) != Some(true) {
        let code = v.get("code").and_then(|c| c.as_str().map(str::to_string).or_else(|| c.as_i64().map(|n| n.to_string()))).unwrap_or_default();
        let message = v.get("message").and_then(Value::as_str).unwrap_or("未知错误");
        return Err(Error::biz(
            1001,
            format!("YabandPay 网关拒绝（code {code}）：{message}"),
        ));
    }
    Ok(v.get("data").cloned().unwrap_or(Value::Null))
}

/// 下单成功结果（`data.trade_id` + 托管支付页 `data.url`）。
#[derive(Debug, Clone)]
pub struct CreatedPayment {
    /// YabandPay 订单号（UUID 形态），落 paylog.transaction_id。
    pub trade_id: String,
    /// 托管支付页 URL（前端画码/跳转）。
    pub url: String,
}

/// 下单（`v3.CreatePayments` 统一收单）。
///
/// # Errors
/// 网关拒绝、网络异常或响应缺 trade_id/url。
pub async fn create_payment(
    cfg: &YabandpayConfig,
    pay_code: &str,
    pay_sn: &str,
    amount: Decimal,
    description: &str,
    notify_url: &str,
    redirect_url: &str,
) -> Result<CreatedPayment> {
    let data = serde_json::json!({
        "pay_method": "online",
        "sub_pay_method": sub_pay_method(pay_code),
        "order_id": pay_sn,
        "amount": format_amount(amount),
        "currency": cfg.currency(),
        "description": description,
        "timeout": 0,
        "redirect_url": redirect_url,
        "notify_url": notify_url,
    });
    let resp = post_method(cfg, "v3.CreatePayments", data).await?;
    let trade_id = resp
        .get("trade_id")
        .and_then(Value::as_str)
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| Error::biz(1001, "YabandPay 下单响应缺少 trade_id"))?
        .to_string();
    let url = resp
        .get("url")
        .and_then(Value::as_str)
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| Error::biz(1001, "YabandPay 下单响应缺少支付页 url"))?
        .to_string();
    Ok(CreatedPayment { trade_id, url })
}

/// 查单结果（`v3.QueryOrder` 的 transaction_info）。
#[derive(Debug, Clone)]
pub struct OrderQuery {
    /// 订单状态原文（如 `paid`）。
    pub state: String,
    /// YabandPay 订单号。
    pub trade_id: String,
}

/// 查单（`v3.QueryOrder`，仅 trade_id）。网关业务失败（如查无此单）
/// 返回 Ok(None)，与拉卡拉查单同口径。
///
/// # Errors
/// 网络异常或响应解析失败。
pub async fn query_order(cfg: &YabandpayConfig, trade_id: &str) -> Result<Option<OrderQuery>> {
    let data = serde_json::json!({ "trade_id": trade_id });
    let resp = match post_method(cfg, "v3.QueryOrder", data).await {
        Ok(resp) => resp,
        Err(e) => {
            tracing::warn!("YabandPay 查单未命中: trade_id={trade_id}, err={e}");
            return Ok(None);
        }
    };
    let info = resp.get("transaction_info").cloned().unwrap_or(resp);
    let state = info
        .get("state")
        .and_then(Value::as_str)
        .unwrap_or("UNKNOWN")
        .to_string();
    Ok(Some(OrderQuery {
        state,
        trade_id: trade_id.to_string(),
    }))
}

/// 发起退款（`v3.CreateRefund`）：同步仅表示提交成功，返回初始
/// state（如 `refund processing` / `to-be-approval`），终态靠
/// 退款通知或退款查单收敛。
///
/// # Errors
/// 网关拒绝或网络异常（调用方按 PR7-4 口径视为结果未知、保持
/// 处理中待查，不得据此判失败终局）。
pub async fn create_refund(
    cfg: &YabandpayConfig,
    trade_id: &str,
    refund_sn: &str,
    amount: Decimal,
    description: &str,
    notify_url: Option<&str>,
) -> Result<String> {
    let mut data = serde_json::json!({
        "trade_id": trade_id,
        "m_refund_id": refund_sn,
        "refund_amount": format_amount(amount),
        "refund_currency": cfg.currency(),
        "refund_description": description,
    });
    if let Some(url) = notify_url.filter(|v| !v.trim().is_empty()) {
        data["notify_url"] = Value::String(url.to_string());
    }
    let resp = post_method(cfg, "v3.CreateRefund", data).await?;
    Ok(resp
        .get("state")
        .and_then(Value::as_str)
        .unwrap_or("refund processing")
        .to_string())
}

/// 退款查单（`v3.QueryRefundOrder`，以 m_refund_id 定位）：返回
/// 退款 state 原文；网关业务失败返回 Ok(None)。
///
/// # Errors
/// 网络异常或响应解析失败。
pub async fn query_refund(cfg: &YabandpayConfig, refund_sn: &str) -> Result<Option<String>> {
    let data = serde_json::json!({ "m_refund_id": refund_sn });
    let resp = match post_method(cfg, "v3.QueryRefundOrder", data).await {
        Ok(resp) => resp,
        Err(e) => {
            tracing::warn!("YabandPay 退款查单未命中: refund_sn={refund_sn}, err={e}");
            return Ok(None);
        }
    };
    Ok(resp
        .get("state")
        .and_then(Value::as_str)
        .map(str::to_string))
}

// —————————————————————————————— 通知 ——————————————————————————————

fn field_str(data: &Value, name: &str) -> Option<String> {
    match data.get(name) {
        Some(Value::String(s)) if !s.trim().is_empty() => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

/// 退款 state 分类（官方取值表，大小写不敏感）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RefundStateClass {
    /// `refunded`(23)：退款成功。
    Success,
    /// `refund failed`(24) / `refund error`(25) / `refund cancelled`(26)。
    Failed,
    /// `to-be-approval`(20) / `refund pending`(21) / `refund processing`(22)
    /// 及其它未识别态：只记录、不落终态。
    Pending,
}

/// 退款 state → 分类（纯函数，单测钉死）。
#[must_use]
pub fn classify_refund_state(state: &str) -> RefundStateClass {
    match state.trim().to_ascii_lowercase().as_str() {
        "refunded" => RefundStateClass::Success,
        "refund failed" | "refund error" | "refund cancelled" => RefundStateClass::Failed,
        _ => RefundStateClass::Pending,
    }
}

/// 已解析的 YabandPay 通知（`{sign, data}`，须先验签再裁决）。
#[derive(Debug, Clone)]
pub struct NotifyData {
    data: Value,
}

impl NotifyData {
    /// 字段读取（字符串或数字，空串视为缺失）。
    #[must_use]
    pub fn field(&self, name: &str) -> Option<String> {
        field_str(&self.data, name)
    }

    /// 通知类型：`payment` / `refund`（data.type）。
    #[must_use]
    pub fn kind(&self) -> Option<String> {
        self.field("type")
    }

    /// 是否退款通知。
    #[must_use]
    pub fn is_refund(&self) -> bool {
        self.kind().is_some_and(|t| t.eq_ignore_ascii_case("refund"))
    }

    /// 支付是否成功：state == `paid`（大小写不敏感，规范 §10.3 口径）。
    #[must_use]
    pub fn payment_paid(&self) -> bool {
        self.field("state")
            .is_some_and(|s| s.eq_ignore_ascii_case("paid"))
    }

    /// 退款 state 分类。
    #[must_use]
    pub fn refund_class(&self) -> RefundStateClass {
        self.field("state")
            .map(|s| classify_refund_state(&s))
            .unwrap_or(RefundStateClass::Pending)
    }

    /// 商户支付单号（data.order_id = 我方 pay_sn）。
    #[must_use]
    pub fn pay_sn(&self) -> Option<String> {
        self.field("order_id")
    }

    /// YabandPay 订单号（data.trade_id）。
    #[must_use]
    pub fn trade_id(&self) -> Option<String> {
        self.field("trade_id")
    }

    /// 商户退款号（data.m_refund_id = 我方 refund_sn）。
    #[must_use]
    pub fn refund_sn(&self) -> Option<String> {
        self.field("m_refund_id")
    }

    /// 支付币种金额（data.amount，主单位）。
    #[must_use]
    pub fn amount(&self) -> Option<Decimal> {
        self.field("amount")
            .and_then(|v| Decimal::from_str(&v).ok())
    }

    /// 退款金额（data.refund_amount，主单位）。
    #[must_use]
    pub fn refund_amount(&self) -> Option<Decimal> {
        self.field("refund_amount")
            .and_then(|v| Decimal::from_str(&v).ok())
    }
}

/// 解析通知 body 并验签：返回已验签的通知数据；报文非法、缺
/// sign/data 或验签失败返回 Err（调用方据此回非 `ok` 应答）。
///
/// # Errors
/// 报文非法或验签失败。
pub fn parse_and_verify(cfg: &YabandpayConfig, body: &str) -> Result<NotifyData> {
    let root: Value = serde_json::from_str(body)
        .map_err(|e| Error::Validation(format!("YabandPay 通知报文非法: {e}")))?;
    let sign = root
        .get("sign")
        .and_then(Value::as_str)
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| Error::Validation("YabandPay 通知缺少 sign".into()))?;
    let data = root
        .get("data")
        .filter(|v| v.is_object())
        .cloned()
        .ok_or_else(|| Error::Validation("YabandPay 通知缺少 data 对象".into()))?;
    if !verify_data_sign(&cfg.secret_key, sign, &data) {
        return Err(Error::Validation("YabandPay 通知验签失败".into()));
    }
    Ok(NotifyData { data })
}

/// 支付通知裁决（纯函数，单测钉死）：验签之后、落库之前。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PaymentNotifyDecision {
    /// state=paid 且金额与 paylog 一致 → 置已付 + 结算。
    Settle,
    /// 非 paid 中间态（verify/pending/processing 等）→ 只记录，
    /// 回 `ok` 止重试，后续状态变化会再推。
    RecordOnly,
    /// 无本地支付单 / paid 但金额缺失或不符 → 拒绝（回非 ok）。
    Reject,
}

/// 支付通知裁决：`paylog_amount` 为本地 paylog 应付额（None 表示
/// 本地无此单）。
#[must_use]
pub fn decide_payment_notify(
    notify: &NotifyData,
    paylog_amount: Option<Decimal>,
) -> PaymentNotifyDecision {
    if !notify.payment_paid() {
        return PaymentNotifyDecision::RecordOnly;
    }
    let Some(expected) = paylog_amount else {
        return PaymentNotifyDecision::Reject;
    };
    match notify.amount() {
        Some(amount) if amount == expected => PaymentNotifyDecision::Settle,
        _ => PaymentNotifyDecision::Reject,
    }
}

/// 退款通知落库：按 refund_sn 定位 `paylog_refund` 置终态（幂等）。
///
/// 结算走服务层统一落点 `PaylogService::update_refund_status`
/// （与拉卡拉/通用退款回调臂同一口径）：仓储 CAS 只允许处理中
/// 流转到终态、成功时恰好一次累加 `paylog.refund_amount`。
/// 本地无此退款单时返回 Ok(false)（调用方据此回非 ok 让渠道重试）。
pub async fn apply_refund_state(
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

/// 通知总入口（支付与退款同口分流，data.type 区分）：返回 true
/// 表示已受理（路由回 HTTP 200 + `ok`），false 表示拒绝（回
/// 非 ok 让渠道按 10s/30s/60s… 重试）。配置未齐、验签失败、
/// 金额不符、本地无此单均拒绝；非 paid / 退款中间态只记录、
/// 视为已受理。
pub async fn apply_notify(repos: Arc<Repositories>, body: &str) -> Result<bool> {
    let cfg = load_yabandpay_config(&repos).await?;
    if !cfg.is_configured() {
        tracing::warn!(
            "YabandPay 回调被拒绝：配置未齐（缺少 {}）",
            cfg.missing().join("/")
        );
        return Ok(false);
    }
    let notify = match parse_and_verify(&cfg, body) {
        Ok(notify) => notify,
        Err(e) => {
            tracing::warn!("YabandPay 回调验签/解析失败: {e}");
            return Ok(false);
        }
    };
    if notify.is_refund() {
        let Some(refund_sn) = notify.refund_sn() else {
            tracing::warn!("YabandPay 退款通知缺少 m_refund_id");
            return Ok(false);
        };
        return match notify.refund_class() {
            RefundStateClass::Success => {
                apply_refund_state(repos, &refund_sn, true).await
            }
            RefundStateClass::Failed => {
                apply_refund_state(repos, &refund_sn, false).await
            }
            RefundStateClass::Pending => {
                tracing::info!(
                    "YabandPay 退款通知中间态只记录: refund_sn={refund_sn}, state={:?}",
                    notify.field("state")
                );
                Ok(true)
            }
        };
    }
    let Some(pay_sn) = notify.pay_sn() else {
        tracing::warn!("YabandPay 支付通知缺少 order_id");
        return Ok(false);
    };
    let paylog = repos
        .payment
        .paylog
        .find_latest_by_pay_sn(&pay_sn)
        .await?;
    let paylog_amount = paylog.as_ref().map(|p| p.pay_amount);
    match decide_payment_notify(&notify, paylog_amount) {
        PaymentNotifyDecision::RecordOnly => {
            tracing::info!(
                "YabandPay 支付通知非 paid 态只记录: pay_sn={pay_sn}, state={:?}",
                notify.field("state")
            );
            Ok(true)
        }
        PaymentNotifyDecision::Reject => {
            tracing::warn!(
                "YabandPay 支付通知被拒绝（无本地单或金额不符）: pay_sn={pay_sn}, \
                 notify_amount={:?}, paylog_amount={paylog_amount:?}",
                notify.field("amount")
            );
            Ok(false)
        }
        PaymentNotifyDecision::Settle => {
            let trade_id = notify.trade_id().unwrap_or_default();
            let paylog_svc = crate::payment::paylog::PaylogService::new(repos);
            paylog_svc
                .mark_paid_by_pay_sn(&pay_sn, &trade_id, body)
                .await?;
            if let Err(e) = paylog_svc.settle_claimed(&pay_sn, &trade_id).await {
                tracing::warn!("YabandPay 回调推进订单失败: pay_sn={pay_sn}, err={e}");
            }
            Ok(true)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dec(s: &str) -> Decimal {
        Decimal::from_str(s).expect("decimal")
    }

    // —— 规范 §9 测试向量（本地按官方算法生成，逐字钉死） ——

    /// V1 请求签名：参数集与 stringA 逐字取自官方签名页算例。
    #[test]
    fn v1_request_sign_matches_spec_vector() {
        let data = serde_json::json!({
            "amount": "0.1",
            "currency": "EUR",
            "demo": "test",
            "description": "YabandPay test",
            "notify_url": "https://www.yabandpay.com/notify",
            "order_id": "20180902014018888",
            "pay_method": "online",
            "redirect_url": "https://www.yabandpay.com",
            "sub_pay_method": "WeChat Pay",
            "timeout": 0,
        });
        let pairs = request_pairs("YOUR_CASHIER_UID", "v3.CreatePayments", 1_555_498_137, &data);
        let string_a = build_string_a(pairs);
        assert_eq!(
            string_a,
            "amount=0.1&currency=EUR&demo=test&description=YabandPay test&method=v3.CreatePayments&notify_url=https://www.yabandpay.com/notify&order_id=20180902014018888&pay_method=online&redirect_url=https://www.yabandpay.com&sub_pay_method=WeChat Pay&time=1555498137&timeout=0&user=YOUR_CASHIER_UID"
        );
        let sign = sign_request(
            "YOUR_SECRET_KEY",
            "YOUR_CASHIER_UID",
            "v3.CreatePayments",
            1_555_498_137,
            &data,
        )
        .expect("签名不应失败");
        assert_eq!(
            sign,
            "a3437b0c0a4a4661413d7c2a6cd4403dcd3738fecbb97d76ac09002e28c8e6a6"
        );
    }

    const V2_SECRET: &str = "test-yaband-secret-0001";
    const V2_SIGN: &str = "7ae6ddaa9b2b4a16fde69f1ad9dd28306400b12783196e885b99586ef0107a82";

    fn v2_data() -> Value {
        serde_json::json!({
            "amount": "12.34",
            "createDate": 1_558_510_731_i64,
            "currency": "EUR",
            "exchange_rate": 1,
            "order_id": "P202612100001",
            "paid_time": 1_603_355_159_i64,
            "pay_method": "online",
            "settlement_amount": "12.34",
            "settlement_currency": "EUR",
            "state": "paid",
            "sub_pay_method": "WeChat Pay",
            "trade_id": "8a8aa7c7-66d7-e2cc-e2a6-fff7c77aaefd",
            "type": "payment",
            "user": "016683",
        })
    }

    /// V2 通知验签：data 字段集与期望 sign 逐字取自规范 §9。
    #[test]
    fn v2_notify_verify_matches_spec_vector() {
        let data = v2_data();
        let pairs: Vec<(String, String)> = data
            .as_object()
            .expect("object")
            .iter()
            .map(|(k, v)| (k.clone(), value_to_sign_string(v)))
            .collect();
        assert_eq!(
            build_string_a(pairs),
            "amount=12.34&createDate=1558510731&currency=EUR&exchange_rate=1&order_id=P202612100001&paid_time=1603355159&pay_method=online&settlement_amount=12.34&settlement_currency=EUR&state=paid&sub_pay_method=WeChat Pay&trade_id=8a8aa7c7-66d7-e2cc-e2a6-fff7c77aaefd&type=payment&user=016683"
        );
        assert!(verify_data_sign(V2_SECRET, V2_SIGN, &data), "V2 向量验签必须通过");
    }

    /// 反向量：篡改金额后验签必须失败。
    #[test]
    fn v2_tampered_amount_rejected() {
        let mut data = v2_data();
        data["amount"] = Value::String("99.99".to_string());
        assert!(!verify_data_sign(V2_SECRET, V2_SIGN, &data));
    }

    /// 反向量：去掉任一字段后验签必须失败。
    #[test]
    fn v2_missing_field_rejected() {
        let mut data = v2_data();
        data.as_object_mut().expect("object").remove("state");
        assert!(!verify_data_sign(V2_SECRET, V2_SIGN, &data));
        let mut data = v2_data();
        data.as_object_mut().expect("object").remove("trade_id");
        assert!(!verify_data_sign(V2_SECRET, V2_SIGN, &data));
    }

    /// 反向量：错误签名 / 非法 hex / data 非对象一律拒绝。
    #[test]
    fn verify_rejects_bad_sign_forms() {
        let data = v2_data();
        assert!(!verify_data_sign(V2_SECRET, "deadbeef", &data));
        assert!(!verify_data_sign(V2_SECRET, "not-hex", &data));
        assert!(!verify_data_sign("wrong-secret", V2_SIGN, &data));
        assert!(!verify_data_sign(V2_SECRET, V2_SIGN, &Value::Null));
    }

    /// 嵌套对象按 JSON 字符串整体参与签名（官方 cardinfo 口径），
    /// 不展开排序。
    #[test]
    fn nested_object_signed_as_json_string() {
        let data = serde_json::json!({ "cardinfo": { "brand": "visa" }, "state": "paid" });
        let pairs: Vec<(String, String)> = data
            .as_object()
            .expect("object")
            .iter()
            .map(|(k, v)| (k.clone(), value_to_sign_string(v)))
            .collect();
        assert_eq!(
            build_string_a(pairs),
            "cardinfo={\"brand\":\"visa\"}&state=paid"
        );
    }

    // —— 裁决层 ——

    fn notify_of(data: Value) -> NotifyData {
        NotifyData { data }
    }

    /// 非 paid 态不入账：verify / pending / processing / authorized
    /// 一律只记录；paid 大小写不敏感。
    #[test]
    fn non_paid_states_never_settle() {
        for state in ["verify", "pending", "processing", "authorized", "failed", "expired"] {
            let n = notify_of(serde_json::json!({
                "type": "payment", "state": state,
                "order_id": "P1", "amount": "12.34",
            }));
            assert_eq!(
                decide_payment_notify(&n, Some(dec("12.34"))),
                PaymentNotifyDecision::RecordOnly,
                "state={state} 不得入账"
            );
        }
        for state in ["paid", "Paid", "PAID"] {
            let n = notify_of(serde_json::json!({
                "type": "payment", "state": state,
                "order_id": "P1", "amount": "12.34",
            }));
            assert_eq!(
                decide_payment_notify(&n, Some(dec("12.34"))),
                PaymentNotifyDecision::Settle,
                "state={state} 应入账（大小写不敏感）"
            );
        }
    }

    /// 金额不符拒绝入账；本地无此单拒绝；paid 但金额缺失拒绝。
    #[test]
    fn paid_with_mismatched_amount_rejected() {
        let n = notify_of(serde_json::json!({
            "type": "payment", "state": "paid",
            "order_id": "P1", "amount": "99.99",
        }));
        assert_eq!(
            decide_payment_notify(&n, Some(dec("12.34"))),
            PaymentNotifyDecision::Reject
        );
        assert_eq!(
            decide_payment_notify(&n, None),
            PaymentNotifyDecision::Reject
        );
        let no_amount = notify_of(serde_json::json!({
            "type": "payment", "state": "paid", "order_id": "P1",
        }));
        assert_eq!(
            decide_payment_notify(&no_amount, Some(dec("12.34"))),
            PaymentNotifyDecision::Reject
        );
    }

    /// 退款 state 分类钉死（官方取值表）。
    #[test]
    fn refund_state_classification() {
        assert_eq!(classify_refund_state("refunded"), RefundStateClass::Success);
        assert_eq!(classify_refund_state("Refunded"), RefundStateClass::Success);
        for s in ["refund failed", "refund error", "refund cancelled"] {
            assert_eq!(classify_refund_state(s), RefundStateClass::Failed, "{s}");
        }
        for s in ["to-be-approval", "refund pending", "refund processing", "unknown"] {
            assert_eq!(classify_refund_state(s), RefundStateClass::Pending, "{s}");
        }
    }

    /// pay_code 家族与 sub_pay_method 映射钉死。
    #[test]
    fn pay_code_family_and_sub_method() {
        assert!(is_yabandpay_pay_code("yabandpay"));
        assert!(is_yabandpay_pay_code("yabanpayWechat"));
        assert!(is_yabandpay_pay_code("yabanpayAlipay"));
        assert!(!is_yabandpay_pay_code("yeepay"));
        assert!(!is_yabandpay_pay_code("yabanpay"));
        assert_eq!(sub_pay_method("yabanpayWechat"), "WeChat Pay");
        assert_eq!(sub_pay_method("yabanpayAlipay"), "Alipay");
        assert_eq!(sub_pay_method("yabandpay"), "YabandPay");
    }

    /// parse_and_verify：V2 向量整体报文验签通过、篡改 sign 拒绝。
    #[test]
    fn parse_and_verify_roundtrip() {
        let cfg = YabandpayConfig {
            cashier_uid: "016683".to_string(),
            secret_key: V2_SECRET.to_string(),
            currency: "EUR".to_string(),
        };
        let body = serde_json::json!({ "sign": V2_SIGN, "data": v2_data() }).to_string();
        let parsed = parse_and_verify(&cfg, &body).expect("V2 报文应验签通过");
        assert!(parsed.payment_paid());
        assert_eq!(parsed.pay_sn().as_deref(), Some("P202612100001"));
        assert_eq!(
            parsed.trade_id().as_deref(),
            Some("8a8aa7c7-66d7-e2cc-e2a6-fff7c77aaefd")
        );
        let tampered = serde_json::json!({
            "sign": "0000000000000000000000000000000000000000000000000000000000000000",
            "data": v2_data(),
        })
        .to_string();
        assert!(parse_and_verify(&cfg, &tampered).is_err());
    }
}
