//! TD-003 拆分：order_admin 仓储子模块 —— 列表筛选构造、排序子句与日期解析助手。

use nextrade_core::entities::Order;
use nextrade_core::models::trade::order_admin::OrderListQuery;
use nextrade_core::{
    Error, Result,
};
use super::{Bind};

/// 构造 WHERE 子句（含前导空格）与绑定参数列表。
///
/// 对照 Java `OrderServiceImpl#buildQueryWrapper`；所有条件与绑定严格同序。
/// `platform_view`：平台视角（Java `HeaderUtils.getShopId() <= 0`）时附加
/// 「排除未支付拆单子单 / 已失效父单」条件；店铺、供应商、门店视角不附加。
pub(super) fn build_filter(q: &OrderListQuery, platform_view: bool) -> Result<(String, Vec<Bind>)> {
    let mut conds: Vec<String> = Vec::new();
    let mut binds: Vec<Bind> = Vec::new();

    // 软删除：orderStatus=-2 查已删除，否则查未删除
    if q.only_deleted() {
        conds.push("is_del = 1".into());
    } else {
        conds.push("is_del = 0".into());
    }

    if let Some(uid) = q.user_id {
        conds.push("user_id = ?".into());
        binds.push(Bind::I32(uid));
    }

    // 送礼物筛选（我方新增）：礼物行挂根单，子单经 parent_order_id 命中
    if let Some(is_gift) = q.is_gift {
        if is_gift == 1 {
            conds.push(
                "EXISTS (SELECT 1 FROM order_gift g WHERE g.order_id = \"order\".order_id \
                 OR g.order_id = \"order\".parent_order_id)"
                    .into(),
            );
        } else if is_gift == 0 {
            conds.push(
                "NOT EXISTS (SELECT 1 FROM order_gift g WHERE g.order_id = \"order\".order_id \
                 OR g.order_id = \"order\".parent_order_id)"
                    .into(),
            );
        }
    }

    // 送达日期筛选（我方新增，论坛帖 467744）：时段行挂根单，子单经
    // parent_order_id 命中；按时段开始时刻所在本地日筛选，商家按日备货
    if let Some(delivery_date) = non_empty(&q.delivery_date) {
        conds.push(
            "EXISTS (SELECT 1 FROM order_delivery_slot s \
             WHERE (s.order_id = \"order\".order_id OR s.order_id = \"order\".parent_order_id) \
               AND s.slot_start >= ? AND s.slot_start <= ?)"
                .into(),
        );
        binds.push(Bind::I64(day_start_seconds(delivery_date)?));
        binds.push(Bind::I64(day_end_seconds(delivery_date)?));
    }

    if let Some(ref uids) = q.tag_user_ids {
        if uids.is_empty() {
            conds.push("user_id = -1".into());
        } else {
            let placeholders = vec!["?"; uids.len()].join(", ");
            conds.push(format!("user_id IN ({placeholders})"));
            for id in uids {
                binds.push(Bind::I32(*id));
            }
        }
    }

    let statuses = q.order_status_codes();
    match statuses.len() {
        0 => {}
        1 => {
            conds.push("order_status = ?".into());
            binds.push(Bind::I32(statuses[0]));
        }
        n => {
            conds.push(format!("order_status IN ({})", vec!["?"; n].join(", ")));
            for s in &statuses {
                binds.push(Bind::I32(*s));
            }
        }
    }

    // 待发货拼团过滤【原版有·v6修复移植 B12】：查待发货（CONFIRMED=1）时
    // 仅保留无拼团记录或拼团成功（join_status=2）的订单，待成团(1)/
    // 失败(3)/已取消(4) 不进待发货列表与计数（v6
    // `OrderQueryServiceImpl.applyShippingGrouponFilter` 左联语义；
    // 此处用 EXISTS 等价表达且不产生左联重复行）。列表
    // `paginate_orders` 与计数 `count_with_status_filter` 共用本函数，
    // 口径自动一致；`status_counts` 的 GROUP BY 不带状态条件，
    // confirmed_count 由服务层单独按本过滤计数（同 v6）。
    if statuses.contains(&1) {
        conds.push(
            "(NOT EXISTS (SELECT 1 FROM groupon_promotion_record gr \
              WHERE gr.order_id = \"order\".order_id) \
              OR EXISTS (SELECT 1 FROM groupon_promotion_record gr \
              WHERE gr.order_id = \"order\".order_id AND gr.join_status = 2))"
                .into(),
        );
    }

    if q.invoice_scope == Some(true) {
        conds.push(
            "(order_status = 5 OR (invoice_data IS NOT NULL AND invoice_data <> '' AND invoice_data <> '[]'))"
                .into(),
        );
    }

    if let Some(ids) = q.order_ids.as_ref().filter(|v| !v.is_empty()) {
        conds.push(format!("order_id IN ({})", vec!["?"; ids.len()].join(", ")));
        for id in ids {
            binds.push(Bind::I32(*id));
        }
    }

    if q.include_invalid != Some(true) {
        conds.push("is_valid = 1".into());
    }

    // v6 B4：未支付拆单子单在所有视角（平台/店铺/供应商/门店）都不
    // 进列表，避免与父单重复展示金额；付清激活后子单正常出现。
    // `platform_view` 入参保留兼容调用方，不再决定本条过滤。
    let _ = platform_view;
    conds.push(
        "(parent_order_id <= 0 OR parent_order_id IS NULL OR pay_status <> 0 \
         OR is_cycle_order = 1 OR is_card_order = 1)"
            .into(),
    );

    if let Some(shop_id) = q.shop_id.filter(|v| *v > 0) {
        conds.push("shop_id = ?".into());
        binds.push(Bind::I32(shop_id));
    }

    match q.vendor_id {
        Some(-2) => conds.push("vendor_id > 0".into()),
        Some(v) if v > 0 => {
            conds.push("vendor_id = ?".into());
            binds.push(Bind::I32(v));
        }
        _ => {}
    }

    if let Some(is_settlement) = q.is_settlement.filter(|v| *v > -1) {
        conds.push("is_settlement = ?".into());
        binds.push(Bind::I32(is_settlement));
        if is_settlement == 0 {
            conds.push(
                "order_id NOT IN (SELECT order_id FROM groupon_promotion_record WHERE join_status = 1)"
                    .into(),
            );
        }
    }

    if let Some(v) = q.is_exchange_order.filter(|v| *v > -1) {
        conds.push("is_exchange_order = ?".into());
        binds.push(Bind::I32(v));
    }

    if let Some(v) = q.is_cycle_order.filter(|v| *v > -1) {
        conds.push("is_cycle_order = ?".into());
        binds.push(Bind::I32(v));
    }

    if let Some(v) = q.pay_status.filter(|v| *v != -1) {
        conds.push("pay_status = ?".into());
        binds.push(Bind::I32(v));
    }

    if let Some(v) = q.shipping_status.filter(|v| *v != -1) {
        conds.push("shipping_status = ?".into());
        binds.push(Bind::I32(v));
    }

    if let Some(v) = q.comment_status.filter(|v| *v != -1) {
        if v > 0 {
            conds.push("comment_status = ?".into());
            binds.push(Bind::I32(v));
        } else {
            // Java：comment_status = 0 且订单已完成
            conds.push("comment_status = 0 AND order_status = 5".into());
        }
    }

    if let Some(addr) = non_empty(&q.address) {
        let like = format!("%{addr}%");
        conds.push("(address ILIKE ? OR region_names ILIKE ?)".into());
        binds.push(Bind::Str(like.clone()));
        binds.push(Bind::Str(like));
    }

    if let Some(email) = non_empty(&q.email) {
        conds.push("email ILIKE ?".into());
        binds.push(Bind::Str(format!("%{email}%")));
    }

    if let Some(mobile) = non_empty(&q.mobile) {
        conds.push("mobile ILIKE ?".into());
        binds.push(Bind::Str(format!("%{mobile}%")));
    }

    if let Some(logistics_id) = q.logistics_id.filter(|v| *v > 0) {
        conds.push("logistics_id = ?".into());
        binds.push(Bind::I64(logistics_id));
    }

    if let Some(start) = non_empty(&q.add_start_time) {
        conds.push("add_time >= ?".into());
        binds.push(Bind::I64(day_start_seconds(start)?));
    }

    if let Some(end) = non_empty(&q.add_end_time) {
        conds.push("add_time <= ?".into());
        binds.push(Bind::I64(day_end_seconds(end)?));
    }

    if let Some(pay_time) = non_empty(&q.pay_time) {
        let (start, end) = parse_range_seconds(pay_time)?;
        conds.push("pay_time >= ?".into());
        binds.push(Bind::I64(start));
        conds.push("pay_time <= ?".into());
        binds.push(Bind::I64(end));
    }

    if let Some(data_type) = q.data_type {
        // PC 端日期检索：1 近30天 2 近60天 3 近365天 4 近1天（其他值不限）
        let days = match data_type {
            1 => Some(30i64),
            2 => Some(60),
            3 => Some(365),
            4 => Some(1),
            _ => None,
        };
        if let Some(days) = days {
            let now = nextrade_common::utils::now_seconds();
            conds.push("add_time >= ? AND add_time <= ?".into());
            binds.push(Bind::I64(now - days * 86_400));
            binds.push(Bind::I64(now));
        }
    }

    if let Some(mark) = q.mark.filter(|v| *v != -1) {
        conds.push("mark = ?".into());
        binds.push(Bind::I32(mark));
    }

    if let Some(pay_type_id) = q.pay_type_id {
        conds.push("pay_type_id = ?".into());
        binds.push(Bind::I32(pay_type_id));
    }

    if let Some(pay_code) = non_empty(&q.pay_code) {
        if pay_code == "balance" {
            conds.push("balance > 0".into());
        } else {
            // 按支付日志筛选已支付订单（Java 用 leftJoin + groupBy 实现同一语义）。
            // paylog.pay_status 口径：0 待支付 / 1 已支付 / 2 已退款（勿与
            // order.pay_status 的 2=已支付混用，此前误写 =2 恒查不到已付单）。
            conds.push(
                "EXISTS (SELECT 1 FROM paylog p WHERE p.order_id = \"order\".order_id \
                 AND p.order_type = 0 AND p.pay_code = ? AND p.pay_status = 1)"
                    .into(),
            );
            binds.push(Bind::Str(pay_code.to_string()));
        }
    }

    if let Some(source) = non_empty(&q.order_source) {
        let items: Vec<&str> = source
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .collect();
        if !items.is_empty() {
            conds.push(format!("order_source IN ({})", vec!["?"; items.len()].join(", ")));
            for s in items {
                binds.push(Bind::Str(s.to_string()));
            }
        }
    }

    // 微信直播归因筛选（Java 走 wechat_live_order_rel）
    let live_filter = non_empty(&q.order_sub_source).is_some()
        || q.wechat_live_id.is_some()
        || q.wechat_live_room_id.is_some()
        || q.wechat_goods_id.is_some()
        || non_empty(&q.live_share_open_id).is_some()
        || q.live_sync_status.is_some();
    if live_filter {
        let mut sub = vec!["r.order_id = \"order\".order_id".to_string()];
        if let Some(v) = non_empty(&q.order_sub_source) {
            sub.push("r.sub_source = ?".into());
            binds.push(Bind::Str(v.to_string()));
        }
        if let Some(v) = q.wechat_live_id {
            sub.push("r.wechat_live_id = ?".into());
            binds.push(Bind::I32(v));
        }
        if let Some(v) = q.wechat_live_room_id {
            sub.push("r.room_id = ?".into());
            binds.push(Bind::I32(v));
        }
        if let Some(v) = q.wechat_goods_id {
            sub.push("r.wechat_goods_id = ?".into());
            binds.push(Bind::I32(v));
        }
        if let Some(v) = non_empty(&q.live_share_open_id) {
            sub.push("r.share_open_id = ?".into());
            binds.push(Bind::Str(v.to_string()));
        }
        if let Some(v) = q.live_sync_status {
            sub.push("r.sync_status = ?".into());
            binds.push(Bind::I32(v));
        }
        conds.push(format!(
            "EXISTS (SELECT 1 FROM wechat_live_order_rel r WHERE {})",
            sub.join(" AND ")
        ));
    }

    if let Some(pid) = q.parent_order_id.filter(|v| *v > 0) {
        conds.push("parent_order_id = ?".into());
        binds.push(Bind::I32(pid));
    }

    if let Some(sn) = non_empty(&q.out_trade_no) {
        conds.push("out_trade_no ILIKE ?".into());
        binds.push(Bind::Str(format!("%{sn}%")));
    }

    // 待晒单：Java 先按 (user_id, is_showed) 取评论订单ID，再 IN 过滤；
    // 无 user_id 时 `user_id = NULL` 匹配不到任何行 → 结果为空。
    if let Some(is_showed) = q.is_showed.filter(|v| *v > -1) {
        match q.user_id {
            None => conds.push("1 = 0".into()),
            Some(uid) => {
                conds.push(
                    "EXISTS (SELECT 1 FROM comment c WHERE c.order_id = \"order\".order_id \
                     AND c.user_id = ? AND c.is_showed = ?)"
                        .into(),
                );
                binds.push(Bind::I32(uid));
                binds.push(Bind::I32(is_showed));
            }
        }
    }

    // 关键词：订单号 / 收货人 / 商品名 / 订单ID
    if let Some(kw) = non_empty(&q.keyword) {
        // 批量订单号【我方新增，论坛帖 117785766292515870】：关键词含分隔符且
        // 拆出 ≥2 个词元时，按订单号精确 IN 查询（其余筛选条件口径不变）；
        // 单值仍走下方原模糊口径（词元归一化仅去掉首尾分隔符）。
        let tokens = split_batch_order_sns(kw);
        if tokens.len() >= 2 {
            conds.push(format!(
                "order_sn IN ({})",
                vec!["?"; tokens.len()].join(", ")
            ));
            for sn in tokens {
                binds.push(Bind::Str(sn));
            }
        } else {
            let kw = tokens.first().map(String::as_str).unwrap_or(kw);
            let like = format!("%{kw}%");
            let mut parts = vec![
                "order_sn ILIKE ?".to_string(),
                "consignee ILIKE ?".to_string(),
                "EXISTS (SELECT 1 FROM order_item oi WHERE oi.order_id = \"order\".order_id \
                 AND oi.product_name ILIKE ?)"
                    .to_string(),
            ];
            binds.push(Bind::Str(like.clone()));
            binds.push(Bind::Str(like.clone()));
            binds.push(Bind::Str(like));
            // Java `eq(Order::getOrderId, keyword)`：订单ID精确匹配（非数字时跳过）
            if let Ok(id) = kw.parse::<i32>() {
                parts.push("order_id = ?".into());
                binds.push(Bind::I32(id));
            }
            conds.push(format!("({})", parts.join(" OR ")));
        }
    }

    if conds.is_empty() {
        return Ok((String::new(), binds));
    }
    Ok((format!(" WHERE {}", conds.join(" AND ")), binds))
}

