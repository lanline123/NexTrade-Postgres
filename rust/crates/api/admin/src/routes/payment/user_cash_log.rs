//! 用户现金日志路由（payment::user_cash_log，C-LOW-3 / C20）。
//!
//! 独立现金流水面（与余额日志分工见服务层模块头）：
//! | 路由（挂载于 /adminapi） | 角色 |
//! |---|---
//! | `GET  /finance/userCashLog/list` | 仅平台 |
//! | `POST /finance/userCashLog/record` | 仅平台（补录，净额校验） |
//!
//! 现金流水含全平台会员现金对账信息，店铺/供应商/POS 账号
//! 一律 403（platform_only，与 userBalanceLog 同口径）。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use nextrade_core::models::payment::user_cash_log::{
    UserCashLogListQuery, UserCashLogRecordDTO, UserCashLogVO,
};
use nextrade_core::types::PageResult;
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult};

use crate::support::tenant::platform_only;
use crate::AdminState;

const ROUTE_TABLE: [(&str, &str, &str); 2] = [
    ("GET", "/finance/userCashLog/list", "UserCashLog.list"),
    ("POST", "/finance/userCashLog/record", "UserCashLog.record"),
];

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/finance/userCashLog/list", get(list))
        .route("/finance/userCashLog/record", post(record))
        .layer(axum::middleware::from_fn(platform_only))
}

#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, handler)| RouteDoc::new(method, &format!("/adminapi{path}"), handler))
        .collect()
}

async fn list(
    State(state): State<AdminState>,
    Query(q): Query<UserCashLogListQuery>,
) -> ApiResult<PageResult<UserCashLogVO>> {
    ok(state.payment.user_cash_log.list(&q).await?)
}

async fn record(
    State(state): State<AdminState>,
    Json(dto): Json<UserCashLogRecordDTO>,
) -> ApiResult<()> {
    state.payment.user_cash_log.record_by_dto(&dto).await?;
    ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_table_shape() {
        assert_eq!(ROUTE_TABLE.len(), 2);
        assert!(ROUTE_TABLE
            .iter()
            .all(|(_, p, _)| p.starts_with("/finance/userCashLog/")));
        let docs = implemented_routes();
        assert_eq!(docs[0].path, "/adminapi/finance/userCashLog/list");
    }
}
