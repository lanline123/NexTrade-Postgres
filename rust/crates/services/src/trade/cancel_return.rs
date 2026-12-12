//! 取消订单资产返还链（单一实现，买家/后台/改状态三路共用）。
//!
//! 对照 JAVA-B2B2B-PRO v6.0.1
//! `OrderServiceImpl.cancelOrder`：取消后逐项返还抵扣积分、部分余额、
//! 优惠券占用、秒杀库存/销量。此前 NexTrade 只有后台取消
//! （`order_admin::cancel_order`）返还齐全，买家取消/超时自动取消
//! （`order::OrderService::cancel`）只回补商品库存，积分/余额/券/秒杀
//! 被吞——两条路径口径分裂，本模块收敛为同一实现。
//!
//! 幂等口径：**调用方必须先赢得订单状态 CAS 流转**
//! （`transition_status(..., CANCELED)` 返回 true）才可调用本函数，
//! CAS 即返还认领——并发取消只有赢家执行返还，积分/余额这类
//! 非幂等入账不会重复。优惠券释放本身幂等，秒杀/拼团/礼品卡组
//! 回补靠同一认领防重。
//!
//! 商品库存回补不在本模块：买家路走 outbox 事件、后台路走
//! `order_admin.restore_stock`（含虚拟销量扣减），机制不同各自保留；
//! 预约名额释放同理在调用方。

use std::sync::Arc;

use rust_decimal::Decimal;
use nextrade_common::utils;
use nextrade_core::entities::{Order, OrderItem};
use nextrade_core::models::trade::order_admin::order_type;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 抵扣积分是否应返还：未付款单（积分已扣、订单未成立）或积分兑换单。
/// 已付款单的积分走售后退款链（C1），不在取消返还口径内。
#[must_use]
pub fn should_return_points(use_points: i32, pay_status: i32, is_exchange_order: Option<i32>) -> bool {
use_points > 0 && (is_exchange_order == Some(1) || pay_status == 0)
}

/// 父单优惠券是否可释放：无活跃兄弟子单时才释放（v6 口径——
/// 拆单后父单券被子单共享，仍有子单在履约时释放会让券被二次使用）。
/// `sibling_statuses` 为父单全部子单的 order_status（3 = 已取消）。
#[must_use]
pub fn parent_coupon_releasable(sibling_statuses: &[i32]) -> bool {
sibling_statuses.iter().all(|s| *s == 3)
}

