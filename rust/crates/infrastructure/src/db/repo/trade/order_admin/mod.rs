//! 订单管理域（trade::order_admin）仓储：`order` / `order_item` / `logistics_company` /
//! `product` / `user` / `shop` / `aftersales` / `aftersales_item` / `aftersales_log`。
//!
//! 列名严格对齐 `java/database/pure.sql`（`python tools/schema_parser.py --table <表名>`）：
//! - `order`：`order_id` / `order_sn` / `user_id` / `parent_order_id` / `order_status` /
//!   `shipping_status` / `pay_status` / `is_del` / `is_valid` / `shop_id` / `vendor_id` /
//!   `is_cycle_order` / `is_card_order` / `shipping_method` / `logistics_id` /
//!   `logistics_provider` / `logistics_name` / `tracking_no` / `shipping_time` 等
//! - `order_item`：`item_id` / `order_id` / `product_id` / `product_name` / `quantity` /
//!   `delivery_quantity` / `product_type`
//! - `aftersales`：`aftersale_id` / `aftersale_type` / `status` / `pics` / `description` /
//!   `reply` / `add_time` / `tracking_no` / `logistics_name` / `refund_amount` / `shop_id` /
//!   `audit_time` / `deal_time` / `final_time` / `return_goods_tip` / `close_type` / …
//! - `aftersales_item`：`aftersales_item_id` / `order_item_id` / `number` / `aftersale_id`
//!
//! 注意：`order` 是 MySQL 保留字，SQL 中必须使用反引号。
//! 查询统一使用运行时 `sqlx::query_as`（不使用 `query!` 宏）。

use std::collections::HashMap;

use sqlx::PgPool;
use nextrade_core::entities::{Aftersales, AftersalesItem, AftersalesLog, Order, OrderItem, Shop, User};
use nextrade_core::models::trade::order_admin::OrderListQuery;
use nextrade_core::{Error, Result};


mod aftersales;
mod filter;
mod lookup;
mod query;
mod write;

/// 待绑定参数（按 `conds` 顺序 1:1 对应）。
#[derive(Debug, Clone)]
enum Bind {
    I32(i32),
    I64(i64),
    Str(String),
    Decimal(rust_decimal::Decimal),
    /// `NULL`（用于 `Option` 列为空的场景）
    Null,
}

impl Bind {
    /// `Option<i32>` → `Bind`。
    fn opt_i32(v: Option<i32>) -> Self {
        v.map_or(Self::Null, Self::I32)
    }

    /// `Option<String>` → `Bind`。
    fn opt_str<S: Into<String>>(v: Option<S>) -> Self {
        v.map_or(Self::Null, |s| Self::Str(s.into()))
    }

    /// `Option<Decimal>` → `Bind`。
    fn opt_decimal(v: Option<rust_decimal::Decimal>) -> Self {
        v.map_or(Self::Null, Self::Decimal)
    }
}

/// 订单动态更新片段：列名来自代码内白名单（绝不来自请求），值一律走占位符绑定。
#[derive(Debug, Default, Clone)]
pub struct OrderPatch {
    sets: Vec<(String, Bind)>,
}

impl OrderPatch {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    #[must_use]
    pub fn i32_val(mut self, col: &str, v: i32) -> Self {
        self.sets.push((col.to_string(), Bind::I32(v)));
        self
    }

    #[must_use]
    pub fn opt_i32(mut self, col: &str, v: Option<i32>) -> Self {
        if let Some(v) = v {
            self.sets.push((col.to_string(), Bind::I32(v)));
        }
        self
    }

    #[must_use]
    pub fn str_val(mut self, col: &str, v: &str) -> Self {
        self.sets.push((col.to_string(), Bind::Str(v.to_string())));
        self
    }

    #[must_use]
    pub fn decimal(mut self, col: &str, v: rust_decimal::Decimal) -> Self {
        self.sets.push((col.to_string(), Bind::Decimal(v)));
        self
    }

