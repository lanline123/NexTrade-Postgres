//! 汇付天下（斗拱）支付服务（payment::huifu，**原版有**）。
//!
//! 按原版 `com.tigshop.service.pay.impl.HuifuPayServiceImpl`（无厂商 SDK、
//! Hutool 手写）口径实现，从五渠道共享的「通用网关 + `payChannelNotifySecret`
//! 等值核对」自创通道中拆出，走汇付官方信封 + RSA 协议：
//!
//! - **下单**：POST `{huifuGateway}/v3/trade/payment/jspay`，信封
//!   `{sys_id, product_id, data, sign}`，`sign = Base64(SHA256withRSA(商户
//!   私钥, data 字符串原文))`；`req_seq_id = paySn + "-" + 8 位 UUID 后缀`，
//!   下单后回写 paylog.transaction_id；响应先验签再采信，`resp_code` 须以
//!   `00000000` 开头。
//! - **支付回调**：取 `resp_data`/`data` 与 `sign`，用汇付公钥对 data
//!   **原文**做 SHA256withRSA 验签（无字段排序拼接）；只核 `trans_stat="S"`
//!   与 paySn 还原（截掉 req_seq_id 最后一段后缀，失败按 transaction_id
//!   反查），**不核金额、不核商户号**（照原版，未加严）；应答纯文本
//!   `SUCCESS`/`FAIL`。
//! - **退款**：POST `/v2/trade/payment/scanpay/refund`，`trans_stat=S` 同步
//!   成功、`P` 处理中；退款回调同验签口径，`req_seq_id` 即 refund_sn。
//!   原交易定位按 v6 口径：下单把真实 `req_date`/收款商户号存
//!   `paylog.notify_data` 元信息（`hfReqDate`/`hfHuifuId`），支付回调
//!   并入汇付全局流水号 `hfSeqId`；退款/查单优先 `org_hf_seq_id`、
//!   兜底按 transactionId 形态选 `org_req_seq_id`/`org_hf_seq_id`，
//!   且必带 `org_req_date`（优先真实 req_date，旧单以 add_time 推导）。
//!   同 paySn 多行（拆包裹子单沿用父单 paySn）取已支付最早一条原记录。
//! - **查单**：POST `/v2/trade/payment/scanpay/query`，供 checkStatus 兜底
//!   轮询（与新聚合通道同模式），定位口径与退款一致。
//!
//! 配置键与原版 `HuifuSettingsVO` 同名（`huifu_config.rs` 已定义）：
//! useHuifu/huifuSysId/huifuProductId/huifuMerchantId/huifuRsaPrivateKey/
//! huifuPublicKey/huifuGateway。密钥支持 PEM 与裸 Base64（PKCS#8/PKCS#1
//! 均可，原版 normalizeKey 同口径）。
//!
//! - **延时分账（v5.8.67 优化1，【原版有·v6修复移植】）**：默认关
//!   （`huifuDelayAcctEnabled` 缺失/非 `1`）时下单逐字现行口径
//!   （平台商户收款、`delay_acct_flag="N"`）。开启后还须同时满足
//!   v6 `ProfitSharingPaymentSnapshotResolver` 触发条件才带
//!   `delay_acct_flag="Y"` 并改由店铺子商户收款：分账总开关开、
//!   `splitPaymentMethod=2`（线上分账）、
//!   `profitSharingOnlineChannel=huifu`、单一店铺订单、非供应商
//!   商品、未拆单、店铺有有效汇付子商户。任一不满足回落 `N` 并
//!   `warn` 告警（不静默）。与 v6 的一处口径差：v6 后台无入口、
//!   `huifuDelayAcctEnabled` 不参与判定；本站后台有该开关，故以它
//!   为总开关（默认关，防误开冻结资金）。分账确认见
//!   `delay_confirm` 骨架：确认接口路径未在 v6 源码中出现（渠道
//!   client 实现不在包内），路径走配置键、未配置明确报错，
//!   不伪造已接通；子商户进件不在本线范围。

use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;

use base64::Engine;
use chrono::TimeZone;
use rsa::pkcs1::{DecodeRsaPrivateKey, DecodeRsaPublicKey};
use rsa::pkcs8::{DecodePrivateKey, DecodePublicKey};
use rsa::{Pkcs1v15Sign, RsaPrivateKey, RsaPublicKey};
use rust_decimal::Decimal;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use nextrade_core::entities::Paylog;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::payment::pay::PayOrderRow;
use nextrade_infrastructure::db::repo::payment::paylog::PAYLOG_STATUS_PAID;
use nextrade_infrastructure::db::Repositories;

const PATH_JSPAY: &str = "/v3/trade/payment/jspay";
const PATH_REFUND: &str = "/v2/trade/payment/scanpay/refund";
const PATH_QUERY: &str = "/v2/trade/payment/scanpay/query";

const HUIFU_CONFIG_KEYS: [&str; 14] = [
    "useHuifu",
    "huifuSysId",
    "huifuProductId",
    "huifuMerchantId",
    "huifuRsaPrivateKey",
    "huifuPublicKey",
    "huifuGateway",
    // 延时分账（v6 优化1）：开关/上限/确认接口路径 + 全局分账门
    "huifuDelayAcctEnabled",
    "huifuProfitSharingEnabled",
    "huifuProfitSharingMaxRatio",
    "huifuDelayConfirmPath",
    "profitSharingEnabled",
    "splitPaymentMethod",
    "profitSharingOnlineChannel",
];

/// 汇付渠道配置（`config` 表，键名与原版同名）。
#[derive(Debug, Clone, Default)]
pub struct HuifuConfig {
    /// `huifuSysId`
    pub sys_id: String,
    /// `huifuProductId`
    pub product_id: String,
    /// `huifuMerchantId`（请求字段 `huifu_id`）
    pub merchant_id: String,
    /// `huifuRsaPrivateKey`（商户私钥，PEM 或裸 Base64）
    pub private_key: String,
    /// `huifuPublicKey`（汇付公钥，PEM 或裸 Base64）
    pub public_key: String,
    /// `huifuGateway`
    pub gateway: String,
    /// `huifuDelayAcctEnabled`（延时分账总开关，默认关；`1` 才开启）
    pub delay_acct_enabled: String,
    /// `huifuProfitSharingEnabled`（汇付渠道分账子开关，FIX3-B 接线：
    /// 显式 `0` 时延时分账不触发/确认拒绝；缺行保持批3-A 现行行为。
    /// 种子值 `0`，启用延时分账须与 `huifuDelayAcctEnabled` 同开。）
    pub channel_profit_sharing_enabled: String,
    /// `huifuProfitSharingMaxRatio`（平台服务费占确认金额上限 %，默认 20.00）
    pub profit_sharing_max_ratio: String,
    /// `huifuDelayConfirmPath`（延时分账确认接口路径，联调后配置；
    /// 空 = 确认调用未接通、明确报错，不猜路径）
    pub delay_confirm_path: String,
    /// `profitSharingEnabled`（全局分账总开关）
    pub profit_sharing_enabled: String,
    /// `splitPaymentMethod`（`2` = 线上分账）
    pub split_payment_method: String,
    /// `profitSharingOnlineChannel`（线上分账渠道，`huifu` 才走延时）
    pub profit_sharing_online_channel: String,
}

impl HuifuConfig {
    /// 延时分账总开关是否开启（缺失/非 `1` 一律关，现行口径不变）。
    #[must_use]
    pub fn delay_enabled(&self) -> bool {
        self.delay_acct_enabled.trim() == "1"
    }

    /// 延时确认通道是否已接通（FIX2-C 硬守卫）：确认接口路径已配置
    /// 才算有放出冻结资金的通道。路径为空时即使开关被打开（存量误开/
    /// 手写 config），支付侧也不带 delay 标记，绝不静默冻结。
    #[must_use]
    pub fn delay_confirm_ready(&self) -> bool {
        !self.delay_confirm_path.trim().is_empty()
    }

    /// 平台服务费上限比例（%→小数）；配置缺失/非法回退 v6 默认 20%。
    #[must_use]
    pub fn max_split_ratio(&self) -> Decimal {
        self.profit_sharing_max_ratio
            .trim()
            .parse::<Decimal>()
            .ok()
            .filter(|v| *v > Decimal::ZERO && *v <= Decimal::from(100))
            .map(|v| v / Decimal::from(100))
            .unwrap_or_else(|| Decimal::new(20, 2))
    }
}

impl HuifuConfig {
    /// 网关 base（去尾斜杠，原版 `gateway()` 同口径）。
    #[must_use]
    pub fn gateway_base(&self) -> String {
        self.gateway.trim().trim_end_matches('/').to_string()
    }

    /// 原版 `requireConfigured`：商户号/私钥/网关任一为空即未配置完整。
    ///
    /// # Errors
    /// 配置不完整时返回业务错误 1001。
    pub fn require_configured(&self) -> Result<()> {
        if self.merchant_id.trim().is_empty()
            || self.private_key.trim().is_empty()
            || self.gateway.trim().is_empty()
        {
            return Err(Error::biz(
                1001,
                "汇付支付未配置完整（商户号/私钥/网关）",
            ));
        }
        Ok(())
    }
}

/// 从 `config` 表读取汇付配置。
///
/// # Errors
/// 数据库读取失败。
pub async fn load_huifu_config(repos: &Repositories) -> Result<HuifuConfig> {
    let map: HashMap<String, String> = repos
        .system
        .config_basic
        .find_by_codes(&HUIFU_CONFIG_KEYS)
        .await?
        .into_iter()
        .collect();
    let get = |key: &str| map.get(key).cloned().unwrap_or_default();
    Ok(HuifuConfig {
        sys_id: get("huifuSysId"),
        product_id: get("huifuProductId"),
        merchant_id: get("huifuMerchantId"),
        private_key: get("huifuRsaPrivateKey"),
        public_key: get("huifuPublicKey"),
        gateway: get("huifuGateway"),
        delay_acct_enabled: get("huifuDelayAcctEnabled"),
        channel_profit_sharing_enabled: get("huifuProfitSharingEnabled"),
        profit_sharing_max_ratio: get("huifuProfitSharingMaxRatio"),
        delay_confirm_path: get("huifuDelayConfirmPath"),
        profit_sharing_enabled: get("profitSharingEnabled"),
        split_payment_method: get("splitPaymentMethod"),
        profit_sharing_online_channel: get("profitSharingOnlineChannel"),
    })
}

/// 是否汇付系 pay_code（原版 registry 注册 huifu/huifuWechat/huifuAlipay 三名）。
#[must_use]
pub fn is_huifu_pay_code(pay_code: &str) -> bool {
    matches!(pay_code, "huifu" | "huifuWechat" | "huifuAlipay")
}

/// 钱包判定（原版 `walletByPayCode`：pay_code 含 alipay → 支付宝，否则微信）。
#[must_use]
pub fn huifu_wallet_of(pay_code: &str) -> &'static str {
    if pay_code.to_ascii_lowercase().contains("alipay") {
        "alipay"
    } else {
        "wechat"
    }
}

/// 交易类型（原版 `resolveTradeType`）。
#[must_use]
pub fn huifu_trade_type(wallet: &str, client_type: &str) -> &'static str {
    if wallet == "alipay" {
        return match client_type {
            "pc" => "A_NATIVE",
            _ => "A_JSAPI",
        };
    }
    match client_type {
        "miniProgram" => "T_MINIAPP",
        "wechat" => "T_JSAPI",
        "pc" => "T_NATIVE",
        "h5" => "T_H5",
        "app" => "T_APP",
        _ => "T_JSAPI",
    }
}

/// 由 req_seq_id 还原 paySn（原版 `extractPaySn`：截掉最后一段 `-xxxxxxxx`）。
#[must_use]
pub fn huifu_extract_pay_sn(req_seq_id: &str) -> Option<String> {
    let s = req_seq_id.trim();
    if s.is_empty() {
        return None;
    }
    match s.rfind('-') {
        Some(idx) if idx > 0 => Some(s[..idx].to_string()),
        _ => Some(s.to_string()),
    }
}

// —————————————————————— RSA 签名/验签（SHA256withRSA） ——————————————————————

