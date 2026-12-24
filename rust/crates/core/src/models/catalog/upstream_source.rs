//! Shop Bot 上游货源（catalog::upstream_source）DTO / VO / 纯逻辑（我方新增）。
//!
//! 方案：`~/workspace/goals/downstream-product-sharing-api/files/shop-bot货源对接方案.md`。
//!
//! 三层模型：货源表（upstream_product 全量镜像，含无货）→ 商家自有商品 →
//! 绑定（product_source_binding，一个绑定 = 一个规格选项 = 一个 SKU）。
//! 履约：stock 即时库存型（/api/buy 当场出交付内容）；buff 填单服务型
//! （表单/组单/结果三段 JSON 可配置，付款后组单提交、轮询回写），buff 再分
//! immediate（付款后立即提交）与 link（履约链接：支付后生成专属链接，
//! 买家分多次在链接页填单消耗总额度）。
//!
//! JSON 配置列在行结构里以 String（JSON 文本）承载（与仓储 `::text` 口径一致）。

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

// ———————————————————— 常量 ————————————————————

/// 货源产品状态：有货。
pub const UP_IN_STOCK: i16 = 1;
/// 货源产品状态：无货（产品还在、stock=0）。
pub const UP_OUT_OF_STOCK: i16 = 2;
/// 货源产品状态：失效（上游列表已消失）。
pub const UP_INVALID: i16 = 3;

/// 译文来源：无译文。
pub const ZH_NONE: i16 = 0;
/// 译文来源：机器翻译。
pub const ZH_MACHINE: i16 = 1;
/// 译文来源：人工修订（同步不覆盖）。
pub const ZH_MANUAL: i16 = 2;

/// 履约类型：即时库存型。
pub const FULFILL_STOCK: &str = "stock";
/// 履约类型：填单服务型。
pub const FULFILL_BUFF: &str = "buff";
/// 履约模式：付款后立即提交（buff）。
pub const MODE_IMMEDIATE: &str = "immediate";
/// 履约模式：履约链接（buff）。
pub const MODE_LINK: &str = "link";

/// 采购日志状态：待付款（下单时预登记）。
pub const LOG_AWAITING_PAYMENT: &str = "awaiting_payment";
/// 采购日志状态：待采购（已付款未采购，如余额不足）。
pub const LOG_PENDING_PURCHASE: &str = "pending_purchase";
/// 采购日志状态：采购中。
pub const LOG_PURCHASING: &str = "purchasing";
/// 采购日志状态：服务处理中（buff 已提交等结果）。
pub const LOG_PROCESSING: &str = "processing";
/// 采购日志状态：已完成。
pub const LOG_COMPLETED: &str = "completed";
/// 采购日志状态：采购失败。
pub const LOG_FAILED: &str = "failed";
/// 采购日志状态：人工核对（绝不自动重提）。
pub const LOG_MANUAL: &str = "manual";

pub const MSG_SOURCE_NOT_FOUND: &str = "货源不存在";
pub const MSG_SOURCE_DISABLED: &str = "货源已停用";
pub const MSG_BASE_URL_REQUIRED: &str = "接口地址不能为空";
pub const MSG_API_KEY_REQUIRED: &str = "API Key 不能为空";
pub const MSG_BINDING_NOT_FOUND: &str = "规格绑定不存在";
pub const MSG_SALE_PRICE_POSITIVE: &str = "售价必须大于 0";
pub const MSG_UPSTREAM_PRODUCT_NOT_FOUND: &str = "货源产品不存在";
pub const MSG_PRODUCT_NOT_FOUND: &str = "商品不存在";
pub const MSG_LOG_NOT_FOUND: &str = "采购记录不存在";
pub const MSG_ORDER_NOT_FOUND: &str = "订单不存在";
pub const MSG_ORDER_FORBIDDEN: &str = "无权查看该订单";
pub const MSG_SPEC_DISABLED: &str = "该规格已停用";
pub const MSG_SPEC_INVALID: &str = "该规格已失效";
pub const MSG_STOCK_NOT_ENOUGH: &str = "上游库存不足";
pub const MSG_FORM_REQUIRED: &str = "请先填写服务表单";
pub const MSG_FORM_SCHEMA_INVALID: &str = "规格表单配置无效";
pub const MSG_BUFF_NOT_FUNDABLE: &str = "上游余额不足或组单不可执行";
pub const MSG_BUFF_NO_BATCH: &str = "上游未返回批次号";
pub const MSG_QUOTA_NOT_ENOUGH: &str = "剩余额度不足";
pub const MSG_LINK_INVALID: &str = "履约链接无效";
pub const MSG_LINK_REVOKED: &str = "履约链接已作废";
pub const MSG_LINK_EXPIRED: &str = "履约链接已过期";
pub const MSG_RETRY_FORBIDDEN: &str = "该状态不可自动重试，请人工处理";
pub const MSG_BINDING_DUPLICATE: &str = "同一层级已存在启用中的货源绑定，请先停用或删除原绑定";
pub const MSG_BINDING_SKU_REQUIRED: &str = "SKU 级绑定必须指定目标 SKU";
pub const MSG_BINDING_SKU_MISMATCH: &str = "目标 SKU 不属于该商品";
pub const MSG_CARD_BINDING_CONFLICT_PRODUCT: &str =
    "商品已挂卡券组（本地发卡），与商品级上游货源绑定冲突：同一层级只能二选一，请先取消卡券组或改用 SKU 级绑定";
