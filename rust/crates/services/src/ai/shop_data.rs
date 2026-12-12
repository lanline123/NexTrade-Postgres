//! 店铺 AI 数据（AI-11 补缺，原版有·v6 `AiShopDataService`）。
//!
//! 小T（AI 接待/试聊）回答时自动读取的四类本店公开信息，每类可单独关掉，
//! 关掉的问到时按答不上处理（不注入依据，模型不得编造）：
//! - 商品信息：只读本店上架商品；价格为商品页当前价（不含限时活动价）；
//!   库存只说有货/没货，不报数量。
//! - 运费与配送：商品运费方式/模板（无商品时本店默认模板）、发货时间；
//!   具体运费以下单页为准。
//! - 售后规则：售后申请期限（平台与店铺取更短）、平台售后服务说明、
//!   商品退货支持与服务保障；能否退换以售后审核为准。
//! - 店铺信息：名称/简介/营业时间/门店地址/客服电话/退货地址。
//!   不给商家联系人手机、客服微信与外链（v6 同口径）。
//!
//! 开关存 `ai_kefu_config.extra_settings` JSON 的 `shopData` 键
//! （v6 `AiKefuExtras.ShopData` 同形；迁移占位 082 加列，列未迁移时
//! 读按全开默认、写明确报错提示先跑迁移，不静默假成功）。
//! 只读不写业务数据；某一类读取出错只少这一类，不影响回答（v6 safely）。

use std::sync::Arc;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;
use serde::Serialize;
use serde_json::{json, Map, Value};

/// 四类代码（v6 detail 顺序：商品/运费/售后/店铺）。
pub const CODES: [&str; 4] = ["product", "shipping", "aftersaleRule", "shopInfo"];

/// 四类开关（默认全开，v6 ShopData 默认值）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ShopDataToggles {
    pub product: bool,
    pub shipping: bool,
    pub aftersale: bool,
    pub shop_info: bool,
}

impl Default for ShopDataToggles {
    fn default() -> Self {
        Self { product: true, shipping: true, aftersale: true, shop_info: true }
    }
}

impl ShopDataToggles {
    #[must_use]
    pub fn get(&self, code: &str) -> Option<bool> {
        match code {
            "product" => Some(self.product),
            "shipping" => Some(self.shipping),
            "aftersaleRule" => Some(self.aftersale),
            "shopInfo" => Some(self.shop_info),
            _ => None,
        }
    }

    pub fn set(&mut self, code: &str, enabled: bool) -> bool {
        match code {
            "product" => self.product = enabled,
            "shipping" => self.shipping = enabled,
            "aftersaleRule" => self.aftersale = enabled,
            "shopInfo" => self.shop_info = enabled,
            _ => return false,
        }
        true
    }

    /// 从 extra_settings JSON 解析（只认 shopData 四键，值非 0/1 按默认开，
    /// v6 AiKefuExtras.normalize 同口径）。
    #[must_use]
    pub fn from_extra_settings(raw: Option<&str>) -> Self {
        let mut out = Self::default();
        let Some(v) = raw
            .filter(|s| !s.trim().is_empty())
            .and_then(|s| serde_json::from_str::<Value>(s).ok())
        else {
            return out;
        };
        if let Some(sd) = v.get("shopData") {
            out.apply_value(sd);
        }
        out
    }

    /// 叠加试聊未保存设置里的 shopData（键缺失保持现值）。
    pub fn apply_value(&mut self, sd: &Value) {
        if let Some(n) = flag_of(sd.get("product")) { self.product = n; }
        if let Some(n) = flag_of(sd.get("shipping")) { self.shipping = n; }
        if let Some(n) = flag_of(sd.get("aftersale")) { self.aftersale = n; }
        if let Some(n) = flag_of(sd.get("aftersaleRule")) { self.aftersale = n; }
        if let Some(n) = flag_of(sd.get("shopInfo")) { self.shop_info = n; }
    }

    #[must_use]
    pub fn to_value(&self) -> Value {
        json!({
            "product": i32::from(self.product),
            "shipping": i32::from(self.shipping),
            "aftersale": i32::from(self.aftersale),
            "shopInfo": i32::from(self.shop_info),
        })
    }
}

fn flag_of(v: Option<&Value>) -> Option<bool> {
    match v {
        Some(Value::Bool(b)) => Some(*b),
        Some(Value::Number(n)) => match n.as_i64() {
            Some(0) => Some(false),
            Some(1) => Some(true),
            _ => None,
        },
        _ => None,
    }
}