/// 密钥材料 → DER（原版 `normalizeKey`：剥 PEM 头尾行与空白后 Base64 解码）。
fn key_der(raw: &str) -> Option<Vec<u8>> {
    let body: String = raw
        .lines()
        .map(str::trim)
        .filter(|line| !line.starts_with("-----"))
        .collect::<String>()
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    if body.is_empty() {
        return None;
    }
    base64::engine::general_purpose::STANDARD.decode(body).ok()
}

fn parse_private_key(raw: &str) -> Result<RsaPrivateKey> {
    let der = key_der(raw).ok_or_else(|| {
        Error::Validation("汇付商户私钥格式不正确（需 PKCS#8/PKCS#1 Base64）".into())
    })?;
    // 原版 PKCS#1 自动转 PKCS#8 后解析；此处两格式直接试解析，等价。
    RsaPrivateKey::from_pkcs8_der(&der)
        .or_else(|_| RsaPrivateKey::from_pkcs1_der(&der))
        .map_err(|e| Error::Validation(format!("汇付商户私钥解析失败: {e}")))
}

fn parse_public_key(raw: &str) -> Option<RsaPublicKey> {
    let der = key_der(raw)?;
    RsaPublicKey::from_public_key_der(&der)
        .ok()
        .or_else(|| RsaPublicKey::from_pkcs1_der(&der).ok())
}

/// 商户私钥加签（原版 `sign`）：`Base64(SHA256withRSA(data 原文 UTF-8))`。
///
/// # Errors
/// 私钥未配置或格式不正确。
pub fn huifu_sign(private_key_raw: &str, data: &str) -> Result<String> {
    if private_key_raw.trim().is_empty() {
        return Err(Error::biz(1001, "汇付商户私钥未配置"));
    }
    let key = parse_private_key(private_key_raw)?;
    let digest = Sha256::digest(data.as_bytes());
    let signature = key
        .sign(Pkcs1v15Sign::new::<Sha256>(), &digest)
        .map_err(|e| Error::Internal(format!("汇付加签失败: {e}")))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(signature))
}

/// 汇付公钥验签（原版 `verify`）：任一异常返回 false，不抛错。
#[must_use]
pub fn huifu_verify(public_key_raw: &str, data: &str, sign_b64: &str) -> bool {
    if public_key_raw.trim().is_empty() || data.is_empty() || sign_b64.trim().is_empty() {
        return false;
    }
    let Some(key) = parse_public_key(public_key_raw) else {
        return false;
    };
    let Ok(signature) = base64::engine::general_purpose::STANDARD.decode(sign_b64.trim()) else {
        return false;
    };
    let digest = Sha256::digest(data.as_bytes());
    key.verify(Pkcs1v15Sign::new::<Sha256>(), &digest, &signature)
        .is_ok()
}

// —————————————————————— 回调报文解析 ——————————————————————

/// JSON 值 String 化（对齐 Java `String.valueOf`）。
fn value_to_string(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("00");
                out.push(u8::from_str_radix(hex, 16).unwrap_or(b'?'));
                i += 3;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

/// 回调请求体 → 参数表（原版 PayController 的 JSON / form 两形态合一）：
/// 始终写入 `requestBody`（原文），JSON 对象字段或 form 字段逐个并入。
#[must_use]
pub fn huifu_notify_params(body: &str) -> BTreeMap<String, String> {
    let mut params = BTreeMap::new();
    params.insert("requestBody".to_string(), body.to_string());
    if let Ok(Value::Object(obj)) = serde_json::from_str::<Value>(body) {
        for (k, v) in obj {
            params.entry(k).or_insert_with(|| value_to_string(&v));
        }
        return params;
    }
    for pair in body.split('&').filter(|p| !p.is_empty()) {
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        params
            .entry(percent_decode(k))
            .or_insert_with(|| percent_decode(v));
    }
    params
}

/// 验签并取出业务 data（原版 `extractVerifiedData`）：取 `resp_data`/`data`
/// 与 `sign`（参数里没有 data 时回退解析 `requestBody` JSON），用公钥对
/// data 原文验签，通过后解析 data JSON；任一步失败返回 None。
#[must_use]
pub fn huifu_extract_verified_data(
    params: &BTreeMap<String, String>,
    public_key_raw: &str,
) -> Option<Value> {
    let first_non_blank = |keys: &[&str]| -> Option<String> {
        keys.iter()
            .filter_map(|k| params.get(*k))
            .map(|v| v.trim().to_string())
            .find(|v| !v.is_empty())
    };
    let mut data_str = first_non_blank(&["resp_data", "data"]);
    let mut sign_str = first_non_blank(&["sign"]);
    if data_str.is_none() {
        if let Some(body) = params.get("requestBody") {
            if let Ok(Value::Object(obj)) = serde_json::from_str::<Value>(body) {
                let get = |k: &str| {
                    obj.get(k)
                        .map(value_to_string)
                        .filter(|v| !v.trim().is_empty())
                };
                data_str = get("resp_data").or_else(|| get("data"));
                sign_str = get("sign");
            }
        }
    }
    let data_str = data_str?;
    let sign_str = sign_str?;
    if !huifu_verify(public_key_raw, &data_str, &sign_str) {
        return None;
    }
    serde_json::from_str::<Value>(&data_str).ok()
}

// —————————————————————— 信封与业务参数 ——————————————————————

/// 出站信封（原版 `post` 的 body 形态）。
#[must_use]
pub fn huifu_envelope(sys_id: &str, product_id: &str, data_str: &str, sign: &str) -> Value {
    json!({
        "sys_id": sys_id,
        "product_id": product_id,
        "data": data_str,
        "sign": sign,
    })
}

/// 金额两小数位字符串（原版 `setScale(2, HALF_UP).toPlainString()`）。
fn amount2(amount: Decimal) -> String {
    // round_dp 只舍入不补零：整数金额（如 100）须靠 {:.2} 补足尾零，
    // 与原版 setScale(2).toPlainString() 的 "100.00" 口径一致。
    format!("{:.2}", amount.round_dp(2))
}

/// 商品描述（原版 `safeGoodsDesc`：品牌名本地化为 NexTrade，上限 100 字符）。
fn goods_desc(order_sn: &str) -> String {
    let name = format!("NexTrade Order {order_sn}");
    name.chars().take(100).collect()
}

/// paylog.notify_data 中的汇付原交易定位元信息（v6 `huifuMeta`）：
/// 下单存 `hfReqDate`/`hfHuifuId`，支付回调并入 `hfSeqId`。
/// 历史旧单 notify_data 为回调原文/非 JSON 时各字段为空，走兜底定位。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct HuifuMeta {
    pub hf_seq_id: String,
    pub hf_req_date: String,
    pub hf_huifu_id: String,
}

/// 解析 notify_data 元信息（非 JSON / 缺字段一律空串，不报错）。
#[must_use]
pub fn huifu_meta(notify_data: &str) -> HuifuMeta {
    let Ok(v) = serde_json::from_str::<Value>(notify_data) else {
        return HuifuMeta::default();
    };
    let get = |k: &str| {
        v.get(k)
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string()
    };
    HuifuMeta {
        hf_seq_id: get("hfSeqId"),
        hf_req_date: get("hfReqDate"),
        hf_huifu_id: get("hfHuifuId"),
    }
}

/// 组装下单时写入 notify_data 的元信息 JSON（v6 下单暂存口径）。
#[must_use]
pub fn huifu_meta_json(req_date: &str, huifu_id: &str) -> String {
    json!({ "hfReqDate": req_date, "hfHuifuId": huifu_id }).to_string()
}

/// 支付回调并入元信息：保留下单存的 hfReqDate，以汇付回传的
/// hf_seq_id / huifu_id 覆盖（v6 payNotify 合并口径，幂等）。
#[must_use]
pub fn merge_huifu_meta(existing_notify_data: &str, hf_seq_id: &str, huifu_id: &str) -> String {
    let mut meta = huifu_meta(existing_notify_data);
    if !hf_seq_id.trim().is_empty() {
        meta.hf_seq_id = hf_seq_id.trim().to_string();
    }
    if !huifu_id.trim().is_empty() {
        meta.hf_huifu_id = huifu_id.trim().to_string();
    }
    let mut obj = serde_json::Map::new();
    if !meta.hf_req_date.is_empty() {
        obj.insert("hfReqDate".into(), json!(meta.hf_req_date));
    }
    if !meta.hf_seq_id.is_empty() {
        obj.insert("hfSeqId".into(), json!(meta.hf_seq_id));
    }
    if !meta.hf_huifu_id.is_empty() {
        obj.insert("hfHuifuId".into(), json!(meta.hf_huifu_id));
    }
    Value::Object(obj).to_string()
}

/// 我方请求流水号形态：`{paySn}-{8位小写hex}`（下单 req_seq_id），
/// 或兜底的 paySn 本身（v6 `OWN_REQ_SEQ` + paySn 等值）。
#[must_use]
pub fn is_own_req_seq(locator: &str, pay_sn: &str) -> bool {
    if locator == pay_sn {
        return true;
    }
    let Some((head, tail)) = locator.rsplit_once('-') else {
        return false;
    };
    !head.is_empty()
        && tail.len() == 8
        && tail
            .chars()
            .all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c))
}

/// 未记录汇付流水号时按 locator 形态定位原交易（v6 `setOriginalTrade`）：
/// 我方请求流水号上送 `org_req_seq_id`，其余视为汇付全局流水号
/// 上送 `org_hf_seq_id`。
pub fn apply_original_trade(data: &mut Value, locator: &str, pay_sn: &str) {
    if is_own_req_seq(locator, pay_sn) {
        data["org_req_seq_id"] = json!(locator);
    } else {
        data["org_hf_seq_id"] = json!(locator);
    }
}

/// org_req_date：优先下单存的真实 req_date，旧单以 paylog.add_time
/// 推导，再缺失退回今天（v6 `reqDateOfPaylog` 兜底链）。
#[must_use]
pub fn org_req_date(meta: &HuifuMeta, add_time: Option<i32>) -> String {
    if !meta.hf_req_date.is_empty() {
        return meta.hf_req_date.clone();
    }
    add_time
        .and_then(|ts| nextrade_core::time::platform_offset().timestamp_opt(i64::from(ts), 0).single())
        .map(|dt| dt.format("%Y%m%d").to_string())
        .unwrap_or_else(|| nextrade_core::time::platform_now().format("%Y%m%d").to_string())
}

/// 退款业务参数（v6 `payRefund` 定位口径）：`org_hf_seq_id` 优先，
/// 缺失按 transactionId 形态兜底（再缺失用 paySn），`org_req_date` 必带，
/// `huifu_id` 用原交易收款商户号（元信息优先，缺失用配置商户号）。
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn huifu_refund_data(
    req_date: &str,
    refund_sn: &str,
    cfg_merchant_id: &str,
    refund_amount: Decimal,
    notify_url: &str,
    pay_sn: &str,
    transaction_id: &str,
    meta: &HuifuMeta,
    add_time: Option<i32>,
) -> Value {
    let huifu_id = if meta.hf_huifu_id.is_empty() {
        cfg_merchant_id
    } else {
        &meta.hf_huifu_id
    };
    let mut data = json!({
        "req_date": req_date,
        "req_seq_id": refund_sn,
        "huifu_id": huifu_id,
        "ord_amt": amount2(refund_amount),
        "org_req_date": org_req_date(meta, add_time),
        "notify_url": notify_url,
    });
    if !meta.hf_seq_id.is_empty() {
        data["org_hf_seq_id"] = json!(meta.hf_seq_id);
    } else {
        let locator = if transaction_id.trim().is_empty() {
            pay_sn
        } else {
            transaction_id.trim()
        };
        apply_original_trade(&mut data, locator, pay_sn);
    }
    data
}

/// 查单业务参数（v6 `payPlatformStatus` 定位口径，与退款一致）。
#[must_use]
pub fn huifu_query_data(
    cfg_merchant_id: &str,
    pay_sn: &str,
    transaction_id: &str,
    meta: &HuifuMeta,
    add_time: Option<i32>,
) -> Value {
    let huifu_id = if meta.hf_huifu_id.is_empty() {
        cfg_merchant_id
    } else {
        &meta.hf_huifu_id
    };
    let mut data = json!({
        "huifu_id": huifu_id,
        "org_req_date": org_req_date(meta, add_time),
    });
    if !meta.hf_seq_id.is_empty() {
        data["org_hf_seq_id"] = json!(meta.hf_seq_id);
    } else {
        apply_original_trade(&mut data, transaction_id.trim(), pay_sn);
    }
    data
}

