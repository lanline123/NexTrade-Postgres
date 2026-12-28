//! 智能客服接待记录。与接待配置、未匹配问题共用登录和租户中间件。
use axum::{
    extract::{Query, State},
    routing::get,
    Router,
};
use nextrade_infrastructure::db::repo::marketing::tenant::TenantScope;
use nextrade_security::web::{ok, ApiResult};
use nextrade_services::ai::records::{ReceptionRecords, RecordQuery};
use serde::Deserialize;
use serde_json::Value;

use crate::AdminState;

pub fn routes(_: &AdminState) -> Router<AdminState> {
    Router::new()
        .route("/im/aiKefu/record/overview", get(overview))
        .route("/im/aiKefu/record/list", get(list))
        .route("/im/aiKefu/record/detail", get(detail))
}

pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        (
            "/im/aiKefu/record/overview",
            "AiReceptionRecordController.overview",
        ),
        ("/im/aiKefu/record/list", "AiReceptionRecordController.list"),
        (
            "/im/aiKefu/record/detail",
            "AiReceptionRecordController.detail",
        ),
    ]
    .into_iter()
    .map(|(path, name)| nextrade_openapi::RouteDoc::new("GET", path, name))
    .collect()
}

fn service(state: AdminState) -> ReceptionRecords {
    ReceptionRecords::new(state.repos, TenantScope::current().shop_id().unwrap_or(0))
}

async fn overview(
    State(state): State<AdminState>,
    Query(q): Query<RecordQuery>,
) -> ApiResult<Value> {
    ok(service(state).overview(q).await?)
}

async fn list(State(state): State<AdminState>, Query(q): Query<RecordQuery>) -> ApiResult<Value> {
    ok(service(state).list(q).await?)
}

#[derive(Deserialize)]
struct DetailQuery {
    id: i32,
}

async fn detail(State(state): State<AdminState>, Query(q): Query<DetailQuery>) -> ApiResult<Value> {
    ok(service(state).detail(q.id).await?)
}

#[cfg(test)]
mod tests {
    #[test]
    fn reception_record_permissions() {
        for action in ["overview", "list", "detail"] {
            let path = format!("/im/aiKefu/record/{action}");
            assert_eq!(
                crate::support::permissions::required_permissions("GET", &path),
                Some(&["aiReceptionRecord", "kefuManage"][..])
            );
        }
    }
}
