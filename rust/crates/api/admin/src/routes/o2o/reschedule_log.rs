//! admin 改约记录查询（FIX2-B 我方新增）：订单详情「改约记录」区块数据源。
//! 作用域：平台账号放行；店铺账号仅本店订单；供应商账号拒绝
//! （服务层 `admin_log_scope_allows` 判定，路由层传 scoped_shop_id）。

use axum::{
    extract::{Query, State},
    routing::get,
    Extension, Json, Router,
};
use serde::Deserialize;
use serde_json::Value;

use nextrade_security::web::{ApiResult, TenantContext};

use crate::AdminState;

const ROUTE_TABLE: [(&str, &str, &str); 1] = [(
    "GET",
    "/o2o/rescheduleLog/list",
    "OrderRescheduleLogController.list",
)];

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new().route("/o2o/rescheduleLog/list", get(list_logs))
}

/// 本域已实现路由（覆盖率统计）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, java_ref)| {
            nextrade_openapi::RouteDoc::new(method, &format!("/adminapi{path}"), java_ref)
        })
        .collect()
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct LogQuery {
    order_id: Option<i32>,
}

async fn list_logs(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<LogQuery>,
) -> ApiResult<Value> {
    let svc = nextrade_services::trade::reschedule::RescheduleService::new(state.repos.clone());
    let rows = svc
        .admin_list_logs(q.order_id.unwrap_or(0), tenant.scoped_shop_id())
        .await?;
    Ok(Json(nextrade_core::error::ApiResponse::success(
        serde_json::to_value(rows).unwrap_or(Value::Null),
    )))
}
