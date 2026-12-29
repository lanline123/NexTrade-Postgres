//! 商城前台 API（对应原 `nextrade-api` 模块）。
//!
//! 路由前缀 `/api`，路径严格对齐原 Java 控制器的 `@RequestMapping`
//! 组合结果（注意「控制器名重复一次」的形式）：
//! | 路由 | 原 Java 控制器 |
//! |------|---------------|
//! | `GET  /api/product/product/list` | `ProductController.list` |
//! | `GET  /api/product/product/detail` | `ProductController.detail` |
//! | `POST /api/user/login/signin` | Spring Security `ClientLoginFilter` |
//! | `POST /api/user/regist/registAct` | `RegisterController.register` |
//! | `GET  /api/cart/cart/list` | `CartController.list` |
//! | `POST /api/cart/cart/addToCart` | `CartController.addProductToCart` |
//! | `POST /api/order/check/submit` | `CheckController.submit` |
//! | `GET  /api/user/order/list` | `UserOrderController.list` |

use tower_http::services::ServeDir;

use axum::{
    extract::{Query, Request, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Extension, Json, Router,
};
use serde::Deserialize;
use std::sync::Arc;
use nextrade_core::error::ApiResponse;
use nextrade_core::models::{LoginVO, OrderCreateDTO, OrderCreateVO, ProductListQuery};
use nextrade_core::types::PageResult;
use nextrade_openapi as openapi;
use nextrade_security::web::{ok, require_auth, ApiResult, AppError, AuthUser};
use nextrade_security::JwtService;
use nextrade_services::trade::cart::CartService;
use nextrade_services::catalog::category_all::CatalogService;
use nextrade_services::content::article::ContentService;
use nextrade_services::marketing::coupon::CouponService;
use nextrade_services::content::decorate::DecorateService;
use nextrade_services::logistics::shipping_list::LogisticsService;
use nextrade_services::member::member_lists::MemberService;
use nextrade_services::trade::order::OrderService;
use nextrade_services::catalog::product::ProductService;
use nextrade_services::marketing::salesman::SalesmanService;
use nextrade_services::marketing::seckill::SeckillService;
use nextrade_services::catalog::short_url::ShortUrlService;
use nextrade_services::im::im_message::ImMessageService;
use nextrade_services::merchant::shop::ShopService;
use nextrade_services::merchant::merchant_client::MerchantClientService;
use nextrade_services::system::config_client::ConfigClientService;
use nextrade_services::content::share::ShareService;
use nextrade_services::system::region_client::RegionClientService;
use nextrade_services::im::web_socket::WebSocketService;
use nextrade_services::content::wechat_live_sync_callback::WechatLiveSyncCallbackService;
use nextrade_services::merchant::shop_client_category::ShopClientCategoryService;
use nextrade_services::logistics::sunmi_print_callback::SunmiPrintCallbackService;
use nextrade_services::marketing::buyer_show_client::BuyerShowClientService;
use nextrade_services::content::seo::SeoService;
use nextrade_services::system::pc::PcService;
use nextrade_services::wholesale::wholesale_client::WholesaleClientService;
use nextrade_services::catalog::product_manage::ProductManageService;
use nextrade_services::merchant::shop_client::ShopClientService;
use nextrade_services::trade::aftersales_client::AftersalesClientService;
use nextrade_services::member::user_center::UserCenterService;
use nextrade_services::catalog::category::CategoryService;
use nextrade_services::marketing::time_discount::TimeDiscountService;
use nextrade_services::payment::paylog::PaylogService;
use nextrade_services::member::user::UserService;

mod guest;
pub mod routes;
pub mod root;

/// 商城前台应用状态。
#[derive(Clone)]
pub struct PublicState {
    pub merchant: std::sync::Arc<nextrade_services::merchant::Services>,
    pub wholesale: std::sync::Arc<nextrade_services::wholesale::Services>,
    pub catalog: std::sync::Arc<nextrade_services::catalog::Services>,
    pub trade: std::sync::Arc<nextrade_services::trade::Services>,
    pub payment: std::sync::Arc<nextrade_services::payment::Services>,
    pub marketing: std::sync::Arc<nextrade_services::marketing::Services>,
    pub member: std::sync::Arc<nextrade_services::member::Services>,
    pub logistics: std::sync::Arc<nextrade_services::logistics::Services>,
    pub content: std::sync::Arc<nextrade_services::content::Services>,
    pub system: std::sync::Arc<nextrade_services::system::Services>,
    /// o2o（本地生活）前台域：自提人/自提模板/预约库存日历。
    pub o2o: std::sync::Arc<nextrade_services::o2o::Services>,
    pub im: std::sync::Arc<nextrade_services::im::Services>,
    /// 平台联邦（hub 上下文）。
    pub hub: std::sync::Arc<nextrade_services::hub::Services>,
    /// 站点搬家（site_clone 上下文）。
    pub site_clone: std::sync::Arc<nextrade_services::site_clone::Services>,
    /// 外卖聚合（takeout 上下文）。
    pub takeout: std::sync::Arc<nextrade_services::takeout::Services>,
    pub jwt: JwtService,
    /// 本地上传/H5 静态资源目录（config.yaml `file.upload_dir`）。
    pub upload_dir: String,
    /// 内部接口密钥（config.yaml `internal.api_key`，保护 `/api/socket/send`）。
    pub internal_api_key: String,
    /// 仓储聚合直通（图搜等少量接口需要直接查表）。
    pub repos: std::sync::Arc<nextrade_infrastructure::db::Repositories>,
}

/// 构建商城前台路由。
///
/// 路径严格对齐原 Java 控制器的 `@RequestMapping` 组合结果。注意许多域是
/// 「控制器名重复一次」的形式，例如购物车是 `/api/cart/cart/list`、
/// 会员订单是 `/api/user/order/list`，而不是想当然的 `/api/cart/list`。
/// 可用 `python tools/check_api_coverage.py` 校验。
pub fn router(state: PublicState) -> Router {
    // —— 根级路由（无 `/api` 前缀：/im/** 需登录，/s/{code} 免登录）——
    let root_protected = root::merge_protected(&state)
        .layer(middleware::from_fn_with_state(state.jwt.clone(), require_auth));
    let root_public = root::merge_public(&state);

    // 需要登录的接口
    let authorized = Router::new()
        // —— 购物车（CartController @ /api/cart/cart）——
        .route("/cart/cart/list", get(cart_list))
        .route("/cart/cart/addToCart", post(cart_add))
        .route("/cart/cart/updateItem", post(cart_update))
        .route("/cart/cart/updateCheck", post(cart_check))
        .route("/cart/cart/removeItem", post(cart_remove))
        .route("/cart/cart/clear", post(cart_clear))
        // —— 订单（CheckController @ /api/order/check）——
        .route("/order/check/submit", post(order_create))
        // —— 会员订单（UserOrderController @ /api/user/order）——
        .route("/user/order/list", get(order_list))
        .route("/user/order/detail", get(order_detail))
        .route("/user/order/cancelOrder", post(order_cancel))
        // —— 会员资料（UserController @ /api/user/user）——
        .route("/user/user/detail", get(profile))
        // —— 各业务域需登录接口（routes/ 子模块，按域并行开发）——
        .merge(routes::merge_authorized(&state))
        .layer(middleware::from_fn_with_state(
            state.jwt.clone(),
            require_auth,
        ));

    // 公开域路由（无需登录），与需登录路由组同挂载于 `/api` 下
    let public_api = routes::merge_public(&state);

    // 契约内 `/api` 前缀的公开路由（含登录/注册/商城首页商品列表）
    let public_root = Router::new()
        .route("/product/product/list", get(product_list))
        // 原系统登录由 Spring Security 的 ClientLoginFilter 注册：
        // `setFilterProcessesUrl("/api/user/login/signin")`
        .route("/user/login/signin", post(user_login))
        // 登录第二步验证（原版有 · v6.0.1）
        .route("/user/login/twoFactorVerify", post(user_two_factor_verify))
        .route("/user/regist/registAct", post(user_register))
        .route("/health", get(health));

    Router::new()
        // 裸根健康检查（负载均衡探活用，不属于契约）
        .route("/health", get(health))
        // 后端版本自报（我方新增，热更新 P1；与管理端 /version 同口径）
        .route("/version", get(version))
        // WebSocket：`/ws?token=...&platform=...`（对齐 Java API 模块 `/ws`）
        .route("/ws", get(ws_handler))
        .nest(
            "/api",
            authorized
                .merge(public_api)
                .merge(public_root)
                .nest("/guest", guest::routes(&state))
                // 店铺小程序作用域：按 `x-mini-app-id` 解析绑定并把作用域
                // 写入 task-local，未登记 appid 硬拒绝（见函数注释）。
                .layer(middleware::from_fn_with_state(
                    state.clone(),
                    mini_shop_scope_layer,
                )),
        )
        .merge(root_public)
        .merge(root_protected)
        // 本地对象存储（上传文件）。
        // 注：曾额外 fallback 到 `crates/pc-web/public` 托管 Leptos 版 PC 的 CSS/图标；
        // 该 Leptos 实现已于 2026-10-20 下线，PC 前端改为独立 Vue SPA（仓库根 `pc-web/`），
        // 其静态资源由 nginx / Vite 自行托管，不再经过本服务。
        .nest_service(
            "/static",
            ServeDir::new(state.upload_dir.clone()),
        )
        .with_state(state)
        // —— 契约与覆盖率（重写期间对照用）——
        .merge(openapi::routes(openapi_state()))
}

/// 店铺小程序作用域中间件（店铺独立绑定小程序，我方新增）。
///
/// 客户端（微信小程序构建）在每请求带 `x-mini-app-id` 上报自身 appid：
/// - 无此头（H5 / PC / 平台外渠道）→ 直接放行，作用域保持默认平台语义；
/// - 平台小程序 appid → 放行（平台语义）；
/// - 已绑定且启用的店铺 appid → 在 [`MiniShopScope`] 店铺作用域内执行，
///   Service 层据此强制把商品/购物车/订单/支付收口到该店；
/// - 未登记 / 已停用 / 已解绑的 appid → **403 硬拒绝**，绝不回落平台
///   全量模式（防隔离击穿：解绑后旧包继续跑也不能看到全平台数据）。
async fn mini_shop_scope_layer(
    State(state): State<PublicState>,
    req: Request,
    next: Next,
) -> Response {
    use nextrade_infrastructure::db::repo::member::mini_shop_scope::MiniShopScope;
    use nextrade_services::merchant::shop_mini_program::AppResolution;

    let app_id = req
        .headers()
        .get("x-mini-app-id")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let Some(app_id) = app_id else {
        return next.run(req).await;
    };
    match state.merchant.shop_mini_program.resolve(&app_id).await {
        Ok(AppResolution::Platform) => next.run(req).await,
        Ok(AppResolution::Shop(shop_id)) => {
            MiniShopScope::for_shop(shop_id).scope(next.run(req)).await
        }
        Ok(AppResolution::Unknown) => (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({
                "code": 403,
                "msg": "该小程序未绑定店铺或绑定已停用",
                "data": null,
                "timestamp": nextrade_common::utils::now_seconds(),
            })),
        )
            .into_response(),
        Err(e) => {
            tracing::error!("店铺小程序作用域解析失败: {e}");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({
                    "code": 500,
                    "msg": "小程序作用域解析失败",
                    "data": null,
                    "timestamp": nextrade_common::utils::now_seconds(),
                })),
            )
                .into_response()
        }
    }
}

