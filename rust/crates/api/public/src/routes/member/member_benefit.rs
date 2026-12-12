//! 商城端会员权益路由（member::member_benefit）。1 端点，需登录。
//!
//! 买家权益展示既有面为等级页
//! （uniapp `pages/user/ranks` 读 `userRights` 文案）；本端点补
//! 结构化快照（折扣/赠分倍率/包邮/文案同源），供购物车/结算页
//! 展示「会员折扣/包邮已生效」时取数，不再前端按等级字段自算。

use axum::{extract::State, routing::get, Extension, Router};
use nextrade_core::models::member::member_benefit::MemberBenefitVO;
use nextrade_security::web::{ok, ApiResult, AuthUser};

use crate::PublicState;

const ROUTE_TABLE: [(&str, &str, &str); 1] = [(
"GET",
"/user/memberBenefit/detail",
"MemberBenefitService.benefitForUser",
)];

pub fn routes(state: &PublicState) -> Router<PublicState> {
Router::new()
.route("/user/memberBenefit/detail", get(detail))
.layer(axum::middleware::from_fn_with_state(
state.jwt.clone(),
nextrade_security::web::require_auth,
))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
ROUTE_TABLE
.iter()
.map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, &format!("/api{p}"), j))
.collect()
}

/// `GET /api/user/memberBenefit/detail`：当前会员权益快照。
async fn detail(
State(state): State<PublicState>,
Extension(auth): Extension<AuthUser>,
) -> ApiResult<MemberBenefitVO> {
ok(state.member.member_benefit.benefit_for_user(auth.id).await?)
}

#[cfg(test)]
mod tests {
use super::*;

#[test]
fn routes_match_contract() {
let docs = implemented_routes();
assert_eq!(docs.len(), 1);
assert_eq!(docs[0].method, "GET");
assert_eq!(docs[0].path, "/api/user/memberBenefit/detail");
}
}
