//! 会员双因素认证路由（原版有 · v6.0.1）。
//! 对应 v6 `UserTwoFactorController`
//! （`@RequestMapping("/api/user/user/twoFactor")`），全部需登录。

use axum::{
    extract::State,
    middleware,
    routing::{get, post},
    Extension, Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};

use nextrade_security::web::{ok, require_auth, ApiResult, AuthUser};
use nextrade_services::identity::two_factor::{CodeType, OwnerType, TwoFactorService};

use crate::PublicState;

pub fn routes(state: &PublicState) -> Router<PublicState> {
    Router::new()
        .route("/user/user/twoFactor/status", get(status))
        .route("/user/user/twoFactor/setup", post(setup))
        .route("/user/user/twoFactor/sendCode", post(send_code))
        .route("/user/user/twoFactor/enable", post(enable))
        .route(
            "/user/user/twoFactor/backupCodes/regenerate",
            post(regenerate),
        )
        .route("/user/user/twoFactor/disable", post(disable))
        .route("/user/user/twoFactor/stepUp", post(step_up))
        .layer(middleware::from_fn_with_state(
            state.jwt.clone(),
            require_auth,
        ))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        ("GET", "/api/user/user/twoFactor/status", "UserTwoFactorController.status"),
        ("POST", "/api/user/user/twoFactor/setup", "UserTwoFactorController.setup"),
        ("POST", "/api/user/user/twoFactor/sendCode", "UserTwoFactorController.sendCode"),
        ("POST", "/api/user/user/twoFactor/enable", "UserTwoFactorController.enable"),
        ("POST", "/api/user/user/twoFactor/backupCodes/regenerate", "UserTwoFactorController.regenerate"),
        ("POST", "/api/user/user/twoFactor/disable", "UserTwoFactorController.disable"),
        ("POST", "/api/user/user/twoFactor/stepUp", "UserTwoFactorController.stepUp"),
    ]
    .iter()
    .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
    .collect()
}

fn service(state: &PublicState) -> TwoFactorService {
    TwoFactorService::new(state.repos.clone())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct SetupDTO {
    #[serde(rename = "password")]
    pwd: Option<String>,
    channel: Option<String>,
    verify_code: Option<String>,
}

impl Default for SetupDTO {
    fn default() -> Self {
        Self { pwd: None, channel: None, verify_code: None }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SendCodeDTO {
    channel: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EnableDTO {
    setup_token: String,
    code: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct CodeDTO {
    code: String,
    code_type: Option<String>,
}

impl Default for CodeDTO {
    fn default() -> Self {
        Self { code: String::new(), code_type: None }
    }
}

async fn status(State(state): State<PublicState>, Extension(auth): Extension<AuthUser>) -> ApiResult<Value> {
    let status = service(&state).user_status(auth.id).await?;
    ok(serde_json::to_value(status).unwrap_or_else(|_| json!({})))
}

async fn setup(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<SetupDTO>,
) -> ApiResult<Value> {
    let setup = service(&state)
        .setup_user(
            auth.id,
            dto.pwd.as_deref(),
            dto.channel.as_deref(),
            dto.verify_code.as_deref(),
        )
        .await?;
    ok(serde_json::to_value(setup).unwrap_or_else(|_| json!({})))
}

async fn send_code(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<SendCodeDTO>,
) -> ApiResult<&'static str> {
    service(&state).send_user_code(auth.id, &dto.channel).await?;
    ok("验证码已发送")
}

async fn enable(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<EnableDTO>,
) -> ApiResult<Vec<String>> {
    ok(service(&state)
        .enable(OwnerType::User, auth.id, &dto.setup_token, &dto.code)
        .await?)
}

async fn regenerate(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CodeDTO>,
) -> ApiResult<Vec<String>> {
    ok(service(&state).regenerate(OwnerType::User, auth.id, &dto.code).await?)
}

async fn disable(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CodeDTO>,
) -> ApiResult<&'static str> {
    service(&state)
        .disable(OwnerType::User, auth.id, &dto.code, CodeType::parse(dto.code_type.as_deref())?)
        .await?;
    ok("已关闭两步验证")
}

async fn step_up(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CodeDTO>,
) -> ApiResult<Value> {
    let token = service(&state)
        .issue_step_up(OwnerType::User, auth.id, &dto.code, CodeType::parse(dto.code_type.as_deref())?)
        .await?;
    ok(json!({ "stepUpToken": token }))
}
