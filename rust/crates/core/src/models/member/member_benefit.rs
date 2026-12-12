//! 会员权益统一解析（member::member_benefit）。
//!
//! v6 `tigshop-service/.../service/user/MemberBenefitService.java`
//! + `impl/MemberBenefitServiceImpl.java`：单入口合并普通等级与付费会员
//! 权益，三方法 `resolveDiscount / resolvePointMultiplier /
//! resolveFreeShipping`，数据源就是既有 `user_rank` 三字段
//! （`discount` / `rank_point` / `free_shipping`）——v6 **无独立权益
//! 配置表、无权益发放记录表**，配置座位即会员等级编辑面
//! （admin `MemberLevelPros` 已可编辑三字段），发放即消费侧解析：
//! 商品/购物车折扣、订单赠分倍率、结算包邮。本模块照此口径补齐
//! 我方缺失的统一解析层，不另造配置表与等级字段重复。
//!
//! v6 语义逐条：
//! - `resolveDiscount(userId, rankId)`：无等级行 ⇒ `null`；有行 ⇒
//! `rank.discount` 原样（可为 0，调用方判 `> 0` 才套折扣）；
//! `userId` 在 v6 实现中未参与判定（预留付费会员合并位）。
//! - `resolvePointMultiplier`：无行 / `rank_point` 空白 / 解析失败
//! ⇒ `1`；否则 `rank_point` 数值原样（`"0"` ⇒ 0，赠分归零，
//! 与展示面 `0倍积分回馈` 同源，照抄不修正）。
//! - `resolveFreeShipping`：`free_shipping == 1` 才包邮（注意与
//! 展示面 `build_user_rights` 的 `!= 0` 判据不同，v6 两处本就
//! 不一致，各照各的）。

use rust_decimal::{Decimal, RoundingStrategy};
use serde::Serialize;

use crate::entities::UserRank;
use crate::models::member::user_rank::build_user_rights;

/// 一名会员（或一个等级）解析后的权益快照（admin 座位 / 买家展示共用）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberBenefitVO {
/// 等级 ID（无等级行时为入参 rank_id / 用户 rank_id 原样）。
pub rank_id: i32,
/// 等级名称（无等级行时空串）。
pub rank_name: String,
/// 商品折扣（折，如 8.5；无等级行 ⇒ null，0 ⇒ 未配置折扣）。
pub discount: Option<Decimal>,
/// 赠分倍率（缺省 1）。
pub point_multiplier: Decimal,
/// 是否会员包邮。
pub free_shipping: bool,
/// 权益文案（复用既有 `build_user_rights`，与等级列表展示同源）。
pub user_rights: String,
}

/// v6 `resolveDiscount`：无等级行 ⇒ `None`，有行 ⇒ 折扣原样。
#[must_use]
pub fn resolve_discount(rank: Option<&UserRank>) -> Option<Decimal> {
rank.map(|r| r.discount)
}

/// v6 `resolvePointMultiplier`：无行/空白/非法 ⇒ 1，否则数值原样。
#[must_use]
pub fn resolve_point_multiplier(rank: Option<&UserRank>) -> Decimal {
let Some(rank) = rank else {
return Decimal::ONE;
};
let raw = rank.rank_point.trim();
if raw.is_empty() {
return Decimal::ONE;
}
raw.parse::<Decimal>().unwrap_or(Decimal::ONE)
}

/// v6 `resolveFreeShipping`：仅 `free_shipping == 1`。
#[must_use]
pub fn resolve_free_shipping(rank: Option<&UserRank>) -> bool {
rank.is_some_and(|r| r.free_shipping == 1)
}

/// 等级行 → 权益快照（`rank_id_hint` 为无行时回显的等级 ID）。
#[must_use]
pub fn benefit_vo(rank: Option<&UserRank>, rank_id_hint: i32) -> MemberBenefitVO {
MemberBenefitVO {
rank_id: rank.map_or(rank_id_hint, |r| r.rank_id),
rank_name: rank.map_or_else(String::new, |r| r.rank_name.clone()),
discount: resolve_discount(rank),
point_multiplier: resolve_point_multiplier(rank),
free_shipping: resolve_free_shipping(rank),
user_rights: rank.map_or_else(String::new, build_user_rights),
}
}

