//! 上游货源 API —— 管理端路由（catalog::upstream_source，我方新增）。
//!
//! 方案：`~/workspace/goals/downstream-product-sharing-api/files/shop-bot货源对接方案.md`。
//! 挂载于 `/adminapi`：
//!
//! | method | path | 说明 |
//! |--------|------|------|
//! | `GET`  | `/product/upstream/sources` | 货源列表（Key 只回掩码） |
//! | `POST` | `/product/upstream/source/save` | 新建/编辑货源（Key 空=不改） |
//! | `POST` | `/product/upstream/source/del` | 删除货源 |
//! | `POST` | `/product/upstream/source/test` | 连通测试（账户/余额/汇率） |
//! | `POST` | `/product/upstream/source/sync` | 立即同步货源表 |
//! | `GET`  | `/product/upstream/products` | 货源产品分页（三态筛选） |
//! | `POST` | `/product/upstream/product/translate` | 人工修订译文 |
//! | `POST` | `/product/upstream/product/toggle` | 货源产品启停 |
//! | `GET`  | `/product/upstream/bindings?productId=` | 商品的规格绑定 |
//! | `POST` | `/product/upstream/binding/save` | 新建/编辑绑定（建/改 SKU） |
//! | `POST` | `/product/upstream/binding/del` | 删除绑定（SKU 同步停用） |
//! | `GET`  | `/product/upstream/orders` | 采购日志分页 |
//! | `POST` | `/product/upstream/order/retry` | 采购重试 |
//! | `POST` | `/product/upstream/order/link/reset` | 重置履约链接 |
//! | `POST` | `/product/upstream/order/link/revoke` | 作废履约链接 |

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use axum::Extension;
use nextrade_security::web::AuthUser;
use serde_json::Value;

use nextrade_core::models::catalog::upstream_source::{
    BindingSaveDTO, BindingVO, IdDTO, OrderLogQuery, OrderLogVO, ProductTranslateDTO,
    SourceSaveDTO, SourceTestVO, SyncResultVO, UpstreamProductQuery, UpstreamProductVO,
};
use nextrade_core::types::PageResult;
use nextrade_security::web::{ok, ApiResult};

use crate::AdminState;

/// 本域路由（去掉 `/adminapi` 前缀）。
const ROUTE_TABLE: [(&str, &str, &str); 20] = [
    ("GET","/product/upstream/template/records","UpstreamSourceController.records"),
    ("POST","/product/upstream/template/correct","UpstreamSourceController.correct"),
    ("GET", "/product/upstream/templates", "UpstreamSourceController.templates"),
    ("POST", "/product/upstream/template/save", "UpstreamSourceController.saveTemplate"),
    ("POST", "/product/upstream/template/del", "UpstreamSourceController.deleteTemplate"),
    ("GET", "/product/upstream/sources", "UpstreamSourceController.sources"),
    ("POST", "/product/upstream/source/save", "UpstreamSourceController.sourceSave"),
    ("POST", "/product/upstream/source/del", "UpstreamSourceController.sourceDel"),
    ("POST", "/product/upstream/source/test", "UpstreamSourceController.sourceTest"),
    ("POST", "/product/upstream/source/sync", "UpstreamSourceController.sourceSync"),
    ("GET", "/product/upstream/products", "UpstreamSourceController.products"),
    ("POST", "/product/upstream/product/translate", "UpstreamSourceController.productTranslate"),
    ("POST", "/product/upstream/product/toggle", "UpstreamSourceController.productToggle"),
    ("GET", "/product/upstream/bindings", "UpstreamSourceController.bindings"),
    ("POST", "/product/upstream/binding/save", "UpstreamSourceController.bindingSave"),
    ("POST", "/product/upstream/binding/del", "UpstreamSourceController.bindingDel"),
    ("GET", "/product/upstream/orders", "UpstreamSourceController.orders"),
    ("POST", "/product/upstream/order/retry", "UpstreamSourceController.orderRetry"),
    ("POST", "/product/upstream/order/link/reset", "UpstreamSourceController.linkReset"),
    ("POST", "/product/upstream/order/link/revoke", "UpstreamSourceController.linkRevoke"),
];

pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| {
            nextrade_openapi::RouteDoc::new(method, &format!("/adminapi{path}"), handler)
        })
        .collect()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BindingsQuery {
    pub product_id: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleDTO {
    pub id: i32,
    pub enabled: bool,
}

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/product/upstream/templates", get(templates))
        .route("/product/upstream/template/records", get(records))
        .route("/product/upstream/template/correct", post(correct))
        .route("/product/upstream/template/save", post(save_template))
        .route("/product/upstream/template/del", post(delete_template))
        .route("/product/upstream/sources", get(sources))
        .route("/product/upstream/source/save", post(source_save))
        .route("/product/upstream/source/del", post(source_del))
        .route("/product/upstream/source/test", post(source_test))
        .route("/product/upstream/source/sync", post(source_sync))
        .route("/product/upstream/products", get(products))
        .route("/product/upstream/product/translate", post(product_translate))
        .route("/product/upstream/product/toggle", post(product_toggle))
        .route("/product/upstream/bindings", get(bindings))
        .route("/product/upstream/binding/save", post(binding_save))
        .route("/product/upstream/binding/del", post(binding_del))
        .route("/product/upstream/orders", get(orders))
        .route("/product/upstream/order/retry", post(order_retry))
        .route("/product/upstream/order/link/reset", post(link_reset))
        .route("/product/upstream/order/link/revoke", post(link_revoke))
}

