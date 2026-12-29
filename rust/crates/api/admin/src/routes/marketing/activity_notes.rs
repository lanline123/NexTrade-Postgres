//! 平台商品活动说明管理。
use crate::{support::tenant::platform_only, AdminState};
use axum::{extract::State, routing::get, Json, Router};
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult};
use serde_json::Value;

const PATH: &str = "/promotion/activityNotes";

pub fn routes(_: &AdminState) -> Router<AdminState> {
    Router::new()
        .route("/promotion/activityNotes", get(list).post(save))
        .layer(axum::middleware::from_fn(platform_only))
}

pub fn implemented_routes() -> Vec<RouteDoc> {
    let path = format!("/adminapi{PATH}");
    vec![
        RouteDoc::new("GET", &path, "ActivityNotes.list"),
        RouteDoc::new("POST", &path, "ActivityNotes.save"),
    ]
}

async fn list(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(state.system.config_basic.activity_notes().await?)
}

async fn save(State(state): State<AdminState>, Json(payload): Json<Value>) -> ApiResult<Value> {
    ok(state
        .system
        .config_basic
        .save_activity_notes(payload)
        .await?)
}
