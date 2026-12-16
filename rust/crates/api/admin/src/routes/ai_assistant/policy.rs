use crate::{support::tenant::platform_only, AdminState};
use axum::{extract::State, routing::get, Json, Router};
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AppError};
use nextrade_services::ai::policy::{Features, Policy, Safety, FEATURES, SAFETY};
use serde_json::{json, Value};

pub fn routes() -> Router<AdminState> {
    Router::new()
        .route("/ai/settings/features", get(features).post(save_features))
        .route("/ai/settings/safety", get(safety).post(save_safety))
        .layer(axum::middleware::from_fn(platform_only))
}

async fn load(state: &AdminState) -> Result<Policy, AppError> {
    Policy::load(&state.repos)
        .await
        .map_err(|e| AppError(Error::Database(e)))
}

async fn features(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(json!(load(&state).await?.features))
}

async fn safety(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(json!({"settings":load(&state).await?.safety,"defaults":Safety::default()}))
}

async fn save(state: &AdminState, code: &str, old: Value, next: Value) -> ApiResult<Value> {
    state
        .repos
        .system
        .config_basic
        .save_code(code, &next.to_string())
        .await
        .map_err(AppError)?;
    let changed = nextrade_core::models::identity::admin_log::changed_json_field_names(
        Some(&old.to_string()),
        &next,
        &[],
    );
    nextrade_services::identity::admin_log::record_config_save_best_effort(
        &state.repos,
        "admin",
        0,
        "保存AI客服策略",
        code,
        &changed,
    )
    .await;
    ok(next)
}

async fn save_features(
    State(state): State<AdminState>,
    Json(next): Json<Features>,
) -> ApiResult<Value> {
    save(
        &state,
        FEATURES,
        json!(load(&state).await?.features),
        json!(next),
    )
    .await
}

async fn save_safety(
    State(state): State<AdminState>,
    Json(mut next): Json<Safety>,
) -> ApiResult<Value> {
    next.validate().map_err(super::err_validation)?;
    let mut candidate = load(&state).await?;
    let old = json!(candidate.safety);
    candidate.safety = next;
    if candidate.blocked(&candidate.safety.fallback_reply) {
        return Err(super::err_validation("兜底回复包含敏感词或套话"));
    }
    save(&state, SAFETY, old, json!(candidate.safety)).await
}
