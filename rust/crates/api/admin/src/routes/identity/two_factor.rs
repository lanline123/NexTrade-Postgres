//! 管理端双因素认证路由（原版有 · v6.0.1）。
//! 对应 v6 `AdminTwoFactorController`
//! （`@RequestMapping("/adminapi/authority/adminUser/twoFactor")`）及
//! 会员重置 `UserController.resetTwoFactor`
//! （`POST /adminapi/user/user/twoFactor/reset`）。
//!
//! | 路由 | 权限 |
//! |------|------|
//! | `GET  /authority/adminUser/twoFactor/status` | 登录 |
//! | `POST /authority/adminUser/twoFactor/setup` | 登录（验密码） |
//! | `POST /authority/adminUser/twoFactor/enable` | 登录 |
//! | `POST /authority/adminUser/twoFactor/backupCodes/regenerate` | 登录 |
//! | `POST /authority/adminUser/twoFactor/disable` | 登录 |
//! | `POST /authority/adminUser/twoFactor/stepUp` | 登录 |
//! | `POST /authority/adminUser/twoFactor/reset` | `adminUserUpdateManage` + step-up |
//! | `POST /user/user/twoFactor/reset` | `userModifyManage` + step-up |
//! | `GET  /authority/adminUser/twoFactor/switches` | 登录 |
//! | `POST /authority/adminUser/twoFactor/switches` | `config`（关开关另验操作人） |
//!
//! 开关保存走专用端点而非通用登录设置保存：通用配置保存无法携带
//! 关闭开关时的人验凭证（携带即会被持久化），专用端点保留 v6
//! `TwoFactorSwitchChangeGuard` 口径。

use axum::{
    extract::State,
    http::HeaderMap,
    routing::{get, post},
    Extension, Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};

use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AuthUser};
use nextrade_services::identity::two_factor::{
    CodeType, OwnerType, TwoFactorService, STEP_UP_HEADER,
};

use crate::AdminState;

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/authority/adminUser/twoFactor/status", get(status))
        .route("/authority/adminUser/twoFactor/setup", post(setup))
        .route("/authority/adminUser/twoFactor/enable", post(enable))
        .route(
            "/authority/adminUser/twoFactor/backupCodes/regenerate",
            post(regenerate),
        )
        .route("/authority/adminUser/twoFactor/disable", post(disable))
        .route("/authority/adminUser/twoFactor/stepUp", post(step_up))
        .route("/authority/adminUser/twoFactor/reset", post(reset_admin))
        .route("/user/user/twoFactor/reset", post(reset_user))
        .route(
            "/authority/adminUser/twoFactor/switches",
            get(switches).post(save_switches),
        )
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        ("GET", "/adminapi/authority/adminUser/twoFactor/status", "AdminTwoFactorController.status"),
        ("POST", "/adminapi/authority/adminUser/twoFactor/setup", "AdminTwoFactorController.setup"),
        ("POST", "/adminapi/authority/adminUser/twoFactor/enable", "AdminTwoFactorController.enable"),
        ("POST", "/adminapi/authority/adminUser/twoFactor/backupCodes/regenerate", "AdminTwoFactorController.regenerate"),
        ("POST", "/adminapi/authority/adminUser/twoFactor/disable", "AdminTwoFactorController.disable"),
        ("POST", "/adminapi/authority/adminUser/twoFactor/stepUp", "AdminTwoFactorController.stepUp"),
        ("POST", "/adminapi/authority/adminUser/twoFactor/reset", "AdminTwoFactorController.reset"),
        ("POST", "/adminapi/user/user/twoFactor/reset", "UserController.resetTwoFactor"),
        ("GET", "/adminapi/authority/adminUser/twoFactor/switches", "LoginSettings.twoFactorSwitches"),
        ("POST", "/adminapi/authority/adminUser/twoFactor/switches", "LoginSettings.saveTwoFactorSwitches"),
    ]
    .iter()
    .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
    .collect()
}

fn service(state: &AdminState) -> TwoFactorService {
    TwoFactorService::new(state.repos.clone())
}