    #[must_use]
    pub fn opt_decimal(mut self, col: &str, v: Option<rust_decimal::Decimal>) -> Self {
        if let Some(v) = v {
            self.sets.push((col.to_string(), Bind::Decimal(v)));
        }
        self
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.sets.is_empty()
    }

    /// `SET` 子句内容（不含 `SET` 关键字）。
    fn sets_sql(&self) -> String {
        self.sets
            .iter()
            .map(|(c, _)| format!("{c} = ?"))
            .collect::<Vec<_>>()
            .join(", ")
    }

    fn binds(&self) -> Vec<Bind> {
        self.sets.iter().map(|(_, b)| b.clone()).collect()
    }
}

/// 代客跨店分成记录行（我方新增，`proxy_order_ext` + 店铺名）。
#[derive(Debug, Clone, Default, sqlx::FromRow)]
pub struct ProxyOrderExtRow {
    pub proxy_shop_id: i32,
    pub proxy_shop_title: Option<String>,
    pub fulfill_shop_id: i32,
    pub fulfill_shop_title: Option<String>,
    pub platform_rate: rust_decimal::Decimal,
    pub proxy_rate: rust_decimal::Decimal,
    pub fulfill_rate: rust_decimal::Decimal,
    pub split_base: Option<rust_decimal::Decimal>,
    pub platform_amount: Option<rust_decimal::Decimal>,
    pub proxy_amount: Option<rust_decimal::Decimal>,
    pub fulfill_amount: Option<rust_decimal::Decimal>,
    pub split_status: i32,
    /// 接单大厅状态（我方新增，二期；迁移 028 列，非大厅单恒 0）。
    pub hall_status: i32,
    pub hall_deadline: i32,
    pub accept_time: Option<i32>,
    pub assign_type: i32,
    pub reassign_count: i32,
}

/// 售后申请单插入语句（`insert_aftersales` 与事务版共用，避免两处漂移）。
const AFTERSALES_INSERT: &str = "INSERT INTO aftersales
     (aftersale_type, status, pics, description, reply, add_time, tracking_no,
      logistics_name, return_address, aftersale_reason, aftersales_sn, order_id,
      user_id, refund_amount, shop_id, audit_time, deal_time, final_time,
      return_goods_tip, vendor_id, close_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) RETURNING aftersale_id";

/// 当前秒级时间戳。
fn now_secs() -> i32 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i32)
        .unwrap_or(0)
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => Error::NotFound("订单不存在".into()),
        other => Error::Database(other.to_string()),
    }
}

#[derive(Clone)]
pub struct OrderAdminRepository {
    pool: PgPool,
}

impl OrderAdminRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 暴露连接池（供服务层做事务编排）。
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    // ————————————————————— 订单 —————————————————————

}

#[cfg(test)]
mod tests {
    use super::*;
    use super::filter::*;

    #[test]
    fn filter_defaults_to_not_deleted_and_valid() {
        let q = OrderListQuery::default();
        let (sql, binds) = build_filter(&q, true).unwrap();
        assert!(sql.contains("is_del = 0"));
        assert!(sql.contains("is_valid = 1"));
        // 平台视角会带排除未支付拆单子单的条件
        assert!(sql.contains("parent_order_id <= 0"));
        assert!(binds.is_empty());

        // v6 B4：店铺/供应商视角同样排除未支付拆单子单
        let (sql, _) = build_filter(&q, false).unwrap();
        assert!(sql.contains("parent_order_id <= 0"));
    }

