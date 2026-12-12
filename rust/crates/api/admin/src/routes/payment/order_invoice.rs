//! 管理端发票申请路由（payment::order_invoice）。
//! 对应原 Java `com.nextrade.adminapi.controller.finance.OrderInvoiceController`
//! （`@RequestMapping("/adminapi/finance/orderInvoice")`，7 个端点）。
//!
//! | 本模块路由 | 原 Java | 权限 |
//! |-----------|--------|------|
//! | `GET  /adminapi/finance/orderInvoice/list` | `list` | 登录 |
//! | `GET  /adminapi/finance/orderInvoice/detail` | `detail` | 登录 |
//! | `POST /adminapi/finance/orderInvoice/create` | `create` | `orderInvoiceUpdateManage` |
//! | `POST /adminapi/finance/orderInvoice/update` | `update` | `orderInvoiceUpdateManage` |
//! | `POST /adminapi/finance/orderInvoice/del` | `del` | `orderInvoiceDelManage` |
//! | `POST /adminapi/finance/orderInvoice/updateField` | `updateField` | `orderInvoiceUpdateManage` |
//! | `POST /adminapi/finance/orderInvoice/batch` | `batch` | `orderInvoiceBatchManage` |
//!
//! > 权限矩阵未迁移（Rust 只校验登录态）；`list` 返回项目 `PageResult`。

use axum::{
    extract::Extension,
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use nextrade_core::models::payment::order_invoice::{
    BatchDTO, OperateDTO, OrderInvoiceEditParam, OrderInvoicePageQuery, OrderInvoiceSaveParam,
    OrderInvoiceVO, UpdateFieldDTO,
};
use nextrade_core::types::PageResult;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser};

use crate::AdminState;

/// 本域 7 条路由（去掉 `/adminapi` 前缀后的路径 + 原 Java handler）。
const ROUTE_TABLE: [(&str, &str, &str); 22] = [
    (
        "GET",
        "/finance/orderInvoice/list",
        "OrderInvoiceController.list",
    ),
    (
        "GET",
        "/finance/orderInvoice/detail",
        "OrderInvoiceController.detail",
    ),
    (
        "POST",
        "/finance/orderInvoice/create",
        "OrderInvoiceController.create",
    ),
    (
        "POST",
        "/finance/orderInvoice/update",
        "OrderInvoiceController.update",
    ),
    (
        "POST",
        "/finance/orderInvoice/del",
        "OrderInvoiceController.del",
    ),
    (
        "POST",
        "/finance/orderInvoice/updateField",
        "OrderInvoiceController.updateField",
    ),
    (
        "POST",
        "/finance/orderInvoice/batch",
        "OrderInvoiceController.batch",
    ),
    (
        "POST",
        "/finance/orderInvoice/autoIssue",
        "OrderInvoiceController.autoIssue",
    ),
    (
        "POST",
        "/finance/orderInvoice/toManual",
        "OrderInvoiceController.toManual",
    ),
    ("GET", "/finance/orderInvoice/redList", "InvoiceRedController.redList"),
    ("POST", "/finance/orderInvoice/manualRed", "InvoiceRedController.manualRed"),
    ("POST", "/finance/orderInvoice/executeRed", "InvoiceRedController.executeRed"),
    ("POST", "/finance/orderInvoice/bookRed", "InvoiceRedController.bookRed"),
    ("POST", "/finance/orderInvoice/cancelRed", "InvoiceRedController.cancelRed"),
    ("POST", "/finance/orderInvoice/correctionAudit", "InvoiceCorrectionController.audit"),
    ("POST", "/finance/orderInvoice/void", "OrderInvoiceController.void"),
    ("POST", "/finance/orderInvoice/archive", "OrderInvoiceController.archive"),
    ("GET", "/finance/orderInvoice/export", "InvoiceRecordExportController.export"),
    ("POST", "/finance/orderInvoice/recheck", "InvoiceRecheckController.recheck"),
    ("GET", "/finance/invoiceSubject/list", "InvoiceSellerSubjectController.list"),
    ("POST", "/finance/invoiceSubject/save", "InvoiceSellerSubjectController.save"),
    ("POST", "/finance/invoiceSubject/delete", "InvoiceSellerSubjectController.delete"),
];

