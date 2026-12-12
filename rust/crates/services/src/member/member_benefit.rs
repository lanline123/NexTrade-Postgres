//! 会员权益服务（member::member_benefit）。
//!
//! v6 `MemberBenefitService` / `MemberBenefitServiceImpl`
//! 的统一解析入口：折扣 / 赠分倍率 / 包邮三权益只读既有
//! `user_rank` 字段，配置仍走会员等级编辑面（不另造权益配置表）。
//! 消费侧（发放链）统一经本服务解析，不再各处直查等级行：
//! - 折扣：购物车/结算/下单定价（`trade::check::price_cart_activities`）、
//! 购物车 `memberPrice`、代购商品价；
//! - 赠分倍率：订单节点赠分（`trade::order::order_success_point`）；
//! - 包邮：结算/下单运费（`trade::check::calculate_shipping`）。
//!
//! 纯解析口径在 core
//! [`nextrade_core::models::member::member_benefit`]，本服务只做取数。

use std::sync::Arc;

use rust_decimal::Decimal;

use nextrade_core::entities::UserRank;
use nextrade_core::models::member::member_benefit::{
benefit_vo, resolve_discount, resolve_free_shipping, resolve_point_multiplier,
MemberBenefitVO,
};
use nextrade_core::Result;
use nextrade_infrastructure::db::Repositories;

/// 会员权益服务（挂载于 `member.member_benefit`）。
pub struct MemberBenefitService {
repos: Arc<Repositories>,
}

impl MemberBenefitService {
#[must_use]
pub fn new(repos: Arc<Repositories>) -> Self {
Self { repos}
}

/// 按等级 ID 取等级行（rank_id <= 0 视为无等级，不查库）。
async fn rank(&self, rank_id: i32) -> Result<Option<UserRank>> {
if rank_id <= 0 {
return Ok(None);
}
self.repos.member.user_center.find_user_rank(rank_id).await
}

/// v6 `resolveDiscount(userId, rankId)`。
///
/// # Errors
/// 数据库错误。
pub async fn resolve_discount(
&self,
_user_id: i32,
rank_id: i32,
) -> Result<Option<Decimal>> {
Ok(resolve_discount(self.rank(rank_id).await?.as_ref()))
}

/// v6 `resolvePointMultiplier(userId, rankId)`。
///
/// # Errors
/// 数据库错误。
pub async fn resolve_point_multiplier(
&self,
_user_id: i32,
rank_id: i32,
) -> Result<Decimal> {
Ok(resolve_point_multiplier(self.rank(rank_id).await?.as_ref()))
}

/// v6 `resolveFreeShipping(userId, rankId)`。
///
/// # Errors
/// 数据库错误。
pub async fn resolve_free_shipping(&self, _user_id: i32, rank_id: i32) -> Result<bool> {
Ok(resolve_free_shipping(self.rank(rank_id).await?.as_ref()))
}

/// 当前会员的权益快照（买家展示：等级/折扣/倍率/包邮/权益文案）。
/// 用户不存在时按无等级返回缺省权益（倍率 1、不包邮、无折扣），
/// 不报错——展示面不应因权益解析失败整页不可用。
///
/// # Errors
/// 数据库错误。
pub async fn benefit_for_user(&self, user_id: i32) -> Result<MemberBenefitVO> {
let Some(user) = self.repos.member.user.find_by_id(user_id).await? else {
return Ok(benefit_vo(None, 0));
};
let rank = self.rank(user.rank_id).await?;
Ok(benefit_vo(rank.as_ref(), user.rank_id))
}

/// 全部等级的权益快照（admin 座位只读总览；编辑仍走会员等级面）。
///
/// # Errors
/// 数据库错误。
pub async fn list_rank_benefits(&self) -> Result<Vec<MemberBenefitVO>> {
let rows = self.repos.member.user_rank.list_ordered_by_rank_id().await?;
Ok(rows.iter().map(|r| benefit_vo(Some(r), r.rank_id)).collect())
}
}