/// 本 crate 实际注册的路由（用于计算与原 Java 契约的覆盖率）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    let base = [
        ("GET", "/api/cart/cart/list", "CartController.list"),
        ("POST", "/api/cart/cart/addToCart", "CartController.addProductToCart"),
        ("POST", "/api/cart/cart/updateItem", "CartController.updateItem"),
        ("POST", "/api/cart/cart/updateCheck", "CartController.updateCheck"),
        ("POST", "/api/cart/cart/removeItem", "CartController.removeItem"),
        ("POST", "/api/cart/cart/clear", "CartController.clear"),
        ("POST", "/api/order/check/submit", "CheckController.submit"),
        ("GET", "/api/user/order/list", "UserOrderController.list"),
        ("GET", "/api/user/order/detail", "UserOrderController.detail"),
        ("POST", "/api/user/order/cancelOrder", "UserOrderController.cancelOrder"),
        ("GET", "/api/user/user/detail", "UserController.detail"),
        ("GET", "/api/product/product/list", "ProductController.list"),
        ("POST", "/api/user/login/signin", "ClientLoginFilter.attemptAuthentication"),
        ("POST", "/api/user/regist/registAct", "RegisterController.register"),
    ];
    let mut out: Vec<nextrade_openapi::RouteDoc> = base
        .iter()
        .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
        .collect();
    out.extend(routes::implemented_routes());
    // 根级通道（`/im/**`、`/s/{code}` 等不带 `/api` 前缀的控制器）同样计入
    // 运行时覆盖率口径。
    out.extend(root::implemented_routes());
    out
}

