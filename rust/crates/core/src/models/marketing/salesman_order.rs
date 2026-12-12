//! 分销业绩订单（marketing::salesman_order）DTO / VO / 纯逻辑。
//!
//! 对应原 Java：
//! - admin `com.nextrade.adminapi.controller.salesman.SalesmanOrderController`
//!   （`@RequestMapping("/adminapi/salesman/order")`，3 个端点）
//! - public `com.nextrade.api.controller.salesman.SalesmanOrderController`
//!   （`@RequestMapping("/api/salesman/order")`，1 个端点 `list`）
//! - `SalesmanOrderServiceImpl` + `SalesmanOrderPageQuery` /
//!   `SalesmanOrderSettlementDTO` / `SalesmanOrderVO` / `SalesmanOrderStatus`
//!
//! 表：`salesman_order`（12 列，实体 `entities::SalesmanOrder`）；只读关联
//! `order`（取 `order_sn`、按 `order.add_time` 过滤时间类型）。
//!
//! # 端点（4）
//! admin：`GET /adminapi/salesman/order/list`、`POST batch`、`POST settlement`；
//! public：`GET /api/salesman/order/list`（当前分销员业绩订单）。
//!
//! # 与 Java 的差异（uncertain_points）
//! 1. `settlement`：Java `manualSettle` 仅对 `status=0` 记录按订单去重后调用
//!    订单域 `settlement(orderId, 1)`（标记已结算 + 累加业绩额 + 发放佣金 +
//!    触发升级）。Rust 简化为「`status: 0 → 1` 且写 `settlement_time=now`」，
//!    佣金账户 / 等级升级等跨域副作用未迁移（订单域结算服务当前无对应入口）。
//! 2. `batch`：Java 继承 `BaseServiceImpl#batch`（仅 `del`）；本实现仍支持
//!    `type=del` 物理删除（`salesman_order` 无逻辑删除列）。
//! 3. `list`：Java 先查店铺全部订单再 `IN (shopOrderIds)`（大表风险），并按
//!    `timeType` 分别过滤下单/支付/收货时间；Rust 改为 join 过滤（见服务层），
//!    `isExport` 忽略（无 Excel 依赖）。
//! 4. `VO` 为精简子集：Java 内嵌 `salesman` / `userOrder` / `userOrderItem` /
//!    `salesmanProductData` 解析等；Rust 只返回订单主字段 + `order_sn`。
//!
//! # 金额：`amount` / `order_amount` 为 `Decimal`。

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

/// 分销业绩订单状态（Java `SalesmanOrderStatus`，数值与文案逐字）。
pub const STATUS_UNSETTLED: i32 = 0;
pub const STATUS_SETTLED: i32 = 1;
pub const STATUS_INVALID: i32 = 2;
pub const MSG_STATUS_UNSETTLED: &str = "待结算";
pub const MSG_STATUS_SETTLED: &str = "已结算";
pub const MSG_STATUS_INVALID: &str = "已失效";

pub const MSG_ID_REQUIRED: &str = "id不能为空";
pub const MSG_IDS_REQUIRED: &str = "请选择要结算的记录";
pub const MSG_ORDER_NOT_FOUND: &str = "分销业绩订单不存在";
/// 分页默认值（Java `BasePage`）。
pub const DEFAULT_PAGE_SIZE: u64 = 15;
pub const MAX_PAGE_SIZE: u64 = 100;

/// 状态文案（Java `SalesmanOrderStatus#getDescription`）。
#[must_use]
pub fn status_text(status: Option<i32>) -> String {
    match status {
        Some(STATUS_UNSETTLED) => MSG_STATUS_UNSETTLED.into(),
        Some(STATUS_SETTLED) => MSG_STATUS_SETTLED.into(),
        Some(STATUS_INVALID) => MSG_STATUS_INVALID.into(),
        _ => String::new(),
    }
}

