//! Java v6 电子发票公开契约（member::user_e_invoice）——标题库 + 申请提交首批。
//!
//! 路由对齐 Java `api/user/eInvoice.ts` 的 `user/invoice/title/*` 新契约；
//! 持久化复用现有 `user_invoice_title`（006 迁移）与 `UserInvoiceTitleService`，
//! 不另建表。字段差异只在路由适配层转换：
//! - v6 `titleId` ↔ 旧 `id`；
//! - v6 `companyBank/companyAccount` ↔ 旧 `bankName/bankAccount`；
//! - Java v6 的 `mobile/email` 抬头字段当前库无列，先返回空串（不伪造）。
//!
//! `apply/submit` 复用 `ParcelInvoiceService::create_merged_invoice`（v6 单/多订单同入口）；
//! `apply/submitRecharge` 复用 `InvoiceChainService::create_recharge_invoice`。
//! 注意：申请列表/详情/预览/修改/撤回/更正仍待后续批次按 v6 契约实现。

use axum::{
    extract::State,
    routing::{get, post},
    Extension, Json, Router,
};
use serde::{Deserialize, Serialize};

use nextrade_core::models::member::user_invoice_title::{UserInvoiceTitleDTO, UserInvoiceTitleVO};
use nextrade_security::web::{ok, ApiResult, AuthUser};

use crate::PublicState;

const ROUTE_TABLE: [(&str, &str, &str); 7] = [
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
    (
        "POST",
        "/user/invoice/apply/submit",
        "EInvoiceApplyController.submit",
    ),
    (
        "POST",
        "/user/invoice/apply/submitRecharge",
        "EInvoiceApplyController.submitRecharge",
    ),
];

pub fn routes(state: &PublicState) -> Router<PublicState> {
    Router::new()
        .route("/user/invoice/title/list", get(list))
        .route("/user/invoice/title/create", post(create))
        .route("/user/invoice/title/update", post(update))
        .route("/user/invoice/title/del", post(del))
        .route("/user/invoice/title/setDefault", post(set_default))
        .route("/user/invoice/apply/submit", post(submit))
        .route("/user/invoice/apply/submitRecharge", post(submit_recharge))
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

/// v6 `InvoiceBuyer & { orderIds }` / `InvoiceBuyer & { rechargeOrderId }`。
/// 前端字段为 receiveEmail/receiveMobile；两条提交路径共用本入参。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct EInvoiceSubmitParam {
    order_ids: Vec<i32>,
    recharge_order_id: Option<i32>,
    invoice_type: Option<i32>,
    title_type: Option<i32>,
    company_name: Option<String>,
    company_code: Option<String>,
    company_address: Option<String>,
    company_phone: Option<String>,
    company_bank: Option<String>,
    company_account: Option<String>,
    receive_email: Option<String>,
    receive_mobile: Option<String>,
    #[serde(alias = "email")]
    buyer_email: Option<String>,
    #[serde(alias = "mobile")]
    buyer_mobile: Option<String>,
    buyer_title_id: Option<i32>,
}

impl EInvoiceSubmitParam {
    fn email(&self) -> Option<String> {
        self.receive_email
            .clone()
            .or_else(|| self.buyer_email.clone())
    }

    fn mobile(&self) -> Option<String> {
        self.receive_mobile
            .clone()
            .or_else(|| self.buyer_mobile.clone())
    }

    fn into_merged(self) -> nextrade_services::trade::parcel_invoice::MergedInvoiceParam {
        let email = self.email();
        let mobile = self.mobile();
        nextrade_services::trade::parcel_invoice::MergedInvoiceParam {
            order_ids: self.order_ids,
            invoice_type: self.invoice_type,
            title_type: self.title_type,
            company_name: self.company_name,
            company_code: self.company_code,
            company_address: self.company_address,
            company_phone: self.company_phone,
            company_bank: self.company_bank,
            company_account: self.company_account,
            invoice_content: None,
            mobile,
            email,
        }
    }

    fn into_recharge(self) -> nextrade_services::trade::invoice_chain::RechargeInvoiceParam {
        let email = self.email();
        let mobile = self.mobile();
        nextrade_services::trade::invoice_chain::RechargeInvoiceParam {
            recharge_order_id: self.recharge_order_id.unwrap_or(0),
            invoice_type: self.invoice_type,
            title_type: self.title_type,
            company_name: self.company_name,
            company_code: self.company_code,
            company_address: self.company_address,
            company_phone: self.company_phone,
            company_bank: self.company_bank,
            company_account: self.company_account,
            invoice_content: None,
            mobile,
            email,
        }
    }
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

async fn submit(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<EInvoiceSubmitParam>,
) -> ApiResult<i32> {
    let result = state
        .trade
        .parcel_invoice
        .create_merged_invoice(auth.id, &param.into_merged())
        .await?;
    ok(result.apply_id)
}

async fn submit_recharge(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<EInvoiceSubmitParam>,
) -> ApiResult<i32> {
    ok(state
        .trade
        .invoice_chain
        .create_recharge_invoice(auth.id, &param.into_recharge())
        .await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_match_v6_title_contract() {
        let docs = implemented_routes();
        assert_eq!(docs.len(), 7);
        assert_eq!(docs[0].method, "GET");
        assert_eq!(docs[0].path, "/api/user/invoice/title/list");
        assert_eq!(docs[1].path, "/api/user/invoice/title/create");
        assert_eq!(docs[4].path, "/api/user/invoice/title/setDefault");
        assert_eq!(docs[5].path, "/api/user/invoice/apply/submit");
        assert_eq!(docs[6].path, "/api/user/invoice/apply/submitRecharge");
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

    #[test]
    fn submit_buyer_maps_to_merged_and_recharge_params() {
        let p: EInvoiceSubmitParam = serde_json::from_value(serde_json::json!({
            "orderIds": [11, 12], "invoiceType": 1, "titleType": 2,
            "companyName": "示例公司", "receiveEmail": "a@example.com",
            "receiveMobile": "13800000000"
        }))
        .unwrap();
        let merged = p.clone().into_merged();
        assert_eq!(merged.order_ids, vec![11, 12]);
        assert_eq!(merged.email.as_deref(), Some("a@example.com"));
        assert_eq!(merged.mobile.as_deref(), Some("13800000000"));
        let recharge = p.into_recharge();
        assert_eq!(recharge.recharge_order_id, 0);
        assert_eq!(recharge.company_name.as_deref(), Some("示例公司"));
    }
}