/// 构建契约/覆盖率文档端点状态。
fn openapi_state() -> nextrade_openapi::OpenApiState {
    nextrade_openapi::OpenApiState::new(
        nextrade_openapi::Contract::embedded(),
        implemented_routes(),
    )
}

/// `GET /api/health`。
async fn health() -> Json<ApiResponse<&'static str>> {
    Json(ApiResponse::success("UP"))
}

/// `GET /version`：后端版本自报（我方新增，热更新 P1 版本感知）。
async fn version() -> Json<ApiResponse<nextrade_common::version::BackendVersion>> {
    Json(ApiResponse::success(
        nextrade_common::version::backend_version(),
    ))
}

// ————————————————————— 商品 —————————————————————

/// 从 `Authorization` 头解析可选登录态（public_root 无中间件，手动取）。
/// 令牌缺失/非法/过期一律按游客处理（与各域 `optional_auth` 口径一致）。
pub(crate) fn optional_user_id(
    state: &PublicState,
    headers: &axum::http::HeaderMap,
) -> Option<i32> {
    let token = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok());
    let claims = state.jwt.from_authorization(token).ok()?;
    claims.sub.parse::<i32>().ok().filter(|id| *id > 0)
}

/// `GET /api/product/list`：商品分页。
///
/// 价格门控（第 2 期）：`isIdentity` 开启且访客未登录/未认证时，
/// 价格键在接口层置空并打 `priceVisible/priceGate` 标记（见
/// `services::system::price_gate`）；门控关闭时载荷与原口径一致。
async fn product_list(
    State(state): State<PublicState>,
    headers: axum::http::HeaderMap,
    Query(mut query): Query<ProductListQuery>,
) -> ApiResult<serde_json::Value> {
    // 前台只看上架商品
    if query.product_status.is_none() {
        query.product_status = Some(1);
    }
    let page = state.catalog.product.list(&query).await?;
    let access = state
        .system
        .config_client
        .price_access(optional_user_id(&state, &headers))
        .await?;
    let mut v = serde_json::to_value(&page).unwrap_or(serde_json::Value::Null);
    nextrade_services::system::price_gate::mask_page_items(&mut v, access);
    ok(v)
}