/// 发票申请域路由（挂载于 `/adminapi` 下，外层 `require_auth`）。
pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/finance/orderInvoice/list", get(list))
        .route("/finance/orderInvoice/detail", get(detail))
        .route("/finance/orderInvoice/create", post(create))
        .route("/finance/orderInvoice/update", post(update))
        .route("/finance/orderInvoice/del", post(del))
        .route("/finance/orderInvoice/updateField", post(update_field))
        .route("/finance/orderInvoice/batch", post(batch))
        .route("/finance/orderInvoice/autoIssue", post(auto_issue))
        .route("/finance/orderInvoice/toManual", post(to_manual))
        .route("/finance/orderInvoice/redList", get(red_list))
        .route("/finance/orderInvoice/manualRed", post(manual_red))
        .route("/finance/orderInvoice/executeRed", post(execute_red))
        .route("/finance/orderInvoice/bookRed", post(book_red))
        .route("/finance/orderInvoice/cancelRed", post(cancel_red))
        .route("/finance/orderInvoice/correctionList", get(correction_list))
        .route("/finance/orderInvoice/correctionAudit", post(correction_audit))
        .route("/finance/orderInvoice/void", post(void_invoice))
        .route("/finance/orderInvoice/archive", post(archive))
        .route("/finance/orderInvoice/export", get(export_csv))
        .route("/finance/orderInvoice/recheck", post(recheck))
        .route("/finance/invoiceSubject/list", get(subject_list))
        .route("/finance/invoiceSubject/save", post(subject_save))
        .route("/finance/invoiceSubject/delete", post(subject_delete))
}

/// 本模块已实现路由（覆盖率统计，完整契约路径）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, java_ref)| {
            nextrade_openapi::RouteDoc::new(method, &format!("/adminapi{path}"), java_ref)
        })
        .collect()
}

/// `detail?id=` 查询参数（Java `@RequestParam Integer id`）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct IdQuery {
    id: i32,
}

/// 发票申请归属校验：店铺账号只能操作本店会员的发票。
async fn ensure_invoice_access(
    state: &AdminState,
    auth: &AuthUser,
    invoice_id: Option<i32>,
) -> Result<(), AppError> {
    if auth.scoped_shop_id().is_some() {
        let id = invoice_id
            .ok_or_else(|| AppError(nextrade_core::Error::Validation("发票ID不能为空".into())))?;
        state
            .payment
            .order_invoice
            .ensure_scope(id, auth.scoped_shop_id())
            .await
            .map_err(AppError)?;
    }
    Ok(())
}

async fn list(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<OrderInvoicePageQuery>,
) -> ApiResult<PageResult<OrderInvoiceVO>> {
    ok(state
        .payment
        .order_invoice
        .list(&q, auth.scoped_shop_id())
        .await?)
}

async fn detail(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<IdQuery>,
) -> ApiResult<OrderInvoiceVO> {
    ensure_invoice_access(&state, &auth, Some(q.id)).await?;
    ok(state.payment.order_invoice.detail(q.id).await?)
}

async fn create(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<OrderInvoiceSaveParam>,
) -> ApiResult<()> {
    state
        .payment
        .order_invoice
        .ensure_user_scope(param.user_id, auth.scoped_shop_id())
        .await?;
    let _id = state.payment.order_invoice.create(&param).await?;
    ok(())
}

async fn update(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<OrderInvoiceEditParam>,
) -> ApiResult<()> {
    ensure_invoice_access(&state, &auth, param.id).await?;
    state.payment.order_invoice.update(&param).await?;
    ok(())
}

async fn del(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<OperateDTO>,
) -> ApiResult<()> {
    ensure_invoice_access(&state, &auth, dto.id).await?;
    state.payment.order_invoice.delete(&dto).await?;
    ok(())
}

async fn update_field(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<UpdateFieldDTO>,
) -> ApiResult<()> {
    ensure_invoice_access(&state, &auth, dto.id).await?;
    state.payment.order_invoice.update_field(&dto).await?;
    ok(())
}

async fn batch(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<BatchDTO>,
) -> ApiResult<()> {
    if let Some(ids) = dto.ids.as_deref() {
        for id in ids {
            ensure_invoice_access(&state, &auth, Some(*id)).await?;
        }
    }
    state.payment.order_invoice.batch(&dto).await?;
    ok(())
}

/// 自动开票触发参数。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AutoIssueParam {
    id: i32,
    #[serde(default)]
    force: bool,
}

/// `POST /adminapi/finance/orderInvoice/autoIssue`：执行/重试金财自动开票。
async fn auto_issue(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<AutoIssueParam>,
) -> ApiResult<nextrade_services::trade::parcel_invoice::AutoIssueResult> {
    ok(state
        .trade
        .parcel_invoice
        .auto_issue_invoice(auth.scoped_shop_id(), param.id, param.force)
        .await?)
}

