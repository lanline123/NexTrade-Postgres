//! 预约/自提改约 DTO / VO（原版有·v5.8.67）。
//!
//! v6 实证（b2b2b v6.0.1 可见源码）：
//! - `bean/dto/o2o/OrderRescheduleDTO`：`orderId` + `reservationDate`
//!   （yyyy-MM-dd）+ `productReservationTimeId`，日期与时段成对必填，
//!   缺失提示「请选择新的预约时间」。
//! - `bean/dto/o2o/PickupRescheduleDTO`：`orderId` + `pickupDate` +
//!   `startTime`/`endTime`（HH:mm），缺失提示「请选择新的自提时间」。
//! - `bean/vo/o2o/PickupRescheduleTimeVO`：`orderId` / `shopName` /
//!   `expectPickupTime` / `currentDate` / `currentStartTime` /
//!   `currentEndTime` / `dateList[{date, timeList[{startTime, endTime,
//!   enable, expired}]}]`；买家端只返回可选时段。
//! - `bean/vo/order/OrderActionVO` 新增 `reschedule`（预约改约）与
//!   `reschedulePickup`（自提改约）两字段，默认 false。
//! - 前端 API：`POST o2o/OrderReservation/reschedule`、
//!   `GET o2o/orderPickup/rescheduleTimes?orderId=`、
//!   `POST o2o/orderPickup/reschedule`（uniapp 与 PC 同契约）。
//! - 改约成功回传：预约 `{orderId, reservationDate,
//!   productReservationTimeId, startTime, endTime}`，自提
//!   `{orderId, expectPickupTime}`（前端类型实证）。
//!
//! v6 后端实现不在可见源码：状态门、时段容量释放/重占、改约次数上限、
//! 改约截止口径均为我方自研（见 services `trade::reschedule` 模块头）。

use serde::{Deserialize, Serialize};

/// 预约改约参数（v6 `OrderRescheduleDTO`）。
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OrderRescheduleDTO {
    /// 订单ID
    pub order_id: Option<i32>,
    /// 新预约日期，格式：yyyy-MM-dd
    pub reservation_date: Option<String>,
    /// 新预约时段ID（`product_reservation_time` 主键）
    pub product_reservation_time_id: Option<i32>,
}

/// 自提改约参数（v6 `PickupRescheduleDTO`）。
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PickupRescheduleDTO {
    /// 订单ID
    pub order_id: Option<i32>,
    /// 新自提日期，格式：yyyy-MM-dd
    pub pickup_date: Option<String>,
    /// 新自提时段开始时间，格式：HH:mm
    pub start_time: Option<String>,
    /// 新自提时段结束时间，格式：HH:mm
    pub end_time: Option<String>,
}

/// 预约改约成功回传（v6 前端 `RescheduleResult`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RescheduleResultVO {
    pub order_id: i32,
    pub reservation_date: String,
    pub product_reservation_time_id: i32,
    pub start_time: String,
    pub end_time: String,
}

/// 自提改约成功回传（v6 前端 `PickupRescheduleResult`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PickupRescheduleResultVO {
    pub order_id: i32,
    /// 新自提时间文案：`yyyy-MM-dd HH:mm - HH:mm`
    pub expect_pickup_time: String,
}

/// 自提改约可选时段（v6 `PickupRescheduleTimeVO.TimeItem`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PickupRescheduleSlotVO {
    pub start_time: String,
    pub end_time: String,
    /// 是否可选（买家端恒 true：已过/未到提前量时段不下发）
    pub enable: bool,
    /// 时段已结束（仅后台返回；买家端恒 false）
    pub expired: bool,
}

/// 自提改约可选日期（v6 `PickupRescheduleTimeVO.DateItem`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PickupRescheduleDateVO {
    /// 日期，格式：yyyy-MM-dd
    pub date: String,
    pub time_list: Vec<PickupRescheduleSlotVO>,
}

/// 自提改约可选时间（v6 `PickupRescheduleTimeVO`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PickupRescheduleTimesVO {
    pub order_id: i32,
    pub shop_name: String,
    /// 当前自提时间（订单原值）
    pub expect_pickup_time: String,
    /// 当前自提日期，原值无日期时为空
    pub current_date: String,
    pub current_start_time: String,
    pub current_end_time: String,
    pub date_list: Vec<PickupRescheduleDateVO>,
}

/// 预约改约可选时段（我方新增端点 `rescheduleTimes` 的时段行；
/// 形态对齐结算页 `DateStockList.timeSlotStockList`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ReservationRescheduleSlotVO {
    pub product_reservation_time_id: i32,
    pub start_time: String,
    pub end_time: String,
    pub total_stock: i32,
    pub used_stock: i32,
    /// 可用名额；当前时段已含本单占用回加（改回原时段不误报满）
    pub available_stock: i32,
    /// 是否可选（余量够本单数量且时段未开始）
    pub enable: bool,
    /// 是否为订单当前时段
    pub is_current: bool,
}

/// 预约改约可选日期（形态对齐结算页 `DateStockList`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ReservationRescheduleDateVO {
    pub stock_date: String,
    pub time_slot_stock_list: Vec<ReservationRescheduleSlotVO>,
}

/// 预约改约可选时间（我方新增：v6 弹层复用结算 `getStockCalendar`，
/// 我方该端点现行只下发按日汇总、无时段级数据，故改约走订单级端点，
/// 顺带把门店/SKU/数量/当前时段口径收进服务端）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ReservationRescheduleTimesVO {
    pub order_id: i32,
    pub product_id: i32,
    pub shop_id: i32,
    /// 当前预约日期
    pub current_date: String,
    /// 当前预约时段ID
    pub current_product_reservation_time_id: i32,
    pub current_start_time: String,
    pub current_end_time: String,
    pub date_stock_list: Vec<ReservationRescheduleDateVO>,
}
