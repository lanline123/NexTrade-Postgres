//! 预约/自提改约（原版有·v5.8.67；v6 后端不在可见源码，口径自研）。
//!
//! # v6 实证与我方口径分界
//!
//! 实证（契约层）：三端点路径、DTO/VO 字段、`availableActions.reschedule`
//! / `reschedulePickup`、成功回传形态、买家端可选时段只下发可选档
//! （见 core `models::trade::reschedule` 模块头）。
//!
//! 自研（v6 无实证，逐条明示）：
//! 1. **状态门**：仅未履约可改——`order_status ∈ {0 待支付, 1 已确认
//!    待发货}` 且 `shipping_status = 0` 且未删除/有效；自提另要求
//!    `shipping_method = 2`、自提单未核销（`check_time` 为空/0）、
//!    门店自提模板开启选时（`pickup_time_status = 1` 且时段表非空，
//!    与结算页选时同源）；预约另要求存在 `order_reservations` 行。
//! 2. **时段容量（预约）**：释放旧占 + 重占新时段同事务。顺序为
//!    先守卫占用新时段（`total_stock - used_stock >= 数量`，无库存行
//!    = 未开放）、成功后才释放旧时段——新时段满时整事务回滚，旧占
//!    原样保留，不存在「先放后抢不到」的中间态。改回同一日期+时段
//!    为幂等空操作（不计次数、不写日志）。
//! 3. **次数上限**：默认每单每类（预约/自提分开计）最多 3 次，
//!    配置 `orderRescheduleMaxCount`（0 = 关闭改约）；计数落
//!    `order_reschedule_log` 行数（兼审计），订单行 `FOR UPDATE`
//!    串行化并发改约，计数与写入同事务。
//! 4. **截止时间**：原时段开始前默认 2 小时截止改约，配置
//!    `orderRescheduleDeadlineHours`（0 = 开始前均可改）；新时段
//!    开始必须在未来，自提另叠加模板 `appointmentTime` 提前量
//!    （与结算页 `filterDayList` 同口径：h/m 为提前分钟、d 为提前天数）。
//! 5. **自提时间落点**：`order_pickup_item.expect_pickup_time`
//!    （实体早已存在但此前无写入方——结算提交的 `expectPickupTime`
//!    在我方建单链被丢弃，存量自提单原值可能为空；改约时 upsert
//!    补齐，文案 `yyyy-MM-dd HH:mm - HH:mm` 对齐 v6 成功回传）。
//!    自提时段无容量模型（v6 亦只有 `enable` 标记），只校验时段
//!    命中门店模板时段表。
//! 6. **预约可选时段端点** `GET /o2o/OrderReservation/rescheduleTimes`
//!    为我方新增（v6 弹层复用结算 `getStockCalendar`；我方该端点
//!    现行只下发按日汇总、无时段级数据），订单级口径：门店/SKU/
//!    数量取订单预约行，当前时段可用量含本单占用回加。
//!
//! 每次成功改约同事务写 `order_reschedule_log` + `order_log`
//! （买家操作留痕，后台订单详情可见）。

use std::collections::HashMap;
use std::sync::Arc;

use chrono::{Duration, NaiveDate, NaiveDateTime, NaiveTime};
use nextrade_core::entities::Order;
use nextrade_core::models::marketing::groupon_promotion_item::is_reservation_product;
use nextrade_core::models::trade::order::OrderVO;
use nextrade_core::models::trade::reschedule::{
    OrderRescheduleDTO, PickupRescheduleDTO, PickupRescheduleDateVO,
    PickupRescheduleResultVO, PickupRescheduleSlotVO, PickupRescheduleTimesVO,
    ReservationRescheduleDateVO, ReservationRescheduleSlotVO,
    ReservationRescheduleTimesVO, RescheduleResultVO,
};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 改约次数上限配置键（我方新增；缺失/非法取默认）。
pub const CFG_RESCHEDULE_MAX_COUNT: &str = "orderRescheduleMaxCount";
/// 改约截止提前小时数配置键（我方新增；缺失/非法取默认）。
pub const CFG_RESCHEDULE_DEADLINE_HOURS: &str = "orderRescheduleDeadlineHours";
/// 默认每单每类最多改约次数。
pub const DEFAULT_MAX_COUNT: i64 = 3;
/// 默认原时段开始前截止小时数。
pub const DEFAULT_DEADLINE_HOURS: i64 = 2;
/// 可选时段下发天数（自提/预约共用）。
pub const TIMES_WINDOW_DAYS: i64 = 7;

/// 改约类别（`order_reschedule_log.kind`）。
pub mod kind {
    /// 预约改约。
    pub const RESERVATION: i32 = 1;
    /// 自提改约。
    pub const PICKUP: i32 = 2;
}

/// 生效改约策略（配置解析结果）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReschedulePolicy {
    pub max_count: i64,
    pub deadline_hours: i64,
}

impl Default for ReschedulePolicy {
    fn default() -> Self {
        Self {
            max_count: DEFAULT_MAX_COUNT,
            deadline_hours: DEFAULT_DEADLINE_HOURS,
        }
    }
}

/// 解析策略配置：非负整数才生效（0 合法：次数 0 = 关闭改约，
/// 截止 0 = 原时段开始前均可改），缺失/非法/负数回默认。
#[must_use]
pub fn parse_policy(max_raw: Option<&str>, deadline_raw: Option<&str>) -> ReschedulePolicy {
    let parse = |raw: Option<&str>, default: i64| {
        raw.and_then(|s| s.trim().parse::<i64>().ok())
            .filter(|v| *v >= 0)
            .unwrap_or(default)
    };
    ReschedulePolicy {
        max_count: parse(max_raw, DEFAULT_MAX_COUNT),
        deadline_hours: parse(deadline_raw, DEFAULT_DEADLINE_HOURS),
    }
}

/// 未履约状态门（纯函数）：待支付/已确认待发货、未发货、未删除、有效。
#[must_use]
pub fn gate_unfulfilled(
    order_status: i32,
    shipping_status: i32,
    is_del: i32,
    is_valid: i32,
) -> bool {
    matches!(order_status, 0 | 1) && shipping_status == 0 && is_del == 0 && is_valid == 1
}

