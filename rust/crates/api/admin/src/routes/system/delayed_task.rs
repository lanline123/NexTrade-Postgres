//! 延迟任务 admin 座位路由（FIX3-C，我方新增）。
//!
//! 延迟任务落库与补偿扫描见 `services::system::delayed_task`（迁移
//! 047）；此前无任何 admin 入口，死信只能查库。本文件补三端点：
//! 列表（含死信与各状态计数）/手动重试/手动取消，均限平台账号
//! （`platform_only`，同 cache_manage 口径），权限登记见
//! `generated_permissions` 的 `delayedTaskManage`（只登记，菜单不按
//! 权限过滤，与全站现行口径一致）。重试/取消记管理日志。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult};
use nextrade_services::identity::admin_log::AdminLogService;
use nextrade_services::system::delayed_task::{
    DelayedTaskAdminList, DelayedTaskAdminQuery, DelayedTaskService,
};
use serde::Deserialize;

use crate::support::tenant::platform_only;
use crate::AdminState;

/// 延迟任务路由（挂载于 `/adminapi` 下）。
pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/setting/delayedTask/list", get(list))
        .route("/setting/delayedTask/retry", post(retry))
        .route("/setting/delayedTask/cancel", post(cancel))
        .layer(axum::middleware::from_fn(platform_only))
}

/// 本域已实现路由（覆盖率统计用）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        (
            "GET",
            "/adminapi/setting/delayedTask/list",
            "DelayedTaskAdmin.list（我方新增）",
        ),
        (
            "POST",
            "/adminapi/setting/delayedTask/retry",
            "DelayedTaskAdmin.retry（我方新增）",
        ),
        (
            "POST",
            "/adminapi/setting/delayedTask/cancel",
            "DelayedTaskAdmin.cancel（我方新增）",
        ),
    ]
    .iter()
    .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
    .collect()
}

/// 列表入参（ListPage 传 page/size + 筛选字段）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ListQuery {
    page: Option<i64>,
    size: Option<i64>,
    status: Option<i16>,
    task_type: Option<String>,
    keyword: Option<String>,
}

/// 重试/取消入参。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct TaskBody {
    id: Option<i64>,
}

/// 操作回执。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TaskActionResult {
    id: i64,
    ok: bool,
}

fn service(state: &AdminState) -> DelayedTaskService {
    DelayedTaskService::new(state.repos.clone())
}

async fn list(
    State(state): State<AdminState>,
    Query(q): Query<ListQuery>,
) -> ApiResult<DelayedTaskAdminList> {
    let query = DelayedTaskAdminQuery {
        page: q.page.unwrap_or(1),
        size: q.size.unwrap_or(10),
        status: q.status,
        task_type: q.task_type,
        keyword: q.keyword,
    };
    ok(service(&state).list_admin(&query).await?)
}

async fn retry(
    State(state): State<AdminState>,
    Json(body): Json<TaskBody>,
) -> ApiResult<TaskActionResult> {
    let id = body
        .id
        .filter(|id| *id > 0)
        .ok_or_else(|| Error::biz_msg("任务 ID 不正确"))?;
    let done = service(&state).retry(id).await?;
    if !done {
        return Err(Error::biz_msg("该任务当前状态不可重试").into());
    }
    record_log(&state, &format!("延迟任务手动重试 id={id}")).await;
    ok(TaskActionResult { id, ok: true })
}

async fn cancel(
    State(state): State<AdminState>,
    Json(body): Json<TaskBody>,
) -> ApiResult<TaskActionResult> {
    let id = body
        .id
        .filter(|id| *id > 0)
        .ok_or_else(|| Error::biz_msg("任务 ID 不正确"))?;
    let done = service(&state).cancel(id).await?;
    if !done {
        return Err(Error::biz_msg("该任务当前状态不可取消").into());
    }
    record_log(&state, &format!("延迟任务手动取消 id={id}")).await;
    ok(TaskActionResult { id, ok: true })
}

/// 管理日志 best-effort：记账失败不回滚已生效的重试/取消。
async fn record_log(state: &AdminState, log_info: &str) {
    let log = AdminLogService::new(state.repos.clone());
    if let Err(e) = log.record_current_log("admin", 0, log_info).await {
        tracing::warn!("延迟任务操作日志记录失败: {e}");
    }
}