/// 微信 JSAPI/小程序交易是否必须带 openid（v6 A7：缺失时汇付拒单，
/// 须在下单前拦截并给出明确授权引导）。
#[must_use]
pub fn huifu_wx_openid_required(wallet: &str, trade_type: &str) -> bool {
    wallet == "wechat" && matches!(trade_type, "T_JSAPI" | "T_MINIAPP")
}

/// `sub_appid` 取哪个配置键：小程序端取小程序 AppID，公众号 JSAPI 取
/// 公众号 AppID（与 openid 的授权来源同源，v6 A7）。
#[must_use]
pub fn huifu_sub_appid_config_key(client_type: &str) -> &'static str {
    if matches!(client_type, "miniProgram" | "wechatMini") {
        "wechatMiniProgramAppId"
    } else {
        "wechatAppId"
    }
}

// ————————————————— 延时分账判定与确认骨架（v5.8.67 优化1） —————————————————

/// 延时分账订单事实（v6 `delayHuifuMerchant` 的判定输入）。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct HuifuDelayOrderFacts {
    /// 订单所属店铺（`<=0` 为平台自营单，不走延时）。
    pub shop_id: i32,
    /// 订单或任一明细含供应商商品。
    pub has_vendor_goods: bool,
    /// 明细跨店（与订单店铺不一致）。
    pub multi_shop_items: bool,
    /// 已拆单（存在未取消子单，或本单本身是子单）。
    pub split_order: bool,
    /// 店铺有效汇付子商户号（`sub_merchant` status=1），无则空串。
    pub sub_mch_id: String,
}

/// 延时分账判定结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HuifuDelayDecision {
    /// 总开关关：现行口径（平台收款、`delay_acct_flag="N"`），不告警。
    Disabled,
    /// 开关开但条件不满足：回落 `N`，调用方必须 warn 告警（不静默）。
    Fallback(&'static str),
    /// 走延时：由该子商户收款、`delay_acct_flag="Y"`。
    Delay { sub_mch_id: String },
}

/// 延时分账纯判定（v6 `ProfitSharingPaymentSnapshotResolver` 口径 +
/// 本站总开关）。冻结的资金只能靠交易确认放出，故只冻结后续一定能
/// 确认的订单：单一店铺、非供应商、未拆单且店铺有有效汇付子商户。
#[must_use]
pub fn huifu_delay_decision(
    cfg: &HuifuConfig,
    facts: &HuifuDelayOrderFacts,
) -> HuifuDelayDecision {
    if !cfg.delay_enabled() {
        return HuifuDelayDecision::Disabled;
    }
    // 硬守卫（FIX2-C）：确认通道未接通（huifuDelayConfirmPath 空）
    // 时回落非延时——冻结的资金无确认入口放出即成死账，联调前
    // 开关误开也不冻结。保存侧另有拒绝开启校验（huifu_config）。
    if !cfg.delay_confirm_ready() {
        return HuifuDelayDecision::Fallback(
            "延时分账确认通道未接通（huifuDelayConfirmPath 未配置），不冻结资金",
        );
    }
    // 汇付渠道分账子开关（FIX3-B）：显式 0 时不走延时冻结。
    if nextrade_core::models::system::switch_gate::switch_explicitly_off(Some(
        cfg.channel_profit_sharing_enabled.as_str(),
    )) {
        return HuifuDelayDecision::Fallback(
            "汇付分账子开关 huifuProfitSharingEnabled 已关闭",
        );
    }
    // 全局分账门（v6：isProfitSharingEnabled + splitPaymentMethod=2 +
    // 线上渠道=huifu）。profitSharingEnabled 缺失按配置默认值 1 处理，
    // 与 settlement::resolve_online_split 同口径（仅 "0" 视为关）。
    if cfg.profit_sharing_enabled.trim() == "0" {
        return HuifuDelayDecision::Fallback("分账总开关 profitSharingEnabled 已关闭");
    }
    if cfg.split_payment_method.trim() != "2" {
        return HuifuDelayDecision::Fallback("splitPaymentMethod 非 2（未选线上分账）");
    }
    if !cfg
        .profit_sharing_online_channel
        .trim()
        .eq_ignore_ascii_case("huifu")
    {
        return HuifuDelayDecision::Fallback("profitSharingOnlineChannel 非 huifu");
    }
    if facts.shop_id <= 0 {
        return HuifuDelayDecision::Fallback("平台自营订单无店铺子商户");
    }
    if facts.has_vendor_goods {
        return HuifuDelayDecision::Fallback("含供应商商品，汇付延时不支持供应商分账");
    }
    if facts.multi_shop_items {
        return HuifuDelayDecision::Fallback("订单明细跨店，非单一店铺");
    }
    if facts.split_order {
        return HuifuDelayDecision::Fallback("已拆单订单不走延时冻结");
    }
    let sub_mch_id = facts.sub_mch_id.trim();
    if sub_mch_id.is_empty() {
        return HuifuDelayDecision::Fallback("店铺无有效汇付子商户（未进件/未绑定/已停用）");
    }
    HuifuDelayDecision::Delay {
        sub_mch_id: sub_mch_id.to_string(),
    }
}

/// 延时分账确认请求（照 v6 `CreateProfitSharingOrderRequest` 汇付字段
/// 形态：子商户发起确认、平台只拿服务费，店铺所得 =
/// `confirm_amount - platform_fee`）。
#[derive(Debug, Clone, PartialEq)]
pub struct HuifuDelayConfirmRequest {
    /// 店铺子商户号（原交易收款商户，确认发起方 `huifu_id`）。
    pub sub_mch_id: String,
    /// 平台商户号（服务费接收方）。
    pub platform_merchant_id: String,
    /// 商户分账单号（幂等键，落 `profit_sharing_order.out_order_no`）。
    pub out_order_no: String,
    /// 原支付交易号（汇付全局流水号或我方请求流水号）。
    pub transaction_id: String,
    /// 原支付请求日期 yyyyMMdd（跨天确认定位原交易，必填）。
    pub org_req_date: String,
    /// 本次确认请求日期 yyyyMMdd（落 `confirm_req_date`，查询定位用）。
    pub req_date: String,
    /// 渠道确认总金额（已扣交易手续费，落 `confirm_amount`）。
    pub confirm_amount: Decimal,
    /// 平台服务费（分账单 `split_amount`）。
    pub platform_fee: Decimal,
}

/// 确认请求校验：金额/日期/商户号齐全且服务费不超上限比例。
///
/// # Errors
/// 任一必填缺失、金额非正、服务费超过确认金额或上限比例时返回业务错误。
pub fn validate_delay_confirm(
    cfg: &HuifuConfig,
    req: &HuifuDelayConfirmRequest,
) -> Result<()> {
    if !cfg.delay_enabled() {
        return Err(Error::biz(1001, "汇付延时分账未开启（huifuDelayAcctEnabled）"));
    }
    if nextrade_core::models::system::switch_gate::switch_explicitly_off(Some(
        cfg.channel_profit_sharing_enabled.as_str(),
    )) {
        return Err(Error::biz(
            1001,
            "汇付分账子开关已关闭（huifuProfitSharingEnabled）",
        ));
    }
    if req.sub_mch_id.trim().is_empty() {
        return Err(Error::biz(1001, "汇付延时分账确认缺少店铺子商户号"));
    }
    if req.platform_merchant_id.trim().is_empty() {
        return Err(Error::biz(1001, "汇付延时分账确认缺少平台商户号"));
    }
    if req.out_order_no.trim().is_empty() || req.transaction_id.trim().is_empty() {
        return Err(Error::biz(1001, "汇付延时分账确认缺少分账单号/原交易号"));
    }
    let valid_date = |d: &str| d.len() == 8 && d.chars().all(|c| c.is_ascii_digit());
    if !valid_date(req.org_req_date.trim()) || !valid_date(req.req_date.trim()) {
        return Err(Error::biz(
            1001,
            "汇付延时分账确认缺少原支付/确认请求日期（yyyyMMdd）",
        ));
    }
    if req.confirm_amount <= Decimal::ZERO {
        return Err(Error::biz(1001, "汇付延时分账确认金额必须大于 0"));
    }
    if req.platform_fee < Decimal::ZERO || req.platform_fee > req.confirm_amount {
        return Err(Error::biz(1001, "平台服务费不得为负或超过确认总金额"));
    }
    if req.platform_fee > req.confirm_amount * cfg.max_split_ratio() {
        return Err(Error::biz(
            1001,
            "平台服务费超过汇付分账上限比例（huifuProfitSharingMaxRatio）",
        ));
    }
    Ok(())
}

/// 确认请求业务参数组装（字段名照 v6 接口形态，联调时按汇付文档核对；
/// `acct_split_bunch` 为分账接收方明细 JSON 字符串，与 wx_data 同为
/// 字符串形态）。调用前须先过 [`validate_delay_confirm`]。
#[must_use]
pub fn huifu_delay_confirm_data(req: &HuifuDelayConfirmRequest) -> Value {
    let bunch = json!({
        "acct_infos": [{
            "huifu_id": req.platform_merchant_id,
            "div_amt": amount2(req.platform_fee),
        }]
    });
    json!({
        "req_date": req.req_date,
        "req_seq_id": req.out_order_no,
        "huifu_id": req.sub_mch_id,
        "org_req_date": req.org_req_date,
        "org_req_seq_id": req.transaction_id,
        "confirm_amt": amount2(req.confirm_amount),
        "acct_split_bunch": bunch.to_string(),
    })
}

/// 下单业务参数（原版 `pay` 的 data 组装）。
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn huifu_jspay_data(
    req_date: &str,
    req_seq_id: &str,
    merchant_id: &str,
    order_sn: &str,
    trade_type: &str,
    trans_amt: Decimal,
    notify_url: &str,
    openid: Option<&str>,
    sub_appid: Option<&str>,
) -> Value {
    huifu_jspay_data_delay(
        req_date,
        req_seq_id,
        merchant_id,
        order_sn,
        trade_type,
        trans_amt,
        notify_url,
        openid,
        sub_appid,
        false,
    )
}

/// 下单业务参数（延时分账版）：`delay=true` 时 `merchant_id` 须传店铺
/// 子商户号且 `delay_acct_flag="Y"`（v6：延时交易由店铺子商户收款，
/// 确认时平台只拿服务费）；`delay=false` 与现行口径逐字一致。
#[allow(clippy::too_many_arguments)]
#[must_use]
pub fn huifu_jspay_data_delay(
    req_date: &str,
    req_seq_id: &str,
    merchant_id: &str,
    order_sn: &str,
    trade_type: &str,
    trans_amt: Decimal,
    notify_url: &str,
    openid: Option<&str>,
    sub_appid: Option<&str>,
    delay: bool,
) -> Value {
    let mut data = json!({
        "req_date": req_date,
        "req_seq_id": req_seq_id,
        "huifu_id": merchant_id,
        "goods_desc": goods_desc(order_sn),
        "trade_type": trade_type,
        "trans_amt": amount2(trans_amt),
        "notify_url": notify_url,
        "delay_acct_flag": if delay { "Y" } else { "N" },
    });
    if let Some(openid) = openid.filter(|v| !v.trim().is_empty()) {
        // 原版 wx_data 为 JSON 字符串（非嵌套对象）；v6 A7：sub_appid 与
        // sub_openid 成对且同源下发，appid 未配置时只带 sub_openid（v6 同口径）。
        let mut wx_data = json!({ "sub_openid": openid });
        if let Some(sub_appid) = sub_appid.filter(|v| !v.trim().is_empty()) {
            wx_data["sub_appid"] = json!(sub_appid.trim());
        }
        data["wx_data"] = Value::String(wx_data.to_string());
    }
    data
}