/// 次数门（纯函数）：已改次数 < 上限才可再改。
#[must_use]
pub fn check_count(used: i64, max: i64) -> bool {
    used < max
}

/// 截止门（纯函数）：当前时刻须早于「原时段开始 − 截止小时数」；
/// 原时段不可解析（存量自提单原值为空）时不设原时段截止。
#[must_use]
pub fn check_deadline(
    now: NaiveDateTime,
    original_start: Option<NaiveDateTime>,
    deadline_hours: i64,
) -> bool {
    match original_start {
        Some(start) => now < start - Duration::hours(deadline_hours.max(0)),
        None => true,
    }
}

/// 新时段门（纯函数）：新时段开始须在「当前 + 提前量」之后。
#[must_use]
pub fn check_new_slot(
    now: NaiveDateTime,
    new_start: NaiveDateTime,
    advance_minutes: i64,
) -> bool {
    new_start > now + Duration::minutes(advance_minutes.max(0))
}

/// 时段换占计划（纯函数，容量/原子性逻辑层）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SwapPlan {
    /// 改回同一日期+时段：幂等空操作，不动占用、不计次数。
    Noop,
    /// 新时段余量够：同事务先占新、后放旧。
    Swap,
    /// 新时段余量不足（含未开放）：整单拒绝，旧占原样保留。
    Full,
}

/// 换占判定：`available_excluding_self` 为新时段扣除他人占用后的
/// 可用名额（本单旧占不在新时段内时即 `total - used`）。
#[must_use]
pub fn plan_swap(same_slot: bool, available_excluding_self: i32, quantity: i32) -> SwapPlan {
    if same_slot {
        SwapPlan::Noop
    } else if available_excluding_self >= quantity.max(1) {
        SwapPlan::Swap
    } else {
        SwapPlan::Full
    }
}

/// 解析 `yyyy-MM-dd` + `HH:mm` 为时刻（纯函数）。
#[must_use]
pub fn slot_datetime(date: &str, time: &str) -> Option<NaiveDateTime> {
    let d = NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d").ok()?;
    let t = NaiveTime::parse_from_str(time.trim(), "%H:%M").ok()?;
    Some(d.and_time(t))
}

/// 解析自提原值文案（纯函数）：兼容 `yyyy-MM-dd HH:mm - HH:mm`、
/// `yyyy-MM-dd HH:mm-HH:mm` 与无日期的 `HH:mm - HH:mm`；
/// 返回（日期, 开始, 结束），缺失段为空串。
#[must_use]
pub fn parse_expect_pickup_time(raw: &str) -> (String, String, String) {
    let raw = raw.trim();
    if raw.is_empty() {
        return (String::new(), String::new(), String::new());
    }
    let (date, rest) = match raw.split_once(' ') {
        Some((d, r)) if NaiveDate::parse_from_str(d, "%Y-%m-%d").is_ok() => {
            (d.to_string(), r.trim())
        }
        _ => (String::new(), raw),
    };
    let mut parts = rest.split('-').map(str::trim);
    let start = parts.next().unwrap_or_default().to_string();
    let end = parts.next().unwrap_or_default().to_string();
    let valid = |s: &str| NaiveTime::parse_from_str(s, "%H:%M").is_ok();
    (
        date,
        if valid(&start) { start } else { String::new() },
        if valid(&end) { end } else { String::new() },
    )
}

/// 自提模板时段表（`shop_pickup_tpl.pickup_time_json` 解析结果）。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PickupTplSlots {
    /// (startTime, endTime) 列表，保模板序。
    pub slots: Vec<(String, String)>,
    /// 提前量分钟（appointmentTime h/m）。
    pub advance_minutes: i64,
    /// 提前天数（appointmentTime d）。
    pub advance_days: i64,
}

/// 解析自提模板 JSON（纯函数）：形态
/// `{timeList:[{startTime,endTime}], appointmentTime:{timeNum,timeUnit}}`
/// （结算页与后台设置同源）。非法时段行丢弃，整体非法返回空表。
#[must_use]
pub fn parse_pickup_tpl(raw: Option<&str>) -> PickupTplSlots {
    let mut out = PickupTplSlots::default();
    let Some(v) = raw.and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok()) else {
        return out;
    };
    if let Some(list) = v.get("timeList").and_then(|x| x.as_array()) {
        for item in list {
            let start = item.get("startTime").and_then(|x| x.as_str()).unwrap_or("");
            let end = item.get("endTime").and_then(|x| x.as_str()).unwrap_or("");
            if NaiveTime::parse_from_str(start, "%H:%M").is_ok()
                && NaiveTime::parse_from_str(end, "%H:%M").is_ok()
                && start < end
            {
                out.slots.push((start.to_string(), end.to_string()));
            }
        }
    }
    if let Some(appt) = v.get("appointmentTime") {
        let num = appt.get("timeNum").and_then(serde_json::Value::as_i64).unwrap_or(0).max(0);
        match appt.get("timeUnit").and_then(|x| x.as_str()).unwrap_or("") {
            "h" => out.advance_minutes = num * 60,
            "m" => out.advance_minutes = num,
            "d" => out.advance_days = num,
            _ => {}
        }
    }
    out
}

/// 构建自提可选日期列表（纯函数）：未来 `TIMES_WINDOW_DAYS` 天内、
/// 满足提前天数/提前量且未开始的时段才下发（买家端口径）；
/// 无可选时段的日期整日不下发。
#[must_use]
pub fn build_pickup_date_list(
    now: NaiveDateTime,
    tpl: &PickupTplSlots,
) -> Vec<PickupRescheduleDateVO> {
    let mut out = Vec::new();
    for offset in 0..TIMES_WINDOW_DAYS {
        if offset < tpl.advance_days {
            continue;
        }
        let date = now.date() + Duration::days(offset);
        let date_str = date.format("%Y-%m-%d").to_string();
        let time_list: Vec<PickupRescheduleSlotVO> = tpl
            .slots
            .iter()
            .filter(|(start, _)| {
                slot_datetime(&date_str, start)
                    .is_some_and(|dt| check_new_slot(now, dt, tpl.advance_minutes))
            })
            .map(|(start, end)| PickupRescheduleSlotVO {
                start_time: start.clone(),
                end_time: end.clone(),
                enable: true,
                expired: false,
            })
            .collect();
        if !time_list.is_empty() {
            out.push(PickupRescheduleDateVO {
                date: date_str,
                time_list,
            });
        }
    }
    out
}

