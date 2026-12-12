//! AI 客服知识库管理路由（AI2，）。
//!
//! 对照 v6 `AiKnowledgeController`（`/adminapi/im/aiKefu/knowledge`）与
//! `AiKnowledgeGroupController`；本仓 IM 根级路由不带前缀，挂
//! `/im/aiKefu/knowledge/...`。作用域只信任 tenant_scope 中间件：平台账号
//! 管平台级条目（shop_id=0），店铺账号管本店条目、只读看平台条目。

use axum::{
    extract::{Multipart, Query, State},
    response::Response,
    routing::{get, post},
    Json, Router,
};
use nextrade_core::Error;
use nextrade_infrastructure::db::repo::marketing::tenant::TenantScope;
use nextrade_security::web::{ok, ApiResult, AppError};
use nextrade_services::ai::knowledge::{
    AiKnowledgeService, ImportResult, KnowledgeGroupVO, KnowledgeSave, KnowledgeVO,
};
use serde::{Deserialize, Serialize};

use crate::AdminState;

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/im/aiKefu/knowledge/list", get(list))
        .route("/im/aiKefu/knowledge/save", post(save))
        .route("/im/aiKefu/knowledge/updateStatus", post(update_status))
        .route("/im/aiKefu/knowledge/del", post(delete))
        .route("/im/aiKefu/knowledge/group/list", get(group_list))
        .route("/im/aiKefu/knowledge/group/save", post(group_save))
        .route("/im/aiKefu/knowledge/group/del", post(group_delete))
        .route("/im/aiKefu/knowledge/import", post(import))
        .route("/im/aiKefu/knowledge/importText", post(import_text))
        .route("/im/aiKefu/knowledge/importTemplate", get(import_template))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        (
            "GET",
            "/im/aiKefu/knowledge/list",
            "AiKnowledgeController.list",
        ),
        (
            "POST",
            "/im/aiKefu/knowledge/save",
            "AiKnowledgeController.save",
        ),
        (
            "POST",
            "/im/aiKefu/knowledge/updateStatus",
            "AiKnowledgeController.updateStatus",
        ),
        (
            "POST",
            "/im/aiKefu/knowledge/del",
            "AiKnowledgeController.delete",
        ),
        (
            "GET",
            "/im/aiKefu/knowledge/group/list",
            "AiKnowledgeGroupController.list",
        ),
        (
            "POST",
            "/im/aiKefu/knowledge/group/save",
            "AiKnowledgeGroupController.save",
        ),
        (
            "POST",
            "/im/aiKefu/knowledge/group/del",
            "AiKnowledgeGroupController.delete",
        ),
        (
            "POST",
            "/im/aiKefu/knowledge/import",
            "AiKnowledgeController.import",
        ),
        (
            "GET",
            "/im/aiKefu/knowledge/importTemplate",
            "AiKnowledgeController.importTemplate",
        ),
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

fn service(state: &AdminState) -> AiKnowledgeService {
    AiKnowledgeService::new(state.repos.clone())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ListQuery {
    pub page: Option<i64>,
    pub size: Option<i64>,
    pub keyword: Option<String>,
    pub group_id: Option<i64>,
    pub status: Option<i16>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageOut {
    pub records: Vec<KnowledgeVO>,
    pub total: i64,
}

async fn list(State(state): State<AdminState>, Query(q): Query<ListQuery>) -> ApiResult<PageOut> {
    let (records, total) = service(&state)
        .list(
            shop_id(),
            q.page.unwrap_or(1),
            q.size.unwrap_or(20),
            q.keyword.as_deref(),
            q.group_id,
            q.status,
        )
        .await?;
    ok(PageOut { records, total })
}

async fn save(
    State(state): State<AdminState>,
    Json(body): Json<KnowledgeSave>,
) -> ApiResult<KnowledgeVO> {
    ok(service(&state).save(shop_id(), &body).await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StatusBody {
    pub id: i64,
    pub status: i16,
}

async fn update_status(
    State(state): State<AdminState>,
    Json(body): Json<StatusBody>,
) -> ApiResult<()> {
    service(&state)
        .update_status(shop_id(), body.id, body.status)
        .await?;
    ok(())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct IdBody {
    pub id: i64,
}

async fn delete(State(state): State<AdminState>, Json(body): Json<IdBody>) -> ApiResult<()> {
    service(&state).delete(shop_id(), body.id).await?;
    ok(())
}

async fn group_list(State(state): State<AdminState>) -> ApiResult<Vec<KnowledgeGroupVO>> {
    ok(service(&state).list_groups(shop_id()).await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GroupSaveBody {
    pub id: i64,
    pub name: String,
}

async fn group_save(
    State(state): State<AdminState>,
    Json(body): Json<GroupSaveBody>,
) -> ApiResult<KnowledgeGroupVO> {
    ok(service(&state)
        .save_group(shop_id(), body.id, &body.name)
        .await?)
}

async fn group_delete(State(state): State<AdminState>, Json(body): Json<IdBody>) -> ApiResult<()> {
    service(&state).delete_group(shop_id(), body.id).await?;
    ok(())
}

async fn import(
    State(state): State<AdminState>,
    mut multipart: Multipart,
) -> ApiResult<ImportResult> {
    let mut file_bytes: Option<Vec<u8>> = None;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError(Error::Validation(format!("解析上传表单失败: {e}"))))?
    {
        if field.name() == Some("file") {
            let bytes = field
                .bytes()
                .await
                .map_err(|e| AppError(Error::Validation(format!("读取上传文件失败: {e}"))))?;
            file_bytes = Some(bytes.to_vec());
        }
    }
    let Some(bytes) = file_bytes else {
        return Err(AppError(Error::Validation(
            "请上传不超过2MB的xlsx文件".to_string(),
        )));
    };
    ok(service(&state).import_xlsx(shop_id(), &bytes).await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ImportTextBody {
    pub text: String,
}

async fn import_text(
    State(state): State<AdminState>,
    Json(body): Json<ImportTextBody>,
) -> ApiResult<ImportResult> {
    ok(service(&state).import_text(shop_id(), &body.text).await?)
}

async fn import_template() -> Result<Response, AppError> {
    let bytes = nextrade_services::system::excel::build_xlsx(
        &["问题", "相似问法（用“｜”隔开）", "答案", "分组"],
        &[],
        "问答",
    )?;
    Ok(crate::support::excel_response::xlsx_response(
        bytes,
        "ai-knowledge-template.xlsx",
    ))
}
