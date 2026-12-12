//! 物流接口日志 admin 查询面（C-LOW-1，原版有）。
//!
//! v6 只有 `orderPrintWaybill` 按订单取最新一条，无独立日志列表面；
//! 本文件补排障查询座位：分页列表（订单/服务商/单号筛选）+ 详情
//! （含 print_template 全文）+ 按订单最新一条（v6
//! `getOrderLogisticsApiLog` 语义，shipmentId 可选）。平台账号限定，
//! 权限登记 logisticsApiLogManage（supplemental 表 + 迁移 0XX 种子）。

use axum::{
    extract::{Query, State},
    routing::get,
    Router,
};
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult};
use nextrade_services::logistics::logistics_api_log::{
    LogisticsApiLogList, LogisticsApiLogQuery, LogisticsApiLogRow, LogisticsApiLogService,
};
use serde::Deserialize;

use crate::support::tenant::platform_only;
use crate::AdminState;

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/order/logisticsApiLog/list", get(list))
        .route("/order/logisticsApiLog/detail", get(detail))
        .route("/order/logisticsApiLog/latest", get(latest))
        .layer(axum::middleware::from_fn(platform_only))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        ("GET", "/adminapi/order/logisticsApiLog/list", "LogisticsApiLogAdmin.list（我方新增查询面）"),
        ("GET", "/adminapi/order/logisticsApiLog/detail", "LogisticsApiLogAdmin.detail（我方新增查询面）"),
        ("GET", "/adminapi/order/logisticsApiLog/latest", "LogisticsApiLogService.getOrderLogisticsApiLog"),
    ]
    .iter()
    .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
    .collect()
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ListQuery {
    page: Option<i64>,
    size: Option<i64>,
    order_id: Option<i32>,
    provider_type: Option<i32>,
    keyword: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct DetailQuery {
    id: Option<i32>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct LatestQuery {
    order_id: Option<i32>,
    shipment_id: Option<i64>,
}

fn service(state: &AdminState) -> LogisticsApiLogService {
    LogisticsApiLogService::new(state.repos.clone())
}

async fn list(
    State(state): State<AdminState>,
    Query(q): Query<ListQuery>,
) -> ApiResult<LogisticsApiLogList> {
    let query = LogisticsApiLogQuery {
        page: q.page.unwrap_or(1),
        size: q.size.unwrap_or(10),
        order_id: q.order_id,
        provider_type: q.provider_type,
        keyword: q.keyword,
    };
    ok(service(&state).list_admin(&query).await?)
}

async fn detail(
    State(state): State<AdminState>,
    Query(q): Query<DetailQuery>,
) -> ApiResult<LogisticsApiLogRow> {
    let id = q.id.filter(|v| *v > 0).ok_or_else(|| Error::biz_msg("未查询到该数据!"))?;
    ok(service(&state).detail(id).await?)
}

async fn latest(
    State(state): State<AdminState>,
    Query(q): Query<LatestQuery>,
) -> ApiResult<LogisticsApiLogRow> {
    let order_id = q
        .order_id
        .filter(|v| *v > 0)
        .ok_or_else(|| Error::biz_msg("未查询到该数据!"))?;
    ok(service(&state).latest_for_order(order_id, q.shipment_id).await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_docs_are_full_contract_paths() {
        let docs = implemented_routes();
        assert_eq!(docs.len(), 3);
        assert!(docs.iter().all(|d| d.method == "GET"));
        assert_eq!(docs[0].path, "/adminapi/order/logisticsApiLog/list");
    }
}