/// `GET /api/product/detail?id=`：商品详情。
#[derive(Debug, Deserialize)]
struct IdQuery {
    id: i32,
}

// ————————————————————— 用户 —————————————————————

/// 注册请求（原版 `RegisterParam`）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterDTO {
    username: Option<String>,
    /// 手机号（手机注册必填；邮箱注册为空）。
    #[serde(default)]
    mobile: Option<String>,
    /// 手机验证码（原版 `mobileCode`；注册落库前必须经后端校验并消费）。
    #[serde(default)]
    mobile_code: Option<String>,
    /// 邮箱（邮箱注册必填）。
    #[serde(default)]
    email: Option<String>,
    /// 邮箱验证码（原版 `emailCode`）。
    #[serde(default)]
    email_code: Option<String>,
    /// 注册类型：`username` 为用户名注册，`email` 为邮箱注册，其余为手机注册
    /// （原版 `RegisterParam.registType` 分发口径）；PC 端不传此字段，
    /// 按「无手机号且有邮箱」推断邮箱通道。
    #[serde(default)]
    regist_type: Option<String>,
    password: String,
    nickname: Option<String>,
    /// 分销归属（H5 注册页从分享链接 `bindSalesmanId` 透传；原版
    /// `RegisterController` → `UserServiceImpl.registerByMobile` 的 salesmanId）。
    #[serde(default)]
    salesman_id: Option<i32>,
    guest_grant: Option<String>,
}

