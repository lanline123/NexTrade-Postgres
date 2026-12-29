//! 平台开票设置。权限与交易设置一致。
use crate::{support::tenant::platform_only, AdminState};
use axum::{
    extract::State,
    middleware,
    routing::{get, post},
    Json, Router,
};
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult};
use serde_json::{Map, Value};

pub fn routes() -> Router<AdminState> {
    Router::new()
        .route("/setting/config/invoiceSettings", get(detail))
        .route("/setting/config/saveInvoiceSettings", post(save))
        .layer(middleware::from_fn(platform_only))
}

async fn detail(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(state.system.config_basic.invoice_settings().await?)
}

async fn save(
    State(state): State<AdminState>,
    Json(body): Json<Map<String, Value>>,
) -> ApiResult<Value> {
    ok(state
        .system
        .config_basic
        .save_invoice_settings(&body)
        .await?)
}

pub fn implemented_routes() -> Vec<RouteDoc> {
    vec![
        RouteDoc::new(
            "GET",
            "/adminapi/setting/config/invoiceSettings",
            "ConfigController.getInvoiceSettings",
        ),
        RouteDoc::new(
            "POST",
            "/adminapi/setting/config/saveInvoiceSettings",
            "ConfigController.saveInvoiceSettings",
        ),
    ]
}