/// ORDER BY 子句（含前导空格）。
///
/// Java `BaseServiceImpl#buildSortOrder`：无排序字段时按主键 `order_id` 降序；
/// 字段名经白名单映射为真实列名，防止 SQL 注入（Java 亦在找不到属性时回退主键）。
pub(super) fn order_by_clause(q: &OrderListQuery) -> String {
    let mut parts: Vec<String> = Vec::new();
    if let Some(items) = q.sort_items.as_ref().filter(|v| !v.is_empty()) {
        for it in items {
            let Some(field) = it.field.as_deref() else { continue };
            let Some(col) = sort_column(field) else { continue };
            let dir = if it.order.as_deref().is_some_and(|o| o.eq_ignore_ascii_case("asc")) {
                "ASC"
            } else {
                "DESC"
            };
            parts.push(format!("{col} {dir}"));
        }
    }
    if parts.is_empty() {
        let col = q
            .sort_field
            .as_deref()
            .and_then(sort_column)
            .unwrap_or("order_id");
        let dir = if q
            .sort_order
            .as_deref()
            .is_some_and(|o| o.eq_ignore_ascii_case("asc"))
        {
            "ASC"
        } else {
            "DESC"
        };
        parts.push(format!("{col} {dir}"));
    }
    format!(" ORDER BY {}", parts.join(", "))
}