/// 把开关写回 extra_settings（保留其它键，v6 只认声明键的收紧口径
/// 在我方放宽为保留未知键，避免清掉未来 extras；shopData 四键归一）。
#[must_use]
pub fn merge_extra_settings(raw: Option<&str>, toggles: &ShopDataToggles) -> String {
    let mut root = raw
        .filter(|s| !s.trim().is_empty())
        .and_then(|s| serde_json::from_str::<Value>(s).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default();
    root.insert("shopData".to_string(), toggles.to_value());
    Value::Object(root).to_string()
}

/// 管理面四类说明（v6 AiShopDataVO 同形；linkRoute 为后台路由标识）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopDataCategoryVO {
    pub code: String,
    pub name: String,
    pub reads: String,
    pub example: String,
    pub enabled: i32,
    pub link_text: String,
    pub link_route: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopDataVO {
    pub categories: Vec<ShopDataCategoryVO>,
}

/// 这次回答带给模型的店铺资料：data 按类别名放，basis 为回答依据。
#[derive(Debug, Clone, Default)]
pub struct ShopFacts {
    pub data: Map<String, Value>,
    pub basis: Vec<Value>,
    pub product_name: Option<String>,
}

impl ShopFacts {
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.data.is_empty()
    }

    /// 注入模型的用户侧文本（空时为空串）。
    #[must_use]
    pub fn prompt_text(&self) -> String {
        if self.data.is_empty() {
            String::new()
        } else {
            Value::Object(self.data.clone()).to_string()
        }
    }
}

const SHIPPING_KEYWORDS: &[&str] = &[
    "运费", "邮费", "包邮", "快递", "物流", "配送", "发货", "几天到", "多久到",
    "送到", "寄到", "偏远", "顺丰", "邮政", "ems", "自提", "同城",
];
const AFTERSALE_KEYWORDS: &[&str] = &[
    "退", "换货", "退换", "无理由", "七天", "7天", "售后", "保修", "质保",
    "吊牌", "拆封", "拆了", "寄回", "退回", "运费险",
];
const SHOP_INFO_KEYWORDS: &[&str] = &[
    "地址", "电话", "联系方式", "营业", "几点", "上班", "开门", "关门", "简介",
    "实体店", "门店", "店在哪", "寄到哪", "寄回哪", "寄哪",
];

#[must_use]
pub fn asks_shipping(question: &str) -> bool {
    contains_any(&question.to_lowercase(), SHIPPING_KEYWORDS)
}

#[must_use]
pub fn asks_aftersale(question: &str) -> bool {
    contains_any(question, AFTERSALE_KEYWORDS)
}

#[must_use]
pub fn asks_shop_info(question: &str) -> bool {
    contains_any(question, SHOP_INFO_KEYWORDS)
}

fn contains_any(text: &str, keywords: &[&str]) -> bool {
    keywords.iter().any(|k| text.contains(k))
}

pub struct AiShopDataService {
    repos: Arc<Repositories>,
}

type ProductRow = (
    i32,            // product_id
    String,         // product_name
    String,         // product_price::text
    i32,            // product_stock
    String,         // product_brief
    Option<String>, // product_desc
    Option<i32>,    // no_shipping
    Option<i32>,    // fixed_shipping_type
    Option<String>, // fixed_shipping_fee::text
    i32,            // free_shipping
    i32,            // shipping_tpl_id
    i32,            // is_support_return
    Option<String>, // product_service_ids
);

