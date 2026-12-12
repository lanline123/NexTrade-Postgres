//! 管理端线下收款审核 + 后台登记收款
//! （v5.8.61 `/adminapi/order/offlinePaymentClaim`；登记入口）。
//!
//! 入口对齐 v6：订单列表/详情按 `availableActions.confirmOfflinePayment`
//! 显「确认收款」——待审核认款走 detail+audit，买家未申报走
//! registerPreview+register 登记入账。旧财务审核页保留（菜单/消息中心
//! 深链与财务审核队列仍在用，不按 v6 重定向到订单列表，见 REPORT 取舍）。
//!
//! 作用域隔离（五端点统一 [`OfflineClaimScope`]）：平台不限；店铺账号
//! 仅本店；供应商仅 `vendor_id` 归属本供应商的订单——绝不走旧
//! `scoped_shop_id()` 的供应商 `Some(0)` 口径（与自营 `shop_id = 0`
//! 重合，供应商可登记/审核自营单，且列表过滤层忽略 `shop_id <= 0`
//! 时实际放行全量）。供应商 ID 只取认证中间件写入的
//! [`TenantContext::vendor_scope`]（JWT 声明），不信任请求头；
//! API Token 路径无 TenantContext，供应商身份无法确认时 fail-closed。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use serde::Deserialize;
use nextrade_core::models::trade::offline_claim::{
    OfflineClaimScope, OfflinePaymentClaimAuditDTO, OfflinePaymentClaimVO,
    OfflinePaymentRegisterDTO, OfflinePaymentRegisterPreviewVO,
};
use nextrade_core::models::trade::order_admin::{pay_type, OrderListQuery, OrderVO};
use nextrade_core::types::PageResult;
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser, TenantContext};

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
            "/adminapi/order/offlinePaymentClaim/list",
            "OfflinePaymentClaimController.list",
        ),
        (
            "GET",
            "/adminapi/order/offlinePaymentClaim/detail",
            "OfflinePaymentClaimController.detail",
        ),
        (
            "POST",
            "/adminapi/order/offlinePaymentClaim/audit",
            "OfflinePaymentClaimController.audit",
        ),
        (
            "GET",
            "/adminapi/order/offlinePaymentClaim/registerPreview",
            "OfflinePaymentClaimController.registerPreview",
        ),
        (
            "POST",
            "/adminapi/order/offlinePaymentClaim/register",
            "OfflinePaymentClaimController.register",
        ),
    ]
    .iter()
    .map(|(m, p, h)| nextrade_openapi::RouteDoc::new(m, p, h))
    .collect()
}

/// 由可信身份派生线下收款作用域。供应商必须同时满足账号类型为
/// vendor/suppliers/supplier 且 TenantContext 带正 vendor_id，
/// 否则 `Denied`（含 API Token 路径无 TenantContext 的供应商）。
fn scope_of(auth: &AuthUser, tenant: Option<&TenantContext>) -> OfflineClaimScope {
    if auth.admin_type.as_deref() == Some("member") {
        return OfflineClaimScope::Denied;
    }
    if auth.is_platform() {
        return OfflineClaimScope::Platform;
    }
    if auth.is_vendor() {
        return match tenant.and_then(|t| t.vendor_scope()).filter(|id| *id > 0) {
            Some(vendor_id) => OfflineClaimScope::Vendor(vendor_id),
            None => OfflineClaimScope::Denied,
        };
    }
    if auth.shop_scope_missing() {
        return OfflineClaimScope::Denied;
    }
    match auth.shop_id.filter(|id| *id > 0) {
        Some(shop_id) => OfflineClaimScope::Shop(shop_id),
        None => OfflineClaimScope::Denied,
    }
}

/// 把作用域落到列表查询，返回是否平台视角。供应商强制
/// `vendor_id = 本供应商` 并清掉请求 shopId（旧口径写
/// `shop_id = 0` 会被过滤层忽略、实际看全量）；店铺强制本店；
/// 作用域缺失直接 403，不退化为全量。
fn apply_list_scope(
    scope: OfflineClaimScope,
    q: &mut OrderListQuery,
) -> Result<bool, AppError> {
    match scope {
        OfflineClaimScope::Platform => Ok(true),
        OfflineClaimScope::Shop(shop_id) => {
            q.shop_id = Some(shop_id);
            Ok(false)
        }
        OfflineClaimScope::Vendor(vendor_id) => {
            q.vendor_id = Some(vendor_id);
            q.shop_id = None;
            Ok(false)
        }
        OfflineClaimScope::Denied => Err(AppError(Error::Forbidden(
            "当前账号未绑定店铺或供应商，无法访问线下收款数据".into(),
        ))),
    }
}