/// 业绩订单列表查询（Java `SalesmanOrderPageQuery`）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SalesmanOrderListQuery {
    pub order_sn: Option<String>,
    /// `-1` 表示全部（Java `status != -1` 才过滤）
    pub status: Option<i32>,
    /// 时间类型：1 下单 / 2 支付 / 3 收货（Java `timeType`）
    pub time_type: Option<i32>,
    pub order_time_start: Option<String>,
    pub order_time_end: Option<String>,
    pub is_export: Option<i32>,
    pub range: Option<String>,
    /// 勾选的业绩记录 ID（仅导出使用；`ids=1,2,3` 逗号串或重复参数均可）
    #[serde(default, deserialize_with = "de_ids")]
    pub ids: Option<Vec<i32>>,
    pub salesman_id: Option<i32>,
    pub page: Option<u64>,
    #[serde(rename = "pageSize", alias = "size")]
    pub page_size: Option<u64>,
    pub sort_field: Option<String>,
    pub sort_order: Option<String>,
}

/// 人工结算入参（Java `SalesmanOrderSettlementDTO`）。
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SalesmanOrderSettlementDTO {
    pub ids: Option<Vec<i32>>,
}

/// 单 ID / 批量通用入参（Java `OperateDTO` / `BatchDTO`）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OperateDTO {
    pub id: Option<i32>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BatchDTO {
    pub ids: Option<Vec<i32>>,
    #[serde(default)]
    pub r#type: Option<String>,
}

/// 业绩订单 VO（Java `SalesmanOrderVO` 精简子集，见差异 4）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SalesmanOrderVO {
    pub salesman_order_id: i32,
    pub order_id: Option<i32>,
    pub order_sn: Option<String>,
    pub salesman_id: Option<i32>,
    pub amount: Option<Decimal>,
    pub status: Option<i32>,
    pub status_text: String,
    pub add_time: String,
    pub item_id: Option<i32>,
    pub order_amount: Option<Decimal>,
    pub settlement_time: Option<i32>,
    pub product_id: Option<i32>,
}

/// Unix 秒 → `yyyy-MM-dd HH:mm:ss`（东八区；0/None → 空串）。
#[must_use]
pub fn format_time(secs: Option<i32>) -> String {
    use chrono::TimeZone;
    let Some(secs) = secs else {
        return String::new();
    };
    if secs == 0 {
        return String::new();
    }
    chrono::FixedOffset::east_opt(8 * 3600)
        .and_then(|tz| tz.timestamp_opt(i64::from(secs), 0).single())
        .map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string())
        .unwrap_or_default()
}

/// `yyyy-MM-dd` / `yyyy-MM-dd HH:mm:ss` → Unix 秒（东八区；非法 → None）。
#[must_use]
pub fn parse_time(raw: Option<&str>) -> Option<i64> {
    use chrono::TimeZone;
    let text = raw.map(str::trim).filter(|s| !s.is_empty())?;
    let tz = chrono::FixedOffset::east_opt(8 * 3600)?;
    if let Ok(dt) = chrono::NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S") {
        return tz.from_local_datetime(&dt).single().map(|v| v.timestamp());
    }
    let date = chrono::NaiveDate::parse_from_str(text, "%Y-%m-%d").ok()?;
    tz.from_local_datetime(&date.and_hms_opt(0, 0, 0)?)
        .single()
        .map(|v| v.timestamp())
}


/// `ids` 查询参数解析：逗号串（`ids=1,2`）/ 单值 / JSON 数组均可，
/// 非法片段忽略、去重保序（v6 export 对 ids distinct）。
fn de_ids<'de, D>(deserializer: D) -> Result<Option<Vec<i32>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Raw {
        List(Vec<i32>),
        Text(String),
        Num(i32),
    }
    let raw = Option::<Raw>::deserialize(deserializer)?;
    let mut out: Vec<i32> = Vec::new();
    let mut push = |v: i32| {
        if v > 0 && !out.contains(&v) {
            out.push(v);
        }
    };
    match raw {
        None => return Ok(None),
        Some(Raw::List(list)) => list.into_iter().for_each(&mut push),
        Some(Raw::Num(n)) => push(n),
        Some(Raw::Text(text)) => text
            .split(',')
            .filter_map(|p| p.trim().parse::<i32>().ok())
            .for_each(&mut push),
    }
    Ok(if out.is_empty() { None } else { Some(out) })
}

