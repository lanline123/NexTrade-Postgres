//! 管理后台 API（对应原 `nextrade-adminapi` 模块）。
//!
//! 路由前缀 `/adminapi`，与原 Java 控制器保持一致：
//! | 路由 | 原 Java 控制器 |
//! |------|---------------|
//! | `POST /adminapi/login` | Spring Security `LoginFilter` |
//! | `GET /adminapi/authority/adminUser/list` | `AdminUserController.list` |
//! | `GET /adminapi/product/list` | `ProductController.list` |
//! | `GET /adminapi/order/list` | `OrderController.list` |
//! | `POST /adminapi/order/ship` | `OrderController.ship` |

mod support;

use tower_http::services::ServeDir;

use axum::{
    extract::{Query, State},
    http::StatusCode,
    middleware,
    routing::{get, post},
    Extension, Json, Router,
};
use serde::Deserialize;
use nextrade_core::error::ApiResponse;
use nextrade_core::models::{LoginDTO, MobileLoginDTO};
use nextrade_core::types::PageResult;
use nextrade_openapi as openapi;
use nextrade_security::web::{ok, require_auth, ApiResult, AppError, AuthUser};
use nextrade_security::JwtService;

pub mod root;
pub mod routes;

/// 本 crate 实际注册的路由（用于计算与原 Java 契约的覆盖率）。
///
/// 由 `python tools/check_api_coverage.py` 静态校验；此处显式声明以便
/// 运行时 `/openapi/coverage` 给出同样的数字。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    let base = [(
        "POST",
        "/adminapi/login/signin",
        "LoginFilter.attemptAuthentication",
    )];
    let mut out: Vec<nextrade_openapi::RouteDoc> = base
        .iter()
        .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
        .collect();
    out.extend(routes::implemented_routes());
    // 根级通道（`/im/**`、`/img/**` 等不带 `/adminapi` 前缀的控制器）同样要计入
    // 运行时覆盖率口径，否则 `/openapi/coverage` 会比静态扫描少报。
    out.extend(root::implemented_routes());
    out
}

/// 构建契约/覆盖率文档端点状态。
fn openapi_state() -> nextrade_openapi::OpenApiState {
    nextrade_openapi::OpenApiState::new(nextrade_openapi::Contract::embedded(), implemented_routes())
}

/// 管理端应用状态。
#[derive(Clone)]
pub struct AdminState {
    pub identity: std::sync::Arc<nextrade_services::identity::Services>,
    pub merchant: std::sync::Arc<nextrade_services::merchant::Services>,
    pub catalog: std::sync::Arc<nextrade_services::catalog::Services>,
    pub trade: std::sync::Arc<nextrade_services::trade::Services>,
    pub payment: std::sync::Arc<nextrade_services::payment::Services>,
    pub marketing: std::sync::Arc<nextrade_services::marketing::Services>,
    pub member: std::sync::Arc<nextrade_services::member::Services>,
    pub logistics: std::sync::Arc<nextrade_services::logistics::Services>,
    pub content: std::sync::Arc<nextrade_services::content::Services>,
    pub system: std::sync::Arc<nextrade_services::system::Services>,
    pub im: std::sync::Arc<nextrade_services::im::Services>,
    pub analytics: std::sync::Arc<nextrade_services::analytics::Services>,
    pub wholesale: std::sync::Arc<nextrade_services::wholesale::Services>,
    pub lang: std::sync::Arc<nextrade_services::lang::Services>,
    pub vendor: std::sync::Arc<nextrade_services::vendor::Services>,
    pub pos: std::sync::Arc<nextrade_services::pos::Services>,
    pub o2o: std::sync::Arc<nextrade_services::o2o::Services>,
    /// 平台联邦（hub 上下文）。
    pub hub: std::sync::Arc<nextrade_services::hub::Services>,
    /// 站点搬家（site_clone 上下文）。
    pub site_clone: std::sync::Arc<nextrade_services::site_clone::Services>,
    /// 外卖聚合（takeout 上下文）。
    pub takeout: std::sync::Arc<nextrade_services::takeout::Services>,
    /// 仓储聚合直通（少量收银辅助 handler 直接读库）。
    pub repos: std::sync::Arc<nextrade_infrastructure::db::Repositories>,
    pub jwt: JwtService,
}