fn step_up_header(headers: &HeaderMap) -> Option<String> {
    headers
        .get(STEP_UP_HEADER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string)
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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResetAdminDTO {
    admin_id: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResetUserDTO {
    user_id: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct SwitchesDTO {
    admin_two_factor_enabled: Option<i32>,
    user_two_factor_enabled: Option<i32>,
    two_factor_code: Option<String>,
    two_factor_code_type: Option<String>,
    #[serde(rename = "password")]
    pwd: Option<String>,
}

impl Default for SwitchesDTO {
    fn default() -> Self {
        Self {
            admin_two_factor_enabled: None,
            user_two_factor_enabled: None,
            two_factor_code: None,
            two_factor_code_type: None,
            pwd: None,
        }
    }
}

async fn status(State(state): State<AdminState>, Extension(auth): Extension<AuthUser>) -> ApiResult<Value> {
    let status = service(&state).status(OwnerType::Admin, auth.id).await?;
    ok(serde_json::to_value(status).unwrap_or_else(|_| json!({})))
}

async fn setup(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<SetupDTO>,
) -> ApiResult<Value> {
    let setup = service(&state).setup_admin(auth.id, dto.pwd.as_deref()).await?;
    ok(serde_json::to_value(setup).unwrap_or_else(|_| json!({})))
}

async fn enable(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<EnableDTO>,
) -> ApiResult<Vec<String>> {
    ok(service(&state)
        .enable(OwnerType::Admin, auth.id, &dto.setup_token, &dto.code)
        .await?)
}

async fn regenerate(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CodeDTO>,
) -> ApiResult<Vec<String>> {
    ok(service(&state).regenerate(OwnerType::Admin, auth.id, &dto.code).await?)
}

async fn disable(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CodeDTO>,
) -> ApiResult<&'static str> {
    service(&state)
        .disable(OwnerType::Admin, auth.id, &dto.code, CodeType::parse(dto.code_type.as_deref())?)
        .await?;
    ok("已关闭两步验证")
}

async fn step_up(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CodeDTO>,
) -> ApiResult<Value> {
    let token = service(&state)
        .issue_step_up(OwnerType::Admin, auth.id, &dto.code, CodeType::parse(dto.code_type.as_deref())?)
        .await?;
    ok(json!({ "stepUpToken": token }))
}

/// 重置其他管理员绑定：不能重置自己（v6 口径），须 step-up，记管理日志。
async fn reset_admin(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    headers: HeaderMap,
    Json(dto): Json<ResetAdminDTO>,
) -> ApiResult<&'static str> {
    if dto.admin_id == auth.id {
        return Err(Error::biz(400, "不能重置自己的两步验证，请联系其他管理员重置").into());
    }
    let svc = service(&state);
    svc.require_step_up(OwnerType::Admin, auth.id, step_up_header(&headers).as_deref())
        .await?;
    let target = state
        .repos
        .identity
        .auth
        .find_by_id(dto.admin_id)
        .await?
        .ok_or_else(|| Error::biz(400, "管理员不存在"))?;
    svc.reset(OwnerType::Admin, dto.admin_id).await?;
    let log = nextrade_services::identity::admin_log::AdminLogService::new(state.repos.clone());
    let _ = log
        .record_log(
            auth.id,
            "admin",
            0,
            &format!("重置管理员双因素验证：{}", target.username),
            None,
            None,
        )
        .await;
    ok("已重置")
}

/// 重置会员绑定：须 step-up，记管理日志。
async fn reset_user(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    headers: HeaderMap,
    Json(dto): Json<ResetUserDTO>,
) -> ApiResult<&'static str> {
    let svc = service(&state);
    svc.require_step_up(OwnerType::Admin, auth.id, step_up_header(&headers).as_deref())
        .await?;
    let target = state
        .repos
        .member
        .user
        .find_by_id(dto.user_id)
        .await?
        .ok_or_else(|| Error::biz(400, "会员不存在"))?;
    svc.reset(OwnerType::User, dto.user_id).await?;
    let log = nextrade_services::identity::admin_log::AdminLogService::new(state.repos.clone());
    let _ = log
        .record_log(
            auth.id,
            "admin",
            0,
            &format!("重置会员双因素验证：{}", target.username),
            None,
            None,
        )
        .await;
    ok("已重置")
}

async fn switches(State(state): State<AdminState>) -> ApiResult<Value> {
    let (admin, user) = service(&state).switches().await;
    ok(json!({
        "adminTwoFactorEnabled": i32::from(admin),
        "userTwoFactorEnabled": i32::from(user),
    }))
}

async fn save_switches(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<SwitchesDTO>,
) -> ApiResult<Value> {
    // 开关保存属系统配置：复用既有 config 权限口径（方法级权限表外手工校验）。
    let allowed = state
        .identity
        .permission
        .check_scoped(auth.id, auth.shop_id, &["config"])
        .await
        .unwrap_or(false);
    if !allowed {
        return Err(Error::Forbidden("无权限执行该操作".into()).into());
    }
    let logs = service(&state)
        .save_switches(
            auth.id,
            dto.admin_two_factor_enabled.map(|v| v == 1),
            dto.user_two_factor_enabled.map(|v| v == 1),
            dto.two_factor_code.as_deref(),
            dto.two_factor_code_type.as_deref(),
            dto.pwd.as_deref(),
        )
        .await?;
    if !logs.is_empty() {
        let log = nextrade_services::identity::admin_log::AdminLogService::new(state.repos.clone());
        for entry in &logs {
            let _ = log.record_log(auth.id, "admin", 0, entry, None, None).await;
        }
    }
    switches(State(state)).await
}