/// 下单响应 → 前端支付参数（原版 `buildPayInfo` 的形态 + 本站 paySn/payType）。
fn build_pay_info(wallet: &str, client_type: &str, pay_sn: &str, pay_code: &str, resp: &Value) -> Value {
    let pay_info_str = resp.get("pay_info").and_then(Value::as_str).unwrap_or("");
    let qr_code = resp.get("qr_code").and_then(Value::as_str).unwrap_or("");
    let mut out = json!({ "paySn": pay_sn, "payType": pay_code });
    if client_type == "pc" {
        out["codeUrl"] = json!(if qr_code.is_empty() { pay_info_str } else { qr_code });
        return out;
    }
    // 汇付 H5 有时只返回 qr_code 或 pay_info 中的跳转地址，不能当 HTML 提交。
    if client_type == "h5" {
        if let Some(url) = [qr_code, pay_info_str].into_iter()
            .map(str::trim).find(|s| s.starts_with("https://"))
        {
            out["url"] = json!(url);
            out["codeUrl"] = json!(url);
            return out;
        }
    }
    if wallet == "alipay" {
        out["provider"] = json!("alipay");
        out["html"] = json!(pay_info_str);
        out["orderInfo"] = json!(pay_info_str);
        return out;
    }
    out["provider"] = json!("wxpay");
    if let Ok(Value::Object(wx)) = serde_json::from_str::<Value>(pay_info_str) {
        let get2 = |a: &str, b: &str| {
            wx.get(a)
                .or_else(|| wx.get(b))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string()
        };
        let get1 = |a: &str| wx.get(a).and_then(Value::as_str).unwrap_or("").to_string();
        out["appId"] = json!(get2("appId", "appid"));
        out["timeStamp"] = json!(get1("timeStamp"));
        out["nonceStr"] = json!(get1("nonceStr"));
        out["package"] = json!(get2("package", "packageValue"));
        out["signType"] = json!(get1("signType"));
        out["paySign"] = json!(get1("paySign"));
    } else {
        out["orderInfo"] = json!(pay_info_str);
    }
    out
}

// —————————————————————— 服务 ——————————————————————

/// 汇付支付服务（下单/回调/退款/查单全链）。
pub struct HuifuService {
    repos: Arc<Repositories>,
}

