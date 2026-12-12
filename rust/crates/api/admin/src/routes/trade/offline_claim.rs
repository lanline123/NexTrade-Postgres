//! 管理端线下收款审核 + 后台登记收款
//! （v5.8.61 `/adminapi/order/offlinePaymentClaim`；登记入口）。
//!
//! 入口对齐 v6：订单列表/详情按 `availableActions.confirmOfflinePayment`
//! 显「确认收款」——待审核认款走 detail+audit，买家未申报走
//! registerPreview+register 登记入账。旧财务审核页保留（菜单/消息中心
//! 深链与财务审核队列仍在用，不按 v6 重定向到订单列表，见 REPORT 取舍）。
//! 全部端点按 `scoped_shop_id()` 强制作用域：店铺账号只能处理本店订单。

use axum::{
extract::{Query, State},
routing::{get, post},
Extension, Json, Router,
};
use serde::Deserialize;
use nextrade_core::models::trade::offline_claim::{
OfflinePaymentClaimAuditDTO, OfflinePaymentClaimVO, OfflinePaymentRegisterDTO,
OfflinePaymentRegisterPreviewVO,
};
use nextrade_core::models::trade::order_admin::{pay_type, OrderListQuery, OrderVO};
use nextrade_core::types::PageResult;
use nextrade_security::web::{ok, ApiResult, AuthUser};

use crate::AdminState;

pub fn routes(state: &AdminState) -> Router<AdminState> {
let _ = state;
Router::new()
.route("/order/offlinePaymentClaim/list", get(list))
.route("/order/offlinePaymentClaim/detail", get(detail))
.route("/order/offlinePaymentClaim/audit", post(audit))
.route(
"/order/offlinePaymentClaim/registerPreview",
get(register_preview),
)
.route("/order/offlinePaymentClaim/register", post(register))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
[
(
"GET",
"/api/order/offlinePaymentClaim/list",
"OfflinePaymentClaimController.list",
),
(
"GET",
"/api/order/offlinePaymentClaim/detail",
"OfflinePaymentClaimController.detail",
),
(
"POST",
"/api/order/offlinePaymentClaim/audit",
"OfflinePaymentClaimController.audit",
),
(
"GET",
"/api/order/offlinePaymentClaim/registerPreview",
"OfflinePaymentClaimController.registerPreview",
),
(
"POST",
"/api/order/offlinePaymentClaim/register",
"OfflinePaymentClaimController.register",
),
]
.iter()
.map(|(m, p, h)| nextrade_openapi::RouteDoc::new(m, p, h))
.collect()
}

/// 线下认款列表复用订单列表查询，仅限定为线下支付订单。
async fn list(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Query(mut q): Query<OrderListQuery>,
) -> ApiResult<PageResult<OrderVO>> {
q.pay_type_id = Some(pay_type::OFFLINE);
if let Some(shop_id) = auth.scoped_shop_id() {
q.shop_id = Some(shop_id);
}
ok(state.trade.order_admin.list(&q, true).await?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClaimQuery {
claim_id: Option<i32>,
}

async fn detail(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Query(q): Query<ClaimQuery>,
) -> ApiResult<OfflinePaymentClaimVO> {
let claim_id = q.claim_id.ok_or_else(|| {
nextrade_security::web::AppError(nextrade_core::Error::biz(400, "认款单不存在"))
})?;
ok(state
.trade
.order
.offline_claim_admin_detail(claim_id, auth.scoped_shop_id())
.await?)
}

async fn audit(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Json(dto): Json<OfflinePaymentClaimAuditDTO>,
) -> ApiResult<()> {
state
.trade
.order
.offline_claim_audit(auth.id, auth.scoped_shop_id(), dto)
.await?;
ok(())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterPreviewQuery {
order_id: Option<i32>,
}

/// 登记收款预览：本期应收（全款/定金/尾款）+ 待审核认款提示。
async fn register_preview(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Query(q): Query<RegisterPreviewQuery>,
) -> ApiResult<OfflinePaymentRegisterPreviewVO> {
let order_id = q.order_id.ok_or_else(|| {
nextrade_security::web::AppError(nextrade_core::Error::biz(400, "订单不存在"))
})?;
ok(state
.trade
.order
.offline_claim_register_preview(order_id, auth.scoped_shop_id())
.await?)
}

/// 登记收款并确认入账，返回认款单 ID（幂等口径见服务层）。
async fn register(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Json(dto): Json<OfflinePaymentRegisterDTO>,
) -> ApiResult<i32> {
ok(state
.trade
.order
.offline_claim_register(auth.id, auth.scoped_shop_id(), dto)
.await?)
}