impl AiShopDataService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    /// 本店开关（无行/列未迁移 → 全开默认）。
    pub async fn toggles(&self, shop_id: i32) -> ShopDataToggles {
        let raw: Option<String> = sqlx::query_scalar(
            "SELECT extra_settings FROM ai_kefu_config WHERE shop_id = $1",
        )
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .ok()
        .flatten();
        ShopDataToggles::from_extra_settings(raw.as_deref())
    }

    /// A4 页面：固定四类说明 + 本店开关（文案照 v6 detail）。
    pub async fn detail(&self, shop_id: i32) -> ShopDataVO {
        let on = self.toggles(shop_id).await;
        let cat = |code: &str, name: &str, reads: &str, example: &str, link_text: &str, link_route: &str| {
            ShopDataCategoryVO {
                code: code.to_string(),
                name: name.to_string(),
                reads: reads.to_string(),
                example: example.to_string(),
                enabled: i32::from(on.get(code).unwrap_or(true)),
                link_text: link_text.to_string(),
                link_route: link_route.to_string(),
            }
        };
        ShopDataVO {
            categories: vec![
                cat("product", "商品信息", "标题、规格、价格、库存、商品参数和详情里的文字",
                    "例：买家问“这双鞋防水吗”，读商品参数回答", "前往商品列表", "productList"),
                cat("shipping", "运费与配送", "运费模板、配送区域、发货时间",
                    "例：买家问“新疆包邮吗”，按运费模板回答", "前往配送设置", "shippingSetting"),
                cat("aftersaleRule", "售后规则", "退换货政策、七天无理由、售后时限",
                    "例：买家问“拆了吊牌还能退吗”，按售后规则回答", "前往售后设置", "aftersaleSetting"),
                cat("shopInfo", "店铺信息", "店铺简介、营业时间、退货地址、联系电话",
                    "例：买家问“退货寄到哪”，读退货地址回答", "前往店铺设置", "shopSetting"),
            ],
        }
    }

    /// 单项开关（v6 updateStatus；code 非法/值非 0/1 明确拒绝）。
    pub async fn update_status(&self, shop_id: i32, code: &str, enabled: i32) -> Result<()> {
        if enabled != 0 && enabled != 1 {
            return Err(Error::Validation("enabled 须为 0 或 1".to_string()));
        }
        let mut toggles = self.toggles(shop_id).await;
        if !toggles.set(code, enabled == 1) {
            return Err(Error::Validation(format!("店铺资料类别不合法：{code}")));
        }
        let raw: Option<String> = sqlx::query_scalar(
            "SELECT extra_settings FROM ai_kefu_config WHERE shop_id = $1",
        )
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(|e| Error::Internal(format!("店铺资料开关读取失败（迁移 082 是否已执行）：{e}")))?;
        let merged = merge_extra_settings(raw.as_deref(), &toggles);
        sqlx::query(
            "INSERT INTO ai_kefu_config (shop_id, extra_settings, create_time, update_time)
             VALUES ($1, $2, $3, $3)
             ON CONFLICT (shop_id) DO UPDATE SET extra_settings = EXCLUDED.extra_settings,
             update_time = EXCLUDED.update_time",
        )
        .bind(shop_id)
        .bind(merged)
        .bind(super::now_secs())
        .execute(self.pool())
        .await
        .map_err(|e| Error::Internal(format!("店铺资料开关保存失败（迁移 082 是否已执行）：{e}")))?;
        Ok(())
    }

    /// 读这次回答要用的店铺资料。product_id 为会话上下文商品（商品卡/
    /// 入口页），只认本店上架未删商品；其余三类只在问题提到时才读。
    /// toggles_override 供试聊未保存设置预览（None 读本店开关）。
    pub async fn facts(
        &self,
        shop_id: i32,
        question: &str,
        product_id: Option<i32>,
        toggles_override: Option<ShopDataToggles>,
    ) -> ShopFacts {
        let on = match toggles_override {
            Some(t) => t,
            None => self.toggles(shop_id).await,
        };
        let product = match product_id.filter(|id| *id > 0) {
            Some(id) => self.on_sale_product(shop_id, id).await,
            None => None,
        };
        let mut out = ShopFacts::default();
        if on.product {
            if let Some(row) = &product {
                let facts = self.product_info(row).await;
                if !facts.is_empty() {
                    out.product_name = facts
                        .get("商品名称")
                        .and_then(Value::as_str)
                        .map(ToString::to_string);
                    out.basis.push(basis_source("product", Some(i64::from(row.0)), None, "实时商品"));
                    out.data.insert("实时商品".to_string(), Value::Object(facts));
                }
            }
        }
        if on.shipping && asks_shipping(question) {
            let facts = self.shipping(shop_id, product.as_ref()).await;
            add_category(&mut out, "运费与配送", "shipping", facts);
        }
        if on.aftersale && asks_aftersale(question) {
            let facts = self.aftersale(shop_id, product.as_ref()).await;
            add_category(&mut out, "售后规则", "aftersaleRule", facts);
        }
        if on.shop_info && asks_shop_info(question) {
            let facts = self.shop_info(shop_id).await;
            add_category(&mut out, "店铺信息", "shopInfo", facts);
        }
        out
    }

    async fn on_sale_product(&self, shop_id: i32, product_id: i32) -> Option<ProductRow> {
        sqlx::query_as(
            "SELECT product_id, product_name, product_price::text, product_stock,
                    COALESCE(product_brief, ''), product_desc, no_shipping,
                    fixed_shipping_type, fixed_shipping_fee::text, free_shipping,
                    shipping_tpl_id, is_support_return, product_service_ids
             FROM product
             WHERE product_id = $1 AND shop_id = $2 AND product_status = 1 AND is_delete = 0",
        )
        .bind(product_id)
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .ok()
        .flatten()
    }

    async fn product_info(&self, row: &ProductRow) -> Map<String, Value> {
        let mut facts = Map::new();
        facts.insert("商品名称".into(), json!(row.1));
        facts.insert("价格".into(), json!(trim_number(&row.2)));
        facts.insert("价格说明".into(), json!("不含限时活动价，以商品页为准"));
        facts.insert("库存".into(), json!(stock_text(row.3)));
        if !row.4.trim().is_empty() {
            facts.insert("卖点".into(), json!(cut(&row.4, 200)));
        }
        let params: Vec<(String, String)> = sqlx::query_as(
            "SELECT attr_name, attr_value FROM product_attributes
             WHERE product_id = $1 AND attr_type = 0 ORDER BY sort_order ASC NULLS LAST LIMIT 20",
        )
        .bind(row.0)
        .fetch_all(self.pool())
        .await
        .unwrap_or_default();
        let params: Vec<Value> = params
            .into_iter()
            .filter(|(name, _)| !name.trim().is_empty())
            .map(|(name, value)| json!({"名称": cut(&name, 20), "值": cut(&value, 100)}))
            .collect();
        if !params.is_empty() {
            facts.insert("参数".into(), json!(params));
        }
        let desc = plain(row.5.as_deref().unwrap_or_default());
        if !desc.is_empty() {
            facts.insert("详情".into(), json!(cut(&desc, 800)));
        }
        let skus: Vec<(String, Option<String>, Option<i32>)> = sqlx::query_as(
            "SELECT sku_value, sku_price::text, sku_stock FROM product_sku
             WHERE product_id = $1 AND is_enabled = 1 ORDER BY sku_id ASC LIMIT 20",
        )
        .bind(row.0)
        .fetch_all(self.pool())
        .await
        .unwrap_or_default();
        if !skus.is_empty() {
            let list: Vec<Value> = skus
                .into_iter()
                .map(|(value, price, stock)| {
                    json!({
                        "规格": value,
                        "价格": price.as_deref().map(trim_number).unwrap_or_else(|| trim_number(&row.2)),
                        "库存": stock_text(stock.unwrap_or(row.3)),
                    })
                })
                .collect();
            facts.insert("规格".into(), json!(list));
        }
        facts
    }

    async fn shipping(&self, shop_id: i32, product: Option<&ProductRow>) -> Map<String, Value> {
        let mut facts = Map::new();
        let mut template_id: Option<i32> = None;
        if let Some(p) = product {
            if p.6 == Some(1) {
                facts.insert("商品配送".into(), json!("该商品无需配送"));
            } else if p.7 == Some(1) {
                let fee = p.8.as_deref().map(trim_number).unwrap_or_else(|| "0".into());
                let text = if fee == "0" {
                    "该商品包邮".to_string()
                } else {
                    format!("该商品固定运费{fee}元")
                };
                facts.insert("商品运费".into(), json!(text));
            } else if p.9 == 1 && p.7.is_none() {
                facts.insert("商品运费".into(), json!("该商品包邮"));
            } else if p.10 > 0 {
                template_id = Some(p.10);
            }
        }
        type TplRow = (i32, String, i32, i32);
        let template: Option<TplRow> = match template_id {
            Some(id) => sqlx::query_as(
                "SELECT shipping_tpl_id, shipping_time, is_free, pricing_type
                 FROM shipping_tpl WHERE shipping_tpl_id = $1 AND shop_id = $2 LIMIT 1",
            )
            .bind(id)
            .bind(shop_id)
            .fetch_optional(self.pool())
            .await
            .ok()
            .flatten(),
            None => None,
        };
        let template = match template {
            Some(t) => Some(t),
            None if facts.is_empty() => sqlx::query_as(
                "SELECT shipping_tpl_id, shipping_time, is_free, pricing_type
                 FROM shipping_tpl WHERE shop_id = $1 AND is_default = 1 LIMIT 1",
            )
            .bind(shop_id)
            .fetch_optional(self.pool())
            .await
            .ok()
            .flatten(),
            None => None,
        };
        if let Some((tpl_id, shipping_time, is_free, pricing_type)) = template {
            if !shipping_time.trim().is_empty() {
                facts.insert("发货时间".into(), json!(cut(&shipping_time, 60)));
            }
            if is_free == 1 {
                facts.insert("运费".into(), json!("全部地区包邮"));
            } else {
                type InfoRow = (i32, i32, i32, Option<String>, String, String, String, String, String, i32);
                let rows: Vec<InfoRow> = sqlx::query_as(
                    "SELECT shipping_type_id, is_free, is_default, region_data,
                            start_number::text, start_price::text, add_number::text,
                            add_price::text, free_price::text, pricing_type
                     FROM shipping_tpl_info WHERE shipping_tpl_id = $1 LIMIT 30",
                )
                .bind(tpl_id)
                .fetch_all(self.pool())
                .await
                .unwrap_or_default();
                let mut fees = Vec::new();
                for r in rows {
                    let type_row: Option<(String, String)> = sqlx::query_as(
                        "SELECT shipping_type_name, shipping_time_desc FROM shipping_type
                         WHERE shipping_type_id = $1 AND shop_id = $2 LIMIT 1",
                    )
                    .bind(r.0)
                    .bind(shop_id)
                    .fetch_optional(self.pool())
                    .await
                    .ok()
                    .flatten();
                    fees.push(fee_value(&r, type_row.as_ref(), pricing_type));
                }
                if !fees.is_empty() {
                    facts.insert("运费模板".into(), json!(fees));
                }
            }
        }
        if !facts.is_empty() {
            facts.insert("说明".into(), json!("具体运费以下单页为准"));
        }
        facts
    }

    async fn aftersale(&self, shop_id: i32, product: Option<&ProductRow>) -> Map<String, Value> {
        let mut facts = Map::new();
        if let Some(limit) = self.aftersale_limit(shop_id).await {
            facts.insert("售后期限".into(), json!(limit));
        }
        let cfg = self.config_values(&["afterSalesServiceShow", "afterSalesService"]).await;
        let show = cfg.get("afterSalesServiceShow").map(|v| v.trim() != "0").unwrap_or(true);
        if show {
            if let Some(text) = cfg.get("afterSalesService").filter(|v| !v.trim().is_empty()) {
                facts.insert("售后服务说明".into(), json!(cut(&plain(text), 600)));
            }
        }
        if let Some(p) = product {
            facts.insert(
                "该商品退货".into(),
                json!(if p.11 == 1 { "支持退货" } else { "不支持退货" }),
            );
            let ids = parse_ids(p.12.as_deref());
            if !ids.is_empty() {
                let rows: Vec<(String, String, i32)> = sqlx::query_as(
                    "SELECT product_service_name, product_service_desc, shop_id
                     FROM product_services WHERE product_service_id = ANY($1) LIMIT 10",
                )
                .bind(&ids)
                .fetch_all(self.pool())
                .await
                .unwrap_or_default();
                let guarantees: Vec<Value> = rows
                    .into_iter()
                    .filter(|(_, _, sid)| *sid == shop_id || *sid == 0)
                    .map(|(name, desc, _)| {
                        let mut one = Map::new();
                        one.insert("名称".into(), json!(cut(&name, 20)));
                        if !desc.trim().is_empty() {
                            one.insert("说明".into(), json!(cut(&desc, 60)));
                        }
                        Value::Object(one)
                    })
                    .collect();
                if !guarantees.is_empty() {
                    facts.insert("服务保障".into(), json!(guarantees));
                }
            }
        }
        if !facts.is_empty() {
            facts.insert("说明".into(), json!("能否退换以售后审核为准"));
        }
        facts
    }

    /// 收货后多久内能申请售后：平台 afterSalesLimitDays 与店铺
    /// order_config(order_config).useDay 取更短（v6 AftersalesDeadlinePolicy）。
    async fn aftersale_limit(&self, shop_id: i32) -> Option<String> {
        let cfg = self.config_values(&["afterSalesLimitDays"]).await;
        let mut days = cfg.get("afterSalesLimitDays").and_then(|v| parse_number(v));
        if shop_id > 0 {
            let raw: Option<String> = sqlx::query_as::<_, (Option<String>,)>(
                "SELECT data FROM order_config WHERE shop_id = $1 AND code = 'order_config' LIMIT 1",
            )
            .bind(shop_id)
            .fetch_optional(self.pool())
            .await
            .ok()
            .flatten()
            .and_then(|r| r.0);
            if let Some(data) = raw.and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
                match data.get("dateType").and_then(Value::as_i64) {
                    Some(0) => return Some("确认收货后不能再申请售后，收货前可以申请".to_string()),
                    Some(1) => {
                        if let Some(shop_days) = data
                            .get("useDay")
                            .and_then(|v| v.as_f64().or_else(|| v.as_str().and_then(parse_number)))
                        {
                            days = Some(days.map_or(shop_days, |d| d.min(shop_days)));
                        }
                    }
                    _ => {}
                }
            }
        }
        days.filter(|d| *d > 0.0)
            .map(|d| format!("确认收货后{}天内可以申请售后", trim_number(&d.to_string())))
    }

    async fn shop_info(&self, shop_id: i32) -> Map<String, Value> {
        let mut facts = Map::new();
        let mut return_address: Option<String> = None;
        if shop_id > 0 {
            type ShopRow = (
                Option<String>, Option<String>, Option<String>,
                Option<String>, Option<String>, Option<String>,
            );
            let row: Option<ShopRow> = sqlx::query_as(
                "SELECT shop_title, description, shop_open_close_json,
                        shop_detailed_address, kefu_phone, receive_info
                 FROM shop WHERE shop_id = $1 AND COALESCE(is_delete, 0) <> 1",
            )
            .bind(shop_id)
            .fetch_optional(self.pool())
            .await
            .ok()
            .flatten();
            let Some((title, desc, hours_json, address, phone, receive)) = row else {
                return facts;
            };
            if let Some(t) = title.filter(|v| !v.trim().is_empty()) {
                facts.insert("店铺名称".into(), json!(t));
            }
            if let Some(d) = desc.filter(|v| !v.trim().is_empty()) {
                facts.insert("简介".into(), json!(cut(&plain(&d), 300)));
            }
            if let Some(h) = hours_text(hours_json.as_deref()) {
                facts.insert("营业时间".into(), json!(h));
            }
            if let Some(a) = address.filter(|v| !v.trim().is_empty()) {
                facts.insert("门店地址".into(), json!(cut(&a, 100)));
            }
            if let Some(p) = phone.filter(|v| !v.trim().is_empty()) {
                facts.insert("客服电话".into(), json!(cut(&p, 30)));
            }
            if let Some(receive) = receive
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            {
                // receive_info 形：{sender:{...}} 或平铺 sender/mobile/省市区/地址
                let node = receive.get("sender").cloned().unwrap_or(receive);
                return_address = address_text(&node);
            }
        } else {
            let cfg = self.config_values(&["shopTitle", "kefuPhone"]).await;
            if let Some(t) = cfg.get("shopTitle").filter(|v| !v.trim().is_empty()) {
                facts.insert("店铺名称".into(), json!(t));
            }
            if let Some(p) = cfg.get("kefuPhone").filter(|v| !v.trim().is_empty()) {
                facts.insert("客服电话".into(), json!(cut(p, 30)));
            }
        }
        if let Some(addr) = return_address {
            facts.insert("退货地址".into(), json!(addr));
        }
        facts
    }

    async fn config_values(&self, codes: &[&str]) -> std::collections::HashMap<String, String> {
        let mut out = std::collections::HashMap::new();
        if let Ok(rows) = self.repos.system.config_client.find_config_values(codes).await {
            for row in rows {
                if let Some(v) = row.biz_val {
                    out.insert(row.biz_code, v);
                }
            }
        }
        out
    }
}

