//! 管理端 平台经营/资金模式设置路由（system::platform_mode_config，2 条）。
//!
//! 来源标注：**原版有·v6.0.1**（治理 govern / 经营 operate +
//! 门店入账 / 总部统收，见 services::system::platform_mode 文件头）。
//! 平台级配置，`platform_only`；存 `config` 表 `platformModeSettings`
//! 一行 JSON。默认 operate + store_balance = 现行行为。

use axum::{extract::State, routing::{get, post}, Json, Router};
use serde_json::Value;
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult};

use crate::support::tenant::platform_only;

use crate::AdminState;

/// 本域 2 条路由（`/adminapi` 前缀之后的路径）。
const ROUTE_TABLE: [(&str, &str, &str); 2] = [
    (
        "GET",
        "/setting/config/platformModeSettings",
        "PlatformModeConfigController.getPlatformModeSettings",
    ),
    (
        "POST",
        "/setting/config/savePlatformMode",
        "PlatformModeConfigController.savePlatformMode",
    ),
];

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/setting/config/platformModeSettings", get(get_settings))
        .route("/setting/config/savePlatformMode", post(save_settings))
        .layer(axum::middleware::from_fn(platform_only))
}

/// 本域已实现路由（完整契约路径，用于覆盖率统计）。
#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| RouteDoc::new(method, &format!("/adminapi{path}"), handler))
        .collect()
}

/// `GET /adminapi/setting/config/platformModeSettings`：读取生效中的
/// 平台模式（未保存过时返回默认 operate + store_balance）。
async fn get_settings(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(state.system.config_basic.get_platform_mode().await?)
}

/// `POST /adminapi/setting/config/savePlatformMode`：保存平台模式
/// （整块覆盖，服务层归一化 + version+1；不回溯存量订单）。
async fn save_settings(
    State(state): State<AdminState>,
    Json(payload): Json<Value>,
) -> ApiResult<()> {
    state.system.config_basic.save_platform_mode(&payload).await?;
    ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn implemented_routes_match_contract_exactly() {
        let expected = [
            ("GET", "/adminapi/setting/config/platformModeSettings"),
            ("POST", "/adminapi/setting/config/savePlatformMode"),
        ];
        let docs = implemented_routes();
        assert_eq!(docs.len(), 2);
        for (doc, (method, path)) in docs.iter().zip(expected.iter()) {
            assert_eq!(doc.method, *method);
            assert_eq!(doc.path, *path);
        }
    }
}