impl HuifuService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 读取汇付配置。
    ///
    /// # Errors
    /// 数据库读取失败。
    pub async fn config(&self) -> Result<HuifuConfig> {
        load_huifu_config(&self.repos).await
    }

    async fn pc_domain(&self) -> String {
        self.repos
            .system
            .config_basic
            .find_by_code("pcDomain")
            .await
            .ok()
            .flatten()
            .unwrap_or_default()
    }

    fn notify_url(&self, pc_domain: &str, kind: &str, pay_type: &str) -> String {
        let pc = pc_domain.trim().trim_end_matches('/');
        if pc.is_empty() {
            String::new()
        } else {
            format!("{pc}/api/order/pay/{kind}/{pay_type}")
        }
    }

    /// 信封 POST（原版 `post`）：加签 → 发送 → 响应验签 → 返回业务 data。
    async fn post(&self, cfg: &HuifuConfig, path: &str, data: &Value) -> Result<Value> {
        if cfg.gateway.trim().is_empty() {
            return Err(Error::biz(1001, "汇付网关地址未配置"));
        }
        let data_str = data.to_string();
        let sign = huifu_sign(&cfg.private_key, &data_str)?;
        let body = huifu_envelope(&cfg.sys_id, &cfg.product_id, &data_str, &sign);
        let url = format!("{}{}", cfg.gateway_base(), path);
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .map_err(|e| Error::Internal(e.to_string()))?;
        let resp = client
            .post(&url)
            .header("Content-Type", "application/json")
            .body(body.to_string())
            .send()
            .await
            .map_err(|e| Error::biz(1001, format!("汇付网关请求异常: {e}")))?;
        let text = resp.text().await.unwrap_or_default();
        if text.trim().is_empty() {
            return Err(Error::biz(1001, "汇付网关无响应"));
        }
        let resp_json: Value = serde_json::from_str(&text)
            .map_err(|e| Error::Internal(format!("汇付响应解析失败: {e}")))?;
        let resp_data = resp_json.get("data").and_then(Value::as_str).unwrap_or("");
        if !resp_data.is_empty() {
            let resp_sign = resp_json.get("sign").and_then(Value::as_str).unwrap_or("");
            if !huifu_verify(&cfg.public_key, resp_data, resp_sign) {
                return Err(Error::biz(1001, "汇付响应验签失败"));
            }
            return serde_json::from_str(resp_data)
                .map_err(|e| Error::Internal(format!("汇付响应 data 解析失败: {e}")));
        }
        Ok(resp_json)
    }

    /// 微信身份（openid + 同源 sub_appid，v6 A7）。
    ///
    /// openid 按 `user_authorize` 授权作用域取：店铺独立绑定小程序作用域
    /// 下取该店铺 appid 分键行、sub_appid 为店铺 appid；平台作用域取
    /// app_id 空串哨兵行（平台/公众号落值口径），sub_appid 按端取配置
    /// （小程序 `wechatMiniProgramAppId` / 公众号 `wechatAppId`）。保证
    /// sub_appid 与 openid 的授权来源一致，不再跨 appid 取最近一条。
    async fn lookup_wx_identity(
        &self,
        user_id: i32,
        client_type: &str,
    ) -> (Option<String>, Option<String>) {
        use sqlx::Row;
        let is_mini = matches!(client_type, "miniProgram" | "wechatMini");
        let auth_type: i32 = if is_mini { 2 } else { 1 };
        // 店铺小程序作用域（我方新增，与 pay.rs 微信直连同口径）。
        let shop_app_id = if is_mini {
            let scope =
                nextrade_infrastructure::db::repo::member::mini_shop_scope::MiniShopScope::current();
            match scope.shop_id() {
                Some(bound_shop_id) => {
                    crate::merchant::shop_mini_program::find_binding_by_shop(
                        &self.repos.pool,
                        bound_shop_id,
                    )
                    .await
                    .ok()
                    .flatten()
                    .filter(|r| {
                        r.status == crate::merchant::shop_mini_program::STATUS_ENABLED
                    })
                    .map(|r| r.app_id)
                }
                None => None,
            }
        } else {
            None
        };
        let scope_key = shop_app_id.clone().unwrap_or_default();
        let row = sqlx::query(
            "SELECT open_id FROM user_authorize WHERE user_id=$1 AND authorize_type=$2 \
             AND COALESCE(app_id,'')=$3 ORDER BY authorize_id DESC LIMIT 1",
        )
        .bind(user_id)
        .bind(auth_type)
        .bind(&scope_key)
        .fetch_optional(&self.repos.pool)
        .await
        .ok()
        .flatten();
        let openid = row
            .and_then(|r| r.try_get::<String, _>("open_id").ok())
            .filter(|s| !s.trim().is_empty());
        let sub_appid = match shop_app_id {
            Some(app_id) => Some(app_id),
            None => self
                .repos
                .system
                .config_basic
                .find_by_code(huifu_sub_appid_config_key(client_type))
                .await
                .ok()
                .flatten()
                .filter(|v| !v.trim().is_empty()),
        };
        (openid, sub_appid)
    }

    /// 下单（原版 `pay`）：jspay 聚合支付，返回前端支付参数。
    ///
    /// # Errors
    /// 配置不完整、网关请求失败、响应验签失败或网关业务拒绝。
    pub async fn create(
        &self,
        order: &PayOrderRow,
        pay_code: &str,
        client_type: &str,
        user_id: i32,
        pay_sn: &str,
    ) -> Result<Value> {
        let cfg = self.config().await?;
        cfg.require_configured()?;
        let wallet = huifu_wallet_of(pay_code);
        let trade_type = huifu_trade_type(wallet, client_type);
        let req_seq_id = format!(
            "{pay_sn}-{}",
            &uuid::Uuid::new_v4().simple().to_string()[..8]
        );
        let req_date = nextrade_core::time::platform_now().format("%Y%m%d").to_string();
        let pc = self.pc_domain().await;
        let notify_url = self.notify_url(&pc, "notify", "huifu");
        let (openid, sub_appid) = if wallet == "wechat" {
            self.lookup_wx_identity(user_id, client_type).await
        } else {
            (None, None)
        };
        // v6 A7：微信 JSAPI/小程序缺 openid 时汇付必拒单，下单前拦截并
        // 给出明确授权引导，不再让用户只看到笼统下单失败。
        if huifu_wx_openid_required(wallet, trade_type) && openid.is_none() {
            tracing::warn!(
                "汇付微信下单缺少 openid: pay_sn={pay_sn} trade_type={trade_type} user_id={user_id}"
            );
            return Err(Error::biz(
                1001,
                "未获取到微信授权信息，请重新进入页面授权后再支付",
            ));
        }
        // 延时分账判定（v6 优化1）：开关关逐字现行口径；开但条件不
        // 满足回落 N 并 warn 告警（不静默）；满足才子商户收款 + Y。
        let (trade_merchant_id, delay) = match self.delay_decision(&cfg, order.order_id).await {
            HuifuDelayDecision::Delay { sub_mch_id } => (sub_mch_id, true),
            HuifuDelayDecision::Fallback(reason) => {
                tracing::warn!(
                    "汇付延时分账已开启但本单回落非延时: order_id={}, pay_sn={pay_sn}, 原因={reason}",
                    order.order_id
                );
                (cfg.merchant_id.clone(), false)
            }
            HuifuDelayDecision::Disabled => (cfg.merchant_id.clone(), false),
        };
        let data = huifu_jspay_data_delay(
            &req_date,
            &req_seq_id,
            &trade_merchant_id,
            &order.order_sn,
            trade_type,
            order.unpaid_amount,
            &notify_url,
            openid.as_deref(),
            sub_appid.as_deref(),
            delay,
        );
        let resp = self.post(&cfg, PATH_JSPAY, &data).await?;
        if let Some(resp_code) = resp.get("resp_code").and_then(Value::as_str) {
            if !resp_code.starts_with("00000000") {
                let desc = resp.get("resp_desc").and_then(Value::as_str).unwrap_or("");
                return Err(Error::biz(1001, format!("汇付下单失败：{desc}")));
            }
        }
        // 回写 req_seq_id 到 paylog.transaction_id，并把真实 req_date、
        // 收款商户号存入 notify_data 元信息，供退款/查询定位原交易
        // （v6 口径，失败仅告警不阻断）
        let updated =
            sqlx::query("UPDATE paylog SET transaction_id=$1, notify_data=$2 WHERE pay_sn=$3")
                .bind(&req_seq_id)
                .bind(huifu_meta_json(&req_date, &trade_merchant_id))
                .bind(pay_sn)
                .execute(&self.repos.pool)
                .await;
        if let Err(e) = updated {
            tracing::warn!("汇付暂存 req_seq_id 到 paylog 失败: pay_sn={pay_sn}, err={e}");
        }
        Ok(build_pay_info(wallet, client_type, pay_sn, pay_code, &resp))
    }

    /// 本单延时分账判定：开关关直接 Disabled（零额外查询、现行口径
    /// 不变）；开启才查订单事实（店铺/供应商/跨店/拆单/子商户）。
    /// 查询失败按 Fallback 处理并告警，绝不带病冻结资金。
    async fn delay_decision(&self, cfg: &HuifuConfig, order_id: i32) -> HuifuDelayDecision {
        if !cfg.delay_enabled() {
            return HuifuDelayDecision::Disabled;
        }
        match self.delay_order_facts(order_id).await {
            Ok(facts) => huifu_delay_decision(cfg, &facts),
            Err(e) => {
                tracing::warn!("汇付延时分账订单事实查询失败，回落非延时: order_id={order_id}, err={e}");
                HuifuDelayDecision::Fallback("订单事实查询失败")
            }
        }
    }

    /// 订单事实查询（v6 `delayHuifuMerchant` 输入）：店铺、供应商商品、
    /// 跨店明细、拆单（本单为子单或有未取消子单）、有效汇付子商户。
    /// 子商户渠道值大小写不敏感（存量有 HUIFU/huifu 两种写法）。
    async fn delay_order_facts(&self, order_id: i32) -> Result<HuifuDelayOrderFacts> {
        let row: Option<(i32, Option<i32>, bool, bool, i64)> = sqlx::query_as(
            "SELECT o.shop_id, o.parent_order_id, \
                    EXISTS(SELECT 1 FROM order_item i WHERE i.order_id = o.order_id \
                           AND i.vendor_id IS NOT NULL AND i.vendor_id > 0), \
                    EXISTS(SELECT 1 FROM order_item i WHERE i.order_id = o.order_id \
                           AND i.shop_id <> o.shop_id), \
                    (SELECT COUNT(*) FROM \"order\" c WHERE c.parent_order_id = o.order_id \
                     AND c.order_status <> 3 AND c.is_del = 0) \
             FROM \"order\" o WHERE o.order_id = $1 LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((shop_id, parent_order_id, has_vendor, multi_shop, children)) = row else {
            return Ok(HuifuDelayOrderFacts::default());
        };
        let sub_mch_id: Option<String> = if shop_id > 0 {
            sqlx::query_scalar(
                "SELECT sub_mch_id FROM sub_merchant \
                 WHERE shop_id = $1 AND UPPER(pay_channel) = 'HUIFU' \
                   AND status = 1 AND is_del = 0 AND sub_mch_id <> '' \
                 ORDER BY id LIMIT 1",
            )
            .bind(i64::from(shop_id))
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?
        } else {
            None
        };
        Ok(HuifuDelayOrderFacts {
            shop_id,
            has_vendor_goods: has_vendor,
            multi_shop_items: multi_shop,
            split_order: parent_order_id.is_some_and(|p| p > 0) || children > 0,
            sub_mch_id: sub_mch_id.unwrap_or_default(),
        })
    }

    /// 延时分账确认调用骨架（v6 优化1）：校验通过且确认接口路径已
    /// 配置才走信封 POST；路径未配置明确报错「未接通」，不猜路径、
    /// 不伪造成功。成功返回渠道业务 data（调用方落
    /// `confirm_amount`/`confirm_req_date` 与分账单状态）。
    ///
    /// 前置（本线未做）：店铺子商户进件/受理关系、确认接口路径与
    /// 字段联调校准、可确认金额查询（v6 `queryConfirmable`）接线。
    ///
    /// # Errors
    /// 开关未开、请求校验失败、确认路径未配置、网关/验签失败。
    pub async fn delay_confirm(&self, req: &HuifuDelayConfirmRequest) -> Result<Value> {
        let cfg = self.config().await?;
        cfg.require_configured()?;
        validate_delay_confirm(&cfg, req)?;
        let path = cfg.delay_confirm_path.trim();
        if path.is_empty() {
            return Err(Error::biz(
                1001,
                "汇付延时分账确认接口未接通：请联调后配置 huifuDelayConfirmPath",
            ));
        }
        let data = huifu_delay_confirm_data(req);
        let resp = self.post(&cfg, path, &data).await?;
        if let Some(resp_code) = resp.get("resp_code").and_then(Value::as_str) {
            if !resp_code.starts_with("00000000") && resp_code != "00000100" {
                let desc = resp.get("resp_desc").and_then(Value::as_str).unwrap_or("");
                return Err(Error::biz(1001, format!("汇付延时分账确认失败：{desc}")));
            }
        }
        Ok(resp)
    }

    /// 退款（原版 `payRefund`）：返回 `SUCCESS`/`PROCESSING`/`FAIL`。
    ///
    /// 与原版的差异（有意，按本站 PR7-4 口径）：原版把传输异常也归
    /// `FAIL`；本站 Err 只代表「结果未知」，故传输层异常向上抛 Err
    /// （退款流水保持处理中待查），网关明确拒绝（已验签响应非成功）
    /// 才返回 `FAIL`。
    ///
    /// # Errors
    /// 配置不完整或传输层异常（结果未知）。
    pub async fn refund(
        &self,
        paylog: &Paylog,
        refund_sn: &str,
        refund_amount: Decimal,
    ) -> Result<String> {
        let cfg = self.config().await?;
        cfg.require_configured()?;
        let pc = self.pc_domain().await;
        // 原交易定位以同 paySn 已支付最早一条原记录为准（拆包裹子单
        // 沿用父单 paySn，传入行可能是无交易号的分摊行）；取不到时
        // 回落调用方传入的 paylog。
        let original = self
            .repos
            .payment
            .paylog
            .find_original_by_pay_sn(&paylog.pay_sn)
            .await
            .ok()
            .flatten();
        let base = original.as_ref().unwrap_or(paylog);
        let meta = huifu_meta(&base.notify_data);
        let data = huifu_refund_data(
            &nextrade_core::time::platform_now().format("%Y%m%d").to_string(),
            refund_sn,
            &cfg.merchant_id,
            refund_amount,
            &self.notify_url(&pc, "refundNotify", "huifu"),
            &base.pay_sn,
            &base.transaction_id,
            &meta,
            base.add_time,
        );
        let resp = self.post(&cfg, PATH_REFUND, &data).await?;
        let trans_stat = resp.get("trans_stat").and_then(Value::as_str).unwrap_or("");
        let resp_code = resp.get("resp_code").and_then(Value::as_str).unwrap_or("");
        let ok = trans_stat.eq_ignore_ascii_case("S")
            || trans_stat.eq_ignore_ascii_case("P")
            || resp_code.starts_with("00000000");
        if ok && trans_stat.eq_ignore_ascii_case("S") {
            Ok("SUCCESS".to_string())
        } else if ok {
            Ok("PROCESSING".to_string())
        } else {
            let desc = resp.get("resp_desc").and_then(Value::as_str).unwrap_or("");
            tracing::warn!("汇付退款失败: refund_sn={refund_sn}, resp_desc={desc}");
            Ok("FAIL".to_string())
        }
    }

    /// 查单（原版 `payPlatformStatus`）：返回 `(渠道交易号, trans_stat)`，
    /// 任一环节失败返回 None（原版同口径：异常吞掉返回 null）。
    pub async fn platform_status(&self, pay_sn: &str) -> Option<(String, String)> {
        let cfg = self.config().await.ok()?;
        if cfg.require_configured().is_err() {
            return None;
        }
        // 同 paySn 多行取已支付最早一条原记录（v6 originalPaylog）
        let paylog = self
            .repos
            .payment
            .paylog
            .find_original_by_pay_sn(pay_sn)
            .await
            .ok()??;
        let meta = huifu_meta(&paylog.notify_data);
        if paylog.transaction_id.trim().is_empty() && meta.hf_seq_id.is_empty() {
            return None;
        }
        let data = huifu_query_data(
            &cfg.merchant_id,
            pay_sn,
            &paylog.transaction_id,
            &meta,
            paylog.add_time,
        );
        let resp = self.post(&cfg, PATH_QUERY, &data).await.ok()?;
        let trade_no = resp
            .get("hf_seq_id")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or(&paylog.transaction_id)
            .to_string();
        let trade_state = resp
            .get("trans_stat")
            .and_then(Value::as_str)
            .unwrap_or("UNKNOWN")
            .to_string();
        Some((trade_no, trade_state))
    }

    /// paySn 还原（原版 `resolvePaySn`）：截后缀命中 paylog → 用之；
    /// 否则按 transaction_id 反查；再否则用截后缀候选值。
    async fn resolve_pay_sn(&self, req_seq_id: &str) -> Result<Option<String>> {
        if req_seq_id.trim().is_empty() {
            return Ok(None);
        }
        let candidate = huifu_extract_pay_sn(req_seq_id);
        if let Some(c) = &candidate {
            if self
                .repos
                .payment
                .paylog
                .find_latest_by_pay_sn(c)
                .await?
                .is_some()
            {
                return Ok(candidate);
            }
        }
        let by_txn: Option<(String,)> = sqlx::query_as(
            "SELECT pay_sn FROM paylog WHERE transaction_id=$1 ORDER BY paylog_id DESC LIMIT 1",
        )
        .bind(req_seq_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if let Some((sn,)) = by_txn.filter(|(sn,)| !sn.trim().is_empty()) {
            return Ok(Some(sn));
        }
        Ok(candidate)
    }

    /// 支付回调（原版 `payNotify`）：`Ok(true)` 回 `SUCCESS`、`Ok(false)`
    /// 回 `FAIL`（失败不做任何落库）；仅基础设施错误向上抛错。
    ///
    /// 幂等（原版 `checkOrderPayStatus` 口径）：paylog 已支付 → 跳过
    /// 入账回 SUCCESS；paylog 不存在 → 原版同样视为「已处理」跳过
    /// 入账回 SUCCESS（只告警留痕）。**不核金额**（照原版）。
    ///
    /// 【原版有·v6修复移植】A1 并发认领：以 `mark_paid_by_pay_sn`
    /// 的 CAS 影响行数为认领结果——只有认领成功（>0 行）才走与其他
    /// 渠道一致的 `settle_claimed` 结算认领链；0 行（重复/并发通知
    /// 已被他人认领，或交易号已被其它支付单绑定）直接跳过结算回
    /// SUCCESS。原实现忽略行数直调 `settle_order_by_pay_sn`，并发
    /// 重复通知可双双结算，部分付款 `apply_partial_payment` 无幂等
    /// 键会被重复累加；认领口径下部分付款只随唯一认领结算一次
    /// （结算事件同事务落 outbox，崩溃由 worker 重放）。
    ///
    /// # Errors
    /// 数据库读取失败。
    pub async fn pay_notify(&self, params: &BTreeMap<String, String>) -> Result<bool> {
        let cfg = self.config().await?;
        let Some(data) = huifu_extract_verified_data(params, &cfg.public_key) else {
            tracing::warn!("汇付支付回调验签失败或缺少 data/sign，已拒绝（不落库）");
            return Ok(false);
        };
        let trans_stat = data.get("trans_stat").and_then(Value::as_str).unwrap_or("");
        if !trans_stat.eq_ignore_ascii_case("S") {
            tracing::info!("汇付支付通知非成功状态: trans_stat={trans_stat}");
            return Ok(false);
        }
        let req_seq_id = data.get("req_seq_id").and_then(Value::as_str).unwrap_or("");
        let Some(pay_sn) = self.resolve_pay_sn(req_seq_id).await? else {
            tracing::error!("汇付支付通知无法还原 pay_sn: req_seq_id={req_seq_id}");
            return Ok(false);
        };
        let paylog = self
            .repos
            .payment
            .paylog
            .find_original_by_pay_sn(&pay_sn)
            .await?;
        // 把汇付全局流水号、收款商户号并入 notify_data 元信息（保留
        // 下单存的 hfReqDate），供退款/查询 org_hf_seq_id 定位；
        // 已支付重复通知也合并（v6 口径，幂等）。
        let hf_seq_id = data.get("hf_seq_id").and_then(Value::as_str).unwrap_or("");
        let callback_huifu_id = data.get("huifu_id").and_then(Value::as_str).unwrap_or("");
        let merged_meta = paylog.as_ref().map(|p| {
            merge_huifu_meta(&p.notify_data, hf_seq_id, callback_huifu_id)
        });
        if let Some(meta_json) = &merged_meta {
            if paylog
                .as_ref()
                .is_some_and(|p| p.pay_status == PAYLOG_STATUS_PAID)
            {
                let updated = sqlx::query("UPDATE paylog SET notify_data=$1 WHERE pay_sn=$2")
                    .bind(meta_json)
                    .bind(&pay_sn)
                    .execute(&self.repos.pool)
                    .await;
                if let Err(e) = updated {
                    tracing::warn!("汇付回写 hf_seq_id 元信息失败: pay_sn={pay_sn}, err={e}");
                }
            }
        }
        match paylog {
            None => {
                tracing::warn!("汇付支付通知 paylog 不存在，按原版口径跳过入账: pay_sn={pay_sn}");
                Ok(true)
            }
            Some(p) if p.pay_status == PAYLOG_STATUS_PAID => Ok(true),
            Some(_) => {
                let trade_no = if hf_seq_id.is_empty() { req_seq_id } else { hf_seq_id };
                // notify_data 落合并后的定位元信息（不再落回调原文，
                // 原文中的 hf_seq_id/huifu_id 已并入元信息）
                let notify_data = merged_meta.unwrap_or_default();
                let paylog_svc = crate::payment::paylog::PaylogService::new(self.repos.clone());
                // A1：CAS 认领行数即结算资格——0 行说明并发/重复通知
                // 已被他人认领（或交易号绑定冲突），不得再结算，
                // 否则部分付款重复累加。认领成功才走 settle_claimed
                // （与其他渠道同一认领链，事件键 pay_sn+交易号）。
                let claimed = paylog_svc
                    .mark_paid_by_pay_sn(&pay_sn, trade_no, &notify_data)
                    .await?;
                match huifu_settle_action(claimed) {
                    HuifuSettleAction::SettleClaimed => {
                        if let Err(e) = paylog_svc.settle_claimed(&pay_sn, trade_no).await {
                            tracing::warn!("汇付回调推进订单失败: pay_sn={pay_sn}, err={e}");
                        }
                    }
                    HuifuSettleAction::SkipAlreadyClaimed => {
                        tracing::info!(
                            "汇付支付通知已被并发认领，跳过重复结算: pay_sn={pay_sn}"
                        );
                    }
                }
                Ok(true)
            }
        }
    }

    /// 退款回调（原版 `refundNotify` + `refundSuccess`）：`Ok(true)` 回
    /// `SUCCESS`、`Ok(false)` 回 `FAIL`。
    ///
    /// 完成点口径与本站微信/Antom 退款回调一致：paylog_refund 置成功 +
    /// `paylog.refund_amount` 累加（PR7-2「已成功累计」单一口径）；记录
    /// 不存在或已成功 → 幂等跳过仍回 SUCCESS（原版同口径）。
    ///
    /// # Errors
    /// 数据库读写失败。
    pub async fn refund_notify(&self, params: &BTreeMap<String, String>) -> Result<bool> {
        let cfg = self.config().await?;
        let Some(data) = huifu_extract_verified_data(params, &cfg.public_key) else {
            tracing::warn!("汇付退款回调验签失败或缺少 data/sign，已拒绝（不落库）");
            return Ok(false);
        };
        let trans_stat = data.get("trans_stat").and_then(Value::as_str).unwrap_or("");
        if !trans_stat.eq_ignore_ascii_case("S") {
            tracing::info!("汇付退款通知非成功状态: trans_stat={trans_stat}");
            return Ok(false);
        }
        let refund_sn = data.get("req_seq_id").and_then(Value::as_str).unwrap_or("");
        if refund_sn.trim().is_empty() {
            tracing::error!("汇付退款通知缺少 req_seq_id");
            return Ok(false);
        }
        let Some(row) = self
            .repos
            .payment
            .paylog
            .find_refund_by_sn(refund_sn)
            .await?
        else {
            return Ok(true);
        };
        if row.status == Some(1) {
            return Ok(true);
        }
        // 【原版有·v6修复移植】A1 同类扫仓：原实现无条件更新状态 +
        // 裸调累加，并发重复通知可双双通过快照判断重复累加
        // refund_amount。改走拉卡拉/YabandPay 同一统一落点
        // `PaylogService::update_refund_status`（仓储 CAS 只认领
        // 处理中流水，成功累加恰好一次）。
        crate::payment::paylog::PaylogService::new(self.repos.clone())
            .update_refund_status(
                row.paylog_refund_id,
                nextrade_core::models::payment::paylog::RefundStatus::Success,
            )
            .await?;
        Ok(true)
    }
}