fn now_local() -> NaiveDateTime {
    nextrade_core::time::platform_now_naive()
}

fn biz(msg: &str) -> Error {
    Error::biz(1001, msg.to_string())
}

/// 订单头行（改约事务内锁定读取）。
#[derive(Debug, sqlx::FromRow)]
struct OrderHead {
    order_sn: String,
    user_id: i32,
    order_status: i32,
    shipping_status: i32,
    shipping_method: i32,
    is_del: i32,
    is_valid: i32,
    shop_id: i32,
}

/// admin 改约记录行（FIX2-B 订单详情展示）。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RescheduleLogVO {
    pub id: i32,
    pub order_id: i32,
    /// 1 预约改约 / 2 自提改约。
    pub kind: i32,
    pub kind_label: String,
    pub old_value: String,
    pub new_value: String,
    pub user_id: i32,
    /// unix 秒（前端格式化）。
    pub add_time: i32,
}

/// 改约类别文案（纯函数）。
#[must_use]
pub fn kind_label(k: i32) -> &'static str {
    match k {
        kind::RESERVATION => "预约改约",
        kind::PICKUP => "自提改约",
        _ => "改约",
    }
}

/// admin 查看改约记录的作用域判定（纯函数）：平台放行（scope=None）；
/// 店铺账号仅本店订单；scope=Some(0) 为供应商哨兵，恒拒绝。
#[must_use]
pub fn admin_log_scope_allows(shop_scope: Option<i32>, order_shop_id: i32) -> bool {
    match shop_scope {
        None => true,
        Some(scope) => scope > 0 && scope == order_shop_id,
    }
}

/// 预约改约服务。
#[derive(Clone)]
pub struct RescheduleService {
    repos: Arc<Repositories>,
}

