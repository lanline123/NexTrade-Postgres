//! 店铺 AI 数据 + 试聊体验卡管理路由（AI-11）。
//!
//! 对照 v6 `AiShopDataController`（`/adminapi/im/aiKefu/shopData`）与
//! `AiKefuTrialController`（`/adminapi/im/aiKefu/trial`）；本仓 IM 根级
//! 路由不带前缀，挂 `/im/aiKefu/...`。作用域只信任 tenant_scope：
//! 平台账号管 shop_id=0（自营口径），店铺账号只管本店。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use nextrade_infrastructure::db::repo::marketing::tenant::TenantScope;
use nextrade_security::web::{ok, ApiResult, AuthUser};
use nextrade_services::ai::shop_data::{AiShopDataService, ShopDataVO};
use nextrade_services::ai::trial::{AiTrialService, TrialBuyerVO, TrialRequest, TrialVO};
use serde::Deserialize;

use crate::AdminState;

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/im/aiKefu/shopData/detail", get(shop_data_detail))
        .route("/im/aiKefu/shopData/updateStatus", post(shop_data_update_status))
        .route("/im/aiKefu/trial", post(trial))
        .route("/im/aiKefu/trial/buyers", get(trial_buyers))
        .route("/im/aiKefu/trial/suggestions", get(trial_suggestions))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        ("GET", "/im/aiKefu/shopData/detail", "AiShopDataController.detail"),
        ("POST", "/im/aiKefu/shopData/updateStatus", "AiShopDataController.updateStatus"),
        ("POST", "/im/aiKefu/trial", "AiKefuTrialController.trial"),
        ("GET", "/im/aiKefu/trial/buyers", "AiKefuTrialController.buyers"),
        ("GET", "/im/aiKefu/trial/suggestions", "AiKefuTrialController.suggestions"),
    ]
    .iter()
    .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
    .collect()
}

fn shop_id() -> i32 {
    let scope = TenantScope::current();
    if scope.is_platform() {
        0
    } else {
        scope.shop_id().unwrap_or(0)
    }
}

async fn shop_data_detail(State(state): State<AdminState>) -> ApiResult<ShopDataVO> {
    ok(AiShopDataService::new(state.repos.clone()).detail(shop_id()).await)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateStatusBody {
    pub code: String,
    pub enabled: i32,
}

async fn shop_data_update_status(
    State(state): State<AdminState>,
    Json(body): Json<UpdateStatusBody>,
) -> ApiResult<bool> {
    AiShopDataService::new(state.repos.clone())
        .update_status(shop_id(), &body.code, body.enabled)
        .await?;
    ok(true)
}

async fn trial(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(body): Json<TrialRequest>,
) -> ApiResult<TrialVO> {
    ok(AiTrialService::new(state.repos.clone())
        .trial(shop_id(), auth.id, &body)
        .await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BuyersQuery {
    pub keyword: Option<String>,
}

async fn trial_buyers(
    State(state): State<AdminState>,
    Query(q): Query<BuyersQuery>,
) -> ApiResult<Vec<TrialBuyerVO>> {
    ok(AiTrialService::new(state.repos.clone())
        .buyers(shop_id(), q.keyword.as_deref())
        .await?)
}

async fn trial_suggestions(State(state): State<AdminState>) -> ApiResult<Vec<String>> {
    ok(AiTrialService::new(state.repos.clone())
        .suggestions(shop_id())
        .await?)
}