/// 汇付支付回调结算动作（A1 纯判定）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HuifuSettleAction {
    /// 本次 CAS 认领成功：走 `settle_claimed` 结算（恰好一次）。
    SettleClaimed,
    /// 认领 0 行：已被并发/重复通知认领或交易号冲突，跳过结算。
    SkipAlreadyClaimed,
}

/// `mark_paid_by_pay_sn` 影响行数 → 结算动作：>0 才有结算资格，
/// 部分付款随唯一认领累加一次，重复通知不重复累加。
fn huifu_settle_action(claimed_rows: u64) -> HuifuSettleAction {
    if claimed_rows > 0 {
        HuifuSettleAction::SettleClaimed
    } else {
        HuifuSettleAction::SkipAlreadyClaimed
    }
}

// —————————————————————— 测试 ——————————————————————

#[cfg(test)]
mod tests {
    use super::*;

    // 离线向量：测试密钥对由 OpenSSL 生成，期望签名由 OpenSSL
    // `dgst -sha256 -sign` 对 TEST_DATA 计算（与 Java Hutool
    // SHA256withRSA 同为 PKCS#1 v1.5 + SHA-256，签名确定性一致）。
    const TEST_DATA: &str = r#"{"req_seq_id":"P202612100001-ab12cd34","hf_seq_id":"HF202612100001","trans_stat":"S","trans_amt":"12.34","huifu_id":"6666000123456789"}"#;
    const TEST_SIGN: &str = "XAuAGO3JonY9zy+iyrxBrbZ+YHmEstZo+IqAQwO/eBDGd51KKaYzyD0U8E+/DnyIusTtbKBGTcfZBhNVVmcFUl0qnmoxRjtcKNhxZYlABYijkreYgt1TFuG32btzjG3WVNNsyNYqXxeSnqiDG5Ugy/J6RLDgGzfqdsWvTRjTrIO4qR+bEbOdGekUVZ5G2GPy6NyPBw+jh4GkqfjP1QlfICF7dVVfy16/KSmhLfG/Mapco37009duCRLOCfN0jZn0wXFSJ4SZ8+/+1FHXvV3/YwyMnLoZLGjgzV3Ka1QFl6OHiUyk+5BZkP6ttUsB3HaUkyTxIwlzDbRYfLbegcuQVA==";
    const TEST_PRIV_PKCS8_BARE: &str = concat!(
        "MIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQDFUOTHzoEglAx7tNOoMHmW0NZkk527ci/aPYxJzaoOb1pYEfh7x2hJrmd1RMMuMdAYV+1/87M3idKR31L1/PPqx76RAjzErtQ3U7eojLaFEROMkWEh93BSI7JWuJjC1zAoDMlZHI2WpHT4cLmXVwVWp4Flo0gAr2q3ejVz80yCvu9pFGtwv/7zbErGIa1DwjiAmGAYirHeLU3vmJ/9hb5K+hCBwQnfSxxy4KoayQL2yAsCnR/G+5XfdvUrzJ4PsYgY01oOPqOEq+O0cYYgGRPyYhHKU3DCbfrn3g8yu0cyjHOXjr04cEurcipz8iJRuCqJJAO/0w6/AfGe78LcX2H5AgMBAAECggEAKIa7XpB69AqEX9odiNNf/cpp5mFtSaUjz/LJQBVWQr27NBCI1T95G30PMcZMQk4n3AAfPyL6IcOUdLKGMxDftk6NRPJNMeZonu56b8tq53zA46OubBAKyUwconQqqAYTlX4+0qcrK5AemDJq4/sTFR+1U39MWBuvUvzuQqDri4S4iVy+SAFqzMVea17BHVy5t7gQMpUslM2iAs7+04TI4z0pruRu94ddHhFAfpcLNLf6UfZXVidR0jsxr0ZhNX38uzo1BRKJBGr96A7eQmIvbWa7IsoGpfI7lHk+eD2BtxvzTNeB7hQlEVUEqaw53jrJRSk+FoPzsIh/I+QgbGFOiQKBgQDj6zUOImqLC4aENSUi+yrZ552PCU9VsH5nt65EDGi0VyxapKRho+XgXFg3OCMRKwSnC+kc+un0YZvuiYSCvCokPUA0BpwkQn0azRaCapfTAR8LqC/GmnqR6yAbIPvFaJ2ug4ApA5mF3OUbOtHmaTlqzsCs9S4tvtaIlKvMBJ4CNQKBgQDdoHFqSA3LWY8fjMVDS1yNjjqY3cHlBI0ngDvNxJkn9pksSDQZq1K8gMORIy/ozf6TXmO6Se5aDoej8mpUvvOmNaXqS+uG4FnRVmjTUiSqSOzSR1sMTVf64nYtoSOrWg11RUy+333UUYfR50zq3ugj/FW3iznKbQTgFGgmkeLZNQKBgBqnNt0gSTVZc7GiRWWB2dEBtPs1K4Hp0d5vLIHosZXlW9p9xntkn01Nf0N13SP00+Z1Dh3FefaKM6IBku1287apMwjifQAAhoDL2wYFURvr1aWXVX70McE+rdJ+WPMM+OOfnS0urpVo76HvjvxS8dP7uayAP5Y56vyt5ilFoPTBAoGAOBv2msHDPEhgQ8yP5Imf1Pa9PxZlkGWmlumQOngbjlKQVPWyuwz01WSEHqqZ5obAfO7YsMEm5wXmsUseQHZXmSzb5IV0C6GhG66Uu2uAfNwZmOMX2fV64LmU0diJ/0e9QINa+rf6U1aQ3EOC5bOpcfLggKdu6iDPqyt/csRcekECgYBuV3iINYN7gdqwxcitwKK4H3xPDzsstpoSs5O2mhHVjpvAeZrBFU+156J2Vk6ysVvZc4kIK1HpN2lxuWrJmETGUKCf2y4qPFgyyT+F8UPMEvEuPXOg3L5tvfO1ajyn81Uuq/NNiI7Mv7Ixb4JCPlP1sZI6nd6xTN2K2p0jtYF06g==",
    );
    const TEST_PUB_BARE: &str = concat!(
        "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxVDkx86BIJQMe7TTqDB5ltDWZJOdu3Iv2j2MSc2qDm9aWBH4e8doSa5ndUTDLjHQGFftf/OzN4nSkd9S9fzz6se+kQI8xK7UN1O3qIy2hRETjJFhIfdwUiOyVriYwtcwKAzJWRyNlqR0+HC5l1cFVqeBZaNIAK9qt3o1c/NMgr7vaRRrcL/+82xKxiGtQ8I4gJhgGIqx3i1N75if/YW+SvoQgcEJ30sccuCqGskC9sgLAp0fxvuV33b1K8yeD7GIGNNaDj6jhKvjtHGGIBkT8mIRylNwwm36594PMrtHMoxzl469OHBLq3Iqc/IiUbgqiSQDv9MOvwHxnu/C3F9h+QIDAQAB",
    );
    const TEST_PRIV_PKCS1_PEM: &str = r#"-----BEGIN RSA PRIVATE KEY-----
MIIEogIBAAKCAQEAxVDkx86BIJQMe7TTqDB5ltDWZJOdu3Iv2j2MSc2qDm9aWBH4
e8doSa5ndUTDLjHQGFftf/OzN4nSkd9S9fzz6se+kQI8xK7UN1O3qIy2hRETjJFh
IfdwUiOyVriYwtcwKAzJWRyNlqR0+HC5l1cFVqeBZaNIAK9qt3o1c/NMgr7vaRRr
cL/+82xKxiGtQ8I4gJhgGIqx3i1N75if/YW+SvoQgcEJ30sccuCqGskC9sgLAp0f
xvuV33b1K8yeD7GIGNNaDj6jhKvjtHGGIBkT8mIRylNwwm36594PMrtHMoxzl469
OHBLq3Iqc/IiUbgqiSQDv9MOvwHxnu/C3F9h+QIDAQABAoIBACiGu16QevQKhF/a
HYjTX/3KaeZhbUmlI8/yyUAVVkK9uzQQiNU/eRt9DzHGTEJOJ9wAHz8i+iHDlHSy
hjMQ37ZOjUTyTTHmaJ7uem/Laud8wOOjrmwQCslMHKJ0KqgGE5V+PtKnKyuQHpgy
auP7ExUftVN/TFgbr1L87kKg64uEuIlcvkgBaszFXmtewR1cube4EDKVLJTNogLO
/tOEyOM9Ka7kbveHXR4RQH6XCzS3+lH2V1YnUdI7Ma9GYTV9/Ls6NQUSiQRq/egO
3kJiL21muyLKBqXyO5R5Png9gbcb80zXge4UJRFVBKmsOd46yUUpPhaD87CIfyPk
IGxhTokCgYEA4+s1DiJqiwuGhDUlIvsq2eedjwlPVbB+Z7euRAxotFcsWqSkYaPl
4FxYNzgjESsEpwvpHPrp9GGb7omEgrwqJD1ANAacJEJ9Gs0WgmqX0wEfC6gvxpp6
kesgGyD7xWidroOAKQOZhdzlGzrR5mk5as7ArPUuLb7WiJSrzASeAjUCgYEA3aBx
akgNy1mPH4zFQ0tcjY46mN3B5QSNJ4A7zcSZJ/aZLEg0GatSvIDDkSMv6M3+k15j
uknuWg6Ho/JqVL7zpjWl6kvrhuBZ0VZo01Ikqkjs0kdbDE1X+uJ2LaEjq1oNdUVM
vt991FGH0edM6t7oI/xVt4s5ym0E4BRoJpHi2TUCgYAapzbdIEk1WXOxokVlgdnR
AbT7NSuB6dHebyyB6LGV5VvafcZ7ZJ9NTX9Ddd0j9NPmdQ4dxXn2ijOiAZLtdvO2
qTMI4n0AAIaAy9sGBVEb69Wll1V+9DHBPq3SfljzDPjjn50tLq6VaO+h7478UvHT
+7msgD+WOer8reYpRaD0wQKBgDgb9prBwzxIYEPMj+SJn9T2vT8WZZBlppbpkDp4
G45SkFT1srsM9NVkhB6qmeaGwHzu2LDBJucF5rFLHkB2V5ks2+SFdAuhoRuulLtr
gHzcGZjjF9n1euC5lNHYif9HvUCDWvq3+lNWkNxDguWzqXHy4ICnbuogz6srf3LE
XHpBAoGAbld4iDWDe4HasMXIrcCiuB98Tw87LLaaErOTtpoR1Y6bwHmawRVPteei
dlZOsrFb2XOJCCtR6TdpcblqyZhExlCgn9suKjxYMsk/hfFDzBLxLj1zoNy+bb3z
tWo8p/NVLqvzTYiOzL+yMW+CQj5T9bGSOp3esUzditqdI7WBdOo=
-----END RSA PRIVATE KEY-----"#;