/// 取消返还：积分 / 余额 / 优惠券 / 秒杀 / 拼团 / 礼品卡组库存。
///
/// 积分、余额、优惠券三项的错误收集后上抛（其余项照常尝试，
/// 不因一项失败跳过后续返还）；秒杀/拼团/礼品卡组为尽力而为
/// （与原后台取消口径一致，失败告警留痕）。
pub async fn return_cancel_assets(
repos: &Arc<Repositories>,
order: &Order,
items: &[OrderItem],
) -> Result<()> {
let mut first_err: Option<Error> = None;
let mut note_err = |e: Error| {
if first_err.is_none() {
first_err = Some(e);
}
};

// —— 秒杀：回补秒杀库存并扣回秒杀销量 ——
for it in items {
if it.is_seckill == Some(1) {
let seckill = crate::marketing::seckill::SeckillService::new(repos.clone());
let sku_id = (it.sku_id > 0).then_some(it.sku_id);
if let Err(e) = seckill.inc_stock(it.product_id, sku_id, it.quantity).await {
tracing::warn!("订单 {} 取消回补秒杀库存失败: {e}", order.order_id);
}
if let Err(e) = seckill.dec_sales(it.product_id, sku_id, it.quantity).await {
tracing::warn!("订单 {} 取消扣回秒杀销量失败: {e}", order.order_id);
}
}
// —— 礼品卡商品：返还卡组可用库存 ——
match repos.catalog.product_manage.find_product(it.product_id).await {
Ok(Some(product)) => {
if let Some(group_id) = product.gift_card_groups_id.filter(|v| *v > 0) {
if let Ok(Some(group)) = repos.marketing.gift_card.find_group(group_id).await
{
let _ = repos
.marketing
.gift_card
.update_group_stock(
group_id,
group.availability_stock.unwrap_or(0) + it.quantity,
)
.await;
}
}
}
Ok(None) => {}
Err(e) => {
tracing::warn!("订单 {} 取消查礼品卡组失败: {e}", order.order_id);
}
}
}

// —— 拼团：待成团记录置已取消，并恢复明细可售数量 ——
if order.order_type == Some(order_type::PIN) {
let _ = repos
.marketing
.groupon_promotion_record
.cancel_waiting_by_order(i64::from(order.order_id))
.await;
for it in items {
if it.is_pin == 1 {
if let Some(detail_id) = it
.promotion_data
.as_deref()
.and_then(|raw| serde_json::from_str::<serde_json::Value>(raw).ok())
.and_then(|v| v.get("grouponDetailId").and_then(|x| x.as_i64()))
{
let _ = repos
.marketing
.groupon_promotion
.inc_detail_limit(detail_id, it.quantity)
.await;
}
}
}
}

// —— 抵扣积分返还 ——
if should_return_points(order.use_points, order.pay_status, order.is_exchange_order) {
if let Err(e) = repos
.member
.user_points_log
.inc_points(
order.use_points,
order.user_id,
"订单取消返还积分",
Some(order.order_id),
)
.await
{
note_err(e);
}
}

// —— 部分余额原路返还并写余额日志 ——
if order.balance > Decimal::ZERO {
match repos.member.user_manage.find_user(order.user_id).await {
Ok(Some(user)) => {
let before = user.balance;
match repos
.member
.user_manage
.apply_balance_delta(
order.user_id,
nextrade_core::models::member::user_manage::CHANGE_TYPE_INC,
order.balance,
)
.await
{
Ok(affected) if affected > 0 => {
let _ = repos
.member
.user_manage
.insert_balance_log(&nextrade_core::entities::UserBalanceLog {
log_id: 0,
user_id: order.user_id,
before_balance: before,
balance: order.balance,
after_balance: before + order.balance,
frozen_balance: Decimal::ZERO,
before_frozen_balance: Decimal::ZERO,
after_frozen_balance: Decimal::ZERO,
change_time: utils::now_seconds() as i32,
change_desc: "订单取消返还余额".to_string(),
change_type:
nextrade_core::models::member::user_manage::CHANGE_TYPE_INC,
wallet_type: 0,
new_balance: before + order.balance,
new_frozen_balance: Decimal::ZERO,
event_key: nextrade_core::models::payment::funds_event::funds_event_key(
"order",
&order.order_id.to_string(),
"cancel_balance_return",
),
})
.await;
}
Ok(_) => {
note_err(Error::biz_msg("订单取消返还余额失败：用户不存在"));
}
Err(e) => note_err(e),
}
}
Ok(None) => {
note_err(Error::biz_msg("订单取消返还余额失败：用户不存在"));
}
Err(e) => note_err(e),
}
}

// —— 优惠券占用释放（本单优先；本单无占用时回溯父单，
// 且父单无活跃兄弟子单才释放，防拆单共享券被二次使用）——
if order.coupon_amount > Decimal::ZERO {
match repos.marketing.coupon.release_by_order(order.order_id).await {
Ok(released) if released == 0 => {
if let Some(parent_id) = order.parent_order_id.filter(|v| *v > 0) {
let siblings = repos
.trade
.order_admin
.find_children(parent_id)
.await
.unwrap_or_default();
let statuses: Vec<i32> =
siblings.iter().map(|c| c.order_status).collect();
if parent_coupon_releasable(&statuses) {
if let Err(e) = repos.marketing.coupon.release_by_order(parent_id).await
{
note_err(e);
}
}
}
}
Ok(_) => {}
Err(e) => note_err(e),
}
}

match first_err {
Some(e) => Err(e),
None => Ok(()),
}
}

#[cfg(test)]
mod tests {
use super::*;

#[test]
fn points_returned_for_unpaid_and_exchange_only() {
// 未付款单用积分抵扣后取消 → 返还
assert!(should_return_points(100, 0, None));
// 积分兑换单 → 返还（即使 pay_status 非 0）
assert!(should_return_points(100, 2, Some(1)));
// 已付款普通单 → 不走取消返还（售后退款链处理）
assert!(!should_return_points(100, 2, None));
assert!(!should_return_points(100, 2, Some(0)));
// 未用积分 → 不返还
assert!(!should_return_points(0, 0, None));
}

#[test]
fn parent_coupon_released_only_without_active_siblings() {
// 无子单 / 子单全取消 → 可释放
assert!(parent_coupon_releasable(&[]));
assert!(parent_coupon_releasable(&[3, 3]));
// 任一子单仍在履约（待发货/处理中/已完成）→ 不释放
assert!(!parent_coupon_releasable(&[3, 1]));
assert!(!parent_coupon_releasable(&[2]));
assert!(!parent_coupon_releasable(&[5]));
}
}