/// `POST /adminapi/finance/orderInvoice/toManual`：自动开票转手动兜底。
async fn to_manual(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<AutoIssueParam>,
) -> ApiResult<&'static str> {
    state
        .trade
        .parcel_invoice
        .invoice_to_manual(auth.scoped_shop_id(), param.id)
        .await?;
    ok("已转手动开票")
}

// ————————————————— C-INV 发票全链 —————————————————

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RedParam {
    id: Option<i32>,
    red_id: Option<i64>,
    amount: Option<rust_decimal::Decimal>,
    reason: Option<String>,
    red_invoice_no: Option<String>,
}

async fn red_list(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<IdQuery>,
) -> ApiResult<Vec<nextrade_services::trade::invoice_chain::RedApplyVO>> {
    ensure_invoice_access(&state, &auth, Some(q.id)).await?;
    ok(state.trade.invoice_chain.red_list(q.id).await?)
}

async fn manual_red(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<RedParam>,
) -> ApiResult<i64> {
    let id = param.id.ok_or_else(|| {
        AppError(nextrade_core::Error::Validation("发票ID不能为空".into()))
    })?;
    ok(state
        .trade
        .invoice_chain
        .manual_red(auth.scoped_shop_id(), auth.id, id, param.amount, param.reason.as_deref().unwrap_or_default())
        .await?)
}

async fn execute_red(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<RedParam>,
) -> ApiResult<nextrade_services::trade::invoice_chain::RedApplyVO> {
    let red_id = param.red_id.ok_or_else(|| {
        AppError(nextrade_core::Error::Validation("红冲单ID不能为空".into()))
    })?;
    ok(state
        .trade
        .invoice_chain
        .execute_red(auth.scoped_shop_id(), auth.id, red_id)
        .await?)
}

async fn book_red(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<RedParam>,
) -> ApiResult<nextrade_services::trade::invoice_chain::RedApplyVO> {
    let red_id = param.red_id.ok_or_else(|| {
        AppError(nextrade_core::Error::Validation("红冲单ID不能为空".into()))
    })?;
    ok(state
        .trade
        .invoice_chain
        .book_red(red_id, param.red_invoice_no.as_deref().unwrap_or_default(), auth.id)
        .await?)
}

async fn cancel_red(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<RedParam>,
) -> ApiResult<&'static str> {
    let red_id = param.red_id.ok_or_else(|| {
        AppError(nextrade_core::Error::Validation("红冲单ID不能为空".into()))
    })?;
    state
        .trade
        .invoice_chain
        .cancel_red(auth.scoped_shop_id(), auth.id, red_id)
        .await?;
    ok("红冲单已取消")
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CorrectionListQuery {
    status: Option<i32>,
}

async fn correction_list(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<CorrectionListQuery>,
) -> ApiResult<Vec<nextrade_services::trade::invoice_chain::CorrectionVO>> {
    ok(state
        .trade
        .invoice_chain
        .correction_list(auth.scoped_shop_id(), q.status)
        .await?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CorrectionAuditParam {
    correction_id: i64,
    approve: bool,
    reason: Option<String>,
}

async fn correction_audit(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<CorrectionAuditParam>,
) -> ApiResult<&'static str> {
    state
        .trade
        .invoice_chain
        .audit_correction(
            auth.scoped_shop_id(),
            auth.id,
            param.correction_id,
            param.approve,
            param.reason.as_deref().unwrap_or_default(),
        )
        .await?;
    ok("更正审核完成")
}

async fn void_invoice(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<RedParam>,
) -> ApiResult<&'static str> {
    let id = param.id.ok_or_else(|| {
        AppError(nextrade_core::Error::Validation("发票ID不能为空".into()))
    })?;
    state
        .trade
        .invoice_chain
        .void_invoice(auth.scoped_shop_id(), auth.id, id, param.reason.as_deref().unwrap_or_default())
        .await?;
    ok("发票已作废")
}

async fn archive(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<AutoIssueParam>,
) -> ApiResult<&'static str> {
    state
        .trade
        .invoice_chain
        .archive(auth.scoped_shop_id(), auth.id, param.id)
        .await?;
    ok("发票已归档")
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportQuery {
    status: Option<i32>,
    keyword: Option<String>,
}

async fn export_csv(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<ExportQuery>,
) -> ApiResult<String> {
    ok(state
        .trade
        .invoice_chain
        .export_csv(auth.scoped_shop_id(), q.status, q.keyword.as_deref())
        .await?)
}