    fn pem_wrap(label: &str, bare: &str) -> String {
        let mut out = format!("-----BEGIN {label}-----\n");
        for chunk in bare.as_bytes().chunks(64) {
            out.push_str(std::str::from_utf8(chunk).unwrap());
            out.push('\n');
        }
        out.push_str(&format!("-----END {label}-----"));
        out
    }

    #[test]
    fn settle_only_on_successful_claim() {
        // A1：认领 0 行（重复/并发通知）不得结算，部分付款不重复累加；
        // 合单多行认领（>1）同样只结算一次。
        assert_eq!(huifu_settle_action(0), HuifuSettleAction::SkipAlreadyClaimed);
        assert_eq!(huifu_settle_action(1), HuifuSettleAction::SettleClaimed);
        assert_eq!(huifu_settle_action(3), HuifuSettleAction::SettleClaimed);
        // 接线钉：pay_notify 不得再直调 settle_order_by_pay_sn 绕过认领链，
        // refund_notify 不得再裸调仓储无条件更新/累加。
        let src = include_str!("huifu.rs");
        let pay = src
            .split("pub async fn pay_notify")
            .nth(1)
            .expect("pay_notify 应存在")
            .split("pub async fn refund_notify")
            .next()
            .expect("pay_notify 段");
        assert!(pay.contains("settle_claimed"));
        assert!(!pay.contains("settle_order_by_pay_sn"));
        let refund = src
            .split("pub async fn refund_notify")
            .nth(1)
            .expect("refund_notify 应存在")
            .split("enum HuifuSettleAction")
            .next()
            .expect("refund_notify 段");
        assert!(refund.contains("PaylogService::new"));
        assert!(!refund.contains("add_refund_amount"));
    }

    #[test]
    fn sign_matches_offline_vector() {
        // 裸 Base64 PKCS#8 私钥（后台配置的常见形态）签名须与 OpenSSL 向量逐字一致
        let sign = huifu_sign(TEST_PRIV_PKCS8_BARE, TEST_DATA).expect("加签");
        assert_eq!(sign, TEST_SIGN);
    }

    #[test]
    fn sign_accepts_pkcs1_and_pem_wrapped_keys() {
        // 原版 normalizeKey：PKCS#1 私钥自动转 PKCS#8、PEM 头尾剥除
        let sign1 = huifu_sign(TEST_PRIV_PKCS1_PEM, TEST_DATA).expect("PKCS#1 加签");
        assert_eq!(sign1, TEST_SIGN);
        let pem8 = pem_wrap("PRIVATE KEY", TEST_PRIV_PKCS8_BARE);
        let sign2 = huifu_sign(&pem8, TEST_DATA).expect("PEM PKCS#8 加签");
        assert_eq!(sign2, TEST_SIGN);
    }

    #[test]
    fn verify_accepts_offline_vector() {
        assert!(huifu_verify(TEST_PUB_BARE, TEST_DATA, TEST_SIGN));
        let pem_pub = pem_wrap("PUBLIC KEY", TEST_PUB_BARE);
        assert!(huifu_verify(&pem_pub, TEST_DATA, TEST_SIGN));
    }

    #[test]
    fn verify_rejects_tampering() {
        // data 篡改（金额改动）
        let tampered = TEST_DATA.replace("12.34", "99.99");
        assert!(!huifu_verify(TEST_PUB_BARE, &tampered, TEST_SIGN));
        // sign 篡改（中段换一字符，保持 Base64 合法但字节已变）
        let mut bad_sign = TEST_SIGN.to_string();
        let orig = bad_sign.as_bytes()[100] as char;
        bad_sign.replace_range(100..101, if orig == 'A' { "B" } else { "A" });
        assert_ne!(bad_sign, TEST_SIGN);
        assert!(!huifu_verify(TEST_PUB_BARE, TEST_DATA, &bad_sign));
        // 空值一律拒绝（原版 verify 空白即 false）
        assert!(!huifu_verify("", TEST_DATA, TEST_SIGN));
        assert!(!huifu_verify(TEST_PUB_BARE, "", TEST_SIGN));
        assert!(!huifu_verify(TEST_PUB_BARE, TEST_DATA, ""));
        assert!(!huifu_verify("not-a-key", TEST_DATA, TEST_SIGN));
    }

    #[test]
    fn extract_verified_data_variants() {
        // 信封形态：resp_data + sign
        let mut params = BTreeMap::new();
        params.insert("resp_data".to_string(), TEST_DATA.to_string());
        params.insert("sign".to_string(), TEST_SIGN.to_string());
        let data = huifu_extract_verified_data(&params, TEST_PUB_BARE).expect("验签通过");
        assert_eq!(data["trans_stat"], "S");
        assert_eq!(data["req_seq_id"], "P202612100001-ab12cd34");

        // data 键形态
        let mut params2 = BTreeMap::new();
        params2.insert("data".to_string(), TEST_DATA.to_string());
        params2.insert("sign".to_string(), TEST_SIGN.to_string());
        assert!(huifu_extract_verified_data(&params2, TEST_PUB_BARE).is_some());

        // requestBody 回退：参数表只有原文，JSON 信封在 body 里
        let mut params3 = BTreeMap::new();
        params3.insert(
            "requestBody".to_string(),
            json!({ "resp_data": TEST_DATA, "sign": TEST_SIGN }).to_string(),
        );
        assert!(huifu_extract_verified_data(&params3, TEST_PUB_BARE).is_some());

        // 坏签名 / 缺签名 → None
        let mut params4 = BTreeMap::new();
        params4.insert("resp_data".to_string(), TEST_DATA.to_string());
        params4.insert("sign".to_string(), "AAAA".to_string());
        assert!(huifu_extract_verified_data(&params4, TEST_PUB_BARE).is_none());
        let mut params5 = BTreeMap::new();
        params5.insert("resp_data".to_string(), TEST_DATA.to_string());
        assert!(huifu_extract_verified_data(&params5, TEST_PUB_BARE).is_none());
    }

    #[test]
    fn notify_params_parse_form_and_json() {
        let form = "resp_data=abc%20def&sign=xyz%2B123";
        let params = huifu_notify_params(form);
        assert_eq!(params["resp_data"], "abc def");
        assert_eq!(params["sign"], "xyz+123");
        assert_eq!(params["requestBody"], form);

        let body = json!({ "resp_data": TEST_DATA, "sign": TEST_SIGN }).to_string();
        let params = huifu_notify_params(&body);
        assert_eq!(params["resp_data"], TEST_DATA);
        assert_eq!(params["sign"], TEST_SIGN);
        // 经参数表 + 公钥可直接完成验签取数
        assert!(huifu_extract_verified_data(&params, TEST_PUB_BARE).is_some());
    }

    #[test]
    fn trade_type_and_wallet_mapping_follow_original() {
        assert_eq!(huifu_wallet_of("huifuAlipay"), "alipay");
        assert_eq!(huifu_wallet_of("huifuWechat"), "wechat");
        assert_eq!(huifu_wallet_of("huifu"), "wechat");
        assert_eq!(huifu_trade_type("alipay", "pc"), "A_NATIVE");
        assert_eq!(huifu_trade_type("alipay", "h5"), "A_JSAPI");
        assert_eq!(huifu_trade_type("wechat", "miniProgram"), "T_MINIAPP");
        assert_eq!(huifu_trade_type("wechat", "wechat"), "T_JSAPI");
        assert_eq!(huifu_trade_type("wechat", "pc"), "T_NATIVE");
        assert_eq!(huifu_trade_type("wechat", "h5"), "T_H5");
        assert_eq!(huifu_trade_type("wechat", "app"), "T_APP");
        assert_eq!(huifu_trade_type("wechat", "unknown"), "T_JSAPI");
    }

    #[test]
    fn extract_pay_sn_strips_last_segment() {
        assert_eq!(
            huifu_extract_pay_sn("P202612100001-ab12cd34").as_deref(),
            Some("P202612100001")
        );
        assert_eq!(huifu_extract_pay_sn("P123").as_deref(), Some("P123"));
        assert_eq!(
            huifu_extract_pay_sn("P-1-abcdef12").as_deref(),
            Some("P-1")
        );
        assert_eq!(huifu_extract_pay_sn(""), None);
        assert_eq!(huifu_extract_pay_sn("  "), None);
    }

    #[test]
    fn jspay_data_and_envelope_shape() {
        let data = huifu_jspay_data(
            "20261210",
            "P1-ab12cd34",
            "6666000123456789",
            "SN1001",
            "T_NATIVE",
            Decimal::new(1234, 2),
            "https://shop.example.com/api/order/pay/notify/huifu",
            None,
            None,
        );
        assert_eq!(data["req_date"], "20261210");
        assert_eq!(data["req_seq_id"], "P1-ab12cd34");
        assert_eq!(data["huifu_id"], "6666000123456789");
        assert_eq!(data["goods_desc"], "NexTrade Order SN1001");
        assert_eq!(data["trade_type"], "T_NATIVE");
        assert_eq!(data["trans_amt"], "12.34");
        assert_eq!(data["delay_acct_flag"], "N");
        assert!(data.get("wx_data").is_none());

        let data_wx = huifu_jspay_data(
            "20261210",
            "P1-ab12cd34",
            "6666000123456789",
            "SN1001",
            "T_JSAPI",
            Decimal::new(100, 0),
            "",
            Some("openid-1"),
            Some("wx-appid-1"),
        );
        // 金额整数位也要补足两小数位（原版 setScale(2) 口径）
        assert_eq!(data_wx["trans_amt"], "100.00");
        let wx_data = data_wx["wx_data"].as_str().expect("wx_data 为字符串");
        assert!(wx_data.contains("\"sub_openid\":\"openid-1\""));
        // v6 A7：sub_appid 与 sub_openid 成对下发
        assert!(wx_data.contains("\"sub_appid\":\"wx-appid-1\""));

        let env = huifu_envelope("SYS1", "PROD1", "{\"a\":1}", "SIGN==");
        assert_eq!(env["sys_id"], "SYS1");
        assert_eq!(env["product_id"], "PROD1");
        assert_eq!(env["data"], "{\"a\":1}");
        assert_eq!(env["sign"], "SIGN==");
    }

    fn delay_cfg() -> HuifuConfig {
        HuifuConfig {
            merchant_id: "6666000100000001".into(),
            delay_acct_enabled: "1".into(),
            profit_sharing_enabled: "1".into(),
            split_payment_method: "2".into(),
            profit_sharing_online_channel: "huifu".into(),
            delay_confirm_path: "/v2/trade/payment/delay/confirm".into(),
            ..Default::default()
        }
    }

    fn delay_facts() -> HuifuDelayOrderFacts {
        HuifuDelayOrderFacts {
            shop_id: 7,
            has_vendor_goods: false,
            multi_shop_items: false,
            split_order: false,
            sub_mch_id: "6666000200000002".into(),
        }
    }

