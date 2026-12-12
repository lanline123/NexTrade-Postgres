//! 管理端会员权益路由（member::member_benefit）。
//!
//! v6 `MemberBenefitService` 无独立 admin
//! 控制器，权益配置即会员等级三字段（折扣/多倍积分/包邮），编辑
//! 座位已在 admin 会员等级面（`MemberLevelPros`）。本端点只补
//! 只读总览：全部等级解析后的权益快照，供 admin 权益面板与排障
//! 核对「配置 → 生效值」，不提供第二套写入口避免双轨。
//!
//! | method | path（挂载于 `/adminapi`） | 权限登记 |
//! |--------|---------------------------|----------|
//! | `GET` | `/user/memberBenefit/list` | `userRankManage` 等（supplemental 登记） |
//!
//! 平台级数据，整域 `platform_only`（同 user_rank）。

use axum::{extract::State, routing::get, Router};
use nextrade_core::models::member::member_benefit::MemberBenefitVO;
use nextrade_security::web::{ok, ApiResult};

use crate::support::tenant::platform_only;
use crate::AdminState;

const ROUTE_TABLE: [(&str, &str, &str); 1] = [(
"GET",
"/user/memberBenefit/list",
"MemberBenefitService.listRankBenefits",
)];

pub fn routes(state: &AdminState) -> Router<AdminState> {
let _ = state;
Router::new()
.route("/user/memberBenefit/list", get(list))
.layer(axum::middleware::from_fn(platform_only))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
ROUTE_TABLE
.iter()
.map(|(method, path, java_ref)| {
nextrade_openapi::RouteDoc::new(method, &format!("/adminapi{path}"), java_ref)
})
.collect()
}

/// `GET /adminapi/user/memberBenefit/list`：全部等级权益快照。
async fn list(State(state): State<AdminState>) -> ApiResult<Vec<MemberBenefitVO>> {
ok(state.member.member_benefit.list_rank_benefits().await?)
}

#[cfg(test)]
mod tests {
use super::*;

#[test]
fn route_table_matches_contract() {
let docs = implemented_routes();
assert_eq!(docs.len(), 1);
assert_eq!(docs[0].method, "GET");
assert_eq!(docs[0].path, "/adminapi/user/memberBenefit/list");
}
}
