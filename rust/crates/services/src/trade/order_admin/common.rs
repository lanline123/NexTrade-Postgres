//! TD-003 拆分：order_admin 服务子模块 —— 共享助手：状态判定、文案、解析与售后单号等跨组共用小函数。

use std::collections::HashSet;
use nextrade_common::utils;
use nextrade_core::entities::Order;
use nextrade_core::models::trade::order_admin::{
    aftersales_status, order_type, OrderStatus, OrderVO,
};

/// 订单类型「不支持售后」的取值（Java `OrderType.getNoAfterSalesType`：7 付费商品、8 卡密）。
pub(super) fn is_no_aftersales_type(order_type: Option<i32>) -> bool {
    matches!(order_type, Some(7 | 8))
}

/// 预约订单（Java `OrderType.isReservationOrder`：9 预约到店、10 预约上门）。
pub(super) fn is_reservation_order(order_type: Option<i32>) -> bool {
    matches!(order_type, Some(order_type::RESERVATION_STORE | order_type::RESERVATION_HOME))
}

/// 同城配送（Java `OrderDeliveryTypeEnum.SAME_CITY`，`order.shipping_type_id == 3`）。
pub(super) fn is_same_city(shipping_type_id: i32) -> bool {
    shipping_type_id == 3
}

/// 门店状态文案（Java `ShopType.getTypeName`：1 开业 4 停业 10 打烊）。
pub(super) fn shop_status_text(status: Option<i32>) -> String {
    match status {
        Some(1) => "开业".into(),
        Some(4) => "停业".into(),
        Some(10) => "打烊".into(),
        _ => String::new(),
    }
}

/// 秒级时间戳 → `yyyy-MM-dd HH:mm:ss`（Java `TigUtils.handelTime`：0 或负数返回空串）。
pub(super) fn fmt_time(secs: i32) -> String {
    if secs <= 0 {
        return String::new();
    }
    use chrono::TimeZone;
    match nextrade_core::time::platform_offset().timestamp_opt(i64::from(secs), 0) {
        chrono::LocalResult::Single(dt) => dt.format("%Y-%m-%d %H:%M:%S").to_string(),
        _ => String::new(),
    }
}

/// JSON 数组字符串 → `Vec<i32>`（对应 Java `JsonUtil.jsonToList`，非法时返回空表）。
pub(super) fn parse_i32_list(raw: &str) -> Vec<i32> {
    serde_json::from_str::<Vec<i32>>(raw).unwrap_or_default()
}

/// JSON 数组字符串 → `Vec<String>`。
pub(super) fn parse_string_list(raw: &str) -> Vec<String> {
    serde_json::from_str::<Vec<String>>(raw).unwrap_or_default()
}

/// 解析 JSON 对象字符串（非法返回 None）。
pub(super) fn parse_json(raw: &str) -> Option<serde_json::Value> {
    serde_json::from_str::<serde_json::Value>(raw).ok()
}

/// 解析收货人信息 JSON；`regionName` 为空且 `regionNames` 非空时按 Java 逻辑补全。
pub(super) fn parse_address_data(raw: Option<&str>) -> Option<serde_json::Value> {
    let mut v = parse_json(raw?)?;
    if !v.is_object() {
        return Some(v);
    }
    let region_name_blank = v
        .get("regionName")
        .and_then(serde_json::Value::as_str)
        .is_none_or(|s| s.trim().is_empty());
    if region_name_blank {
        let joined = v
            .get("regionNames")
            .and_then(serde_json::Value::as_array)
            .map(|arr| {
                arr.iter()
                    .filter_map(serde_json::Value::as_str)
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .unwrap_or_default();
        if !joined.is_empty() {
            v["regionName"] = serde_json::Value::String(joined);
        }
    }
    Some(v)
}

/// 订单状态名（按订单类型/配送类型选择枚举，对齐 Java `list`/`OrderVO` 构造）。
pub(super) fn order_status_name(order: &Order) -> String {
    let code = order.order_status;
    if is_reservation_order(order.order_type) {
        OrderStatus::reservation_name(code).to_string()
    } else if is_same_city(order.shipping_type_id) {
        OrderStatus::same_city_name(code).to_string()
    } else {
        OrderStatus::name_of(code)
    }
}

/// `OrderVO.afterSalesIng`（售后中标记）的状态口径：进行中集合
/// （`in_progress_statuses`，含换货 8/9）+ 供应商待审核/待收货（21/22）——
/// 对商家/平台视角两者同为「售后未完结」，故展示口径合并；终态
/// （驳回 3 / 完成 6 / 取消 7）不亮标记。
pub(super) fn aftersales_ing_statuses() -> Vec<i32> {
    let mut v = aftersales_status::in_progress_statuses().to_vec();
    v.push(aftersales_status::WAIT_FOR_SUPPLIER_AUDIT);
    v.push(aftersales_status::WAIT_FOR_SUPPLIER_RECEIPT);
    v
}

/// 售后单号：`yyyyMMddHHmmss` + 5 位数字（Java
/// `LocalDateTime.now().format("yyyyMMddHHmmss") + RandomUtil.randomNumbers(5)`）。
///
/// Rust 侧未引入 \"rand\" 依赖，后缀由「毫秒时间戳 + 订单号」派生，保证同一订单
/// 重复申请时不会生成相同单号。
pub(super) fn aftersales_sn(order_id: i32, now_secs: i32) -> String {
    use chrono::TimeZone;
    let ts = nextrade_core::time::platform_offset()
        .timestamp_opt(i64::from(now_secs), 0)
        .single()
        .map(|dt| dt.format("%Y%m%d%H%M%S").to_string())
        .unwrap_or_default();
    let suffix = (utils::now_millis() + i64::from(order_id)).rem_euclid(100_000);
    format!("{ts}{suffix:05}")
}

/// 去重后的 i32 列表（保持首次出现顺序）。
pub(super) fn distinct_i32<I: Iterator<Item = i32>>(it: I) -> Vec<i32> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for v in it {
        if seen.insert(v) {
            out.push(v);
        }
    }
    out
}
