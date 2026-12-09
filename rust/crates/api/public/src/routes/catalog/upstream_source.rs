//! 上游货源 API —— 买家端路由（catalog::upstream_source，我方新增）。
//!
//! 方案：`~/workspace/goals/downstream-product-sharing-api/files/shop-bot货源对接方案.md`。
//! 挂载于 `/api`：
//!
//! | method | path | 说明 |
//! |--------|------|------|
//! | `GET`  | `/product/upstream/specs?productId=` | 商品的货源规格（库存精确数） |
//! | `POST` | `/order/upstream/stockCheck` | 下单前实时库存校验 |
//! | `GET`  | `/order/upstream/delivery?orderId=` | 订单交付内容（需登录、仅本人） |
//! | `GET`  | `/fulfill/link?token=` | 履约链接页数据（凭 token，免登录） |
//! | `POST` | `/fulfill/link/submit` | 履约链接提交一笔（凭 token，免登录） |
//!
//! 鉴权：自带 `optional_auth`（有令牌写入 AuthUser）；delivery 强制登录，
//! 其余凭业务凭据（规格公开 / token 即凭据）。

use axum::{
    extract::{Extension, Query, Request, State},
    http::header,
    middleware::{self, Next},
    response::Response,
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;

use nextrade_core::models::catalog::upstream_source::{
    DeliveryVO, FulfillPageVO, FulfillSubmitDTO, FulfillTokenQuery, SpecVO, StockCheckDTO,
    StockCheckVO,
};
use nextrade_core::Error;
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser};
use nextrade_security::JwtService;

use crate::PublicState;

/// 本域路由（去掉 `/api` 前缀）。
const ROUTE_TABLE: [(&str, &str, &str); 5] = [
    ("GET", "/product/upstream/specs", "UpstreamSourceController.specs"),
    ("POST", "/order/upstream/stockCheck", "UpstreamSourceController.stockCheck"),
    ("GET", "/order/upstream/delivery", "UpstreamSourceController.delivery"),
    ("GET", "/fulfill/link", "UpstreamSourceController.fulfillLink"),
    ("POST", "/fulfill/link/submit", "UpstreamSourceController.fulfillSubmit"),
];

/// 本域已实现路由（覆盖率统计用，完整契约路径）。
#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| RouteDoc::new(method, &format!("/api{path}"), handler))
        .collect()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpecsQuery {
    pub product_id: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliveryQuery {
    pub order_id: i32,
}

pub fn routes(state: &PublicState) -> Router<PublicState> {
    let svc = state.catalog.upstream_source.clone();
    Router::new()
        .route(
            "/product/upstream/specs",
            get({
                let svc = svc.clone();
                move |Query(q): Query<SpecsQuery>| {
                    let svc = svc.clone();
                    async move {
                        let list: Vec<SpecVO> = svc.list_specs(q.product_id).await?;
                        ok(list)
                    }
                }
            }),
        )
        .route(
            "/order/upstream/stockCheck",
            post({
                let svc = svc.clone();
                move |Json(dto): Json<StockCheckDTO>| {
                    let svc = svc.clone();
                    async move {
                        // sku_ids 与 binding_ids 可同时传（商品级绑定只能按
                        // binding_id 查），结果合并返回（2026-12-09 双层改造）。
                        let mut list: Vec<StockCheckVO> = svc.stock_check(&dto.sku_ids).await?;
                        if !dto.binding_ids.is_empty() {
                            list.extend(svc.stock_check_bindings(&dto.binding_ids).await?);
                        }
                        ok(list)
                    }
                }
            }),
        )
        .route(
            "/order/upstream/delivery",
            get({
                let svc = svc.clone();
                move |auth: Option<Extension<AuthUser>>, Query(q): Query<DeliveryQuery>| {
                    let svc = svc.clone();
                    async move {
                        let user_id = auth.as_ref().map(|Extension(a)| a.id).unwrap_or(0);
                        if user_id <= 0 {
                            return Err(AppError(Error::Unauthorized("请先登录".into())));
                        }
                        let list: Vec<DeliveryVO> =
                            svc.delivery_for_order(user_id, q.order_id).await?;
                        ok(list)
                    }
                }
            }),
        )
        .route(
            "/fulfill/link",
            get({
                let svc = svc.clone();
                move |Query(q): Query<FulfillTokenQuery>| {
                    let svc = svc.clone();
                    async move {
                        let vo: FulfillPageVO = svc.fulfill_page(&q.token).await?;
                        ok(vo)
                    }
                }
            }),
        )
        .route(
            "/fulfill/link/submit",
            post({
                let svc = svc.clone();
                move |Json(dto): Json<FulfillSubmitDTO>| {
                    let svc = svc.clone();
                    async move {
                        svc.fulfill_submit(&dto.token, &dto.values).await?;
                        ok(true)
                    }
                }
            }),
        )
        .layer(middleware::from_fn_with_state(state.jwt.clone(), optional_auth))
}

/// 可选登录态中间件（与 catalog::comment 的 optional_auth 逐行一致）：
/// 无令牌 → 游客放行；令牌合法 → 写入 [`AuthUser`]。
async fn optional_auth(
    State(jwt): State<JwtService>,
    mut req: Request,
    next: Next,
) -> Result<Response, AppError> {
    let token = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok());
    if token.is_some() {
        let Ok(claims) = jwt.from_authorization(token) else {
            return Ok(next.run(req).await);
        };
        let Ok(id) = claims.sub.parse::<i32>() else {
            return Ok(next.run(req).await);
        };
        req.extensions_mut().insert(AuthUser {
            id,
            username: claims.usr,
            role_id: claims.role,
            admin_type: claims.typ,
            shop_id: claims.shop_id,
        });
    }
    Ok(next.run(req).await)
}

pub fn _types(_: &ApiResult<()>) {}
