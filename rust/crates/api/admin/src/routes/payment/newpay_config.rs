//! 管理端新聚合支付设置路由（payment::newpay_config，我方新增，6 条）。
//!
//! 易支付 `epaySettings`/`saveEpay`、码支付 `codepaySettings`/`saveCodepay`、
//! 支付宝当面付 `alipayF2fSettings`/`saveAlipayF2f`，均 platform_only。

use axum::{
    extract::State,
    routing::{get, post},
    Json, Router,
};
use serde_json::Value;
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult, AuthUser};

use crate::support::tenant::platform_only;

use crate::AdminState;

const ROUTE_TABLE: [(&str, &str, &str); 6] = [
    ("GET", "/setting/config/epaySettings", "EpayConfigController.getEpaySettings"),
    ("POST", "/setting/config/saveEpay", "EpayConfigController.saveEpaySettings"),
    ("GET", "/setting/config/codepaySettings", "CodepayConfigController.getCodepaySettings"),
    ("POST", "/setting/config/saveCodepay", "CodepayConfigController.saveCodepaySettings"),
    ("GET", "/setting/config/alipayF2fSettings", "AlipayF2fConfigController.getAlipayF2fSettings"),
    ("POST", "/setting/config/saveAlipayF2f", "AlipayF2fConfigController.saveAlipayF2fSettings"),
];

#[cfg(test)]
mod tenant_tests {
    use super::*;

    #[test]
    fn shop_account_is_not_platform() {
        let admin = AuthUser::new(1, "a".into(), None, Some("admin".into()), Some(0));
        assert!(admin.is_platform());
        let shop = AuthUser::new(2, "s".into(), None, Some("shop".into()), Some(7));
        assert!(!shop.is_platform());
        assert_eq!(shop.scoped_shop_id(), Some(7));
    }
}

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/setting/config/epaySettings", get(get_epay_settings))
        .route("/setting/config/saveEpay", post(save_epay_settings))
        .route("/setting/config/codepaySettings", get(get_codepay_settings))
        .route("/setting/config/saveCodepay", post(save_codepay_settings))
        .route("/setting/config/alipayF2fSettings", get(get_f2f_settings))
        .route("/setting/config/saveAlipayF2f", post(save_f2f_settings))
        .layer(axum::middleware::from_fn(platform_only))
}

/// 本域已实现路由（完整契约路径）。
#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| RouteDoc::new(method, &format!("/adminapi{path}"), handler))
        .collect()
}

async fn get_epay_settings(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(state.payment.epay_config.get_settings().await?)
}

async fn save_epay_settings(
    State(state): State<AdminState>,
    Json(payload): Json<Value>,
) -> ApiResult<()> {
    state.payment.epay_config.save_settings(&payload).await?;
    ok(())
}

async fn get_codepay_settings(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(state.payment.codepay_config.get_settings().await?)
}

async fn save_codepay_settings(
    State(state): State<AdminState>,
    Json(payload): Json<Value>,
) -> ApiResult<()> {
    state.payment.codepay_config.save_settings(&payload).await?;
    ok(())
}

async fn get_f2f_settings(State(state): State<AdminState>) -> ApiResult<Value> {
    ok(state.payment.alipay_f2f_config.get_settings().await?)
}

async fn save_f2f_settings(
    State(state): State<AdminState>,
    Json(payload): Json<Value>,
) -> ApiResult<()> {
    state.payment.alipay_f2f_config.save_settings(&payload).await?;
    ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn implemented_routes_match_contract_exactly() {
        let expected = [
            ("GET", "/adminapi/setting/config/epaySettings"),
            ("POST", "/adminapi/setting/config/saveEpay"),
            ("GET", "/adminapi/setting/config/codepaySettings"),
            ("POST", "/adminapi/setting/config/saveCodepay"),
            ("GET", "/adminapi/setting/config/alipayF2fSettings"),
            ("POST", "/adminapi/setting/config/saveAlipayF2f"),
        ];
        let docs = implemented_routes();
        assert_eq!(docs.len(), 6);
        for (doc, (method, path)) in docs.iter().zip(expected.iter()) {
            assert_eq!(doc.method, *method);
            assert_eq!(doc.path, *path);
        }
    }

    #[test]
    fn route_table_slice_is_exact() {
        assert_eq!(ROUTE_TABLE.len(), 6);
        assert!(ROUTE_TABLE
            .iter()
            .all(|(_, p, _)| p.starts_with("/setting/config/")));
    }
}