fn add_category(out: &mut ShopFacts, category: &str, code: &str, facts: Map<String, Value>) {
    if facts.is_empty() {
        return;
    }
    out.basis.push(basis_source("shopData", None, Some(code), category));
    out.data.insert(category.to_string(), Value::Object(facts));
}

fn basis_source(kind: &str, id: Option<i64>, code: Option<&str>, title: &str) -> Value {
    json!({"type": kind, "id": id, "code": code, "title": title})
}

fn fee_value(
    row: &(i32, i32, i32, Option<String>, String, String, String, String, String, i32),
    type_row: Option<&(String, String)>,
    template_pricing: i32,
) -> Value {
    let mut fee = Map::new();
    if let Some((name, time_desc)) = type_row {
        fee.insert("配送方式".into(), json!(cut(name, 20)));
        if !time_desc.trim().is_empty() {
            fee.insert("发货说明".into(), json!(cut(time_desc, 60)));
        }
    }
    fee.insert(
        "地区".into(),
        json!(if row.2 == 1 { "其他地区".to_string() } else { region_names(row.3.as_deref()) }),
    );
    if row.1 == 1 {
        fee.insert("运费".into(), json!("包邮"));
        return Value::Object(fee);
    }
    let pricing = if row.9 == 0 { template_pricing } else { row.9 };
    let (unit, first, next) = match pricing {
        2 => ("kg", "首重", "续重"),
        3 => ("m³", "首体积", "续体积"),
        _ => ("件", "首件", "续件"),
    };
    fee.insert(
        first.into(),
        json!(format!("{}{} {}元", trim_number(&row.4), unit, trim_number(&row.5))),
    );
    fee.insert(
        next.into(),
        json!(format!("每{}{} 加{}元", trim_number(&row.6), unit, trim_number(&row.7))),
    );
    if parse_number(&row.8).is_some_and(|v| v > 0.0) {
        fee.insert("满额包邮".into(), json!(format!("满{}元包邮", trim_number(&row.8))));
    }
    Value::Object(fee)
}