// ————————————————— 业绩结算 Excel 导出（原版有 · v5.8.68） —————————————————
//
// v6 `SalesmanOrderExportVO` 11 列（审计称 10 列，实测字段 11 个，
// 以原版源码为准）：列名/顺序/显示文字与后台业绩结算列表一致。

/// 导出表头（v6 ExportVO 顺序）。
pub const EXPORT_HEADERS: [&str; 11] = [
    "订单号", "成交金额", "分销员", "客户", "收益类型", "收益组成",
    "所属分组", "收益", "结算方式", "结算状态", "退款时间",
];

/// 单次导出上限（v6 `EXPORT_MAX_ROWS`）。
pub const EXPORT_MAX_ROWS: usize = 10_000;
pub const MSG_EXPORT_EMPTY: &str = "没有可导出的记录";

/// 金额两位小数文本（v6 scaleMoney HALF_UP；build_xlsx 为文本单元格）。
#[must_use]
pub fn format_money(value: Option<Decimal>) -> String {
    use rust_decimal::RoundingStrategy;
    value
        .map(|v| format!("{:.2}", v.round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero)))
        .unwrap_or_default()
}

/// 结算方式文案：有结算快照时 settlementType=1 系统结算、其余人工结算，
/// 无快照/解析失败 "--"（v6 buildExportList 口径）。
#[must_use]
pub fn settlement_type_text(settlement_data: Option<&str>) -> String {
    let Some(raw) = settlement_data.map(str::trim).filter(|s| !s.is_empty()) else {
        return "--".into();
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(raw) else {
        return "--".into();
    };
    match v.get("settlementType").and_then(serde_json::Value::as_i64) {
        Some(1) => "系统结算".into(),
        Some(_) => "人工结算".into(),
        None => "--".into(),
    }
}

/// 收益组成文案（v6 buildExportProfitComposition）：解析
/// salesman_product_data 快照的 commissionData，按快照分销员等级
/// （无快照等级用当前等级）匹配佣金率；父级记录（orderSaleType=2）
/// 用 downSalesmanRate；commissionType=3 为固定金额，其余为比例。
#[must_use]
pub fn profit_composition(
    product_data: Option<&str>,
    current_level: Option<i32>,
    amount_unit: &str,
) -> String {
    let Some(raw) = product_data.map(str::trim).filter(|s| !s.is_empty()) else {
        return "--".into();
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(raw) else {
        return "--".into();
    };
    let Some(commission) = v.get("commissionData").and_then(|c| c.as_array()) else {
        return "--".into();
    };
    let snapshot = v.get("salesman");
    let match_level = snapshot
        .and_then(|s| s.get("level"))
        .and_then(serde_json::Value::as_i64)
        .map(|n| n as i32)
        .or(current_level);
    let Some(match_level) = match_level else { return "--".into() };
    let is_parent = snapshot
        .and_then(|s| s.get("orderSaleType"))
        .and_then(serde_json::Value::as_i64)
        == Some(2);
    let mut rate: Option<String> = None;
    for item in commission {
        let Some(levels) = item.get("levelArr").and_then(|l| l.as_array()) else { continue };
        for level in levels {
            if level.get("level").and_then(serde_json::Value::as_i64) == Some(i64::from(match_level)) {
                let key = if is_parent { "downSalesmanRate" } else { "rate" };
                rate = level.get(key).and_then(|r| match r {
                    serde_json::Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
                    serde_json::Value::Number(n) => Some(n.to_string()),
                    _ => None,
                });
            }
        }
    }
    let Some(rate) = rate else { return "--".into() };
    if v.get("commissionType").and_then(serde_json::Value::as_i64) == Some(3) {
        format!("{rate}{amount_unit}（按实付金额计算）")
    } else {
        format!("比例{rate}%（按实付金额计算）")
    }
}

/// 昵称优先、无昵称取用户名、都没有 "-"（v6 客户列口径）。
#[must_use]
pub fn display_name(nickname: Option<&str>, username: Option<&str>) -> String {
    [nickname, username]
        .into_iter()
        .flatten()
        .map(str::trim)
        .find(|s| !s.is_empty())
        .unwrap_or("-")
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_texts_match_java_enum() {
        assert_eq!(status_text(Some(0)), "待结算");
        assert_eq!(status_text(Some(1)), "已结算");
        assert_eq!(status_text(Some(2)), "已失效");
        assert_eq!(status_text(None), "");
    }

    #[test]
    fn time_helpers_match_java() {
        assert_eq!(format_time(Some(1_700_000_000)), "2023-11-15 06:13:20");
        assert_eq!(format_time(Some(0)), "");
        assert_eq!(parse_time(Some("2023-11-15")), Some(1_699_977_600));
        assert_eq!(parse_time(Some("bad")), None);
    }

    #[test]
    fn vo_serializes_camel_case() {
        let vo = SalesmanOrderVO {
            salesman_order_id: 3,
            order_sn: Some("SN1".into()),
            amount: Some("10.00".parse().unwrap()),
            status_text: status_text(Some(1)),
            ..Default::default()
        };
        let json = serde_json::to_value(&vo).unwrap();
        assert_eq!(json["salesmanOrderId"], 3);
        assert_eq!(json["orderSn"], "SN1");
        assert_eq!(json["amount"], "10.00");
        assert_eq!(json["statusText"], "已结算");
    }

    #[test]
    fn settlement_dto_requires_ids() {
        let d: SalesmanOrderSettlementDTO = serde_json::from_str(r#"{"ids":[1,2]}"#).unwrap();
        assert_eq!(d.ids, Some(vec![1, 2]));
        assert_eq!(MSG_IDS_REQUIRED, "请选择要结算的记录");
    }

    #[test]
    fn export_headers_match_v6_vo_order() {
        assert_eq!(EXPORT_HEADERS.len(), 11);
        assert_eq!(EXPORT_HEADERS[0], "订单号");
        assert_eq!(EXPORT_HEADERS[10], "退款时间");
        assert_eq!(EXPORT_MAX_ROWS, 10_000);
    }

    #[test]
    fn ids_query_parses_comma_and_dedups() {
        // axum Query 走 serde_urlencoded，ids=3,1,3 到达反序列化器即逗号串
        let q: SalesmanOrderListQuery =
            serde_json::from_str(r#"{"ids":"3,1,3","status":0}"#).unwrap();
        assert_eq!(q.ids, Some(vec![3, 1]));
        let q2: SalesmanOrderListQuery = serde_json::from_str(r#"{"ids":[2,2,5]}"#).unwrap();
        assert_eq!(q2.ids, Some(vec![2, 5]));
        let q3: SalesmanOrderListQuery = serde_json::from_str(r#"{}"#).unwrap();
        assert_eq!(q3.ids, None);
    }

    #[test]
    fn profit_composition_matches_v6_rules() {
        let data = r#"{"commissionType":1,"salesman":{"level":2,"orderSaleType":1},"commissionData":[{"levelArr":[{"level":1,"rate":"5","downSalesmanRate":"2"},{"level":2,"rate":"10","downSalesmanRate":"3"}]}]}"#;
        assert_eq!(profit_composition(Some(data), Some(1), "元"), "比例10%（按实付金额计算）");
        let parent = data.replace(r#""orderSaleType":1"#, r#""orderSaleType":2"#);
        assert_eq!(profit_composition(Some(&parent), None, "元"), "比例3%（按实付金额计算）");
        let fixed = data.replace(r#""commissionType":1"#, r#""commissionType":3"#);
        assert_eq!(profit_composition(Some(&fixed), None, "元"), "10元（按实付金额计算）");
        assert_eq!(profit_composition(None, Some(1), "元"), "--");
        assert_eq!(profit_composition(Some("bad"), Some(1), "元"), "--");
    }

    #[test]
    fn settlement_and_money_texts() {
        assert_eq!(settlement_type_text(Some(r#"{"settlementType":1}"#)), "系统结算");
        assert_eq!(settlement_type_text(Some(r#"{"settlementType":2}"#)), "人工结算");
        assert_eq!(settlement_type_text(None), "--");
        assert_eq!(format_money(Some("1.005".parse().unwrap())), "1.01");
        assert_eq!(format_money(None), "");
        assert_eq!(display_name(Some(""), Some("user1")), "user1");
        assert_eq!(display_name(None, None), "-");
    }
}