/// 套会员折扣：`price * discount / 10`，HALF_UP 保留 2 位
/// （v6 商品/购物车/代购三处同式）。折扣缺失或 `<= 0` ⇒ 原价。
#[must_use]
pub fn apply_discount(price: Decimal, discount: Option<Decimal>) -> Decimal {
match discount {
Some(d) if d > Decimal::ZERO => (price * d / Decimal::from(10))
.round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero),
_ => price,
}
}

/// 赠分倍率：v6 `points.multiply(rankPoint).setScale(0, UP)`，
/// 入参为已向上取整的基础赠分；结果向上取整（负倍率钳 0 防倒扣）。
#[must_use]
pub fn apply_point_multiplier(base_points: Decimal, multiplier: Decimal) -> Decimal {
if base_points <= Decimal::ZERO || multiplier <= Decimal::ZERO {
return Decimal::ZERO;
}
(base_points * multiplier).ceil()
}

#[cfg(test)]
mod tests {
use super::*;
use std::str::FromStr;

fn dec(s: &str) -> Decimal {
Decimal::from_str(s).unwrap()
}

fn rank(discount: &str, rank_point: &str, free_shipping: i32) -> UserRank {
UserRank {
rank_id: 3,
rank_name: "金卡".into(),
discount: dec(discount),
rank_point: rank_point.into(),
free_shipping,
..Default::default()
}
}

#[test]
fn resolve_matches_v6_semantics() {
// 无等级行：折扣 null、倍率 1、不包邮
assert_eq!(resolve_discount(None), None);
assert_eq!(resolve_point_multiplier(None), Decimal::ONE);
assert!(!resolve_free_shipping(None));

let r = rank("8.5", "2", 1);
assert_eq!(resolve_discount(Some(&r)), Some(dec("8.5")));
assert_eq!(resolve_point_multiplier(Some(&r)), dec("2"));
assert!(resolve_free_shipping(Some(&r)));

// 折扣 0 原样返回（调用方判 >0）；倍率 "0" 原样 0（v6 照抄）
let r0 = rank("0", "0", 2);
assert_eq!(resolve_discount(Some(&r0)), Some(Decimal::ZERO));
assert_eq!(resolve_point_multiplier(Some(&r0)), Decimal::ZERO);
// 包邮判据 ==1：2 不包邮（与展示面!=0 不同，v6 本就不一致）
assert!(!resolve_free_shipping(Some(&r0)));

// rank_point 空白/非法 ⇒ 1
assert_eq!(
resolve_point_multiplier(Some(&rank("9", " ", 0))),
Decimal::ONE
);
assert_eq!(
resolve_point_multiplier(Some(&rank("9", "abc", 0))),
Decimal::ONE
);
assert_eq!(
resolve_point_multiplier(Some(&rank("9", "1.5", 0))),
dec("1.5")
);
}

#[test]
fn apply_discount_half_up_two_dp() {
assert_eq!(apply_discount(dec("100"), Some(dec("8.5"))), dec("85.00"));
// 33.33 * 9.5 / 10 = 31.6635 ⇒ 31.66
assert_eq!(apply_discount(dec("33.33"), Some(dec("9.5"))), dec("31.66"));
// 10.05 * 9 / 10 = 9.045 ⇒ HALF_UP 9.05（非银行家舍入）
assert_eq!(apply_discount(dec("10.05"), Some(dec("9"))), dec("9.05"));
assert_eq!(apply_discount(dec("100"), None), dec("100"));
assert_eq!(apply_discount(dec("100"), Some(Decimal::ZERO)), dec("100"));
}

#[test]
fn apply_point_multiplier_ceils() {
assert_eq!(apply_point_multiplier(dec("10"), dec("2")), dec("20"));
assert_eq!(apply_point_multiplier(dec("7"), dec("1.5")), dec("11"));
assert_eq!(apply_point_multiplier(dec("10"), Decimal::ZERO), Decimal::ZERO);
assert_eq!(apply_point_multiplier(Decimal::ZERO, dec("2")), Decimal::ZERO);
}

#[test]
fn benefit_vo_reuses_rights_text() {
let vo = benefit_vo(Some(&rank("8.5", "2", 1)), 3);
assert_eq!(vo.rank_id, 3);
assert_eq!(vo.rank_name, "金卡");
assert!(vo.free_shipping);
assert!(vo.user_rights.contains("会员包邮"));
assert!(vo.user_rights.contains("会员折扣8.5折"));
let none = benefit_vo(None, 9);
assert_eq!(none.rank_id, 9);
assert_eq!(none.discount, None);
assert_eq!(none.point_multiplier, Decimal::ONE);
assert_eq!(none.user_rights, "");
}
}