fn region_names(raw: Option<&str>) -> String {
    let Some(v) = raw.and_then(|s| serde_json::from_str::<Value>(s).ok()) else {
        return String::new();
    };
    let names: Vec<String> = v
        .get("areaRegionNames")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).map(ToString::to_string).collect())
        .unwrap_or_default();
    cut(&names.join("、"), 300)
}

/// 营业时间 JSON → 文案（v6 hours：type 1 全天 / 3 按周几 / 其余每天）。
#[must_use]
pub fn hours_text(raw: Option<&str>) -> Option<String> {
    let v: Value = raw.filter(|s| !s.trim().is_empty())
        .and_then(|s| serde_json::from_str(s).ok())?;
    let ty = v.get("type").and_then(Value::as_i64)?;
    if ty == 1 {
        return Some("全天营业".to_string());
    }
    let times = v.get("times").and_then(Value::as_array)?;
    const WEEKDAYS: [&str; 7] = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
    let mut parts = Vec::new();
    for time in times.iter().take(7) {
        let mut ranges = Vec::new();
        if let Some(list) = time.get("ranges").and_then(Value::as_array) {
            for r in list {
                ranges.push(format!(
                    "{}-{}",
                    r.get("start").and_then(Value::as_str).unwrap_or_default(),
                    r.get("end").and_then(Value::as_str).unwrap_or_default()
                ));
            }
        } else if let Some(start) = time.get("start").and_then(Value::as_str) {
            ranges.push(format!(
                "{}-{}",
                start,
                time.get("end").and_then(Value::as_str).unwrap_or_default()
            ));
        }
        if ranges.is_empty() {
            continue;
        }
        let day = if ty == 3 {
            time.get("dayOfWeek")
                .and_then(|d| d.as_i64().or_else(|| d.as_str().and_then(|s| s.trim().parse().ok())))
                .and_then(|d| usize::try_from(d - 1).ok())
                .and_then(|i| WEEKDAYS.get(i).copied())
                .unwrap_or_default()
        } else {
            "每天"
        };
        parts.push(format!("{day} {}", ranges.join("、")));
    }
    if parts.is_empty() {
        None
    } else {
        Some(cut(&parts.join("；"), 200))
    }
}