/// `POST /api/user/regist/registAct`（原版 `RegisterController.register`）。
///
/// 处理顺序与原版 `UserServiceImpl#registerByMobile/#registerByEmail`
/// 一致：注册开关 → 验证码校验并一次性消费 → 查重落库。此前本移植三
/// 处缺口（体检线 2 登记 A-R1/R2/R4）：不验短信验证码（任意 6 位数即
/// 可注册）、不查注册关闭开关、无邮箱注册契约（邮箱页签提交恒反序列
/// 化失败），本批一并补齐。
async fn user_register(
    State(state): State<PublicState>,
    Json(dto): Json<RegisterDTO>,
) -> ApiResult<i32> {
    let blank = |v: &Option<String>| v.as_deref().map(str::trim).unwrap_or("").is_empty();
    let by_email = dto.regist_type.as_deref().map(str::trim) == Some("email")
        || (blank(&dto.mobile) && !blank(&dto.email));
    // 注册开关先行（关闭时不消耗验证码，与原版顺序一致）。
    state.member.user.ensure_registration_open().await?;
    if dto.regist_type.as_deref().map(str::trim) == Some("username") {
        // Unverified contacts must never claim a guest order.
        let id = state.member.user.register_username(
            dto.username.as_deref().unwrap_or_default(), &dto.password,
            dto.nickname.as_deref(), dto.salesman_id,
        ).await?;
        return ok(id);
    }
    state.member.user.require_channel(if by_email {
        "openEmailRegister"
    } else {
        "openMobileRegister"
    }).await?;
    let id = if by_email {
        // 邮箱验证码校验并消费（login 命名空间，与发码侧同键同 TTL）。
        let email = state
            .member
            .login
            .consume_register_email_code(dto.email.as_deref(), dto.email_code.as_deref())
            .await?;
        state
            .member
            .user
            .register_by_email_with_salesman(
                &email,
                &dto.password,
                dto.nickname.as_deref(),
                dto.salesman_id,
            )
            .await?
    } else {
        // 短信验证码校验并消费（会员登录命名空间，与发码侧同键同 TTL）。
        let mobile = state
            .member
            .login
            .consume_register_sms_code(dto.mobile.as_deref(), dto.mobile_code.as_deref())
            .await?;
        state
            .member
            .user
            .register_with_salesman(
                &mobile,
                &dto.password,
                dto.nickname.as_deref(),
                dto.salesman_id,
            )
            .await?
    };
    // 仅在验证码注册成功后，关联刚完成下单或查单且联系方式一致的订单。
    if let Some(token) = dto.guest_grant {
        if let Err(e) = guest::claim_verified(&state, id, &token).await {
            tracing::warn!("注册成功，游客订单留待手动关联: {e:?}");
        }
    }
    ok(id)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemberSigninRequest {
    #[serde(default)]
    login_type: MemberLoginType,
    username: Option<String>,
    password: Option<String>,
    mobile: Option<String>,
    mobile_code: Option<String>,
    #[serde(alias = "verifyToken")]
    captcha_verification: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
enum MemberLoginType {
    #[default]
    Password,
    Mobile,
}

/// `POST /api/user/login/signin`：会员登录（返回访问+刷新令牌）。
async fn user_login(
    State(state): State<PublicState>,
    Json(dto): Json<MemberSigninRequest>,
) -> Result<(HeaderMap, Json<ApiResponse<serde_json::Value>>), AppError> {
    let login_type_name = match &dto.login_type {
        MemberLoginType::Password => "password",
        MemberLoginType::Mobile => "mobile",
    };
    let user = match dto.login_type {
        MemberLoginType::Password => {
            let username = dto.username.as_deref().map(str::trim).filter(|s| !s.is_empty());
            let password = dto.password.as_deref().filter(|s| !s.is_empty());
            let (Some(username), Some(password)) = (username, password) else {
                return Err(nextrade_core::Error::biz(400, "请输入账号和密码").into());
            };
            nextrade_services::system::captcha::validate_login_captcha(
                username,
                dto.captcha_verification.as_deref(),
            )?;
            match state.member.user.login(username, password).await {
                Ok(user) => {
                    nextrade_services::system::captcha::reset_login_error(username);
                    user
                }
                Err(e) => {
                    nextrade_services::system::captcha::increment_login_error(username);
                    return Err(AppError(e));
                }
            }
        }
        MemberLoginType::Mobile => state
            .member
            .login
            .signin_by_mobile(dto.mobile.as_deref(), dto.mobile_code.as_deref())
            .await?,
    };
    // 双因素挑战（原版有 · v6.0.1）：开关开启且已绑定时只发 ticket，
    // 不签发令牌；前端凭 ticket 调 twoFactorVerify 完成登录。
    let two_factor =
        nextrade_services::identity::two_factor::TwoFactorService::new(state.repos.clone());
    if two_factor
        .is_required(
            nextrade_services::identity::two_factor::OwnerType::User,
            user.user_id,
        )
        .await
    {
        let ticket = two_factor
            .create_login_ticket(
                nextrade_services::identity::two_factor::OwnerType::User,
                user.user_id,
                &user.username,
                login_type_name,
            )
            .await?;
        return Ok((
            HeaderMap::new(),
            Json(ApiResponse::success(serde_json::json!({
                "needTwoFactor": true,
                "twoFactorTicket": ticket,
            }))),
        ));
    }
    Ok(issue_member_login(&state, &user)?)
}

/// 会员登录签发（第一因素直签与两步验证完成共用同一出口）。
fn issue_member_login(
    state: &PublicState,
    user: &nextrade_core::entities::User,
) -> Result<(HeaderMap, Json<ApiResponse<serde_json::Value>>), AppError> {
    let user_id = user.user_id;
    let username = user.display_name();
    let (access, refresh, expires_in) =
        state
            .jwt
            .issue_pair(user_id.to_string(), username.clone(), None, Some("member".into()))?;
    // 原版 PC/H5 部分页面只依赖登录 cookie；登录成功时同步下发 accessToken，
    // 配合 require_auth 的 cookie 回退，避免直达页 Authorization: Bearer null 时 401。
    // 注意：原版前端路由守卫和 useCookie 需要 JS 能读取该 cookie，因此不能加 HttpOnly。
    let cookie = format!(
        "accessToken={access}; Path=/; Max-Age={expires_in}; Secure; SameSite=Lax"
    );
    let mut headers = HeaderMap::new();
    if let Ok(value) = HeaderValue::from_str(&cookie) {
        headers.insert(header::SET_COOKIE, value);
    }
    let vo = LoginVO {
            token: access.clone(),
            admin_type: None,
            access_token: access,
            refresh_token: refresh,
            token_type: "Bearer".into(),
            expires_in,
            admin_id: user_id,
            username,
    };
    let value = serde_json::to_value(vo)
        .map_err(|e| AppError(nextrade_core::Error::Internal(e.to_string())))?;
    Ok((headers, Json(ApiResponse::success(value))))
}

/// 登录第二步验证请求（v6 `TwoFactorLoginDTO`）。
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TwoFactorLoginDTO {
    ticket: String,
    code: String,
    code_type: Option<String>,
}

/// `POST /api/user/login/twoFactorVerify`：会员登录第二步验证。
async fn user_two_factor_verify(
    State(state): State<PublicState>,
    Json(dto): Json<TwoFactorLoginDTO>,
) -> Result<(HeaderMap, Json<ApiResponse<serde_json::Value>>), AppError> {
    use nextrade_services::identity::two_factor::{CodeType, OwnerType, TwoFactorService};
    let two_factor = TwoFactorService::new(state.repos.clone());
    let login = two_factor
        .redeem_login_ticket(&dto.ticket, &dto.code, CodeType::parse(dto.code_type.as_deref())?, OwnerType::User)
        .await?;
    let user = state
        .member
        .user
        .find(login.owner_id)
        .await?
        .ok_or_else(|| AppError(nextrade_core::Error::biz(400, "账号已变更，请重新登录")))?;
    if user.username != login.username {
        return Err(AppError(nextrade_core::Error::biz(400, "账号已变更，请重新登录")));
    }
    issue_member_login(&state, &user)
}

/// `GET /api/user/user/detail`：当前会员资料（顶部导航/个人中心共用）。
async fn profile(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<Option<serde_json::Value>> {
    let user = state.member.user.find(auth.id).await?.map(|u| {
        let username = u.display_name();
        // Java `UserServiceImpl#getDimUsername`：首字符 + *** + 末字符
        let dim_username = {
            let chars: Vec<char> = username.chars().collect();
            if chars.len() > 1 {
                format!("{}***{}", chars[0], chars[chars.len() - 1])
            } else {
                username.clone()
            }
        };
        // 原版顶部导航优先读取 nickname；昵称为空时回退用户名，避免只显示“会员”。
        let nickname = u
            .nickname
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| username.clone());
        serde_json::json!({
            "userId": u.user_id,
            "username": username,
            "dimUsername": dim_username,
            "nickname": nickname,
            "memberName": nickname,
            "mobile": u.mobile,
            "mobileValidated": u.mobile_validated,
            "email": u.email,
            "emailValidated": u.email_validated,
            "avatar": u.avatar,
            "birthday": u.birthday,
            "balance": u.available_balance(),
            "totalBalance": u.balance + u.frozen_balance,
            "points": u.points,
            "rankId": u.rank_id,
        })
    });
    ok(user)
}

// ————————————————————— 购物车 —————————————————————

/// `GET /api/cart/list`：购物车汇总。
async fn cart_list(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<nextrade_services::trade::cart::CartListByStoreVO> {
    ok(state.trade.cart.summary(auth.id).await?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CartAddDTO {
    #[serde(alias = "id")]
    product_id: i32,
    sku_id: Option<i32>,
    #[serde(default = "default_one", alias = "number")]
    quantity: i32,
    /// 立即购买：取消其它购物车勾选，结算只带当前商品
    #[serde(default, deserialize_with = "de_boolish")]
    is_quick: Option<bool>,
    /// 拼团上下文（加购自拼团页时携带）
    #[serde(default)]
    groupon_data: Option<serde_json::Value>,
    /// 带价附加属性（`attr_type=2`），旧版 `ProductAttr.vue` 选中后以 id 串提交
    #[serde(default)]
    extra_attr_ids: Option<String>,
    /// 分销归属（H5 购买组件从分享链接的 `salesmanProducts` 透传；
    /// 原版 Cart 的 salesman_id 暂存字段，下单时据此生成推广佣金）。
    #[serde(default)]
    salesman_id: Option<i32>,
}

/// 兼容原版前端的 `isQuick: 1/0`、字符串 `"1"/"true"` 和布尔值。
fn de_boolish<'de, D>(deserializer: D) -> std::result::Result<Option<bool>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    use serde::Deserialize;
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(value) = value else {
        return Ok(None);
    };
    match value {
        serde_json::Value::Bool(v) => Ok(Some(v)),
        serde_json::Value::Number(n) => Ok(Some(n.as_i64().unwrap_or(0) != 0)),
        serde_json::Value::String(s) => Ok(Some(matches!(
            s.trim().to_ascii_lowercase().as_str(),
            "1" | "true" | "yes"
        ))),
        _ => Ok(None),
    }
}

fn default_one() -> i32 {
    1
}

/// `POST /api/cart/add`：加入购物车。
async fn cart_add(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CartAddDTO>,
) -> ApiResult<i32> {
    let groupon = dto
        .groupon_data
        .as_ref()
        .and_then(|v| serde_json::from_value::<
            nextrade_core::models::trade::check::GrouponCartData,
        >(v.clone()).ok())
        .filter(|g| g.is_valid());
    // 原版前端无 SKU 商品传 skuId: 0，按“无 SKU”处理。
    let sku_id = dto.sku_id.filter(|&id| id > 0);
    let cart_id = state
        .trade
        .cart
        .add(
            auth.id,
            dto.product_id,
            sku_id,
            dto.quantity,
            groupon.as_ref(),
            dto.is_quick.unwrap_or(false),
            dto.extra_attr_ids.as_deref(),
        )
        .await?;
    // 分销归属暂存（best-effort：失败不影响加购主流程）。
    if let Some(sid) = dto.salesman_id.filter(|id| *id > 0) {
        if let Err(e) = state
            .trade
            .cart
            .attribute_salesman(auth.id, cart_id, sid)
            .await
        {
            tracing::warn!(error = %e, cart_id, "分销归属暂存失败（不影响加购）");
        }
    }
    ok(cart_id)
}

/// H5/PC 前端 `updateItem` 发 `{cartId, data:{quantity}}`（Java 契约嵌套），
/// 兼容旧平铺 `{cartId, quantity}`。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CartUpdateDTO {
    cart_id: i32,
    #[serde(default)]
    quantity: Option<i32>,
    data: Option<CartUpdateNested>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CartUpdateNested {
    quantity: Option<i32>,
}

/// `PUT /api/cart/update`：修改数量。
async fn cart_update(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CartUpdateDTO>,
) -> ApiResult<&'static str> {
    let quantity = dto
        .quantity
        .or(dto.data.and_then(|d| d.quantity))
        .unwrap_or(1);
    state.trade.cart
        .update_quantity(auth.id, dto.cart_id, quantity)
        .await?;
    ok("已更新")
}

/// H5/PC 前端 `updateCheck` 发 `{data:[{cartId,isChecked:number}...]}`
/// （Java 契约数组，isChecked 0/1）；兼容旧单选 `{cartId, checked}`。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CartCheckDTO {
    #[serde(default)]
    data: Vec<CartCheckItem>,
    cart_id: Option<i32>,
    #[serde(default, deserialize_with = "de_boolish")]
    checked: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CartCheckItem {
    cart_id: i32,
    /// 0/1 数字（Java Integer），也可能是 true/false。
    #[serde(default, deserialize_with = "de_boolish")]
    is_checked: Option<bool>,
}

/// `POST /api/cart/check`：勾选/取消。
async fn cart_check(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CartCheckDTO>,
) -> ApiResult<&'static str> {
    if dto.data.is_empty() {
        if let Some(cart_id) = dto.cart_id {
            state.trade.cart
                .set_checked(auth.id, cart_id, dto.checked.unwrap_or(true))
                .await?;
        }
        return ok("已更新");
    }
    for item in &dto.data {
        state.trade.cart
            .set_checked(auth.id, item.cart_id, item.is_checked.unwrap_or(true))
            .await?;
    }
    ok("已更新")
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CartRemoveDTO {
    cart_ids: Vec<i32>,
}

/// `POST /api/cart/remove`：删除指定行。
async fn cart_remove(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<CartRemoveDTO>,
) -> ApiResult<&'static str> {
    state.trade.cart.remove(auth.id, &dto.cart_ids).await?;
    ok("已删除")
}

/// `POST /api/cart/clear`：清空购物车。
async fn cart_clear(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<&'static str> {
    state.trade.cart.clear(auth.id).await?;
    ok("已清空")
}

// ————————————————————— 订单 —————————————————————

/// `POST /api/order/create`：提交订单。
async fn order_create(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<OrderCreateDTO>,
) -> ApiResult<OrderCreateVO> {
    let vo = state.trade.order.create(auth.id, &dto).await?;
    ok(vo)
}

/// `GET /api/user/order/list`：我的订单（Java `OrderController.list(OrderListPageQuery)`）。
///
/// 旧版 PC 会员中心标签实际入参：
/// - 全部/待付款/待发货/待收货：`orderStatus` + `commentStatus=-1`；
/// - 待评价：`orderStatus=-1` + `commentStatus=0`；
/// - 订单搜索：`keyword`（订单号 / 收货人）。
/// 评价中心「待晒单」走 `/api/user/comment/showedList` 的 `isShowed`。
#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct MyOrderQuery {
    /// 前端“全部”标签传 `orderStatus=-1`，应视为不过滤。
    order_status: Option<i32>,
    /// 评价状态：`-1`=不过滤；`0`=待评价（仅已完成订单）；`1`=已评价。
    comment_status: Option<i32>,
    /// 是否晒单：`-1`=不过滤；`0`=待晒单；`1`=已晒单（Java `OrderListPageQuery.isShowed`）。
    is_showed: Option<i32>,
    keyword: Option<String>,
    page: Option<u64>,
    #[serde(alias = "size")]
    page_size: Option<u64>,
}

async fn order_list(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<MyOrderQuery>,
) -> ApiResult<PageResult<nextrade_core::models::OrderVO>> {
    let page = nextrade_core::types::PageQuery {
        page: q.page.unwrap_or(1),
        page_size: q.page_size.unwrap_or(20),
    };
    // 与 Java `OrderListPageQuery` 一致：-1 表示不过滤（在 service 内归一）
    let order_status = q.order_status.filter(|status| *status >= 0);
    let vo = state
        .trade
        .order
        .list(
            Some(auth.id),
            order_status,
            q.comment_status,
            q.is_showed,
            q.keyword.as_deref(),
            &page,
        )
        .await?;
    ok(vo)
}

/// `GET /api/order/detail?id=`：订单详情。
async fn order_detail(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<IdQuery>,
) -> ApiResult<serde_json::Value> {
    let (vo, _items) = state.trade.order.detail(q.id, Some(auth.id)).await?;
    // 原版 `OrderDetailVO` 是「订单字段平铺 + items」，不是 { order, items }。
    // `OrderVO.items` 已经是前端需要的 camelCase 结构，不要再覆盖成数据库实体。
    let value = serde_json::to_value(vo)
        .map_err(|e| AppError(nextrade_core::Error::Internal(format!("订单详情序列化失败: {e}"))))?;
    ok(value)
}

/// `POST /user/order/cancelOrder`：取消订单（Java `UserOrderController.cancelOrder`，
/// 契约 `OrderIdDTO{id, description}`；id 容错字符串——H5 直接透传 URL 参数）。
async fn order_cancel(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    dto: Result<Json<nextrade_core::models::trade::user_order::OrderIdDTO>, axum::extract::rejection::JsonRejection>,
) -> ApiResult<&'static str> {
    let Json(dto) = dto.map_err(|re| {
        AppError(nextrade_core::Error::biz_msg(format!(
            "请求参数解析失败: {}",
            re.body_text()
        )))
    })?;
    state
        .trade
        .order
        .cancel(
            dto.id.unwrap_or(0),
            Some(auth.id),
            dto.description.as_deref(),
        )
        .await?;
    ok("订单已取消")
}