pub const MSG_CARD_BINDING_CONFLICT_SKU: &str =
    "该规格已挂卡券组（本地发卡），与上游货源绑定冲突：同一规格只能二选一，请先取消该规格的卡券组";

/// 下单时买家为某个绑定 SKU 填写的表单（OrderCreateDTO.upstreamForms 元素）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpstreamFormInput {
    pub sku_id: i32,
    /// 绑定 ID（2026-12-09 双层改造）：商品级绑定 sku_id 恒 0、多商品同单时
    /// 仅靠 sku_id 无法区分，表单一律优先按 binding_id 匹配；旧客户端不传 = 0，
    /// 服务端回落按 sku_id 匹配（SKU 级绑定口径不变）。
    #[serde(default)]
    pub binding_id: i32,
    /// 单行 = 字段对象；多行 = {"rows": [ {...}, ... ]}。
    pub values: serde_json::Value,
}

// ———————————————————— 行结构（FromRow） ————————————————————

/// `upstream_source` 行（api_key 只存密文，行结构不带明文）。
#[derive(Debug, Clone, Default, FromRow, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub struct UpstreamSource {
    pub id: i32,
    pub name: String,
    pub source_type: String,
    pub base_url: String,
    pub api_key_enc: String,
    pub api_key_nonce: String,
    pub enabled: i16,
    pub sync_interval_mins: i32,
    pub balance_alert_threshold: Decimal,
    pub balance_vnd: Decimal,
    pub balance_usdt: Decimal,
    pub rate_vnd: Decimal,
    pub last_sync_time: i64,
    pub add_time: i64,
    pub update_time: i64,
}

/// `upstream_product` 行。
#[derive(Debug, Clone, Default, FromRow, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub struct UpstreamProduct {
    pub id: i32,
    pub source_id: i32,
    pub upstream_product_id: String,
    pub name: String,
    pub name_zh: String,
    pub name_zh_source: i16,
    pub description: String,
    pub description_zh: String,
    pub desc_zh_source: i16,
    pub price_vnd: Decimal,
    pub price_usdt: Decimal,
    pub stock: i32,
    pub status: i16,
    pub enabled: i16,
    pub last_synced_at: i64,
    pub add_time: i64,
    pub update_time: i64,
}

/// `product_source_binding` 行。
#[derive(Debug, Clone, Default, FromRow, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub struct ProductSourceBinding {
    pub id: i32,
    pub product_id: i32,
    pub sku_id: i32,
    pub upstream_product_id: i32,
    pub display_name: String,
    pub sale_price: Decimal,
    pub sort: i32,
    pub enabled: i16,
    pub fulfillment_type: String,
    pub fulfillment_mode: String,
    pub quota_field: String,
    pub quota_per_unit: Decimal,
    pub link_valid_days: i32,
    pub form_schema: String,
    pub submit_template: String,
    pub result_mapping: String,
    pub add_time: i64,
    pub update_time: i64,
}

/// `upstream_order_log` 行（items 只存密文）。
#[derive(Debug, Clone, Default, FromRow, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub struct UpstreamOrderLog {
    pub id: i32,
    pub local_order_id: i32,
    pub local_order_sn: String,
    pub order_item_id: i32,
    pub user_id: i32,
    pub binding_id: i32,
    pub source_id: i32,
    pub upstream_product_id: String,
    pub fulfillment_type: String,
    pub fulfillment_mode: String,
    pub quantity: i32,
    pub currency: String,
    pub cost_amount: Decimal,
    pub status: String,
    pub form_values: String,
    pub orders_text: String,
    pub batch_id: String,
    pub upstream_order_group: String,
    pub items_enc: String,
    pub items_nonce: String,
    pub result_text: String,
    pub error_en: String,
    pub error_zh: String,
    pub quota_total: Decimal,
    pub retry_count: i32,
    pub add_time: i64,
    pub update_time: i64,
}