/// 排序字段白名单：Java 属性名（驼峰）或真实列名 → 列名。
pub(super) fn sort_column(field: &str) -> Option<&'static str> {
    match field {
        "orderId" | "order_id" => Some("order_id"),
        "orderSn" | "order_sn" => Some("order_sn"),
        "userId" | "user_id" => Some("user_id"),
        "orderStatus" | "order_status" => Some("order_status"),
        "shippingStatus" | "shipping_status" => Some("shipping_status"),
        "payStatus" | "pay_status" => Some("pay_status"),
        "addTime" | "add_time" => Some("add_time"),
        "payTime" | "pay_time" => Some("pay_time"),
        "shippingTime" | "shipping_time" => Some("shipping_time"),
        "receivedTime" | "received_time" => Some("received_time"),
        "totalAmount" | "total_amount" => Some("total_amount"),
        "paidAmount" | "paid_amount" => Some("paid_amount"),
        "shopId" | "shop_id" => Some("shop_id"),
        "mark" => Some("mark"),
        "parentOrderId" | "parent_order_id" => Some("parent_order_id"),
        "commentStatus" | "comment_status" => Some("comment_status"),
        _ => None,
    }
}

/// 取非空的去空白字符串。
pub(super) fn non_empty(v: &Option<String>) -> Option<&str> {
    v.as_deref().map(str::trim).filter(|s| !s.is_empty())
}