    #[test]
    fn filter_deleted_semantics_and_status_list() {
        let q: OrderListQuery =
            serde_json::from_str(r#"{"orderStatus":"1,2","shopId":5}"#).unwrap();
        let (sql, binds) = build_filter(&q, false).unwrap();
        assert!(sql.contains("order_status IN (?, ?)"));
        assert!(sql.contains("shop_id = ?"));
        assert_eq!(binds.len(), 3);
    }

    #[test]
    fn filter_confirmed_excludes_unfinished_groupon() {
        // B12：待发货（order_status 含 1）附加拼团过滤——无拼团记录
        // 或 join_status=2（拼团成功）才保留；无绑定参数新增。
        let q: OrderListQuery = serde_json::from_str(r#"{"orderStatus":"1"}"#).unwrap();
        let (sql, binds) = build_filter(&q, false).unwrap();
        assert!(sql.contains("groupon_promotion_record"), "{sql}");
        assert!(sql.contains("gr.join_status = 2"), "{sql}");
        assert_eq!(sql.matches('?').count(), binds.len());

        // 多状态含待发货同样附加（v6 applyShippingGrouponFilter 口径）
        let q: OrderListQuery = serde_json::from_str(r#"{"orderStatus":"1,2"}"#).unwrap();
        let (sql, binds) = build_filter(&q, false).unwrap();
        assert!(sql.contains("groupon_promotion_record"), "{sql}");
        assert_eq!(sql.matches('?').count(), binds.len());

        // 非待发货 / 无状态条件不附加（全部列表仍可见待成团单）
        for body in [r#"{"orderStatus":"2"}"#, r#"{}"#, r#"{"orderStatus":"-2"}"#] {
            let q: OrderListQuery = serde_json::from_str(body).unwrap();
            let (sql, _) = build_filter(&q, false).unwrap();
            assert!(!sql.contains("groupon_promotion_record"), "{body}: {sql}");
        }
    }

    #[test]
    fn filter_binds_are_in_same_order_as_placeholders() {
        let q: OrderListQuery = serde_json::from_str(
            r#"{"userId":9,"keyword":"TIG","payCode":"wechat","vendorId":-2,
                "addStartTime":"2026-01-01","addEndTime":"2026-01-31"}"#,
        )
        .unwrap();
        let (sql, binds) = build_filter(&q, true).unwrap();
        let placeholders = sql.matches('?').count();
        assert_eq!(placeholders, binds.len(), "占位符与绑定数量必须一致: {sql}");
    }

    #[test]
    fn keyword_without_numeric_id_has_no_id_condition() {
        let q: OrderListQuery = serde_json::from_str(r#"{"keyword":"TIG"}"#).unwrap();
        let (sql, _) = build_filter(&q, true).unwrap();
        assert!(sql.contains("order_sn ILIKE ?"));
        assert!(sql.contains("oi.product_name ILIKE ?"));
        assert!(!sql.contains("order_id = ?"));

        let q: OrderListQuery = serde_json::from_str(r#"{"keyword":"10086"}"#).unwrap();
        let (sql, binds) = build_filter(&q, true).unwrap();
        assert!(sql.contains("order_id = ?"));
        assert_eq!(sql.matches('?').count(), binds.len());
    }

    #[test]
    fn keyword_batch_order_sns_uses_exact_in() {
        // 逗号 / 换行 / 全角逗号混排 + 重复订单号 → 去重后精确 IN，不走模糊口径
        let q: OrderListQuery = serde_json::from_str(
            r#"{"keyword":"20260101000000000001,20260101000000000002\n20260101000000000003，20260101000000000001"}"#,
        )
        .unwrap();
        let (sql, binds) = build_filter(&q, true).unwrap();
        assert!(sql.contains("order_sn IN (?, ?, ?)"), "{sql}");
        assert!(!sql.contains("order_sn ILIKE"));
        assert!(!sql.contains("oi.product_name ILIKE"));
        assert_eq!(sql.matches('?').count(), binds.len());
    }

    #[test]
    fn keyword_single_value_keeps_fuzzy_semantics() {
        // 含空格的收货人名不是批量（空格非分隔符）
        let q: OrderListQuery = serde_json::from_str(r#"{"keyword":"John Smith"}"#).unwrap();
        let (sql, _) = build_filter(&q, true).unwrap();
        assert!(sql.contains("order_sn ILIKE ?"));
        assert!(!sql.contains("order_sn IN"));

        // 尾随分隔符的单个订单号归一化为单值口径
        let q: OrderListQuery =
            serde_json::from_str(r#"{"keyword":"20260101000000000001,"}"#).unwrap();
        let (sql, _) = build_filter(&q, true).unwrap();
        assert!(sql.contains("order_sn ILIKE ?"));
        assert!(!sql.contains("order_sn IN"));
    }

    #[test]
    fn split_batch_order_sns_dedupes_trims_and_caps() {
        let binding = split_batch_order_sns(" a ，b、a;c\nd ");
        let got: Vec<&str> = binding.iter().map(String::as_str).collect();
        assert_eq!(got, vec!["a", "b", "c", "d"]);
        assert!(split_batch_order_sns("").is_empty());
        assert_eq!(split_batch_order_sns("  x  "), vec!["x".to_string()]);

        let many = (0..250)
            .map(|i| format!("SN{i}"))
            .collect::<Vec<_>>()
            .join(",");
        assert_eq!(split_batch_order_sns(&many).len(), 200);
    }

    #[test]
    fn nested_live_and_showed_filters_keep_bind_order() {
        let q: OrderListQuery = serde_json::from_str(
            r#"{"orderSubSource":"live","wechatLiveId":3,"wechatLiveRoomId":4,"wechatGoodsId":5,
                "liveShareOpenId":"open","liveSyncStatus":1,"userId":2,"isShowed":0}"#,
        )
        .unwrap();
        let (sql, binds) = build_filter(&q, true).unwrap();
        assert!(sql.contains("wechat_live_order_rel r"));
        assert!(sql.contains("comment c"));
        assert_eq!(sql.matches('?').count(), binds.len());
    }

    #[test]
    fn order_by_defaults_to_primary_key_desc() {
        let q = OrderListQuery::default();
        assert_eq!(order_by_clause(&q), " ORDER BY order_id DESC");
    }

    #[test]
    fn order_by_uses_whitelist_and_ignores_unknown() {
        let q: OrderListQuery =
            serde_json::from_str(r#"{"sortField":"addTime","sortOrder":"asc"}"#).unwrap();
        assert_eq!(order_by_clause(&q), " ORDER BY add_time ASC");

        // 未在白名单内的字段被忽略 → 回退主键降序（防注入）
        let q: OrderListQuery =
            serde_json::from_str(r#"{"sortField":"1;DROP TABLE \"order\"","sortOrder":"asc"}"#)
                .unwrap();
        assert_eq!(order_by_clause(&q), " ORDER BY order_id ASC");

        let q: OrderListQuery = serde_json::from_str(
            r#"{"sortItems":[{"field":"totalAmount","order":"desc"},{"field":"bad","order":"asc"}]}"#,
        )
        .unwrap();
        assert_eq!(order_by_clause(&q), " ORDER BY total_amount DESC");
    }

    #[test]
    fn date_parsing_matches_java_day_bounds() {
        // 2026-01-01 00:00:00 → 2026-01-31 23:59:59（本地时区；容差 ±2h 以兼容夏令时地区）
        let s = day_start_seconds("2026-01-01").unwrap();
        let e = day_end_seconds("2026-01-31").unwrap();
        let expected = 30 * 86_400 + 86_399;
        assert!(
            (expected - 7_200..=expected + 7_200).contains(&(e - s)),
            "实际跨度 {}",
            e - s
        );

        let (rs, re) = parse_range_seconds("2026-01-01,2026-01-02").unwrap();
        let expected = 86_400 + 86_399;
        assert!((expected - 7_200..=expected + 7_200).contains(&(re - rs)));

        // 只有开始日期时，结束取当日 23:59:59
        let (rs2, re2) = parse_range_seconds("2026-01-01").unwrap();
        assert_eq!(rs2, rs);
        assert_eq!(re2, day_end_seconds("2026-01-01").unwrap());

        assert!(day_start_seconds("2026-13-01").is_err());
        assert!(day_start_seconds("bad").is_err());
    }
}
