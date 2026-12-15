//! Java v6 电子发票公开契约（member::user_e_invoice）——标题库 5 端点首批。
//!
//! 路由对齐 Java `api/user/eInvoice.ts` 的 `user/invoice/title/*` 新契约；
//! 持久化复用现有 `user_invoice_title`（006 迁移）与 `UserInvoiceTitleService`，
//! 不另建表。字段差异只在路由适配层转换：
//! - v6 `titleId` ↔ 旧 `id`；
//! - v6 `companyBank/companyAccount` ↔ 旧 `bankName/bankAccount`；
//! - Java v6 的 `mobile/email` 抬头字段当前库无列，先返回空串（不伪造）。
//!
//! 注意：`user/invoice/apply/*` 申请聚合与提交/撤回/更正不在本文件范围，
//! 后续批次继续按 v6 `InvoiceApply/InvoicePreview/InvoiceCandidate` 契约实现。

use axum::{
    extract::State,
    routing::{get, post},
    Extension, Json, Router,
};
use serde::{Deserialize, Serialize};

use nextrade_core::models::member::user_invoice_title::{UserInvoiceTitleDTO, UserInvoiceTitleVO};
use nextrade_security::web::{ok, ApiResult, AuthUser};

use crate::PublicState;

const ROUTE_TABLE: [(&str, &str, &str); 5] = [
    (
        "GET",
        "/user/invoice/title/list",
        "EInvoiceTitleController.list",
    ),
    (
        "POST",
        "/user/invoice/title/create",
        "EInvoiceTitleController.create",
    ),
    (
        "POST",
        "/user/invoice/title/update",
        "EInvoiceTitleController.update",
    ),
    (
        "POST",
        "/user/invoice/title/del",
        "EInvoiceTitleController.del",
    ),
    (
        "POST",
        "/user/invoice/title/setDefault",
        "EInvoiceTitleController.setDefault",
    ),
];

pub fn routes(state: &PublicState) -> Router<PublicState> {
    Router::new()
        .route("/user/invoice/title/list", get(list))
        .route("/user/invoice/title/create", post(create))
        .route("/user/invoice/title/update", post(update))
        .route("/user/invoice/title/del", post(del))
        .route("/user/invoice/title/setDefault", post(set_default))
        .layer(axum::middleware::from_fn_with_state(
            state.jwt.clone(),
            nextrade_security::web::require_auth,
        ))
}

#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, &format!("/api{p}"), j))
        .collect()
}

/// v6 抬头写入参数；兼容旧 `bankName/bankAccount` 与 `id` 字段名。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct EInvoiceTitleParam {
    #[serde(alias = "id")]
    title_id: Option<i32>,
    title_type: Option<i32>,
    title_name: Option<String>,
    tax_no: Option<String>,
    company_address: Option<String>,
    company_phone: Option<String>,
    #[serde(alias = "bankName")]
    company_bank: Option<String>,
    #[serde(alias = "bankAccount")]
    company_account: Option<String>,
    /// 当前 `user_invoice_title` 无该列：接收以兼容 v6 客户端，但不落库。
    #[allow(dead_code)]
    mobile: Option<String>,
    /// 同 mobile：接收但不落库。
    #[allow(dead_code)]
    email: Option<String>,
    is_default: Option<i32>,
}

impl EInvoiceTitleParam {
    fn into_old(self) -> UserInvoiceTitleDTO {
        UserInvoiceTitleDTO {
            id: self.title_id,
            title_type: self.title_type,
            title_name: self.title_name,
            tax_no: self.tax_no,
            company_address: self.company_address,
            company_phone: self.company_phone,
            bank_name: self.company_bank,
            bank_account: self.company_account,
            is_default: self.is_default,
        }
    }
}

/// v6 抬头出参。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct EInvoiceTitleVO {
    title_id: i32,
    title_type: i32,
    title_name: String,
    tax_no: String,
    company_address: String,
    company_phone: String,
    company_bank: String,
    company_account: String,
    /// 库暂无列，固定空串，待后续迁移补列后回填。
    mobile: String,
    email: String,
    is_default: i32,
}

fn to_v6_vo(vo: UserInvoiceTitleVO) -> EInvoiceTitleVO {
    EInvoiceTitleVO {
        title_id: vo.id,
        title_type: vo.title_type,
        title_name: vo.title_name,
        tax_no: vo.tax_no,
        company_address: vo.company_address,
        company_phone: vo.company_phone,
        company_bank: vo.bank_name,
        company_account: vo.bank_account,
        mobile: String::new(),
        email: String::new(),
        is_default: vo.is_default,
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct TitleIdParam {
    #[serde(alias = "id")]
    title_id: Option<i32>,
}

async fn list(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
) -> ApiResult<Vec<EInvoiceTitleVO>> {
    let rows = state.member.user_invoice_title.list(auth.id).await?;
    ok(rows.into_iter().map(to_v6_vo).collect())
}

async fn create(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<EInvoiceTitleParam>,
) -> ApiResult<i32> {
    ok(state
        .member
        .user_invoice_title
        .create(auth.id, &param.into_old())
        .await?)
}

async fn update(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<EInvoiceTitleParam>,
) -> ApiResult<()> {
    state
        .member
        .user_invoice_title
        .update(auth.id, &param.into_old())
        .await?;
    ok(())
}

async fn del(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<TitleIdParam>,
) -> ApiResult<()> {
    state
        .member
        .user_invoice_title
        .del(auth.id, param.title_id.unwrap_or(0))
        .await?;
    ok(())
}

async fn set_default(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<TitleIdParam>,
) -> ApiResult<()> {
    state
        .member
        .user_invoice_title
        .set_default(auth.id, param.title_id.unwrap_or(0))
        .await?;
    ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_match_v6_title_contract() {
        let docs = implemented_routes();
        assert_eq!(docs.len(), 5);
        assert_eq!(docs[0].method, "GET");
        assert_eq!(docs[0].path, "/api/user/invoice/title/list");
        assert_eq!(docs[1].path, "/api/user/invoice/title/create");
        assert_eq!(docs[4].path, "/api/user/invoice/title/setDefault");
    }

    #[test]
    fn v6_fields_map_to_existing_title_dto() {
        let dto = EInvoiceTitleParam {
            title_id: Some(7),
            title_type: Some(2),
            title_name: Some("示例公司".into()),
            tax_no: Some("9133".into()),
            company_address: Some("地址".into()),
            company_phone: Some("0571".into()),
            company_bank: Some("银行".into()),
            company_account: Some("账号".into()),
            mobile: Some("13800000000".into()),
            email: Some("a@example.com".into()),
            is_default: Some(1),
        }
        .into_old();
        assert_eq!(dto.id, Some(7));
        assert_eq!(dto.bank_name.as_deref(), Some("银行"));
        assert_eq!(dto.bank_account.as_deref(), Some("账号"));
        assert_eq!(dto.is_default, Some(1));
    }

    #[test]
    fn legacy_field_aliases_deserialize() {
        let p: EInvoiceTitleParam = serde_json::from_value(serde_json::json!({
            "id": 9, "titleType": 1, "titleName": "个人",
            "bankName": "旧银行", "bankAccount": "旧账号", "isDefault": 0
        }))
        .unwrap();
        assert_eq!(p.title_id, Some(9));
        assert_eq!(p.company_bank.as_deref(), Some("旧银行"));
        assert_eq!(p.company_account.as_deref(), Some("旧账号"));
    }
}