/// 构建管理后台路由。
///
/// 路径严格对齐原 Java 控制器的 `@RequestMapping` 组合结果，例如订单域是
/// `/adminapi/order/order/list`（控制器前缀 `/adminapi/order/order`），
/// 而不是想当然的 `/adminapi/order/list`。可用
/// `python tools/check_api_coverage.py` 校验。
pub fn router(state: AdminState) -> Router {
    // —— 根级路由（无 `/adminapi` 前缀：/im/** 需登录，/img|/video|/app 免登录）——
    let govern_state = support::govern_guard::GovernGuardState {
        pool: state.repos.pool.clone(),
        permission: state.identity.permission.clone(),
        admin_log: state.identity.admin_log.clone(),
    };
    let root_protected = root::merge_protected(&state)
        // R3：治理写拦截挂权限内层（先权限、后治理，见 govern_guard 模块头）
        .layer(middleware::from_fn_with_state(
            govern_state.clone(),
            support::govern_guard::enforce_govern,
        ))
        // FIX1：根级 /im/** 同挂方法级权限（此前仅登录，AI 客服/知识库裸奔）
        .layer(middleware::from_fn_with_state(
            state.identity.permission.clone(),
            support::permissions::enforce,
        ))
        .layer(middleware::from_fn_with_state(
            state.jwt.clone(),
            require_auth,
        ))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            support::api_token::api_token_auth,
        ));
    let root_public = root::merge_public(&state);

    let protected = Router::new()
        // —— 系统（自加端点，不在原契约内）——
        .route("/system/profile/password", post(change_password))
        // —— 各业务域（routes/ 子模块，按域并行开发）——
        .merge(routes::merge_all(&state))
        // R3：治理写拦截挂权限内层（先权限、后治理）
        .layer(middleware::from_fn_with_state(
            govern_state,
            support::govern_guard::enforce_govern,
        ))
        // 方法级权限（对应 Java `@PreAuthorize("@pms.hasPermission(...)")`）
        .layer(middleware::from_fn_with_state(
            state.identity.permission.clone(),
            support::permissions::enforce,
        ))
        // 登录态（必须最外层：先认证再鉴权）
        .layer(middleware::from_fn_with_state(
            state.jwt.clone(),
            require_auth,
        ))
        // API Token 认证（Java ApiTokenAuthenticationFilter：X-Api-Token 命中
        // 时短路 JWT 链，置于 require_auth 之外层）
        .layer(middleware::from_fn_with_state(
            state.clone(),
            support::api_token::api_token_auth,
        ));

    // 管理端匿名路由：Java 的 `URL_WHITELIST` + LoginFilter 登录端点，全部挂 `/adminapi`
    let admin_public = routes::merge_public(&state)
        .route("/login/branding", get(login_branding))
        .route("/login/sendMobileCode", post(send_mobile_code))
        // 原系统登录由 Spring Security 的 LoginFilter 注册：
        // `setFilterProcessesUrl("/adminapi/login/signin")`
        .route("/login/signin", post(login))
        .route("/login/mobileSignin", post(login_mobile))
        // 登录第二步验证（原版有 · v6.0.1）
        .route("/login/twoFactorVerify", post(login_two_factor_verify))
        // 刷新令牌为 Rust 版新增（原系统靠 Redis 会话续期）
        .route("/login/refresh", post(refresh))
        .route("/health", get(health));

    Router::new()
        .route("/health", get(health))
        .route("/version", get(version))
        .route("/metrics", get(metrics))
        // WebSocket（管理端客服工作台）：`/ws?token=...&platform=admin`
        .route("/ws", get(ws_handler))
        .nest("/adminapi", protected)
        .nest("/adminapi", admin_public)
        .merge(root_public)
        .merge(root_protected)
        // 本地对象存储（上传文件）；nginx 需把 /static 反代到本服务
        .nest_service(
            "/static",
            ServeDir::new(
                std::env::var("NEXTTRADE_FILE__UPLOAD_DIR").unwrap_or_else(|_| "./uploads".to_string()),
            ),
        )
        .with_state(state)
        // —— 契约与覆盖率（重写期间对照用）——
        // 该子路由自带状态，须在 `with_state` 之后合并。
        .merge(openapi::routes(openapi_state()))
}