/// 批量订单号拆分【我方新增，论坛帖 117785766292515870】：以逗号（半/全角）、
/// 顿号、分号（半/全角）、换行、回车、制表符为分隔符，去空白、去空词、去重，
/// 上限 200 个。空格**不**作分隔符——收货人姓名可含空格，单值关键词的
/// 模糊口径不得被误伤。
pub(super) fn split_batch_order_sns(keyword: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for part in keyword.split([',', '，', '、', ';', '；', '\n', '\r', '\t']) {
        let token = part.trim();
        if token.is_empty() || out.iter().any(|t| t == token) {
            continue;
        }
        out.push(token.to_string());
        if out.len() >= 200 {
            break;
        }
    }
    out
}

/// `yyyy-MM-dd` → 当日 00:00:00 秒级时间戳（服务器本地时区，对齐 Java
/// `LocalDate.atStartOfDay().atZone(ZoneId.systemDefault())`）。
pub(super) fn day_start_seconds(date: &str) -> Result<i64> {
    let (y, m, d) = parse_ymd(date)?;
    let naive = chrono::NaiveDate::from_ymd_opt(y, m, d)
        .ok_or_else(|| Error::Validation(format!("日期不合法: {date}")))?
        .and_hms_opt(0, 0, 0)
        .ok_or_else(|| Error::Validation(format!("日期不合法: {date}")))?;
    Ok(local_seconds(naive))
}