async fn recheck(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<AutoIssueParam>,
) -> ApiResult<nextrade_services::trade::invoice_chain::RecheckResult> {
    ok(state
        .trade
        .invoice_chain
        .recheck(auth.scoped_shop_id(), auth.id, param.id)
        .await?)
}

async fn subject_list(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<Vec<nextrade_services::trade::invoice_chain::SellerSubjectVO>> {
    ok(state
        .trade
        .invoice_chain
        .subject_list(auth.scoped_shop_id())
        .await?)
}

async fn subject_save(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<nextrade_services::trade::invoice_chain::SellerSubjectParam>,
) -> ApiResult<i64> {
    ok(state
        .trade
        .invoice_chain
        .subject_save(auth.scoped_shop_id(), &param)
        .await?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SubjectDeleteParam {
    id: i64,
}

async fn subject_delete(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<SubjectDeleteParam>,
) -> ApiResult<&'static str> {
    state
        .trade
        .invoice_chain
        .subject_delete(auth.scoped_shop_id(), param.id)
        .await?;
    ok("开票主体已停用")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn implemented_routes_match_java_contract() {
        let docs = implemented_routes();
        assert_eq!(docs.len(), 22);
        let expected = [
            ("GET", "/adminapi/finance/orderInvoice/list"),
            ("GET", "/adminapi/finance/orderInvoice/detail"),
            ("POST", "/adminapi/finance/orderInvoice/create"),
            ("POST", "/adminapi/finance/orderInvoice/update"),
            ("POST", "/adminapi/finance/orderInvoice/del"),
            ("POST", "/adminapi/finance/orderInvoice/updateField"),
            ("POST", "/adminapi/finance/orderInvoice/batch"),
        ];
        for (method, path) in expected {
            assert!(
                docs.iter().any(|d| d.method == method && d.path == path),
                "缺少 {method} {path}"
            );
        }
        let mut keys: Vec<String> = docs.iter().map(nextrade_openapi::RouteDoc::key).collect();
        let mut unique = keys.clone();
        unique.sort();
        unique.dedup();
        keys.sort();
        assert_eq!(unique, keys);
    }

    #[test]
    fn route_table_matches_registrations() {
        let paths = [
            ("GET", "/finance/orderInvoice/list"),
            ("GET", "/finance/orderInvoice/detail"),
            ("POST", "/finance/orderInvoice/create"),
            ("POST", "/finance/orderInvoice/update"),
            ("POST", "/finance/orderInvoice/del"),
            ("POST", "/finance/orderInvoice/updateField"),
            ("POST", "/finance/orderInvoice/batch"),
            ("POST", "/finance/orderInvoice/autoIssue"),
            ("POST", "/finance/orderInvoice/toManual"),
            ("GET", "/finance/orderInvoice/redList"),
            ("POST", "/finance/orderInvoice/manualRed"),
            ("POST", "/finance/orderInvoice/executeRed"),
            ("POST", "/finance/orderInvoice/bookRed"),
            ("POST", "/finance/orderInvoice/cancelRed"),
            ("POST", "/finance/orderInvoice/correctionAudit"),
            ("POST", "/finance/orderInvoice/void"),
            ("POST", "/finance/orderInvoice/archive"),
            ("GET", "/finance/orderInvoice/export"),
            ("POST", "/finance/orderInvoice/recheck"),
            ("GET", "/finance/invoiceSubject/list"),
            ("POST", "/finance/invoiceSubject/save"),
            ("POST", "/finance/invoiceSubject/delete"),
        ];
        assert_eq!(paths.len(), ROUTE_TABLE.len());
        for (m, p) in paths {
            assert!(ROUTE_TABLE.iter().any(|(mm, pp, _)| *mm == m && *pp == p));
        }
    }
}
#[cfg(test)]
mod tenant_tests {
    use super::*;

    #[test]
    fn shop_scope_is_trusted_for_invoice() {
        use nextrade_core::Error;
        let shop = AuthUser::new(1, "s".into(), None, Some("shop".into()), Some(7));
        assert_eq!(shop.scoped_shop_id(), Some(7));
        assert!(matches!(
            shop.resolve_shop_scope(Some(9)),
            Err(Error::Forbidden(_))
        ));
        let admin = AuthUser::new(2, "a".into(), None, Some("admin".into()), Some(0));
        assert_eq!(admin.scoped_shop_id(), None);
    }
}
