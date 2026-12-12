//! 分销临时订单对位 admin 座位（C-LOW-1，原版有·空壳）。
//!
//! v6 `SalesmanTmpOrderService` 无实体/无控制器，实际仅供业绩面按
//! ID 回填分销员（见 services::marketing::salesman_tmp_order 模块头）。
//! 本座位只读：`GET /salesman/tmpOrder/list?ids=1,2` 批量回填摘要，
//! 平台账号限定（同 salesman/order 整域 platform_only），权限登记
//! salesmanManage/salesmanDetailedManage（supplemental 表）。

use axum::{
    extract::{Query, State},
    routing::get,
    Router,
};
use nextrade_security::web::{ok, ApiResult};
use nextrade_services::marketing::salesman_tmp_order::{
    parse_ids, SalesmanTmpOrderRow, SalesmanTmpOrderService,
};
use serde::Deserialize;

use crate::support::tenant::platform_only;
use crate::AdminState;

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/salesman/tmpOrder/list", get(list))
        .layer(axum::middleware::from_fn(platform_only))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    vec![nextrade_openapi::RouteDoc::new(
        "GET",
        "/adminapi/salesman/tmpOrder/list",
        "SalesmanTmpOrderService.listByIds（v6 空壳对位）",
    )]
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ListQuery {
    ids: Option<String>,
}

async fn list(
    State(state): State<AdminState>,
    Query(q): Query<ListQuery>,
) -> ApiResult<Vec<SalesmanTmpOrderRow>> {
    let service = SalesmanTmpOrderService::new(state.repos.clone());
    ok(service.list_by_ids(&parse_ids(q.ids.as_deref())).await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_doc_is_full_contract_path() {
        let docs = implemented_routes();
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].method, "GET");
        assert_eq!(docs[0].path, "/adminapi/salesman/tmpOrder/list");
    }
}