fn address_text(node: &Value) -> Option<String> {
    let get = |k: &str| node.get(k).and_then(Value::as_str).unwrap_or_default();
    let place = format!(
        "{}{}{}{}",
        get("provinceName"), get("cityName"), get("areaName"), get("address")
    );
    let place = place.trim();
    if place.is_empty() {
        return None;
    }
    let mut text = cut(place, 120);
    let sender = get("sender");
    let sender = if sender.is_empty() { get("name") } else { sender };
    if !sender.trim().is_empty() {
        text.push_str(&format!("，收件人{}", cut(sender, 20)));
    }
    let mobile = get("mobile");
    if !mobile.trim().is_empty() {
        text.push_str(&format!("，电话{}", cut(mobile, 20)));
    }
    Some(text)
}

/// product_service_ids：JSON 数组或逗号串（v6 ids）。
#[must_use]
pub fn parse_ids(raw: Option<&str>) -> Vec<i32> {
    let Some(text) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Vec::new();
    };
    if text.starts_with('[') {
        if let Ok(Value::Array(list)) = serde_json::from_str::<Value>(text) {
            return list.iter().filter_map(Value::as_i64)
                .filter_map(|n| i32::try_from(n).ok()).take(20).collect();
        }
        return Vec::new();
    }
    text.split(',')
        .filter_map(|s| s.trim().parse::<i32>().ok())
        .take(20)
        .collect()
}