/// `yyyy-MM-dd` → 当日 23:59:59 秒级时间戳（对齐 Java `atTime(LocalTime.MAX)`）。
pub(super) fn day_end_seconds(date: &str) -> Result<i64> {
    let (y, m, d) = parse_ymd(date)?;
    let naive = chrono::NaiveDate::from_ymd_opt(y, m, d)
        .ok_or_else(|| Error::Validation(format!("日期不合法: {date}")))?
        .and_hms_opt(23, 59, 59)
        .ok_or_else(|| Error::Validation(format!("日期不合法: {date}")))?;
    Ok(local_seconds(naive))
}

/// 解析 `开始,结束` 日期区间为秒级时间戳（结束日含当日 23:59:59）。
pub(super) fn parse_range_seconds(range: &str) -> Result<(i64, i64)> {
    let mut it = range.split(',');
    let start = it
        .next()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| Error::Validation("支付时间区间格式错误".into()))?;
    let end = it.next().map(str::trim).filter(|s| !s.is_empty());
    let start_s = day_start_seconds(start)?;
    let end_s = match end {
        Some(e) => day_end_seconds(e)?,
        None => day_end_seconds(start)?,
    };
    Ok((start_s, end_s))
}

pub(super) fn parse_ymd(date: &str) -> Result<(i32, u32, u32)> {
    let mut it = date.split('-');
    let y = it.next().and_then(|v| v.trim().parse::<i32>().ok());
    let m = it.next().and_then(|v| v.trim().parse::<u32>().ok());
    let d = it.next().and_then(|v| v.trim().parse::<u32>().ok());
    match (y, m, d) {
        (Some(y), Some(m), Some(d)) => Ok((y, m, d)),
        _ => Err(Error::Validation(format!("日期格式应为 yyyy-MM-dd: {date}"))),
    }
}

/// 本地时区的 naive 时间 → 秒级时间戳。
pub(super) fn local_seconds(naive: chrono::NaiveDateTime) -> i64 {
    use chrono::TimeZone;
    match nextrade_core::time::platform_offset().from_local_datetime(&naive) {
        chrono::LocalResult::Single(dt) => dt.timestamp(),
        chrono::LocalResult::Ambiguous(dt, _) => dt.timestamp(),
        chrono::LocalResult::None => naive.and_utc().timestamp(),
    }
}
