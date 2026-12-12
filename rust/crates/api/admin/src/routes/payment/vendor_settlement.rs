//! 供应商对账结算单路由（payment::vendor_settlement，C-LOW-3 / A7）。
//!
//! | 路由（挂载于 /adminapi） | 角色 |
//! |---|---
//! | `GET  /finance/vendorSettlement/list` | 平台全量 / 供应商仅本人 |
//! | `GET  /finance/vendorSettlement/detail` | 平台 / 供应商本人 |
//! | `GET  /finance/vendorSettlement/items` | 平台 / 供应商本人 |
//! | `POST /finance/vendorSettlement/generate` | 仅平台 |
//! | `POST /finance/vendorSettlement/audit` | 仅平台 |
//!
//! 店铺/POS 账号一律 403（无供应商结算维度，fail-closed）。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use serde::Deserialize;
use nextrade_core::models::payment::vendor_settlement::{
    VendorSettlementAuditDTO, VendorSettlementGenerateDTO, VendorSettlementItemVO,
    VendorSettlementListQuery, VendorSettlementVO,
};
use nextrade_core::types::PageResult;
use nextrade_core::Error;
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult, AppError, TenantContext};

use crate::AdminState;

const ROUTE_TABLE: [(&str, &str, &str); 5] = [
    ("GET", "/finance/vendorSettlement/list", "VendorSettlement.list"),
    (
        "GET",
        "/finance/vendorSettlement/detail",
        "VendorSettlement.detail",
    ),
    (
        "GET",
        "/finance/vendorSettlement/items",
        "VendorSettlement.items",
    ),
    (
        "POST",
        "/finance/vendorSettlement/generate",
        "VendorSettlement.generate",
    ),
    (
        "POST",
        "/finance/vendorSettlement/audit",
        "VendorSettlement.audit",
    ),
];

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/finance/vendorSettlement/list", get(list))
        .route("/finance/vendorSettlement/detail", get(detail))
        .route("/finance/vendorSettlement/items", get(items))
        .route("/finance/vendorSettlement/generate", post(generate))
        .route("/finance/vendorSettlement/audit", post(audit))
}

#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| RouteDoc::new(method, &format!("/adminapi{path}"), handler))
        .collect()
}

/// 读作用域：平台 None（全量）；供应商 Some(本人)，缺失作用域 403；
/// 店铺型账号 403。
fn read_scope(tenant: &TenantContext) -> Result<Option<i32>, AppError> {
    if tenant.is_platform() {
        Ok(None)
    } else if tenant.is_vendor_account() {
        tenant
            .vendor_scope()
            .map(Some)
            .ok_or_else(|| AppError(Error::Forbidden("缺少供应商租户上下文".into())))
    } else {
        Err(AppError(Error::Forbidden(
            "仅平台或供应商账号可访问供应商结算单".into(),
        )))
    }
}

fn require_platform(tenant: &TenantContext) -> Result<(), AppError> {
    if tenant.is_platform() {
        Ok(())
    } else {
        Err(AppError(Error::Forbidden(
            "仅平台账号可生成/审核供应商结算单".into(),
        )))
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct IdQuery {
    statement_id: Option<i32>,
}

async fn list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<VendorSettlementListQuery>,
) -> ApiResult<PageResult<VendorSettlementVO>> {
    let scope = read_scope(&tenant)?;
    ok(state.payment.vendor_settlement.list(&q, scope).await?)
}

async fn detail(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<IdQuery>,
) -> ApiResult<VendorSettlementVO> {
    let scope = read_scope(&tenant)?;
    let id = q.statement_id.filter(|id| *id > 0).unwrap_or(0);
    ok(state.payment.vendor_settlement.detail(id, scope).await?)
}

async fn items(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<IdQuery>,
) -> ApiResult<Vec<VendorSettlementItemVO>> {
    let scope = read_scope(&tenant)?;
    let id = q.statement_id.filter(|id| *id > 0).unwrap_or(0);
    ok(state.payment.vendor_settlement.items(id, scope).await?)
}

async fn generate(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(dto): Json<VendorSettlementGenerateDTO>,
) -> ApiResult<VendorSettlementVO> {
    require_platform(&tenant)?;
    ok(state.payment.vendor_settlement.generate(&dto).await?)
}

async fn audit(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(dto): Json<VendorSettlementAuditDTO>,
) -> ApiResult<VendorSettlementVO> {
    require_platform(&tenant)?;
    ok(state.payment.vendor_settlement.audit(&dto).await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scope_platform_vendor_shop() {
        let platform = TenantContext::new(Some("admin".into()), Some(0), None);
        assert_eq!(read_scope(&platform).unwrap(), None);
        assert!(require_platform(&platform).is_ok());

        let vendor = TenantContext::new(Some("vendor".into()), None, Some(7));
        assert_eq!(read_scope(&vendor).unwrap(), Some(7));
        assert!(require_platform(&vendor).is_err());

        // 供应商缺失作用域 fail-closed，不退化为全量
        let vendor_no_scope = TenantContext::new(Some("vendor".into()), None, None);
        assert!(read_scope(&vendor_no_scope).is_err());

        let shop = TenantContext::new(Some("shop".into()), Some(3), None);
        assert!(read_scope(&shop).is_err());
        assert!(require_platform(&shop).is_err());
    }

    #[test]
    fn route_table_shape() {
        assert_eq!(ROUTE_TABLE.len(), 5);
        assert!(ROUTE_TABLE
            .iter()
            .all(|(_, p, _)| p.starts_with("/finance/vendorSettlement/")));
    }
}