/// `/ws`：WebSocket 握手（token 走 query，对齐 Java `WebSocketServerHandler`）。
async fn ws_handler(
    ws: axum::extract::ws::WebSocketUpgrade,
    State(state): State<PublicState>,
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

#[cfg(test)]
mod signin_tests {
    use super::{MemberLoginType, MemberSigninRequest};
    use serde_json::{from_value, json};

    #[test]
    fn password_clients_can_omit_login_type_and_use_either_captcha_field() {
        for field in ["captchaVerification", "verifyToken"] {
            let mut body = json!({"username": "member", "password": "secret"});
            body[field] = json!("test-captcha");
            let request: MemberSigninRequest = from_value(body).unwrap();
            assert!(matches!(request.login_type, MemberLoginType::Password));
            assert_eq!(request.captcha_verification.as_deref(), Some("test-captcha"));
        }
    }

    #[test]
    fn mobile_signin_parses_sms_credentials_without_password_fields() {
        let request: MemberSigninRequest = from_value(json!({
            "loginType": "mobile", "mobile": "+8613800000000", "mobileCode": "348271"
        })).unwrap();
        assert!(matches!(request.login_type, MemberLoginType::Mobile));
        assert_eq!(request.mobile.as_deref(), Some("+8613800000000"));
        assert_eq!(request.mobile_code.as_deref(), Some("348271"));
        assert!(request.password.is_none());
    }
}

#[cfg(test)]
mod order_query_tests {
    use super::MyOrderQuery;

    #[test]
    fn query_parses_pc_member_tabs() {
        // 待评价标签：orderStatus=-1 + commentStatus=0
        let q: MyOrderQuery = serde_json::from_value(serde_json::json!({
            "orderStatus": -1,
            "commentStatus": 0,
            "page": 1,
            "size": 10
        }))
        .expect("待评价参数应可解析");
        assert_eq!(q.order_status, Some(-1));
        assert_eq!(q.comment_status, Some(0));
        assert_eq!(q.is_showed, None);
        assert_eq!(q.page, Some(1));
        assert_eq!(q.page_size, Some(10));

        // 待晒单标签（评价中心）：isShowed=0
        let q: MyOrderQuery = serde_json::from_value(serde_json::json!({
            "page": 1,
            "size": 10,
            "isShowed": 0
        }))
        .expect("待晒单参数应可解析");
        assert_eq!(q.is_showed, Some(0));
    }

    #[test]
    fn query_defaults_are_none() {
        let q: MyOrderQuery = serde_json::from_value(serde_json::json!({})).expect("空参数应可解析");
        assert_eq!(q.order_status, None);
        assert_eq!(q.comment_status, None);
        assert_eq!(q.is_showed, None);
        assert_eq!(q.keyword, None);
    }

    #[test]
    fn query_keyword_and_alias_size() {
        let q: MyOrderQuery = serde_json::from_value(serde_json::json!({
            "keyword": "SN2024",
            "size": 20
        }))
        .expect("keyword/size 参数应可解析");
        assert_eq!(q.keyword.as_deref(), Some("SN2024"));
        assert_eq!(q.page_size, Some(20));
    }
}