impl RescheduleService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// admin 订单改约记录（FIX2-B）：订单不存在 NotFound；店铺账号
    /// 跨店 / 供应商账号 Forbidden（作用域守卫，见纯函数判定）。
    /// 日志表缺失（迁移未跑）时回空列表而非报错——详情页其余区块
    /// 不应被改约记录拖垮（买家改约链本身仍 fail-closed）。
    pub async fn admin_list_logs(
        &self,
        order_id: i32,
        shop_scope: Option<i32>,
    ) -> Result<Vec<RescheduleLogVO>> {
        let shop_id: Option<i32> =
            sqlx::query_scalar("SELECT shop_id FROM \"order\" WHERE order_id = $1")
                .bind(order_id)
                .fetch_optional(&self.repos.pool)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
        let shop_id = shop_id.ok_or_else(|| Error::NotFound("订单不存在".into()))?;
        if !admin_log_scope_allows(shop_scope, shop_id) {
            return Err(Error::Forbidden("无权查看该订单的改约记录".into()));
        }
        let rows: Vec<(i32, i32, i32, String, String, i32, i32)> = sqlx::query_as(
            "SELECT id, order_id, kind::int, old_value, new_value, user_id, add_time \
             FROM order_reschedule_log WHERE order_id = $1 ORDER BY add_time DESC, id DESC",
        )
        .bind(order_id)
        .fetch_all(&self.repos.pool)
        .await
        .unwrap_or_default();
        Ok(rows
            .into_iter()
            .map(|(id, order_id, kind, old_value, new_value, user_id, add_time)| {
                RescheduleLogVO {
                    id,
                    order_id,
                    kind,
                    kind_label: kind_label(kind).to_string(),
                    old_value,
                    new_value,
                    user_id,
                    add_time,
                }
            })
            .collect())
    }

    async fn policy(&self) -> ReschedulePolicy {
        let max_raw = self
            .repos
            .system
            .config_basic
            .find_by_code(CFG_RESCHEDULE_MAX_COUNT)
            .await
            .ok()
            .flatten();
        let deadline_raw = self
            .repos
            .system
            .config_basic
            .find_by_code(CFG_RESCHEDULE_DEADLINE_HOURS)
            .await
            .ok()
            .flatten();
        parse_policy(max_raw.as_deref(), deadline_raw.as_deref())
    }

    /// 事务内锁定订单头并校验归属（不存在/非本人与订单详情同口径）。
    async fn lock_order(
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        order_id: i32,
        user_id: i32,
    ) -> Result<OrderHead> {
        let head: Option<OrderHead> = sqlx::query_as(
            "SELECT order_sn, user_id, order_status, shipping_status, shipping_method, \
             is_del, is_valid, shop_id FROM \"order\" WHERE order_id = $1 FOR UPDATE",
        )
        .bind(order_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let head = head.ok_or_else(|| Error::NotFound("订单不存在".into()))?;
        if head.user_id != user_id {
            return Err(Error::Forbidden("无权操作该订单".into()));
        }
        Ok(head)
    }

    async fn used_count(
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        order_id: i32,
        kind: i32,
    ) -> Result<i64> {
        let (count,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM order_reschedule_log WHERE order_id = $1 AND kind = $2",
        )
        .bind(order_id)
        .bind(kind)
        .fetch_one(&mut **tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        Ok(count)
    }

    /// 同事务写改约日志（计数源）+ 订单日志（后台可见留痕）。
    #[allow(clippy::too_many_arguments)]
    async fn write_logs(
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        head: &OrderHead,
        order_id: i32,
        user_id: i32,
        kind: i32,
        old_value: &str,
        new_value: &str,
        description: &str,
    ) -> Result<()> {
        let now = nextrade_common::utils::now_seconds() as i32;
        sqlx::query(
            "INSERT INTO order_reschedule_log \
             (order_id, kind, old_value, new_value, user_id, add_time) \
             VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(order_id)
        .bind(kind)
        .bind(old_value)
        .bind(new_value)
        .bind(user_id)
        .bind(now)
        .execute(&mut **tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        sqlx::query(
            "INSERT INTO order_log (order_id, order_sn, admin_id, user_id, description, log_time, shop_id) \
             VALUES ($1, $2, 0, $3, $4, $5, $6)",
        )
        .bind(order_id)
        .bind(&head.order_sn)
        .bind(user_id)
        .bind(description)
        .bind(now)
        .bind(head.shop_id)
        .execute(&mut **tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        Ok(())
    }

    /// 预约改约：状态门 → 次数/截止/新时段校验 → 同事务占新放旧。
    ///
    /// # Errors
    /// 参数缺失、订单不存在/非本人、状态门/次数/截止/容量拒绝、数据库错误。
    pub async fn reschedule_reservation(
        &self,
        user_id: i32,
        dto: &OrderRescheduleDTO,
    ) -> Result<RescheduleResultVO> {
        let order_id = dto.order_id.filter(|id| *id > 0).ok_or_else(|| biz("订单ID不能为空"))?;
        let (Some(new_date), Some(new_time_id)) = (
            dto.reservation_date
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty()),
            dto.product_reservation_time_id.filter(|id| *id > 0),
        ) else {
            return Err(biz("请选择新的预约时间"));
        };
        let new_date = NaiveDate::parse_from_str(new_date, "%Y-%m-%d")
            .map(|d| d.format("%Y-%m-%d").to_string())
            .map_err(|_| biz("请选择新的预约时间"))?;
        let policy = self.policy().await;
        let now = now_local();

        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let head = Self::lock_order(&mut tx, order_id, user_id).await?;
        if !gate_unfulfilled(head.order_status, head.shipping_status, head.is_del, head.is_valid) {
            return Err(Error::Conflict("当前订单状态不可改约".into()));
        }
        // 预约行（锁定）：无行 = 非预约订单
        let row: Option<(i32, Option<i32>, i32, String, String, String)> = sqlx::query_as(
            "SELECT order_reservations_id, product_reservation_time_id, sku_id, \
             reservation_date, start_time, end_time FROM order_reservations \
             WHERE order_id = $1 ORDER BY order_reservations_id LIMIT 1 FOR UPDATE",
        )
        .bind(order_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((reservation_id, old_time_id, sku_id, old_date, old_start, old_end)) = row
        else {
            return Err(Error::Conflict("该订单不是预约订单，无法改约".into()));
        };
        let old_time_id = old_time_id.filter(|id| *id > 0).ok_or_else(|| {
            Error::Conflict("该订单预约时段异常，无法改约".into())
        })?;
        // 预约商品行：定位门店/商品/数量（与取消释放同判定）
        let items: Vec<(i32, i32, i32, i32, i32)> = sqlx::query_as(
            "SELECT product_id, sku_id, shop_id, quantity, product_type FROM order_item \
             WHERE order_id = $1 AND is_gift <> 1",
        )
        .bind(order_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some(&(product_id, _, item_shop_id, quantity, _)) = items
            .iter()
            .find(|it| is_reservation_product(Some(it.4)) && it.1 == sku_id)
        else {
            return Err(Error::Conflict("该订单预约商品异常，无法改约".into()));
        };
        let quantity = quantity.max(1);

        // 改回同一时段：幂等空操作（不计次数、不动占用）
        if plan_swap(new_date == old_date && new_time_id == old_time_id, 0, quantity)
            == SwapPlan::Noop
        {
            return Ok(RescheduleResultVO {
                order_id,
                reservation_date: old_date,
                product_reservation_time_id: old_time_id,
                start_time: old_start,
                end_time: old_end,
            });
        }
        if !check_count(Self::used_count(&mut tx, order_id, kind::RESERVATION).await?, policy.max_count) {
            return Err(Error::Conflict("已达到最多改约次数，无法继续改约".into()));
        }
        if !check_deadline(now, slot_datetime(&old_date, &old_start), policy.deadline_hours) {
            return Err(Error::Conflict("已超过改约截止时间，无法改约".into()));
        }
        // 新时段须存在且属本商品
        let new_time: Option<(i32, String, String)> = sqlx::query_as(
            "SELECT product_id, start_time, end_time FROM product_reservation_time \
             WHERE product_reservation_time_id = $1 LIMIT 1",
        )
        .bind(new_time_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((time_product_id, new_start, new_end)) = new_time else {
            return Err(biz("预约时段不存在，请重新选择"));
        };
        if time_product_id != product_id {
            return Err(biz("预约时段与商品不匹配，请重新选择"));
        }
        let new_start_dt = slot_datetime(&new_date, &new_start)
            .ok_or_else(|| biz("请选择新的预约时间"))?;
        if !check_new_slot(now, new_start_dt, 0) {
            return Err(Error::Conflict("所选预约时间已过，请重新选择".into()));
        }
        // 同事务换占：先守卫占新（满/未开放整事务回滚，旧占不动），后放旧
        let occupied = self
            .repos
            .o2o
            .stock_calendar
            .inc_used_stock_in_tx(
                &mut tx,
                item_shop_id,
                product_id,
                sku_id,
                &new_date,
                new_time_id,
                quantity,
            )
            .await?;
        if !occupied {
            return Err(Error::Conflict(
                "所选时段名额不足或未开放预约，请更换日期或时段".into(),
            ));
        }
        self.repos
            .o2o
            .stock_calendar
            .dec_used_stock_in_tx(
                &mut tx,
                item_shop_id,
                product_id,
                sku_id,
                &old_date,
                old_time_id,
                quantity,
            )
            .await?;
        sqlx::query(
            "UPDATE order_reservations SET product_reservation_time_id = $1, \
             reservation_date = $2, start_time = $3, end_time = $4, \
             time_slot_description = $5 WHERE order_reservations_id = $6",
        )
        .bind(new_time_id)
        .bind(&new_date)
        .bind(&new_start)
        .bind(&new_end)
        .bind(crate::trade::reservation::slot_description(&new_start, &new_end))
        .bind(reservation_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        Self::write_logs(
            &mut tx,
            &head,
            order_id,
            user_id,
            kind::RESERVATION,
            &format!("{old_date} {old_start}-{old_end}"),
            &format!("{new_date} {new_start}-{new_end}"),
            &format!(
                "买家改约预约时间：{old_date} {old_start}-{old_end} → {new_date} {new_start}-{new_end}"
            ),
        )
        .await?;
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        Ok(RescheduleResultVO {
            order_id,
            reservation_date: new_date,
            product_reservation_time_id: new_time_id,
            start_time: new_start,
            end_time: new_end,
        })
    }

    /// 预约改约可选时段（订单级）：未来窗口内各日时段余量，
    /// 当前时段可用量含本单占用回加并标记 `isCurrent`。
    ///
    /// # Errors
    /// 订单不存在/非本人、非预约订单、数据库错误。
    pub async fn reservation_times(
        &self,
        user_id: i32,
        order_id: i32,
    ) -> Result<ReservationRescheduleTimesVO> {
        let order = self
            .repos
            .trade
            .order
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::NotFound("订单不存在".into()))?;
        if order.user_id != user_id {
            return Err(Error::Forbidden("无权操作该订单".into()));
        }
        let row = self
            .repos
            .payment
            .pay
            .find_reservation_by_order_id(order_id)
            .await?
            .ok_or_else(|| Error::Conflict("该订单不是预约订单，无法改约".into()))?;
        let items = self.repos.trade.order.find_items(order_id).await?;
        let item = items
            .iter()
            .find(|it| {
                it.is_gift != 1
                    && is_reservation_product(Some(it.product_type))
                    && it.sku_id == row.sku_id
            })
            .ok_or_else(|| Error::Conflict("该订单预约商品异常，无法改约".into()))?;
        let quantity = item.quantity.max(1);
        let now = now_local();
        let today = now.date();
        let end_date = today + Duration::days(TIMES_WINDOW_DAYS - 1);
        let rows: Vec<(String, i32, String, String, i32, i32)> = sqlx::query_as(
            "SELECT s.stock_date, s.product_reservation_time_id, t.start_time, t.end_time, \
             s.total_stock, s.used_stock FROM product_reservation_stock s \
             JOIN product_reservation_time t \
               ON t.product_reservation_time_id = s.product_reservation_time_id \
             WHERE s.shop_id = $1 AND s.product_id = $2 AND s.sku_id = $3 \
               AND s.stock_date BETWEEN $4 AND $5 \
             ORDER BY s.stock_date, t.start_time",
        )
        .bind(item.shop_id)
        .bind(item.product_id)
        .bind(row.sku_id)
        .bind(today.format("%Y-%m-%d").to_string())
        .bind(end_date.format("%Y-%m-%d").to_string())
        .fetch_all(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let current_time_id = row.product_reservation_time_id.unwrap_or(0);
        let mut date_stock_list: Vec<ReservationRescheduleDateVO> = Vec::new();
        for (stock_date, time_id, start, end, total, used) in rows {
            let is_current = stock_date == row.reservation_date && time_id == current_time_id;
            // 当前时段可用量回加本单占用：改回原时段不误报满
            let available = (total - used + if is_current { quantity } else { 0 }).max(0);
            let future = slot_datetime(&stock_date, &start)
                .is_some_and(|dt| check_new_slot(now, dt, 0));
            let slot = ReservationRescheduleSlotVO {
                product_reservation_time_id: time_id,
                start_time: start,
                end_time: end,
                total_stock: total,
                used_stock: used,
                available_stock: available,
                enable: future && (is_current || available >= quantity),
                is_current,
            };
            match date_stock_list.last_mut() {
                Some(day) if day.stock_date == stock_date => {
                    day.time_slot_stock_list.push(slot);
                }
                _ => date_stock_list.push(ReservationRescheduleDateVO {
                    stock_date,
                    time_slot_stock_list: vec![slot],
                }),
            }
        }
        Ok(ReservationRescheduleTimesVO {
            order_id,
            product_id: item.product_id,
            shop_id: item.shop_id,
            current_date: row.reservation_date,
            current_product_reservation_time_id: current_time_id,
            current_start_time: row.start_time,
            current_end_time: row.end_time,
            date_stock_list,
        })
    }

    /// 自提订单上下文：订单头 + 门店模板时段 + 当前自提原值。
    async fn pickup_context(
        &self,
        user_id: i32,
        order_id: i32,
    ) -> Result<(Order, PickupTplSlots, String, String)> {
        let order = self
            .repos
            .trade
            .order
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::NotFound("订单不存在".into()))?;
        if order.user_id != user_id {
            return Err(Error::Forbidden("无权操作该订单".into()));
        }
        if order.shipping_method != 2 {
            return Err(Error::Conflict("该订单不是自提订单，无法改约".into()));
        }
        let tpl = self
            .repos
            .o2o
            .pickup_client
            .find_pickup_tpl(i64::from(order.shop_id))
            .await?;
        let slots = match &tpl {
            Some(t) if t.pickup_time_status == 1 => {
                parse_pickup_tpl(t.pickup_time_json.as_deref())
            }
            _ => PickupTplSlots::default(),
        };
        let current: Option<(Option<String>,)> = sqlx::query_as(
            "SELECT expect_pickup_time FROM order_pickup_item WHERE order_id = $1 \
             ORDER BY order_pickup_id DESC LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let expect = current.and_then(|(v,)| v).unwrap_or_default();
        let shop_name = if order.shop_id > 0 {
            let name: Option<(Option<String>,)> =
                sqlx::query_as("SELECT shop_title FROM shop WHERE shop_id = $1 LIMIT 1")
                    .bind(order.shop_id)
                    .fetch_optional(&self.repos.pool)
                    .await
                    .map_err(|e| Error::Database(e.to_string()))?;
            name.and_then(|(v,)| v).unwrap_or_default()
        } else {
            String::new()
        };
        Ok((order, slots, expect, shop_name))
    }

    /// 自提改约可选时间（v6 `PickupRescheduleTimeVO`，买家端只下发可选档）。
    ///
    /// # Errors
    /// 订单不存在/非本人、非自提订单、数据库错误。
    pub async fn pickup_times(
        &self,
        user_id: i32,
        order_id: i32,
    ) -> Result<PickupRescheduleTimesVO> {
        let (_order, tpl, expect, shop_name) = self.pickup_context(user_id, order_id).await?;
        let (current_date, current_start, current_end) = parse_expect_pickup_time(&expect);
        Ok(PickupRescheduleTimesVO {
            order_id,
            shop_name,
            expect_pickup_time: expect,
            current_date,
            current_start_time: current_start,
            current_end_time: current_end,
            date_list: build_pickup_date_list(now_local(), &tpl),
        })
    }

    /// 自提改约：状态门（含未核销）→ 次数/截止/模板时段校验 →
    /// 同事务 upsert `order_pickup_item.expect_pickup_time`。
    ///
    /// # Errors
    /// 参数缺失、订单不存在/非本人、状态门/次数/截止/时段拒绝、数据库错误。
    pub async fn reschedule_pickup(
        &self,
        user_id: i32,
        dto: &PickupRescheduleDTO,
    ) -> Result<PickupRescheduleResultVO> {
        let order_id = dto.order_id.filter(|id| *id > 0).ok_or_else(|| biz("订单ID不能为空"))?;
        let (Some(pickup_date), Some(start), Some(end)) = (
            dto.pickup_date.as_deref().map(str::trim).filter(|s| !s.is_empty()),
            dto.start_time.as_deref().map(str::trim).filter(|s| !s.is_empty()),
            dto.end_time.as_deref().map(str::trim).filter(|s| !s.is_empty()),
        ) else {
            return Err(biz("请选择新的自提时间"));
        };
        let pickup_date = NaiveDate::parse_from_str(pickup_date, "%Y-%m-%d")
            .map(|d| d.format("%Y-%m-%d").to_string())
            .map_err(|_| biz("请选择新的自提时间"))?;
        if NaiveTime::parse_from_str(start, "%H:%M").is_err()
            || NaiveTime::parse_from_str(end, "%H:%M").is_err()
            || start >= end
        {
            return Err(biz("请选择新的自提时间"));
        }
        let policy = self.policy().await;
        let now = now_local();
        // 模板时段表（事务外读：配置类数据，命中校验即可）
        let (_order, tpl, expect, _shop) = self.pickup_context(user_id, order_id).await?;
        if tpl.slots.is_empty() {
            return Err(Error::Conflict("该门店未开启自提选时，无法改约".into()));
        }
        if !tpl.slots.iter().any(|(s, e)| s == start && e == end) {
            return Err(Error::Conflict("所选自提时段不可用，请重新选择".into()));
        }
        let new_value = format!("{pickup_date} {start} - {end}");
        if expect.trim() == new_value {
            // 改回同一时段：幂等空操作
            return Ok(PickupRescheduleResultVO {
                order_id,
                expect_pickup_time: new_value,
            });
        }
        let new_start_dt = slot_datetime(&pickup_date, start)
            .ok_or_else(|| biz("请选择新的自提时间"))?;
        if !check_new_slot(now, new_start_dt, tpl.advance_minutes)
            || (new_start_dt.date() - now.date()).num_days() < tpl.advance_days
        {
            return Err(Error::Conflict("所选自提时间已过或未到可预约时间，请重新选择".into()));
        }
        let (cur_date, cur_start, _) = parse_expect_pickup_time(&expect);
        let original_start = if cur_date.is_empty() {
            None
        } else {
            slot_datetime(&cur_date, &cur_start)
        };
        if !check_deadline(now, original_start, policy.deadline_hours) {
            return Err(Error::Conflict("已超过改约截止时间，无法改约".into()));
        }

        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let head = Self::lock_order(&mut tx, order_id, user_id).await?;
        if head.shipping_method != 2
            || !gate_unfulfilled(head.order_status, head.shipping_status, head.is_del, head.is_valid)
        {
            return Err(Error::Conflict("当前订单状态不可改约".into()));
        }
        // 自提单已核销不可改
        let checked: Option<(Option<i32>,)> = sqlx::query_as(
            "SELECT check_time FROM order_pickup_shipment WHERE order_id = $1 \
             ORDER BY shipment_id DESC LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if checked.and_then(|(v,)| v).is_some_and(|t| t > 0) {
            return Err(Error::Conflict("订单已核销，无法改约".into()));
        }
        if !check_count(Self::used_count(&mut tx, order_id, kind::PICKUP).await?, policy.max_count) {
            return Err(Error::Conflict("已达到最多改约次数，无法继续改约".into()));
        }
        // upsert 自提时间落点（存量单可能无行，补齐）
        let updated = sqlx::query(
            "UPDATE order_pickup_item SET expect_pickup_time = $1 WHERE order_pickup_id = \
             (SELECT order_pickup_id FROM order_pickup_item WHERE order_id = $2 \
              ORDER BY order_pickup_id DESC LIMIT 1)",
        )
        .bind(&new_value)
        .bind(order_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if updated == 0 {
            sqlx::query(
                "INSERT INTO order_pickup_item (shop_id, pickup_id, order_id, expect_pickup_time, user_pickup_id) \
                 VALUES ($1, NULL, $2, $3, NULL)",
            )
            .bind(head.shop_id)
            .bind(order_id)
            .bind(&new_value)
            .execute(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        }
        Self::write_logs(
            &mut tx,
            &head,
            order_id,
            user_id,
            kind::PICKUP,
            expect.trim(),
            &new_value,
            &format!("买家改约自提时间：{} → {new_value}", expect.trim()),
        )
        .await?;
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        Ok(PickupRescheduleResultVO {
            order_id,
            expect_pickup_time: new_value,
        })
    }

    /// 买家订单列表/详情附加改约动作与当前预约/自提时间（批量）。
    ///
    /// `availableActions.reschedule` / `reschedulePickup` 恒下发布尔
    /// （默认 false，与 v6 `OrderActionVO` 同口径）；判定 = 状态门 +
    /// 对象存在（预约行 / 自提+模板选时）+ 次数未满 + 未过截止。
    /// 改约日志表未迁移时查询失败 → 两动作 fail-closed 为 false
    /// （预约/自提时间展示照常下发）。展示增强，失败不阻断主链。
    pub async fn attach_actions(&self, orders: &[Order], vos: &mut [OrderVO]) {
        if orders.is_empty() || orders.len() != vos.len() {
            return;
        }
        let policy = self.policy().await;
        let now = now_local();
        let order_ids: Vec<i32> = orders.iter().map(|o| o.order_id).collect();
        // 预约行批量
        let reservations: HashMap<i32, (String, Option<i32>, String, String)> =
            sqlx::query_as::<_, (i32, String, Option<i32>, String, String)>(
                "SELECT order_id, reservation_date, product_reservation_time_id, start_time, end_time \
                 FROM order_reservations WHERE order_id = ANY($1)",
            )
            .bind(&order_ids)
            .fetch_all(&self.repos.pool)
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|(oid, date, tid, start, end)| (oid, (date, tid, start, end)))
            .collect();
        // 自提原值批量
        let pickups: HashMap<i32, String> = sqlx::query_as::<_, (i32, Option<String>)>(
            "SELECT DISTINCT ON (order_id) order_id, expect_pickup_time \
             FROM order_pickup_item WHERE order_id = ANY($1) \
             ORDER BY order_id, order_pickup_id DESC",
        )
        .bind(&order_ids)
        .fetch_all(&self.repos.pool)
        .await
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(oid, v)| v.map(|s| (oid, s)))
        .collect();
        // 改约次数批量（表未迁移 → None → 动作 fail-closed）
        let counts: Option<HashMap<(i32, i32), i64>> =
            sqlx::query_as::<_, (i32, i32, i64)>(
                "SELECT order_id, kind, COUNT(*) FROM order_reschedule_log \
                 WHERE order_id = ANY($1) GROUP BY order_id, kind",
            )
            .bind(&order_ids)
            .fetch_all(&self.repos.pool)
            .await
            .ok()
            .map(|rows| rows.into_iter().map(|(oid, k, c)| ((oid, k), c)).collect());
        // 自提模板选时开关（按门店缓存）
        let mut tpl_cache: HashMap<i32, bool> = HashMap::new();
        for order in orders.iter().filter(|o| o.shipping_method == 2) {
            if !tpl_cache.contains_key(&order.shop_id) {
                let enabled = self
                    .repos
                    .o2o
                    .pickup_client
                    .find_pickup_tpl(i64::from(order.shop_id))
                    .await
                    .ok()
                    .flatten()
                    .is_some_and(|t| {
                        t.pickup_time_status == 1
                            && !parse_pickup_tpl(t.pickup_time_json.as_deref()).slots.is_empty()
                    });
                tpl_cache.insert(order.shop_id, enabled);
            }
        }
        for (order, vo) in orders.iter().zip(vos.iter_mut()) {
            let unfulfilled = gate_unfulfilled(
                order.order_status,
                order.shipping_status,
                order.is_del,
                order.is_valid,
            );
            let count_ok = |k: i32| {
                counts
                    .as_ref()
                    .is_some_and(|m| check_count(*m.get(&(order.order_id, k)).unwrap_or(&0), policy.max_count))
            };
            let mut can_reschedule = false;
            if let Some((date, time_id, start, end)) = reservations.get(&order.order_id) {
                vo.order_reservation = Some(serde_json::json!({
                    "orderId": order.order_id,
                    "reservationDate": date,
                    "productReservationTimeId": time_id,
                    "startTime": start,
                    "endTime": end,
                }));
                can_reschedule = unfulfilled
                    && count_ok(kind::RESERVATION)
                    && check_deadline(now, slot_datetime(date, start), policy.deadline_hours);
            }
            let mut can_pickup = false;
            if let Some(expect) = pickups.get(&order.order_id) {
                if !expect.trim().is_empty() {
                    vo.expect_pickup_time = Some(expect.clone());
                }
            }
            if order.shipping_method == 2 {
                let (cur_date, cur_start, _) = pickups
                    .get(&order.order_id)
                    .map(|s| parse_expect_pickup_time(s))
                    .unwrap_or_default();
                let original_start = if cur_date.is_empty() {
                    None
                } else {
                    slot_datetime(&cur_date, &cur_start)
                };
                can_pickup = unfulfilled
                    && tpl_cache.get(&order.shop_id).copied().unwrap_or(false)
                    && count_ok(kind::PICKUP)
                    && check_deadline(now, original_start, policy.deadline_hours);
            }
            if let Some(obj) = vo.available_actions.as_object_mut() {
                obj.insert("reschedule".to_string(), serde_json::Value::Bool(can_reschedule));
                obj.insert(
                    "reschedulePickup".to_string(),
                    serde_json::Value::Bool(can_pickup),
                );
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dt(s: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M").unwrap()
    }

    #[test]
    fn policy_defaults_and_config_overrides() {
        assert_eq!(parse_policy(None, None), ReschedulePolicy::default());
        assert_eq!(
            parse_policy(Some("5"), Some("0")),
            ReschedulePolicy { max_count: 5, deadline_hours: 0 }
        );
        // 非法/负数回默认；0 合法（关闭改约）
        assert_eq!(parse_policy(Some("x"), Some("-1")), ReschedulePolicy::default());
        assert_eq!(parse_policy(Some("0"), None).max_count, 0);
    }

    #[test]
    fn admin_log_scope_platform_shop_vendor() {
        assert!(admin_log_scope_allows(None, 7));
        assert!(admin_log_scope_allows(Some(7), 7));
        assert!(!admin_log_scope_allows(Some(8), 7));
        assert!(!admin_log_scope_allows(Some(0), 7)); // 供应商哨兵
        assert_eq!(kind_label(kind::RESERVATION), "预约改约");
        assert_eq!(kind_label(kind::PICKUP), "自提改约");
        assert_eq!(kind_label(9), "改约");
    }

    #[test]
    fn state_gate_only_unfulfilled() {
        assert!(gate_unfulfilled(0, 0, 0, 1));
        assert!(gate_unfulfilled(1, 0, 0, 1));
        assert!(!gate_unfulfilled(2, 2, 0, 1)); // 已发货
        assert!(!gate_unfulfilled(3, 0, 0, 1)); // 已取消
        assert!(!gate_unfulfilled(5, 3, 0, 1)); // 已完成
        assert!(!gate_unfulfilled(1, 1, 0, 1)); // 部分发货
        assert!(!gate_unfulfilled(1, 0, 1, 1)); // 已删除
        assert!(!gate_unfulfilled(1, 0, 0, 0)); // 无效（拆单父单）
    }

    #[test]
    fn count_limit_rejects_when_exhausted() {
        assert!(check_count(0, 3));
        assert!(check_count(2, 3));
        assert!(!check_count(3, 3));
        assert!(!check_count(0, 0)); // 配置关闭改约
    }

    #[test]
    fn deadline_rejects_inside_window() {
        let original = dt("2026-12-10 10:00");
        // 截止 = 原时段前 2 小时 = 08:00
        assert!(check_deadline(dt("2026-12-10 07:59"), Some(original), 2));
        assert!(!check_deadline(dt("2026-12-10 08:00"), Some(original), 2));
        assert!(!check_deadline(dt("2026-12-10 09:30"), Some(original), 2));
        // 截止 0 小时：开始前可改、开始后不可
        assert!(check_deadline(dt("2026-12-10 09:59"), Some(original), 0));
        assert!(!check_deadline(dt("2026-12-10 10:00"), Some(original), 0));
        // 原值不可解析（存量自提单）：不设原时段截止
        assert!(check_deadline(dt("2026-12-10 09:30"), None, 2));
    }

    #[test]
    fn new_slot_must_be_future_with_advance() {
        let now = dt("2026-12-10 09:00");
        assert!(check_new_slot(now, dt("2026-12-10 10:00"), 0));
        assert!(!check_new_slot(now, dt("2026-12-10 09:00"), 0));
        assert!(!check_new_slot(now, dt("2026-12-10 08:00"), 0));
        // 提前量 60 分钟：10:00 恰为边界不可选，10:01 可选
        assert!(!check_new_slot(now, dt("2026-12-10 10:00"), 60));
        assert!(check_new_slot(now, dt("2026-12-10 10:01"), 60));
    }

    #[test]
    fn capacity_full_rejects_and_same_slot_noops() {
        assert_eq!(plan_swap(true, 0, 2), SwapPlan::Noop);
        assert_eq!(plan_swap(false, 2, 2), SwapPlan::Swap);
        assert_eq!(plan_swap(false, 1, 2), SwapPlan::Full);
        assert_eq!(plan_swap(false, 0, 1), SwapPlan::Full);
    }

    /// 原子性逻辑层：模拟时段占用账本，Full/Noop 时账本逐字不变，
    /// Swap 时旧占全额释放、新占全额占用（总量守恒）。
    #[test]
    fn swap_atomicity_ledger_unchanged_on_reject() {
        // (旧时段已用, 新时段已用, 新时段总量, 本单数量)
        let apply = |old_used: i32, new_used: i32, new_total: i32, qty: i32, same: bool| {
            match plan_swap(same, new_total - new_used, qty) {
                SwapPlan::Swap => (old_used - qty, new_used + qty),
                SwapPlan::Noop | SwapPlan::Full => (old_used, new_used),
            }
        };
        // 容量满拒绝：旧占保留、新占不动
        assert_eq!(apply(3, 5, 5, 2, false), (3, 5));
        assert_eq!(apply(3, 4, 5, 2, false), (3, 4));
        // 同一时段：不动
        assert_eq!(apply(3, 3, 5, 2, true), (3, 3));
        // 成功换占：总量守恒
        let (old_after, new_after) = apply(3, 1, 5, 2, false);
        assert_eq!((old_after, new_after), (1, 3));
        assert_eq!(old_after + new_after, 3 + 1);
    }

    #[test]
    fn parse_expect_pickup_formats() {
        assert_eq!(
            parse_expect_pickup_time("2026-12-01 10:00 - 11:00"),
            ("2026-12-01".into(), "10:00".into(), "11:00".into())
        );
        assert_eq!(
            parse_expect_pickup_time("2026-12-01 10:00-11:00"),
            ("2026-12-01".into(), "10:00".into(), "11:00".into())
        );
        assert_eq!(
            parse_expect_pickup_time("10:00 - 11:00"),
            (String::new(), "10:00".into(), "11:00".into())
        );
        assert_eq!(
            parse_expect_pickup_time(""),
            (String::new(), String::new(), String::new())
        );
    }

    #[test]
    fn parse_pickup_tpl_slots_and_advance() {
        let tpl = parse_pickup_tpl(Some(
            r#"{"timeList":[{"startTime":"09:00","endTime":"10:00"},{"startTime":"bad","endTime":"11:00"},{"startTime":"12:00","endTime":"11:00"}],"appointmentTime":{"timeNum":2,"timeUnit":"h"}}"#,
        ));
        assert_eq!(tpl.slots, vec![("09:00".to_string(), "10:00".to_string())]);
        assert_eq!(tpl.advance_minutes, 120);
        let tpl_d = parse_pickup_tpl(Some(
            r#"{"timeList":[],"appointmentTime":{"timeNum":1,"timeUnit":"d"}}"#,
        ));
        assert_eq!(tpl_d.advance_days, 1);
        assert_eq!(parse_pickup_tpl(None), PickupTplSlots::default());
        assert_eq!(parse_pickup_tpl(Some("not json")), PickupTplSlots::default());
    }

    #[test]
    fn pickup_date_list_only_future_slots() {
        let tpl = PickupTplSlots {
            slots: vec![
                ("09:00".into(), "10:00".into()),
                ("14:00".into(), "15:00".into()),
            ],
            advance_minutes: 0,
            advance_days: 0,
        };
        let list = build_pickup_date_list(dt("2026-12-10 10:30"), &tpl);
        // 当日只剩 14:00 档，其后整日两档
        assert_eq!(list[0].date, "2026-12-10");
        assert_eq!(list[0].time_list.len(), 1);
        assert_eq!(list[0].time_list[0].start_time, "14:00");
        assert!(list[0].time_list[0].enable);
        assert_eq!(list.len(), TIMES_WINDOW_DAYS as usize);
        // 提前 1 天：当日整日不下发
        let tpl_d = PickupTplSlots { advance_days: 1, ..tpl };
        let list_d = build_pickup_date_list(dt("2026-12-10 08:00"), &tpl_d);
        assert_eq!(list_d[0].date, "2026-12-11");
    }
}
