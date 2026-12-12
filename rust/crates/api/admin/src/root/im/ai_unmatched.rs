//! AI 未匹配问题池管理路由（C-MID-B，cap-part3 AI-6）。
//!
//! 对照 v6 `AiUnmatchedQuestionController`
//! （`/adminapi/im/aiKefu/unmatched`）；本仓 IM 根级路由不带前缀，挂
//! `/im/aiKefu/unmatched/...`，另加手动合并/相似候选两端点
//! （仓内无 embedding 座位，替代 v6 向量自动合并，见服务层口径注）。
//! 作用域只信任 tenant_scope 中间件，与知识库同口径。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use nextrade_infrastructure::db::repo::marketing::tenant::TenantScope;
use nextrade_security::web::{ok, ApiResult};
use nextrade_services::ai::knowledge::KnowledgeVO;
use nextrade_services::ai::unmatched::{
    AiUnmatchedService, KnowledgeSaveOut, SimilarCandidate, UnmatchedDraft, UnmatchedItem,
};
use serde::{Deserialize, Serialize};

use crate::AdminState;

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/im/aiKefu/unmatched/list", get(list))
        .route("/im/aiKefu/unmatched/count", get(count))
        .route("/im/aiKefu/unmatched/draft", get(draft))
        .route("/im/aiKefu/unmatched/supplement", post(supplement))
        .route("/im/aiKefu/unmatched/ignore", post(ignore))
        .route("/im/aiKefu/unmatched/resolve", post(resolve))
        .route("/im/aiKefu/unmatched/restore", post(restore))
        .route("/im/aiKefu/unmatched/merge", post(merge))
        .route("/im/aiKefu/unmatched/similar", get(similar))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        ("GET", "/im/aiKefu/unmatched/list", "AiUnmatchedQuestionController.list"),
        ("GET", "/im/aiKefu/unmatched/count", "AiUnmatchedQuestionController.count"),
        ("GET", "/im/aiKefu/unmatched/draft", "AiUnmatchedQuestionController.draft"),
        (
            "POST",
            "/im/aiKefu/unmatched/supplement",
            "AiUnmatchedQuestionController.supplement",
        ),
        ("POST", "/im/aiKefu/unmatched/ignore", "AiUnmatchedQuestionController.ignore"),
        (
            "POST",
            "/im/aiKefu/unmatched/resolve",
            "AiUnmatchedQuestionController.resolve",
        ),
        (
            "POST",
            "/im/aiKefu/unmatched/restore",
            "AiUnmatchedQuestionController.restore",
        ),
        ("POST", "/im/aiKefu/unmatched/merge", "AiUnmatchedMerge.manual"),
        ("GET", "/im/aiKefu/unmatched/similar", "AiUnmatchedMerge.similar"),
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

fn service(state: &AdminState) -> AiUnmatchedService {
    AiUnmatchedService::new(state.repos.clone())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ListQuery {
    pub page: Option<i64>,
    pub size: Option<i64>,
    pub status: Option<i16>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageOut {
    pub records: Vec<UnmatchedItem>,
    pub total: i64,
}

async fn list(State(state): State<AdminState>, Query(q): Query<ListQuery>) -> ApiResult<PageOut> {
    let (records, total) = service(&state)
        .list(
            shop_id(),
            q.page.unwrap_or(1),
            q.size.unwrap_or(20),
            q.status.unwrap_or(0),
        )
        .await?;
    ok(PageOut { records, total })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CountOut {
    pub pending: i64,
}

async fn count(State(state): State<AdminState>) -> ApiResult<CountOut> {
    ok(CountOut {
        pending: service(&state).pending_count(shop_id()).await?,
    })
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct IdQuery {
    pub id: i64,
}

async fn draft(State(state): State<AdminState>, Query(q): Query<IdQuery>) -> ApiResult<UnmatchedDraft> {
    ok(service(&state).draft(shop_id(), q.id).await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SupplementBody {
    pub id: i64,
    pub knowledge: KnowledgeSaveOut,
}

async fn supplement(
    State(state): State<AdminState>,
    Json(body): Json<SupplementBody>,
) -> ApiResult<KnowledgeVO> {
    ok(service(&state)
        .supplement(shop_id(), body.id, &body.knowledge)
        .await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct IdBody {
    pub id: i64,
}

async fn ignore(State(state): State<AdminState>, Json(body): Json<IdBody>) -> ApiResult<()> {
    service(&state).ignore(shop_id(), body.id).await?;
    ok(())
}

async fn resolve(State(state): State<AdminState>, Json(body): Json<IdBody>) -> ApiResult<()> {
    service(&state).resolve(shop_id(), body.id).await?;
    ok(())
}

async fn restore(State(state): State<AdminState>, Json(body): Json<IdBody>) -> ApiResult<()> {
    service(&state).restore(shop_id(), body.id).await?;
    ok(())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MergeBody {
    pub target_id: i64,
    pub source_id: i64,
}

async fn merge(State(state): State<AdminState>, Json(body): Json<MergeBody>) -> ApiResult<()> {
    service(&state)
        .merge(shop_id(), body.target_id, body.source_id)
        .await?;
    ok(())
}

async fn similar(
    State(state): State<AdminState>,
    Query(q): Query<IdQuery>,
) -> ApiResult<Vec<SimilarCandidate>> {
    ok(service(&state).similar_candidates(shop_id(), q.id).await?)
}