#[must_use]
pub fn stock_text(stock: i32) -> &'static str {
    if stock > 0 { "有货" } else { "没货" }
}

fn parse_number(raw: &str) -> Option<f64> {
    raw.trim().parse::<f64>().ok()
}

/// 数值文本去尾零（"10.00"→"10"，"10.50"→"10.5"）。
#[must_use]
pub fn trim_number(raw: &str) -> String {
    let text = raw.trim();
    if let Some((int, frac)) = text.split_once('.') {
        let frac = frac.trim_end_matches('0');
        if frac.is_empty() {
            return int.to_string();
        }
        return format!("{int}.{frac}");
    }
    text.to_string()
}

/// 去 HTML 标签 + 折叠空白（v6 plain 的等价子集）。
#[must_use]
pub fn plain(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    let out = out
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"");
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[must_use]
pub fn cut(value: &str, max: usize) -> String {
    value.trim().chars().take(max).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toggles_default_all_on_and_parse_extra() {
        assert_eq!(ShopDataToggles::from_extra_settings(None), ShopDataToggles::default());
        assert_eq!(ShopDataToggles::from_extra_settings(Some("broken")), ShopDataToggles::default());
        let t = ShopDataToggles::from_extra_settings(
            Some(r#"{"shopData":{"product":0,"shipping":2,"aftersale":0,"shopInfo":1}}"#),
        );
        assert!(!t.product && t.shipping && !t.aftersale && t.shop_info);
    }

    #[test]
    fn merge_preserves_other_keys() {
        let mut t = ShopDataToggles::default();
        assert!(t.set("aftersaleRule", false));
        assert!(!t.set("nope", true));
        let merged = merge_extra_settings(Some(r#"{"queryOrder":1}"#), &t);
        let v: Value = serde_json::from_str(&merged).unwrap();
        assert_eq!(v["queryOrder"], 1);
        assert_eq!(v["shopData"]["aftersale"], 0);
        assert_eq!(ShopDataToggles::from_extra_settings(Some(&merged)), t);
    }

    #[test]
    fn keyword_gates_match_v6() {
        assert!(asks_shipping("新疆包邮吗"));
        assert!(asks_shipping("EMS几天到"));
        assert!(!asks_shipping("这双鞋防水吗"));
        assert!(asks_aftersale("拆了吊牌还能退吗"));
        assert!(asks_shop_info("退货寄到哪"));
        assert!(!asks_shop_info("多少钱"));
    }

    #[test]
    fn helpers() {
        assert_eq!(stock_text(3), "有货");
        assert_eq!(stock_text(0), "没货");
        assert_eq!(trim_number("10.00"), "10");
        assert_eq!(trim_number("10.50"), "10.5");
        assert_eq!(parse_ids(Some("[1,2,3]")), vec![1, 2, 3]);
        assert_eq!(parse_ids(Some("4, 5,x")), vec![4, 5]);
        assert!(parse_ids(None).is_empty());
        assert_eq!(plain("<p>你好&nbsp;<b>世界</b></p>"), "你好 世界");
        assert_eq!(hours_text(Some(r#"{"type":1}"#)).as_deref(), Some("全天营业"));
        assert_eq!(
            hours_text(Some(r#"{"type":3,"times":[{"dayOfWeek":1,"ranges":[{"start":"09:00","end":"18:00"}]}]}"#)).as_deref(),
            Some("周一 09:00-18:00")
        );
        assert!(hours_text(Some("nope")).is_none());
    }
}
