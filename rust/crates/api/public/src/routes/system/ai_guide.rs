//! 买家侧 AI 导购（受限 MVP，我方新增）—— 商城端路由（system::ai_guide）。
//!
//! 挂在 `authorized_routes`（外层统一 `require_auth`）：仅登录买家可用。
//! 引擎在 services 共享层（`nextrade_services::ai::guide`）：平台维度会话、
//! 4 个只读工具、价格红线（工具走公开口径 + 当前买家身份脱敏）、三级预算熔断。
//!
//! | 路由（挂载于 `/api`） | 说明 |
//! |------------------------|------|
//! | `POST /ai/guide/conversations` | 新建导购会话 |
//! | `GET /ai/guide/conversations` | 我的导购会话列表 |
//! | `GET /ai/guide/conversations/{id}/messages` | 会话消息（tool 行带 cards 回显） |
//! | `DELETE /ai/guide/conversations/{id}` | 删除会话（逻辑删） |
//! | `POST /ai/guide/chat/stream` | 发送消息（SSE 流式回复） |
//! | `POST /ai/guide/chat/stop` | 停止进行中的回复 |

use axum::{
    extract::{DefaultBodyLimit, Multipart, Path, Query, State},
    response::{sse::{Event, KeepAlive, Sse}, IntoResponse, Response},
    routing::{delete, get, post},
    Extension, Json, Router,
};
use futures::StreamExt;
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser};
use nextrade_services::ai::guide::{GuideEvent, GuideService};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::PublicState;

const ROUTE_TABLE: [(&str, &str, &str); 18] = [
    ("POST", "/ai/guide/conversations", "AiGuide.createConversation（我方新增）"),
    ("GET", "/ai/guide/conversations", "AiGuide.listConversations（我方新增）"),
    ("GET", "/ai/guide/conversations/{id}/messages", "AiGuide.listMessages（我方新增）"),
    ("DELETE", "/ai/guide/conversations/{id}", "AiGuide.deleteConversation（我方新增）"),
    ("POST", "/ai/guide/chat/stream", "AiGuide.chatStream（我方新增）"),
    ("POST", "/ai/guide/chat/stop", "AiGuide.chatStop（我方新增）"),
    ("GET", "/ai/kefu/status", "AiAssistController.status（原版有·v6.0.1）"),
    ("POST", "/ai/kefu/handoff", "AiSessionController.handoff（原版有·v6.0.1）"),
    ("POST", "/ai/kefu/refund/prepare", "AiAgentService.refundCard（原版有·v6.0.1）"),
    ("POST", "/ai/kefu/refund/decide", "AiSessionController.agentConfirm（原版有·v6.0.1）"),
    ("POST", "/ai/kefu/cancel/prepare", "AiAgentService.cancelCard（原版有·v6.0.1）"),
    ("POST", "/ai/kefu/cancel/decide", "AiSessionController.agentConfirm（原版有·v6.0.1）"),
    ("POST", "/ai/kefu/asr", "AiAsrService（原版有·v6.0.1，流式改 HTTP 上传转写）"),
("GET", "/ai/session", "AiSessionController.session（原版有·v6.0.1）"),
("POST", "/ai/feedback", "AiSessionController.feedback（原版有·v6.0.1）"),
("POST", "/ai/leaveMessage", "AiSessionController.leaveMessage（原版有·v6.0.1）"),
("POST", "/ai/continueBot", "AiSessionController.continueBot（原版有·v6.0.1）"),
("GET", "/ai/orders", "AiSessionController.orders（原版有·v6.0.1）"),
];

/// 已实现路由（覆盖率统计）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, &format!("/api{p}"), j))
        .collect()
}

/// 需登录路由（外层 `merge_authorized` 统一套 require_auth）。
pub fn authorized_routes() -> Router<PublicState> {
    Router::new()
        .route("/ai/guide/conversations", post(create_conversation).get(list_conversations))
        .route("/ai/guide/conversations/{id}/messages", get(list_messages))
        .route("/ai/guide/conversations/{id}", delete(delete_conversation))
        .route("/ai/guide/chat/stream", post(chat_stream))
        .route("/ai/guide/chat/stop", post(chat_stop))
        .route("/ai/kefu/status", axum::routing::get(kefu_status))
        .route("/ai/kefu/handoff", post(kefu_handoff))
        .route("/ai/kefu/refund/prepare", post(kefu_refund_prepare))
        .route("/ai/kefu/refund/decide", post(kefu_refund_decide))
        .route("/ai/kefu/cancel/prepare", post(kefu_cancel_prepare))
        .route("/ai/kefu/cancel/decide", post(kefu_cancel_decide))
        .route("/ai/kefu/asr", post(kefu_asr).layer(DefaultBodyLimit::max(3 * 1024 * 1024)))
.route("/ai/session", axum::routing::get(ai_session))
.route("/ai/feedback", post(ai_feedback))
.route("/ai/leaveMessage", post(ai_leave_message))
.route("/ai/continueBot", post(ai_continue_bot))
.route("/ai/orders", axum::routing::get(ai_orders))
}