/// 登录前只读取公开的后台标识，不接受配置键或返回整组全局设置。
async fn login_branding(State(state): State<AdminState>) -> ApiResult<serde_json::Value> {
    let logo = state
        .repos
        .system
        .config_basic
        .find_by_code("adminLightLogo")
        .await?
        .unwrap_or_default();
    ok(serde_json::json!({ "adminLightLogo": logo }))
}

/// `POST /adminapi/login/sendMobileCode`：后台登录页短信验证码。
///
/// 原 Java 由 `URL_WHITELIST`（`/adminapi/login/**`）放行，且与 C 端
/// `POST /api/user/login/sendMobileCode` 共用同一 Service 方法。
async fn send_mobile_code(
    State(state): State<AdminState>,
    Json(dto): Json<nextrade_core::models::member::login::RegisterSmsDTO>,
) -> ApiResult<()> {
    state.member.login.send_mobile_code(&dto).await?;
    ok(())
}

/// 登录请求（兼容原前端字段）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RefreshDTO {
    refresh_token: String,
}

/// `POST /adminapi/login`：后台登录。
async fn login(
    State(state): State<AdminState>,
    headers: axum::http::HeaderMap,
    Json(dto): Json<LoginDTO>,
) -> Result<Json<ApiResponse<serde_json::Value>>, AppError> {
    let ip = headers
        .get("X-Forwarded-For")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .unwrap_or("unknown")
        .to_string();
    let outcome = state.identity.auth.login(&dto, &ip).await?;
    login_outcome_response(&state, &headers, outcome)
}

/// 登录结果出参：挑战态回 `needTwoFactor + twoFactorTicket` 且不带令牌
/// （v6 `LoginVO` 同名字段）；签发态与既有出参逐字一致。
fn login_outcome_response(
    state: &AdminState,
    headers: &axum::http::HeaderMap,
    outcome: nextrade_services::identity::auth::AdminLoginOutcome,
) -> Result<Json<ApiResponse<serde_json::Value>>, AppError> {
    use nextrade_services::identity::auth::AdminLoginOutcome;
    match outcome {
        AdminLoginOutcome::Session(vo) => {
            trigger_license_checkin(state, headers);
            let value = serde_json::to_value(vo)
                .map_err(|e| AppError(nextrade_core::Error::Internal(e.to_string())))?;
            Ok(Json(ApiResponse::success(value)))
        }
        AdminLoginOutcome::TwoFactorChallenge { ticket } => Ok(Json(ApiResponse::success(
            serde_json::json!({
                "needTwoFactor": true,
                "twoFactorTicket": ticket,
            }),
        ))),
    }
}

/// 登录第二步验证请求（v6 `TwoFactorLoginDTO`）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TwoFactorLoginDTO {
    ticket: String,
    code: String,
    code_type: Option<String>,
}

/// `POST /adminapi/login/twoFactorVerify`：登录第二步验证。
async fn login_two_factor_verify(
    State(state): State<AdminState>,
    headers: axum::http::HeaderMap,
    Json(dto): Json<TwoFactorLoginDTO>,
) -> Result<Json<ApiResponse<nextrade_core::models::LoginVO>>, AppError> {
    let ip = headers
        .get("X-Forwarded-For")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .unwrap_or("unknown")
        .to_string();
    let vo = state
        .identity
        .auth
        .login_two_factor_verify(&dto.ticket, &dto.code, dto.code_type.as_deref(), &ip)
        .await?;
    trigger_license_checkin(&state, &headers);
    Ok(Json(ApiResponse::success(vo)))
}

/// 管理员登录成功后触发一次授权上报（我方新增，fail-soft）：
/// fire-and-forget 异步执行，授权中心不可达也绝不影响登录；adminHost 取
/// 请求的 X-Forwarded-Host / Host（部署在反代后时以转发头为准）。
fn trigger_license_checkin(state: &AdminState, headers: &axum::http::HeaderMap) {
    let host = headers
        .get("X-Forwarded-Host")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| headers.get("host").and_then(|v| v.to_str().ok()))
        .map(str::to_string);
    nextrade_services::system::license::LicenseService::spawn_checkin(
        state.repos.clone(),
        host,
    );
}

/// `POST /adminapi/login/mobileSignin`：后台手机验证码登录。
async fn login_mobile(
    State(state): State<AdminState>,
    headers: axum::http::HeaderMap,
    Json(dto): Json<MobileLoginDTO>,
) -> Result<Json<ApiResponse<serde_json::Value>>, AppError> {
    let ip = headers
        .get("X-Forwarded-For")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .unwrap_or("unknown")
        .to_string();
    let outcome = state.identity.auth.login_mobile(&dto, &ip).await?;
    login_outcome_response(&state, &headers, outcome)
}