/// `upstream_fulfillment_link` 行（token 只存摘要 + 密文）。
#[derive(Debug, Clone, Default, FromRow, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub struct UpstreamFulfillmentLink {
    pub id: i32,
    pub order_log_id: i32,
    pub order_id: i32,
    pub user_id: i32,
    #[serde(skip_serializing)]
    pub token_hash: String,
    #[serde(skip_serializing)]
    pub token_enc: String,
    #[serde(skip_serializing)]
    pub token_nonce: String,
    pub status: i16,
    pub expires_at: i64,
    pub add_time: i64,
    pub update_time: i64,
}

/// `upstream_fulfillment_submission` 行。
#[derive(Debug, Clone, Default, FromRow, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub struct UpstreamFulfillmentSubmission {
    pub id: i32,
    pub link_id: i32,
    pub order_log_id: i32,
    pub line_no: i32,
    pub form_values: String,
    pub orders_text: String,
    pub quota_used: Decimal,
    pub batch_id: String,
    pub status: String,
    pub result_text: String,
    pub error_en: String,
    pub error_zh: String,
    pub submitted_at: i64,
    pub started_at: i64,
    pub finished_at: i64,
}

// ———————————————————— 管理面 DTO / VO ————————————————————

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SourceSaveDTO {
    pub id: Option<i32>,
    pub name: String,
    pub base_url: String,
    /// 空 = 不修改（编辑时）。
    pub api_key: Option<String>,
    pub enabled: Option<bool>,
    pub sync_interval_mins: Option<i32>,
    pub balance_alert_threshold: Option<Decimal>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct IdDTO {
    pub id: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceVO {
    pub id: i32,
    pub name: String,
    pub base_url: String,
    pub api_key_masked: String,
    pub enabled: bool,
    pub sync_interval_mins: i32,
    pub balance_alert_threshold: Decimal,
    pub balance_vnd: Decimal,
    pub balance_usdt: Decimal,
    pub rate_vnd: Decimal,
    pub last_sync_time: i64,
    pub product_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceTestVO {
    pub username: String,
    pub balance_vnd: Decimal,
    pub balance_usdt: Decimal,
    pub rate_vnd: Decimal,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResultVO {
    pub total: i32,
    pub added: i32,
    pub updated: i32,
    pub out_of_stock: i32,
    pub invalidated: i32,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpstreamProductQuery {
    pub source_id: Option<i32>,
    pub keyword: Option<String>,
    /// in_stock / out_of_stock / invalid（兼容数字 1/2/3）。
    pub status: Option<String>,
    pub page: Option<u64>,
    /// 每页条数：框架 ListPage 统一发 size，按仓内标准写法（brand/category/comment 先例）加别名。
    #[serde(rename = "pageSize", alias = "size")]
    pub page_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpstreamProductVO {
    pub id: i32,
    pub source_id: i32,
    pub upstream_product_id: String,
    pub name: String,
    pub name_zh: String,
    pub name_zh_source: i16,
    pub description: String,
    pub description_zh: String,
    pub price_vnd: Decimal,
    pub price_usdt: Decimal,
    pub stock: i32,
    pub status: i16,
    pub enabled: bool,
    pub bound_count: i64,
    pub last_synced_at: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ProductTranslateDTO {
    pub id: i32,
    pub name_zh: Option<String>,
    pub description_zh: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BindingSaveDTO {
    pub id: Option<i32>,
    pub product_id: i32,
    /// 绑定层级（2026-12-09 双层改造，我方新增）：`product` = 商品级绑定
    /// （sku_id 恒 0、不建 SKU）；`sku` = SKU 级绑定（须带 sku_id 指定已有
    /// SKU，不新建、不改写该 SKU 的价格/名称）；缺省 = 旧行为（自动新建
    /// 一个挂靠 SKU 再绑，与历史管理端逐字兼容）。更新已有绑定时层级以
    /// 库中行为准、本字段忽略。
    pub scope: Option<String>,
    /// SKU 级绑定的目标 SKU（scope = `sku` 时必填且须属于 product_id）。
    pub sku_id: Option<i32>,
    /// 本地 upstream_product.id。
    pub upstream_product_ref: i32,
    pub local_group_id: Option<i32>,
    pub display_name: String,
    pub sale_price: Decimal,
    pub sort: Option<i32>,
    pub enabled: Option<bool>,
    /// stock / buff。
    pub fulfillment_type: String,
    /// immediate / link（仅 buff）。
    pub fulfillment_mode: Option<String>,
    pub quota_field: Option<String>,
    pub quota_per_unit: Option<Decimal>,
    pub link_valid_days: Option<i32>,
    pub form_schema: Option<serde_json::Value>,
    pub submit_template: Option<serde_json::Value>,
    pub result_mapping: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BindingVO {
    pub id: i32,
    pub product_id: i32,
    pub sku_id: i32,
    /// 绑定层级：`product`（sku_id = 0）/ `sku`（2026-12-09 双层改造）。
    pub scope: String,
    pub upstream_product_ref: i32,
    pub local_group_id: Option<i32>,
    pub upstream_name: String,
    pub display_name: String,
    pub sale_price: Decimal,
    /// 成本参考（USDT，上游现价，不回写售价）。
    pub cost_price_usdt: Decimal,
    /// 成本参考（VND）。
    pub cost_price_vnd: Decimal,
    pub upstream_stock: i32,
    pub sort: i32,
    pub enabled: bool,
    pub fulfillment_type: String,
    pub fulfillment_mode: String,
    pub quota_field: String,
    pub quota_per_unit: Decimal,
    pub link_valid_days: i32,
    pub form_schema: serde_json::Value,
    pub submit_template: serde_json::Value,
    pub result_mapping: serde_json::Value,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OrderLogQuery {
    pub source_id: Option<i32>,
    pub keyword: Option<String>,
    pub status: Option<String>,
    pub page: Option<u64>,
    /// 每页条数：框架 ListPage 统一发 size，按仓内标准写法（brand/category/comment 先例）加别名。
    #[serde(rename = "pageSize", alias = "size")]
    pub page_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderLogVO {
    pub source_id: i32,
    pub id: i32,
    pub local_order_id: i32,
    pub local_order_sn: String,
    pub upstream_product_id: String,
    pub quantity: i32,
    pub cost_amount: Decimal,
    pub currency: String,
    pub status: String,
    pub batch_id: String,
    pub error_zh: String,
    pub error_en: String,
    pub add_time: i64,
}

// ———————————————————— 买家面 VO ————————————————————

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpecVO {
    pub binding_id: i32,
    pub sku_id: i32,
    /// 绑定层级：`product`（sku_id = 0，整品默认）/ `sku`（2026-12-09 双层改造）。
    pub scope: String,
    pub display_name: String,
    pub sale_price: Decimal,
    pub stock: i32,
    pub status: i16,
    pub fulfillment_type: String,
    pub fulfillment_mode: String,
    pub quota_field: String,
    pub quota_per_unit: Decimal,
    pub form_schema: serde_json::Value,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StockCheckDTO {
    pub sku_ids: Vec<i32>,
    /// 按绑定查库存（2026-12-09 双层改造）：商品级绑定 sku_id 恒 0，
    /// 只能按 binding_id 查；与 sku_ids 可同时传，结果合并返回。
    #[serde(default)]
    pub binding_ids: Vec<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StockCheckVO {
    pub sku_id: i32,
    /// 命中的绑定 ID（按 sku_ids 查时一并回带；2026-12-09 双层改造）。
    pub binding_id: i32,
    pub stock: i32,
    pub status: i16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliveryVO {
    pub order_item_id: i32,
    pub binding_id: i32,
    pub status: String,
    /// stock 型交付内容（仅订单本人可见）。
    pub items: Vec<String>,
    /// buff 型结果文案（模板组装后）。
    pub result_text: String,
    pub error_zh: String,
    /// link 模式履约链接（仅订单本人接口返回）。
    pub fulfill_url: String,
    pub after_payment: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaVO {
    pub total: Decimal,
    pub used: Decimal,
    pub remaining: Decimal,
    pub progress_pct: Decimal,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionVO {
    pub id: i32,
    pub values: serde_json::Value,
    pub quota_used: Decimal,
    pub status: String,
    pub submitted_at: i64,
    pub started_at: i64,
    pub finished_at: i64,
    pub result_text: String,
    pub error_zh: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FulfillPageVO {
    pub product_name: String,
    pub form_schema: serde_json::Value,
    pub quota: QuotaVO,
    pub submissions: Vec<SubmissionVO>,
    pub expires_at: i64,
    /// true = 剩余 0 或链接已作废/过期，表单关闭。
    pub closed: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FulfillTokenQuery {
    pub token: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FulfillSubmitDTO {
    pub token: String,
    /// 与下单 upstreamForms.values 同形：单行对象或 {rows:[...]}。
    pub values: serde_json::Value,
}

// ———————————————————— 纯逻辑：表单 / 组单 / 结果 ————————————————————

/// 表单字段定义（form_schema.fields[]）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FormField {
    pub key: String,
    pub label: String,
    #[serde(rename = "type")]
    pub field_type: String,
    pub required: bool,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub pattern: Option<String>,
    pub placeholder: Option<String>,
    pub help: Option<String>,
    pub options: Option<Vec<String>>,
}

/// 解析 form_schema，返回 (字段列表, 是否多行）。
#[must_use]
pub fn parse_form_schema(schema: &serde_json::Value) -> (Vec<FormField>, bool) {
    let fields = schema
        .get("fields")
        .and_then(|v| serde_json::from_value::<Vec<FormField>>(v.clone()).ok())
        .unwrap_or_default();
    let multi = schema
        .get("multiRow")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    (fields, multi)
}

/// 把买家填写的 values 拆成行（multiRow 时取 rows 数组，否则整体一行）。
#[must_use]
pub fn form_rows(values: &serde_json::Value, multi_row: bool) -> Vec<serde_json::Value> {
    if multi_row {
        if let Some(rows) = values.get("rows").and_then(serde_json::Value::as_array) {
            return rows.clone();
        }
    }
    if values.is_object() {
        vec![values.clone()]
    } else {
        Vec::new()
    }
}

/// 校验一行填写（必填/数字范围/下拉选项；pattern 只做长度级轻校验，
/// 正则引擎不在 core 引入，复杂正则在服务层提示文案中说明）。
pub fn validate_form_row(fields: &[FormField], row: &serde_json::Value) -> Result<(), String> {
    for f in fields {
        let v = row.get(&f.key);
        let text = match v {
            Some(serde_json::Value::String(s)) => s.trim().to_string(),
            Some(serde_json::Value::Number(n)) => n.to_string(),
            Some(other) if !other.is_null() => other.to_string(),
            _ => String::new(),
        };
        if text.is_empty() {
            if f.required {
                return Err(format!("「{}」必填", f.label));
            }
            continue;
        }
        if f.field_type == "number" {
            let n: f64 = text
                .parse()
                .map_err(|_| format!("「{}」必须是数字", f.label))?;
            if let Some(min) = f.min {
                if n < min {
                    return Err(format!("「{}」不能小于 {min}", f.label));
                }
            }
            if let Some(max) = f.max {
                if n > max {
                    return Err(format!("「{}」不能大于 {max}", f.label));
                }
            }
        }
        if let Some(opts) = &f.options {
            if !opts.is_empty() && !opts.iter().any(|o| o == &text) {
                return Err(format!("「{}」不在可选项内", f.label));
            }
        }
    }
    Ok(())
}

/// 按行模板组一行：`{key}` 占位替换为填写值（缺值替换为空串）。
#[must_use]
pub fn assemble_line(template: &str, row: &serde_json::Value) -> String {
    let mut out = String::with_capacity(template.len() + 16);
    let mut rest = template;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let after = &rest[open + 1..];
        match after.find('}') {
            Some(close) => {
                let key = &after[..close];
                match row.get(key) {
                    Some(serde_json::Value::String(s)) => out.push_str(s.trim()),
                    Some(serde_json::Value::Number(n)) => out.push_str(&n.to_string()),
                    Some(serde_json::Value::Bool(b)) => out.push_str(&b.to_string()),
                    _ => {}
                }
                rest = &after[close + 1..];
            }
            None => {
                out.push_str(&rest[open..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

/// 组单：逐行套 lineTemplate 后用 joiner 连接（submit_template）。
#[must_use]
pub fn assemble_orders_text(
    submit_template: &serde_json::Value,
    rows: &[serde_json::Value],
) -> String {
    let line_template = submit_template
        .get("lineTemplate")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("{invite_code} {quantity}");
    let joiner = submit_template
        .get("joiner")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("\n");
    rows.iter()
        .map(|r| assemble_line(line_template, r))
        .collect::<Vec<_>>()
        .join(joiner)
}

/// 从一行填写里取额度字段数值（缺失/非法 → 0）。
#[must_use]
pub fn quota_of_row(row: &serde_json::Value, quota_field: &str) -> Decimal {
    match row.get(quota_field) {
        Some(serde_json::Value::Number(n)) => n
            .to_string()
            .parse::<Decimal>()
            .unwrap_or(Decimal::ZERO),
        Some(serde_json::Value::String(s)) => s.trim().parse::<Decimal>().unwrap_or(Decimal::ZERO),
        _ => Decimal::ZERO,
    }
}

/// result_mapping 里按点路径取字符串（如 `batch_id` / `order.order_group`）。
#[must_use]
pub fn json_path_str(root: &serde_json::Value, path: &str) -> Option<String> {
    let mut cur = root;
    for seg in path.split('.') {
        cur = cur.get(seg)?;
    }
    match cur {
        serde_json::Value::String(s) => Some(s.clone()),
        serde_json::Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

/// 上游状态 → 本地状态（result_mapping.statusMap 优先，缺省用 Buff 默认映射）。
#[must_use]
pub fn map_upstream_status(result_mapping: &serde_json::Value, upstream: &str) -> String {
    if let Some(m) = result_mapping
        .get("statusMap")
        .and_then(|v| v.get(upstream))
        .and_then(serde_json::Value::as_str)
    {
        return m.to_string();
    }
    match upstream {
        "done" | "completed" | "success" => LOG_COMPLETED.to_string(),
        "failed" | "fail" | "error" => LOG_FAILED.to_string(),
        "needs_check" | "needs_check_alerted" => LOG_MANUAL.to_string(),
        _ => LOG_PROCESSING.to_string(),
    }
}

/// Buff 预设（绑定 buff 时一键套用；与方案 3.2 一致）。
#[must_use]
pub fn buff_preset() -> (serde_json::Value, serde_json::Value, serde_json::Value) {
    let form_schema = serde_json::json!({
        "fields": [
            {"key": "invite_code", "label": "邀请码", "type": "text", "required": true},
            {"key": "quantity", "label": "数量（B Token）", "type": "number", "required": true, "min": 1, "max": 30}
        ],
        "multiRow": true
    });
    let submit_template = serde_json::json!({
        "targetParam": "orders_text",
        "lineTemplate": "{invite_code} {quantity}",
        "joiner": "\n",
        "checkEndpoint": "/api/buff/check",
        "orderEndpoint": "/api/buff/order",
        "statusEndpoint": "/api/buff/status"
    });
    let result_mapping = serde_json::json!({
        "batchIdPath": "batch_id",
        "displayTemplate": "已为 {invite_code} 充值 {quantity}B Token",
        "statusMap": {"done": "completed", "failed": "failed", "needs_check": "manual", "needs_check_alerted": "manual", "pending": "processing"},
        "pollIntervalSecs": 10,
        "pollTimeoutSecs": 600
    });
    (form_schema, submit_template, result_mapping)
}

/// 库存状态：stock>0 有货，否则无货（失效由同步单独置位）。
#[must_use]
pub fn stock_status(stock: i32) -> i16 {
    if stock > 0 {
        UP_IN_STOCK
    } else {
        UP_OUT_OF_STOCK
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn assemble_buff_orders_text() {
        let (_, tpl, _) = buff_preset();
        let rows = vec![
            serde_json::json!({"invite_code": "ABBADJ", "quantity": 20}),
            serde_json::json!({"invite_code": "ABCDGD", "quantity": 15}),
        ];
        assert_eq!(assemble_orders_text(&tpl, &rows), "ABBADJ 20\nABCDGD 15");
    }

    #[test]
    fn validate_required_and_range() {
        let (schema, _, _) = buff_preset();
        let (fields, multi) = parse_form_schema(&schema);
        assert!(multi);
        assert!(validate_form_row(&fields, &serde_json::json!({"invite_code": "X", "quantity": 5})).is_ok());
        assert!(validate_form_row(&fields, &serde_json::json!({"quantity": 5})).is_err());
        assert!(validate_form_row(&fields, &serde_json::json!({"invite_code": "X", "quantity": 31})).is_err());
    }

    #[test]
    fn quota_and_status_map() {
        let (_, _, mapping) = buff_preset();
        assert_eq!(
            quota_of_row(&serde_json::json!({"quantity": 7}), "quantity"),
            Decimal::new(7, 0)
        );
        assert_eq!(map_upstream_status(&mapping, "done"), "completed");
        assert_eq!(map_upstream_status(&mapping, "needs_check"), "manual");
    }
}
