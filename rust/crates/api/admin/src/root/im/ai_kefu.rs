//! AI 智能客服坐席助手路由（能力批 C2-A，）。
//!
//! 对照 v6 `AiAssistController`（`/adminapi/im/aiKefu/assist`）与
//! `ImMessageController` 翻译三端点；本仓 IM 根级路由不带前缀，
//! 故挂 `/im/aiKefu/...` 与 `/im/conversation/message/translate*`。
//!
//! | 路由 | 说明 |
//! |------|------|
//! | `GET /im/aiKefu/status` | 入口可用性（置灰依据） |
//! | `POST /im/aiKefu/suggest` | AI 帮回（只出草稿） |
//! | `POST /im/conversation/message/translate` | 消息译成中文 |
//! | `POST /im/conversation/message/translateReply` | 回复译成买家语言（预览） |
//!
//! 身份口径与 im_message 一致：店铺范围只信任 tenant_scope 中间件，
//! 客服 id 取 JWT。准入（本人接待/本店）在服务层校验。

use axum::{
extract::State,
routing::{get, post},
Extension, Json, Router,
};
use nextrade_core::Error;
use nextrade_infrastructure::db::repo::marketing::tenant::TenantScope;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser};
use nextrade_services::ai::kefu::{AiKefuService, AiKefuStatus, SuggestResult, TranslateResult};
use nextrade_services::ai::reception::{AiReceptionService, ReceptionConfigVO};
use serde::Deserialize;

use crate::AdminState;

/// AI 客服坐席路由（根路径）。
pub fn routes(state: &AdminState) -> Router<AdminState> {
let _ = state;
Router::new()
.route("/im/aiKefu/status", get(status))
.route("/im/aiKefu/receptionConfig", get(reception_config).post(save_reception_config))
.route("/im/aiKefu/suggest", post(suggest))
.route("/im/conversation/message/translate", post(translate))
.route(
"/im/conversation/message/translateReply",
post(translate_reply),
)
}

/// 本域已实现路由（覆盖率统计）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
[
("GET", "/im/aiKefu/status", "AiAssistController.status"),
("GET", "/im/aiKefu/receptionConfig", "AiKefuConfigController.detail"),
("POST", "/im/aiKefu/receptionConfig", "AiKefuConfigController.save"),
("POST", "/im/aiKefu/suggest", "AiAssistController.suggest"),
(
"POST",
"/im/conversation/message/translate",
"ImMessageController.translate",
),
(
"POST",
"/im/conversation/message/translateReply",
"ImMessageController.translateReply",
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

fn service(state: &AdminState) -> AiKefuService {
AiKefuService::new(state.repos.clone())
}

async fn status(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
) -> ApiResult<AiKefuStatus> {
// admin_id 供成本守卫账号限流判定（status 只看不消费名额）。
ok(service(&state).status(shop_id(), auth.id).await)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SuggestBody {
pub conversation_id: i32,
pub previous: Vec<String>,
}

async fn suggest(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Json(body): Json<SuggestBody>,
) -> ApiResult<SuggestResult> {
if body.conversation_id <= 0 {
return Err(AppError(Error::Validation("会话不存在".to_string())));
}
ok(service(&state)
.suggest(shop_id(), auth.id, body.conversation_id, &body.previous)
.await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TranslateBody {
pub message_id: i32,
}

async fn translate(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Json(body): Json<TranslateBody>,
) -> ApiResult<TranslateResult> {
if body.message_id <= 0 {
return Err(AppError(Error::Validation("消息ID不能为空".to_string())));
}
// 历史会话查看放开位未迁移（与消息列表最小权限口径一致）：恒 false。
ok(service(&state)
.translate_message(shop_id(), auth.id, body.message_id, false)
.await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TranslateReplyBody {
pub conversation_id: i32,
pub text: String,
pub target_language: Option<String>,
}

async fn translate_reply(
State(state): State<AdminState>,
Extension(auth): Extension<AuthUser>,
Json(body): Json<TranslateReplyBody>,
) -> ApiResult<TranslateResult> {
if body.conversation_id <= 0 {
return Err(AppError(Error::Validation("会话不存在".to_string())));
}
ok(service(&state)
.translate_reply(
shop_id(),
auth.id,
body.conversation_id,
&body.text,
body.target_language.as_deref(),
)
.await?)
}

fn reception_service(state: &AdminState) -> AiReceptionService {
    AiReceptionService::new(state.repos.clone())
}

fn is_platform_scope() -> bool {
    TenantScope::current().is_platform()
}

/// AI 自动接待配置（AI1）：平台作用域读写平台级设置，店铺作用域读写本店覆盖。
async fn reception_config(State(state): State<AdminState>) -> ApiResult<ReceptionConfigVO> {
    ok(reception_service(&state)
        .config_vo(shop_id(), is_platform_scope())
        .await)
}

async fn save_reception_config(
    State(state): State<AdminState>,
    Json(body): Json<serde_json::Value>,
) -> ApiResult<bool> {
    reception_service(&state)
        .save_config(shop_id(), is_platform_scope(), &body)
        .await?;
    ok(true)
}