/// 线下认款列表复用订单列表查询，仅限定为线下支付订单。
async fn list(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    tenant: Option<Extension<TenantContext>>,
    Query(mut q): Query<OrderListQuery>,
) -> ApiResult<PageResult<OrderVO>> {
    q.pay_type_id = Some(pay_type::OFFLINE);
    let scope = scope_of(&auth, tenant.as_ref().map(|Extension(t)| t));
    let operator_vendor_id = match scope {
        OfflineClaimScope::Vendor(vendor_id) => Some(vendor_id),
        _ => None,
    };
    let platform_view = apply_list_scope(scope, &mut q)?;
    ok(state
        .trade
        .order_admin
        .list(&q, platform_view, operator_vendor_id)
        .await?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClaimQuery {
    claim_id: Option<i32>,
}

async fn detail(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    tenant: Option<Extension<TenantContext>>,
    Query(q): Query<ClaimQuery>,
) -> ApiResult<OfflinePaymentClaimVO> {
    let claim_id = q
        .claim_id
        .ok_or_else(|| AppError(Error::biz(400, "认款单不存在")))?;
    let scope = scope_of(&auth, tenant.as_ref().map(|Extension(t)| t));
    ok(state
        .trade
        .order
        .offline_claim_admin_detail(claim_id, scope)
        .await?)
}

async fn audit(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    tenant: Option<Extension<TenantContext>>,
    Json(dto): Json<OfflinePaymentClaimAuditDTO>,
) -> ApiResult<()> {
    let scope = scope_of(&auth, tenant.as_ref().map(|Extension(t)| t));
    state
        .trade
        .order
        .offline_claim_audit(auth.id, scope, dto)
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
    tenant: Option<Extension<TenantContext>>,
    Query(q): Query<RegisterPreviewQuery>,
) -> ApiResult<OfflinePaymentRegisterPreviewVO> {
    let order_id = q
        .order_id
        .ok_or_else(|| AppError(Error::biz(400, "订单不存在")))?;
    let scope = scope_of(&auth, tenant.as_ref().map(|Extension(t)| t));
    ok(state
        .trade
        .order
        .offline_claim_register_preview(order_id, scope)
        .await?)
}

/// 登记收款并确认入账，返回认款单 ID（幂等口径见服务层）。
async fn register(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    tenant: Option<Extension<TenantContext>>,
    Json(dto): Json<OfflinePaymentRegisterDTO>,
) -> ApiResult<i32> {
    let scope = scope_of(&auth, tenant.as_ref().map(|Extension(t)| t));
    ok(state
        .trade
        .order
        .offline_claim_register(auth.id, scope, dto)
        .await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn auth(admin_type: &str, shop_id: Option<i32>) -> AuthUser {
        AuthUser {
            id: 1,
            username: "tester".into(),
            role_id: None,
            admin_type: Some(admin_type.into()),
            shop_id,
        }
    }

    #[test]
    fn vendor_scope_comes_from_tenant_not_shop_zero() {
        // 供应商 scoped_shop_id() 为 Some(0)（与自营重合），
        // 本派生必须落 Vendor(3)，且碰自营单被拒、自己单放行。
        let vendor_auth = auth("vendor", None);
        assert_eq!(vendor_auth.scoped_shop_id(), Some(0));
        let tenant = TenantContext::new(Some("vendor".into()), None, Some(3));
        let scope = scope_of(&vendor_auth, Some(&tenant));
        assert_eq!(scope, OfflineClaimScope::Vendor(3));
        assert!(!scope.can_access_order(0, None));
        assert!(scope.can_access_order(0, Some(3)));
    }

    #[test]
    fn vendor_without_tenant_vendor_id_is_denied() {
        // API Token 路径无 TenantContext / 令牌无 vendor_id：fail-closed
        let vendor_auth = auth("vendor", None);
        assert_eq!(scope_of(&vendor_auth, None), OfflineClaimScope::Denied);
        let tenant = TenantContext::new(Some("vendor".into()), None, None);
        assert_eq!(
            scope_of(&vendor_auth, Some(&tenant)),
            OfflineClaimScope::Denied
        );
    }

    #[test]
    fn platform_and_shop_scopes() {
        assert_eq!(
            scope_of(&auth("admin", Some(0)), None),
            OfflineClaimScope::Platform
        );
        assert_eq!(
            scope_of(&auth("shop", Some(9)), None),
            OfflineClaimScope::Shop(9)
        );
        // 店铺型账号未绑店 / 会员身份：拒绝，不退化为平台
        assert_eq!(
            scope_of(&auth("shop", Some(0)), None),
            OfflineClaimScope::Denied
        );
        assert_eq!(
            scope_of(&auth("member", None), None),
            OfflineClaimScope::Denied
        );
    }

    #[test]
    fn list_scope_forces_vendor_filter_and_clears_shop() {
        let mut q = OrderListQuery {
            shop_id: Some(0),
            vendor_id: Some(99),
            ..Default::default()
        };
        let platform_view =
            apply_list_scope(OfflineClaimScope::Vendor(3), &mut q).unwrap();
        assert!(!platform_view);
        assert_eq!(q.vendor_id, Some(3));
        assert_eq!(q.shop_id, None);
    }

    #[test]
    fn list_scope_shop_forced_and_denied_rejected() {
        let mut q = OrderListQuery {
            shop_id: Some(8),
            ..Default::default()
        };
        assert!(!apply_list_scope(OfflineClaimScope::Shop(9), &mut q).unwrap());
        assert_eq!(q.shop_id, Some(9));
        let mut q = OrderListQuery::default();
        assert!(apply_list_scope(OfflineClaimScope::Denied, &mut q).is_err());
        let mut q = OrderListQuery::default();
        assert!(apply_list_scope(OfflineClaimScope::Platform, &mut q).unwrap());
    }
}
