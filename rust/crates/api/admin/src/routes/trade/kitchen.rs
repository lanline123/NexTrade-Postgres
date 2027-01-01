//! 管理端后厨出单路由（trade::kitchen，我方新增，论坛帖 817927）。
//!
//! | 本模块路由（挂载于 `/adminapi`） | 用途 |
//! |----------------------------------|------|
//! | `GET  /order/kitchen/board` | 后厨看板（计数 + 订单卡，含催菜标记） |
//! | `POST /order/kitchen/transition` | 后厨状态流转（待制作→制作中→已出单，只进不退） |
//! | `POST /order/kitchen/ackUrge` | 确认已知晓催菜（清除未读标记） |
//!
//! > **多租户**：店铺账号按 JWT `scoped_shop_id()` 强制本店范围，
//! > 平台账号可看全部（可按 `shopId` 过滤）；流转/知晓在服务层
//! > 二次校验订单店铺归属。本模块注册在管理端需登录路由组。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use nextrade_core::models::trade::kitchen::{
    KitchenAckUrgeDTO, KitchenBoardQuery, KitchenBoardVO, KitchenInfoVO, KitchenItemDTO,
    KitchenTransitionDTO,
};
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult, AuthUser};

use crate::AdminState;
use nextrade_services::trade::kitchen::production::{Command, Query as KitchenQuery, RecipeEdit};
use serde_json::Value;
fn scope(auth: &AuthUser) -> nextrade_core::Result<Option<i32>> {
    if auth.is_vendor() || auth.scoped_shop_id().is_some_and(|s| s < 0) {
        return Err(nextrade_core::Error::Forbidden("无权操作后厨".into()));
    }
    Ok(auth.scoped_shop_id())
}

/// 本域 8 条路由（`/adminapi` 前缀之后 + 处理器名）。
const ROUTE_TABLE: [(&str, &str, &str); 8] = [
    (
        "GET",
        "/order/kitchen/workspace",
        "KitchenController.workspace",
    ),
    (
        "POST",
        "/order/kitchen/operate",
        "KitchenController.operate",
    ),
    ("GET", "/order/kitchen/recipes", "KitchenController.recipes"),
    (
        "POST",
        "/order/kitchen/saveRecipes",
        "KitchenController.saveRecipes",
    ),
    ("GET", "/order/kitchen/board", "KitchenController.board"),
    (
        "POST",
        "/order/kitchen/transition",
        "KitchenController.transition",
    ),
    ("POST", "/order/kitchen/item", "KitchenController.item"),
    (
        "POST",
        "/order/kitchen/ackUrge",
        "KitchenController.ackUrge",
    ),
];

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/order/kitchen/workspace", get(workspace))
        .route("/order/kitchen/operate", post(operate))
        .route("/order/kitchen/recipes", get(recipes))
        .route("/order/kitchen/saveRecipes", post(save_recipes))
        .route("/order/kitchen/board", get(board))
        .route("/order/kitchen/transition", post(transition))
        .route("/order/kitchen/item", post(item))
        .route("/order/kitchen/ackUrge", post(ack_urge))
}

/// 本域已实现路由（完整契约路径，用于覆盖率统计）。
#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| RouteDoc::new(method, &format!("/adminapi{path}"), handler))
        .collect()
}

/// `GET /adminapi/order/kitchen/board`：后厨看板。
async fn board(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<KitchenBoardQuery>,
) -> ApiResult<KitchenBoardVO> {
    ok(state.trade.kitchen.board(scope(&auth)?, &q).await?)
}

/// `POST /adminapi/order/kitchen/transition`：后厨状态流转。
async fn transition(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<KitchenTransitionDTO>,
) -> ApiResult<KitchenInfoVO> {
    ok(state
        .trade
        .kitchen
        .transition(scope(&auth)?, dto.order_id, dto.target_status)
        .await?)
}

async fn item(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<KitchenItemDTO>,
) -> ApiResult<bool> {
    ok(state
        .trade
        .kitchen
        .update_item(scope(&auth)?, auth.id, &auth.username, dto)
        .await?)
}

/// `POST /adminapi/order/kitchen/ackUrge`：确认已知晓催菜。
async fn ack_urge(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<KitchenAckUrgeDTO>,
) -> ApiResult<bool> {
    ok(state
        .trade
        .kitchen
        .ack_urge(scope(&auth)?, dto.order_id)
        .await?)
}

async fn workspace(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<KitchenQuery>,
) -> ApiResult<Value> {
    ok(state
        .trade
        .kitchen
        .workspace(scope(&auth)?, q.shop_id)
        .await?)
}
async fn recipes(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<KitchenQuery>,
) -> ApiResult<Vec<Value>> {
    ok(state
        .trade
        .kitchen
        .recipes(scope(&auth)?, q.product_id.unwrap_or(0))
        .await?)
}
async fn save_recipes(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(edit): Json<RecipeEdit>,
) -> ApiResult<bool> {
    ok(state
        .trade
        .kitchen
        .save_recipes(scope(&auth)?, edit)
        .await?)
}
async fn operate(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Json(c): Json<Command>,
) -> ApiResult<bool> {
    ok(state
        .trade
        .kitchen
        .operate(scope(&auth)?, auth.id, &auth.username, c)
        .await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn implemented_routes_match_contract_exactly() {
        let expected = [
            ("GET", "/adminapi/order/kitchen/workspace"),
            ("POST", "/adminapi/order/kitchen/operate"),
            ("GET", "/adminapi/order/kitchen/recipes"),
            ("POST", "/adminapi/order/kitchen/saveRecipes"),
            ("GET", "/adminapi/order/kitchen/board"),
            ("POST", "/adminapi/order/kitchen/transition"),
            ("POST", "/adminapi/order/kitchen/item"),
            ("POST", "/adminapi/order/kitchen/ackUrge"),
        ];
        let docs = implemented_routes();
        assert_eq!(docs.len(), 8);
        for (doc, (method, path)) in docs.iter().zip(expected.iter()) {
            assert_eq!(doc.method, *method);
            assert_eq!(doc.path, *path);
        }
    }
}