fn guide_service(state: &PublicState) -> GuideService {
    GuideService::new(
        state.repos.clone(),
        state.catalog.product.clone(),
        state.trade.order.clone(),
        state.system.recommend.clone(),
        state.system.config_client.clone(),
    )
}

fn buyer_id(auth: &AuthUser) -> Result<i32, AppError> {
    if auth.id > 0 {
        Ok(auth.id)
    } else {
        Err(AppError(Error::Validation("请先登录".to_string())))
    }
}

async fn create_conversation(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let svc = guide_service(&state);
    let conv_id = svc
        .create_conversation(user_id)
        .await
        .map_err(|e| AppError(Error::Validation(e)))?;
    ok(json!({ "convId": conv_id }))
}

async fn list_conversations(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let svc = guide_service(&state);
    ok(json!({ "list": svc.list_conversations(user_id).await }))
}

async fn list_messages(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Path(conv_id): Path<i32>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let svc = guide_service(&state);
    match svc.list_messages(user_id, conv_id).await {
        Some(list) => ok(json!({ "list": list })),
        None => Err(AppError(Error::Validation("会话不存在".to_string()))),
    }
}

async fn delete_conversation(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Path(conv_id): Path<i32>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let svc = guide_service(&state);
    let deleted = svc.delete_conversation(user_id, conv_id).await;
    ok(json!({ "deleted": deleted }))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ChatBody {
    pub conv_id: Option<i32>,
    pub content: String,
    /// 本轮图片 URL（多形式咨询：前端经既有 uploadImg 上传后传入；
    /// 可只发图不说话，content 为空时须有图）。
    pub image_url: Option<String>,
}

async fn chat_stream(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(body): Json<ChatBody>,
) -> Result<Response, AppError> {
    let user_id = buyer_id(&auth)?;
    let content = body.content.trim().to_string();
    // 图片 URL 服务端校验归一（http(s) / 长度 / 扩展名白名单）；
    // 无 vision 能力时由引擎明确提示转人工，不在此硬拒。
    let image_url = match body.image_url.as_deref().map(str::trim).filter(|u| !u.is_empty()) {
        Some(raw) => Some(
            nextrade_services::ai::multimodal::validate_image_url(raw)
                .map_err(|e| AppError(Error::Validation(e)))?,
        ),
        None => None,
    };
    if content.is_empty() && image_url.is_none() {
        return Err(AppError(Error::Validation("消息内容不能为空".to_string())));
    }
    if content.chars().count() > 8000 {
        return Err(AppError(Error::Validation(
            "消息内容过长（上限 8000 字）".to_string(),
        )));
    }
    let svc = guide_service(&state);
    let conv_id = match body.conv_id {
        Some(id) => {
            if svc.get_conversation(user_id, id).await.is_none() {
                return Err(AppError(Error::Validation("会话不存在".to_string())));
            }
            id
        }
        None => svc
            .create_conversation(user_id)
            .await
            .map_err(|e| AppError(Error::Validation(e)))?,
    };

    let (mut tx, rx) = futures::channel::mpsc::channel::<GuideEvent>(128);
    tokio::spawn(async move {
        svc.run_turn(user_id, conv_id, &content, image_url.as_deref(), &mut tx)
            .await;
    });
    let stream = rx.map(move |ev| {
        let (name, data) = match ev {
            GuideEvent::Assistant { msg_id } => {
                ("assistant", json!({ "msgId": msg_id, "convId": conv_id }))
            }
            GuideEvent::Delta(text) => ("delta", json!({ "content": text })),
            GuideEvent::ToolStart { name } => {
                ("tool", json!({ "name": name, "status": "running" }))
            }
            GuideEvent::ToolDone { name, ok, cards } => (
                "tool",
                json!({ "name": name, "status": if ok { "done" } else { "failed" }, "cards": cards }),
            ),
            GuideEvent::Usage { prompt, completion } => {
                ("usage", json!({ "promptTokens": prompt, "completionTokens": completion }))
            }
            GuideEvent::Error(msg) => ("error", json!({ "message": msg })),
            GuideEvent::Done { stopped } => ("done", json!({ "stopped": stopped })),
        };
        Ok::<Event, std::convert::Infallible>(Event::default().event(name).data(data.to_string()))
    });
    Ok(Sse::new(stream)
        .keep_alive(
            KeepAlive::new()
                .interval(std::time::Duration::from_secs(15))
                .text("keep-alive"),
        )
        .into_response())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StopBody {
    pub conv_id: i32,
}

async fn chat_stop(
    Extension(auth): Extension<AuthUser>,
    Json(body): Json<StopBody>,
) -> ApiResult<Value> {
    buyer_id(&auth)?;
    nextrade_services::ai::guide::request_stop(body.conv_id);
    ok(json!({ "stopped": true }))
}

// ————————————————— AI 智能客服（能力批 C2-A，【原版有·v6.0.1】）—————————————————

fn kefu_service(state: &PublicState) -> nextrade_services::ai::kefu::AiKefuService {
    nextrade_services::ai::kefu::AiKefuService::new(state.repos.clone())
}

async fn kefu_status(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<Value> {
    buyer_id(&auth)?;
    // 买家侧无客服账号维度：admin_id=0 不判账号限流，预算原因照常反映；
    // handoff/refundAgent 恒可用，不被预算挡。
    let status = kefu_service(&state).status(0, 0).await;
    ok(serde_json::to_value(status).unwrap_or_else(|_| json!({})))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HandoffBody {
    pub shop_id: i32,
    pub summary: Option<String>,
}

async fn kefu_handoff(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    headers: axum::http::HeaderMap,
    Json(body): Json<HandoffBody>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let user_from = headers
        .get("x-client-type")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);
    let outcome = kefu_service(&state)
        .handoff(user_id, body.shop_id.max(0), body.summary.as_deref(), user_from)
        .await?;
    ok(serde_json::to_value(outcome).unwrap_or_else(|_| json!({})))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RefundPrepareBody {
    pub shop_id: i32,
    pub order_id: i32,
}

async fn kefu_refund_prepare(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(body): Json<RefundPrepareBody>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    if body.order_id <= 0 {
        return Err(AppError(Error::Validation("订单ID不能为空".to_string())));
    }
    let card = kefu_service(&state)
        .prepare_refund(user_id, body.shop_id.max(0), body.order_id)
        .await?;
    ok(json!({ "card": card }))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RefundDecideBody {
    pub confirm_id: String,
    pub decision: String,
}

async fn kefu_refund_decide(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(body): Json<RefundDecideBody>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let card = kefu_service(&state)
        .decide_refund(user_id, body.confirm_id.trim(), body.decision.trim())
        .await?;
    ok(json!({ "card": card }))
}

// ————————————————— 取消订单代办（AI3 子线1，【原版有·v6.0.1】）—————————————————
// 与退款代办同座位：prepare 出确认卡（归属+状态门预检，不可取消
// 明确拒绝不出卡），decide 原子消费令牌后只调既有买家取消权威链。

async fn kefu_cancel_prepare(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(body): Json<RefundPrepareBody>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    if body.order_id <= 0 {
        return Err(AppError(Error::Validation("订单ID不能为空".to_string())));
    }
    let card = kefu_service(&state)
        .prepare_cancel(user_id, body.shop_id.max(0), body.order_id)
        .await?;
    ok(json!({ "card": card }))
}

async fn kefu_cancel_decide(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(body): Json<RefundDecideBody>,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let card = kefu_service(&state)
        .decide_cancel(user_id, body.confirm_id.trim(), body.decision.trim())
        .await?;
    ok(json!({ "card": card }))
}

/// 买家语音转写（多形式咨询）：multipart 整段上传
/// （`file` 音频 + 可选 `durationMs` / `format` / `sampleRate`），
/// 返回转写文字供前端回显到输入框、买家可改再发。限制照 v6
/// （60 秒 / 2MB / 最短 1 秒 / 每分钟 10 次），录音不落盘。
/// 与 v6 的差异：v6 为 WebSocket 流式边说边出字，此处 HTTP 整段
/// 转写（渠道座位复用既有 AI 注册表的 asr 能力模型）。
async fn kefu_asr(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    mut multipart: Multipart,
) -> ApiResult<Value> {
    let user_id = buyer_id(&auth)?;
    let mut audio: Option<Vec<u8>> = None;
    let mut file_name: Option<String> = None;
    let mut content_type: Option<String> = None;
    let mut declared_format: Option<String> = None;
    let mut duration_ms: Option<i64> = None;
    let mut sample_rate: Option<i64> = None;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| AppError(Error::Validation("录音上传失败，请重试".to_string())))?
    {
        match field.name().unwrap_or_default() {
            "file" => {
                file_name = field.file_name().map(ToString::to_string);
                content_type = field.content_type().map(ToString::to_string);
                let bytes = field
                    .bytes()
                    .await
                    .map_err(|_| AppError(Error::Validation("录音上传失败，请重试".to_string())))?;
                audio = Some(bytes.to_vec());
            }
            "format" => {
                declared_format = field.text().await.ok();
            }
            "durationMs" => {
                duration_ms = field.text().await.ok().and_then(|v| v.trim().parse().ok());
            }
            "sampleRate" => {
                sample_rate = field.text().await.ok().and_then(|v| v.trim().parse().ok());
            }
            _ => {
                let _ = field.bytes().await;
            }
        }
    }
    let Some(audio) = audio.filter(|b| !b.is_empty()) else {
        return Err(AppError(Error::Validation("没有收到录音".to_string())));
    };
    let Some(format) = nextrade_services::ai::multimodal::normalize_audio_format(
        declared_format.as_deref(),
        file_name.as_deref(),
        content_type.as_deref(),
    ) else {
        return Err(AppError(Error::Validation("语音输入暂不可用".to_string())));
    };
    let result = kefu_service(&state)
        .transcribe(user_id, audio, &format, duration_ms, sample_rate)
        .await?;
    ok(serde_json::to_value(result).unwrap_or_else(|_| json!({})))
}

// ————————————————— AI 客服会话面（B-AI 补口，AiSessionController）—————————————————
// 路径适配：v6 `/im/ai/*` → 我方 `/ai/*`（与 /ai/kefu/* 同座位，买家登录态）。

fn session_service(state: &PublicState) -> nextrade_services::ai::session::AiSessionService {
nextrade_services::ai::session::AiSessionService::new(state.repos.clone())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionQuery {
pub shop_id: i32,
pub conversation_id: Option<i32>,
/// 进入页面上下文（v6 记进入页面；我方只读下发不落库，接收不报错）。
pub product_id: Option<i32>,
pub order_id: Option<i32>,
}

async fn ai_session(
State(state): State<PublicState>,
Extension(auth): Extension<AuthUser>,
Query(query): Query<SessionQuery>,
) -> ApiResult<Value> {
let user_id = buyer_id(&auth)?;
let vo = session_service(&state)
.session(query.shop_id, user_id, query.conversation_id)
.await?;
ok(serde_json::to_value(vo).unwrap_or_else(|_| json!({})))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FeedbackBody {
pub message_id: i32,
pub helpful: Option<bool>,
}

async fn ai_feedback(
State(state): State<PublicState>,
Extension(auth): Extension<AuthUser>,
Json(body): Json<FeedbackBody>,
) -> ApiResult<Value> {
let user_id = buyer_id(&auth)?;
ok(session_service(&state)
.feedback(user_id, body.message_id, body.helpful)
.await?)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CardBody {
pub shop_id: i32,
pub conversation_id: i32,
pub card_message_id: Option<i32>,
}

async fn ai_leave_message(
State(state): State<PublicState>,
Extension(auth): Extension<AuthUser>,
Json(body): Json<CardBody>,
) -> ApiResult<Value> {
let user_id = buyer_id(&auth)?;
let reception = session_service(&state)
.leave_message(body.shop_id, user_id, body.conversation_id, body.card_message_id)
.await?;
ok(serde_json::to_value(reception).unwrap_or_else(|_| json!({})))
}

async fn ai_continue_bot(
State(state): State<PublicState>,
Extension(auth): Extension<AuthUser>,
Json(body): Json<CardBody>,
) -> ApiResult<Value> {
let user_id = buyer_id(&auth)?;
let reception = session_service(&state)
.continue_bot(body.shop_id, user_id, body.conversation_id, body.card_message_id)
.await?;
ok(serde_json::to_value(reception).unwrap_or_else(|_| json!({})))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OrdersQuery {
pub shop_id: i32,
pub order_status: Option<i32>,
pub limit: Option<i32>,
}

async fn ai_orders(
State(state): State<PublicState>,
Extension(auth): Extension<AuthUser>,
Query(query): Query<OrdersQuery>,
) -> ApiResult<Value> {
let user_id = buyer_id(&auth)?;
let list = session_service(&state)
.orders(query.shop_id, user_id, query.order_status, query.limit)
.await?;
ok(json!({ "list": list}))
}