/// `POST /adminapi/login/refresh`：刷新令牌。
async fn refresh(
    State(state): State<AdminState>,
    Json(dto): Json<RefreshDTO>,
) -> Result<Json<ApiResponse<nextrade_core::models::LoginVO>>, AppError> {
    let vo = state.identity.auth.refresh(&dto.refresh_token).await?;
    Ok(Json(ApiResponse::success(vo)))
}

/// `GET /adminapi/health`：健康检查。
async fn health() -> Json<ApiResponse<&'static str>> {
    Json(ApiResponse::success("UP"))
}

/// `GET /version`：后端版本自报（我方新增，热更新 P1 版本感知）。
///
/// 无需鉴权（与 `/health` 同级），供 updater 健康检查与运维探活比对版本戳；
/// 只暴露版本号/commit/构建号，不含任何配置与凭据。
async fn version() -> Json<ApiResponse<nextrade_common::version::BackendVersion>> {
    Json(ApiResponse::success(
        nextrade_common::version::backend_version(),
    ))
}

/// 进程启动时间（首次抓取时初始化，用于 uptime）。
static PROCESS_START: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

/// `GET /metrics`：Prometheus 文本指标（无需鉴权，供运维采集）。
async fn metrics() -> (axum::http::HeaderMap, String) {
    let start = PROCESS_START.get_or_init(std::time::Instant::now);
    let uptime = start.elapsed().as_secs();
    let version = env!("CARGO_PKG_VERSION");
    let body = format!(
        "# HELP nextrade_up 服务存活标记\n         # TYPE nextrade_up gauge\n         nextrade_up 1\n         # HELP nextrade_build_info 构建版本\n         # TYPE nextrade_build_info gauge\n         nextrade_build_info{{version=\"{version}\"}} 1\n         # HELP nextrade_uptime_seconds 进程运行秒数\n         # TYPE nextrade_uptime_seconds gauge\n         nextrade_uptime_seconds {uptime}\n"
    );
    let mut headers = axum::http::HeaderMap::new();
    headers.insert(
        axum::http::header::CONTENT_TYPE,
        axum::http::HeaderValue::from_static("text/plain; version=0.0.4; charset=utf-8"),
    );
    (headers, body)
}

/// `GET /adminapi/product/list`：商品分页。
async fn product_list(
    State(state): State<AdminState>,
    Query(query): Query<nextrade_core::models::ProductListQuery>,
) -> ApiResult<PageResult<nextrade_core::models::ProductVO>> {
    let page = state.catalog.product.list(&query).await?;
    ok(page)
}

/// `POST /adminapi/system/profile/password`：修改密码。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChangePasswordDTO {
    old_password: String,
    new_password: String,
}

async fn change_password(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    headers: axum::http::HeaderMap,
    Json(dto): Json<ChangePasswordDTO>,
) -> ApiResult<&'static str> {
    // 双因素 step-up（原版有 · v6.0.1）：改密码须二次验证。
    let token = headers
        .get(nextrade_services::identity::two_factor::STEP_UP_HEADER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    nextrade_services::identity::two_factor::TwoFactorService::new(state.repos.clone())
        .require_step_up(
            nextrade_services::identity::two_factor::OwnerType::Admin,
            auth.id,
            token.as_deref(),
        )
        .await?;
    state
        .identity
        .auth
        .change_password(auth.id, &dto.old_password, &dto.new_password)
        .await?;
    ok("密码修改成功")
}

/// `/ws`：WebSocket 握手（管理端 token 同样适用；对齐 Java `/ws`）。
async fn ws_handler(
    ws: axum::extract::ws::WebSocketUpgrade,
    State(state): State<AdminState>,
    Query(q): Query<nextrade_security::ws::WsQuery>,
) -> axum::response::Response {
    nextrade_security::ws::handle_upgrade(ws, state.jwt.clone(), q).await
}

/// 路由 404 兜底。
pub async fn not_found() -> (StatusCode, Json<ApiResponse<()>>) {
    (
        StatusCode::NOT_FOUND,
        Json(ApiResponse::fail(404, "接口不存在")),
    )
}