async fn sources(State(state): State<AdminState>) -> ApiResult<Vec<nextrade_core::models::catalog::upstream_source::SourceVO>> {
    ok(state.catalog.upstream_source.list_sources().await?)
}

async fn source_save(
    State(state): State<AdminState>,
    Json(dto): Json<SourceSaveDTO>,
) -> ApiResult<i32> {
    ok(state.catalog.upstream_source.save_source(&dto).await?)
}

async fn source_del(
    State(state): State<AdminState>,
    Json(dto): Json<IdDTO>,
) -> ApiResult<bool> {
    state.catalog.upstream_source.delete_source(dto.id).await?;
    ok(true)
}

async fn source_test(
    State(state): State<AdminState>,
    Json(dto): Json<IdDTO>,
) -> ApiResult<SourceTestVO> {
    ok(state.catalog.upstream_source.test_source(dto.id).await?)
}

async fn source_sync(
    State(state): State<AdminState>,
    Json(dto): Json<IdDTO>,
) -> ApiResult<SyncResultVO> {
    ok(state.catalog.upstream_source.sync_source(dto.id).await?)
}

async fn products(
    State(state): State<AdminState>,
    Query(q): Query<UpstreamProductQuery>,
) -> ApiResult<PageResult<UpstreamProductVO>> {
    ok(state.catalog.upstream_source.list_products(&q).await?)
}

async fn product_translate(
    State(state): State<AdminState>,
    Json(dto): Json<ProductTranslateDTO>,
) -> ApiResult<bool> {
    state.catalog.upstream_source.translate_product(&dto).await?;
    ok(true)
}

async fn product_toggle(
    State(state): State<AdminState>,
    Json(dto): Json<ToggleDTO>,
) -> ApiResult<bool> {
    state
        .catalog
        .upstream_source
        .toggle_product(dto.id, dto.enabled)
        .await?;
    ok(true)
}

async fn bindings(
    State(state): State<AdminState>,
    Query(q): Query<BindingsQuery>,
) -> ApiResult<Vec<BindingVO>> {
    ok(state.catalog.upstream_source.list_bindings(q.product_id).await?)
}

async fn binding_save(
    State(state): State<AdminState>,
    Json(dto): Json<BindingSaveDTO>,
) -> ApiResult<i32> {
    ok(state.catalog.upstream_source.save_binding(&dto).await?)
}

async fn binding_del(
    State(state): State<AdminState>,
    Json(dto): Json<IdDTO>,
) -> ApiResult<bool> {
    state.catalog.upstream_source.delete_binding(dto.id).await?;
    ok(true)
}

async fn orders(
    State(state): State<AdminState>,
    Query(q): Query<OrderLogQuery>,
) -> ApiResult<PageResult<OrderLogVO>> {
    ok(state.catalog.upstream_source.list_order_logs(&q).await?)
}

async fn order_retry(
    State(state): State<AdminState>,
    Json(dto): Json<IdDTO>,
) -> ApiResult<bool> {
    state.catalog.upstream_source.retry_order_log(dto.id).await?;
    ok(true)
}

async fn link_reset(
    State(state): State<AdminState>,
    Json(dto): Json<IdDTO>,
) -> ApiResult<String> {
    ok(state.catalog.upstream_source.reset_link(dto.id).await?)
}

async fn link_revoke(
    State(state): State<AdminState>,
    Json(dto): Json<IdDTO>,
) -> ApiResult<bool> {
    state.catalog.upstream_source.revoke_link(dto.id).await?;
    ok(true)
}

async fn templates(State(state): State<AdminState>, Extension(auth): Extension<AuthUser>) -> ApiResult<Vec<Value>> {
    ok(state.repos.catalog.upstream_source.templates(auth.scoped_shop_id().unwrap_or(0)).await?)
}

async fn save_template(State(state): State<AdminState>, Extension(auth): Extension<AuthUser>, Json(dto): Json<Value>) -> ApiResult<i32> {
    ok(state.repos.catalog.upstream_source.save_template(auth.scoped_shop_id().unwrap_or(0), dto).await?)
}

async fn delete_template(State(state): State<AdminState>, Extension(auth): Extension<AuthUser>, Json(dto): Json<IdDTO>) -> ApiResult<()> {
    ok(state.repos.catalog.upstream_source.delete_template(auth.scoped_shop_id().unwrap_or(0), dto.id).await?)
}

async fn records(State(state): State<AdminState>, Extension(auth): Extension<AuthUser>,Query(q):Query<std::collections::HashMap<String,i32>>) -> ApiResult<Vec<Value>> {
    ok(state.repos.catalog.upstream_source.form_records(auth.scoped_shop_id(),q.get("before").copied().unwrap_or_default()).await?)
}
async fn correct(State(state): State<AdminState>, Extension(auth): Extension<AuthUser>,Json(dto):Json<Value>) -> ApiResult<bool> {
    let id=dto["logId"].as_i64().and_then(|v|i32::try_from(v).ok()).unwrap_or_default();
    state.catalog.upstream_source.correct_form(id,auth.scoped_shop_id(),auth.id,&dto).await?;
    ok(true)
}
