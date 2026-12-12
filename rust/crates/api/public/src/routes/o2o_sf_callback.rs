//! 顺丰同城状态回调（o2o_sf_callback，carrier_type=3）。
//!
//! `POST /api/o2o/sfDelivery/callback?sign=...`（sign 亦可置于报文内
//! `sign` 字段）。验签（顺丰同城公开协议签名构造，自研客户端口径）
//! 通过后按幂等判定应用：重复/过期/未知单回调不重复推进、仍回成功
//! 应答使平台停止重试；验签失败回 403，未配置凭据回 503——任何情况
//! 不在未落库时假回成功（重复回调已落库在先，回成功属实）。
//! 未经真实商户凭据联调，回调报文形态以开发者中心文档为准校准。

use axum::{
    body::Bytes,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::post,
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;

use nextrade_openapi::RouteDoc;

use crate::PublicState;

const ROUTE_TABLE: [(&str, &str, &str); 1] = [(
    "POST",
    "/o2o/sfDelivery/callback",
    "SfDeliveryCallbackController.callback",
)];

#[derive(Debug, Default, Deserialize)]
struct CallbackQuery {
    sign: Option<String>,
}

/// 回调路由（匿名，验签在服务层）。
pub fn routes(state: &PublicState) -> Router<PublicState> {
    let _ = state;
    Router::new().route("/o2o/sfDelivery/callback", post(callback))
}

/// 本域已实现路由（覆盖率统计用）。
#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| RouteDoc::new(method, &format!("/api{path}"), handler))
        .collect()
}

async fn callback(
    State(state): State<PublicState>,
    Query(q): Query<CallbackQuery>,
    body: Bytes,
) -> Response {
    let raw = String::from_utf8_lossy(&body).into_owned();
    match state
        .o2o
        .sf_city
        .handle_callback(&raw, q.sign.as_deref())
        .await
    {
        Ok(_applied) => (StatusCode::OK, Json(json!({"code": 0, "message": "ok"}))).into_response(),
        Err(e) => {
            let status = match &e {
                nextrade_core::Error::Biz { code: 403, .. } => StatusCode::FORBIDDEN,
                nextrade_core::Error::Biz { code: 503, .. } => {
                    StatusCode::SERVICE_UNAVAILABLE
                }
                nextrade_core::Error::Biz { code: 400, .. } => StatusCode::BAD_REQUEST,
                _ => StatusCode::INTERNAL_SERVER_ERROR,
            };
            (
                status,
                Json(json!({"code": -1, "message": e.to_string()})),
            )
                .into_response()
        }
    }
}