    #[test]
    fn delay_disabled_by_default_is_current_behaviour() {
        // 默认关（缺失/0/其它）：Disabled，下单数据逐字现行口径
        for v in ["", "0", "2", "true"] {
            let cfg = HuifuConfig {
                delay_acct_enabled: v.into(),
                ..delay_cfg()
            };
            assert_eq!(
                huifu_delay_decision(&cfg, &delay_facts()),
                HuifuDelayDecision::Disabled,
                "{v}"
            );
        }
        let data = huifu_jspay_data_delay(
            "20261212", "P1-ab12cd34", "6666000100000001", "SN1", "T_NATIVE",
            Decimal::new(100, 0), "", None, None, false,
        );
        assert_eq!(data["delay_acct_flag"], "N");
        assert_eq!(data["huifu_id"], "6666000100000001");
    }

    #[test]
    fn delay_eligible_single_shop_with_sub_merchant() {
        assert_eq!(
            huifu_delay_decision(&delay_cfg(), &delay_facts()),
            HuifuDelayDecision::Delay {
                sub_mch_id: "6666000200000002".into()
            }
        );
        let data = huifu_jspay_data_delay(
            "20261212", "P1-ab12cd34", "6666000200000002", "SN1", "T_NATIVE",
            Decimal::new(100, 0), "", None, None, true,
        );
        assert_eq!(data["delay_acct_flag"], "Y");
        assert_eq!(data["huifu_id"], "6666000200000002");
    }

    #[test]
    fn delay_without_confirm_channel_never_freezes() {
        // FIX2-C 硬守卫：开关开但确认路径未配置 → Fallback（支付侧
        // delay_acct_flag=N），不静默冻结；路径配好才走延时。
        let mut cfg = delay_cfg();
        cfg.delay_confirm_path = "  ".into();
        assert!(!cfg.delay_confirm_ready());
        assert!(matches!(
            huifu_delay_decision(&cfg, &delay_facts()),
            HuifuDelayDecision::Fallback(_)
        ));
        assert!(delay_cfg().delay_confirm_ready());
    }

    #[test]
    fn delay_fallbacks_are_explicit_not_silent() {
        // 开关开但任一条件不满足 → Fallback(原因)，调用方 warn 后回落 N
        let mut cfg = delay_cfg();
        cfg.split_payment_method = "1".into();
        assert!(matches!(
            huifu_delay_decision(&cfg, &delay_facts()),
            HuifuDelayDecision::Fallback(_)
        ));
        let mut cfg = delay_cfg();
        cfg.profit_sharing_online_channel = "wechat".into();
        assert!(matches!(
            huifu_delay_decision(&cfg, &delay_facts()),
            HuifuDelayDecision::Fallback(_)
        ));
        // FIX3-B：汇付渠道分账子开关显式 0 → Fallback；缺行不拦截
        let mut cfg = delay_cfg();
        cfg.channel_profit_sharing_enabled = "0".into();
        assert!(matches!(
            huifu_delay_decision(&cfg, &delay_facts()),
            HuifuDelayDecision::Fallback(_)
        ));
        let mut cfg = delay_cfg();
        cfg.profit_sharing_enabled = "0".into();
        assert!(matches!(
            huifu_delay_decision(&cfg, &delay_facts()),
            HuifuDelayDecision::Fallback(_)
        ));
        for facts in [
            HuifuDelayOrderFacts { shop_id: 0, ..delay_facts() },
            HuifuDelayOrderFacts { has_vendor_goods: true, ..delay_facts() },
            HuifuDelayOrderFacts { multi_shop_items: true, ..delay_facts() },
            HuifuDelayOrderFacts { split_order: true, ..delay_facts() },
            HuifuDelayOrderFacts { sub_mch_id: "  ".into(), ..delay_facts() },
        ] {
            assert!(
                matches!(
                    huifu_delay_decision(&delay_cfg(), &facts),
                    HuifuDelayDecision::Fallback(_)
                ),
                "{facts:?}"
            );
        }
    }

    fn confirm_req() -> HuifuDelayConfirmRequest {
        HuifuDelayConfirmRequest {
            sub_mch_id: "6666000200000002".into(),
            platform_merchant_id: "6666000100000001".into(),
            out_order_no: "PS_100_1".into(),
            transaction_id: "HF202612120001".into(),
            org_req_date: "20261210".into(),
            req_date: "20261212".into(),
            confirm_amount: Decimal::new(9940, 2),
            platform_fee: Decimal::new(500, 2),
        }
    }

    #[test]
    fn delay_confirm_validation_and_data_shape() {
        let cfg = delay_cfg();
        assert!(validate_delay_confirm(&cfg, &confirm_req()).is_ok());
        let data = huifu_delay_confirm_data(&confirm_req());
        assert_eq!(data["huifu_id"], "6666000200000002");
        assert_eq!(data["req_seq_id"], "PS_100_1");
        assert_eq!(data["org_req_date"], "20261210");
        assert_eq!(data["confirm_amt"], "99.40");
        let bunch = data["acct_split_bunch"].as_str().expect("明细为 JSON 字符串");
        assert!(bunch.contains("6666000100000001"));
        assert!(bunch.contains("\"div_amt\":\"5.00\""));

        // 开关关 / 缺子商户 / 缺日期 / 服务费超上限（默认 20%）均拒绝
        let off = HuifuConfig::default();
        assert!(validate_delay_confirm(&off, &confirm_req()).is_err());
        let mut req = confirm_req();
        req.sub_mch_id = String::new();
        assert!(validate_delay_confirm(&cfg, &req).is_err());
        let mut req = confirm_req();
        req.org_req_date = "2026-12-10".into();
        assert!(validate_delay_confirm(&cfg, &req).is_err());
        let mut req = confirm_req();
        req.platform_fee = Decimal::new(3000, 2); // 30 > 99.40*20%
        assert!(validate_delay_confirm(&cfg, &req).is_err());
        let mut req = confirm_req();
        req.platform_fee = Decimal::new(10000, 2); // 超确认总额
        assert!(validate_delay_confirm(&cfg, &req).is_err());
        // 上限配置可调：配 50% 后 30 元服务费放行；非法配置回退 20%
        let mut cfg50 = delay_cfg();
        cfg50.profit_sharing_max_ratio = "50.00".into();
        let mut req = confirm_req();
        req.platform_fee = Decimal::new(3000, 2);
        assert!(validate_delay_confirm(&cfg50, &req).is_ok());
        let mut cfg_bad = delay_cfg();
        cfg_bad.profit_sharing_max_ratio = "abc".into();
        assert_eq!(cfg_bad.max_split_ratio(), Decimal::new(20, 2));
    }

    #[test]
    fn meta_roundtrip_and_merge_preserves_req_date() {
        let created = huifu_meta_json("20261210", "66660001");
        let merged = merge_huifu_meta(&created, "HF123", "66660002");
        let meta = huifu_meta(&merged);
        assert_eq!(meta.hf_req_date, "20261210");
        assert_eq!(meta.hf_seq_id, "HF123");
        assert_eq!(meta.hf_huifu_id, "66660002");
        // 历史旧单：回调原文/非 JSON 解析为空元信息，不报错
        assert_eq!(huifu_meta(""), HuifuMeta::default());
        assert_eq!(huifu_meta("not-json"), HuifuMeta::default());
        assert_eq!(
            huifu_meta(r#"{"req_seq_id":"P1-ab12cd34"}"#),
            HuifuMeta::default()
        );
    }

    #[test]
    fn own_req_seq_shape() {
        assert!(is_own_req_seq("P202612100001", "P202612100001"));
        assert!(is_own_req_seq("P202612100001-ab12cd34", "P202612100001"));
        assert!(!is_own_req_seq("HF202612100001", "P202612100001"));
        assert!(!is_own_req_seq("P202612100001-AB12CD34", "P202612100001"));
        assert!(!is_own_req_seq("P202612100001-ab12", "P202612100001"));
    }

    #[test]
    fn refund_data_prefers_hf_seq_id_and_carries_org_req_date() {
        let meta = HuifuMeta {
            hf_seq_id: "HF123".into(),
            hf_req_date: "20261210".into(),
            hf_huifu_id: "66660002".into(),
        };
        let data = huifu_refund_data(
            "20261212",
            "R1",
            "66660001",
            Decimal::new(1234, 2),
            "https://example.com/refundNotify",
            "P1",
            "P1-ab12cd34",
            &meta,
            Some(1_700_000_000),
        );
        assert_eq!(data["org_hf_seq_id"], "HF123");
        assert!(data.get("org_req_seq_id").is_none());
        assert_eq!(data["org_req_date"], "20261210");
        assert_eq!(data["huifu_id"], "66660002");
        assert_eq!(data["ord_amt"], "12.34");
    }

    #[test]
    fn refund_data_fallback_locator_by_shape() {
        let empty = HuifuMeta::default();
        // transaction_id 已被回调覆盖为汇付全局流水号 → org_hf_seq_id
        let data = huifu_refund_data(
            "20261212",
            "R1",
            "66660001",
            Decimal::ONE,
            "",
            "P1",
            "HF999",
            &empty,
            None,
        );
        assert_eq!(data["org_hf_seq_id"], "HF999");
        assert!(data.get("org_req_seq_id").is_none());
        assert!(data["org_req_date"].as_str().is_some_and(|d| d.len() == 8));
        // transaction_id 为我方请求流水号 → org_req_seq_id
        let data = huifu_refund_data(
            "20261212",
            "R1",
            "66660001",
            Decimal::ONE,
            "",
            "P1",
            "P1-ab12cd34",
            &empty,
            None,
        );
        assert_eq!(data["org_req_seq_id"], "P1-ab12cd34");
        assert!(data.get("org_hf_seq_id").is_none());
        // 交易号缺失 → paySn 兜底 org_req_seq_id（拆包裹/缺流水号场景）
        let data = huifu_refund_data(
            "20261212",
            "R1",
            "66660001",
            Decimal::ONE,
            "",
            "P1",
            "",
            &empty,
            None,
        );
        assert_eq!(data["org_req_seq_id"], "P1");
    }

    #[test]
    fn query_data_same_locator_rules() {
        let meta = HuifuMeta {
            hf_seq_id: "HF123".into(),
            hf_req_date: "20261210".into(),
            hf_huifu_id: String::new(),
        };
        let data = huifu_query_data("66660001", "P1", "P1-ab12cd34", &meta, None);
        assert_eq!(data["org_hf_seq_id"], "HF123");
        assert_eq!(data["org_req_date"], "20261210");
        assert_eq!(data["huifu_id"], "66660001");
        let data = huifu_query_data("66660001", "P1", "HF999", &HuifuMeta::default(), None);
        assert_eq!(data["org_hf_seq_id"], "HF999");
        assert!(data.get("org_req_seq_id").is_none());
    }

    #[test]
    fn wx_openid_required_and_sub_appid_key_by_client() {
        // JSAPI/小程序必须带 openid，扫码/H5/App 不强制（v6 A7）
        assert!(huifu_wx_openid_required("wechat", "T_JSAPI"));
        assert!(huifu_wx_openid_required("wechat", "T_MINIAPP"));
        assert!(!huifu_wx_openid_required("wechat", "T_NATIVE"));
        assert!(!huifu_wx_openid_required("wechat", "T_H5"));
        assert!(!huifu_wx_openid_required("alipay", "A_JSAPI"));
        // sub_appid 按端取配置键，与 openid 授权来源同源
        assert_eq!(
            huifu_sub_appid_config_key("miniProgram"),
            "wechatMiniProgramAppId"
        );
        assert_eq!(
            huifu_sub_appid_config_key("wechatMini"),
            "wechatMiniProgramAppId"
        );
        assert_eq!(huifu_sub_appid_config_key("wechat"), "wechatAppId");
    }

    #[test]
    fn pay_code_family() {
        assert!(is_huifu_pay_code("huifu"));
        assert!(is_huifu_pay_code("huifuWechat"));
        assert!(is_huifu_pay_code("huifuAlipay"));
        assert!(!is_huifu_pay_code("lakala"));
        assert!(!is_huifu_pay_code("huifuProfitSharing"));
    }
    #[test]
    fn h5_cashier_accepts_qr_or_pay_info_url() {
        let url = "https://pay.example/checkout";
        for (wallet, data) in [("alipay", json!({"qr_code":url})), ("wechat", json!({"pay_info":url}))] {
            let info = build_pay_info(wallet, "h5", "PS", "huifu", &data);
            assert_eq!(info["url"], url);
            assert!(info.get("html").is_none());
        }
    }

}
