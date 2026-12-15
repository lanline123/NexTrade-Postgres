//! Java v6 电子发票公开契约（member::user_e_invoice）——标题库 + 申请提交/列表/详情。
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
//! `apply/list`、`apply/detail` 以现有 `order_invoice`（含 051/082 扩展列）投影为 v6
//! `InvoiceApply`，金额/状态/关联订单/最新更正单均读真实数据，不返回伪造占位值。
//! `apply/correct` 复用 `InvoiceChainService::create_correction`；`cancelCorrection`
//! 按会员归属把待审核更正单置为失效并写操作日志。
//! 注意：预览/修改/撤回仍待后续批次按 v6 契约实现。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use serde::{Deserialize, Serialize};

use nextrade_core::models::member::user_invoice_title::{UserInvoiceTitleDTO, UserInvoiceTitleVO};
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AuthUser};
use rust_decimal::Decimal;

use crate::PublicState;

const ROUTE_TABLE: [(&str, &str, &str); 11] = [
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
    (
        "GET",
        "/user/invoice/apply/list",
        "EInvoiceApplyController.list",
    ),
    (
        "GET",
        "/user/invoice/apply/detail",
        "EInvoiceApplyController.detail",
    ),
    (
        "POST",
        "/user/invoice/apply/correct",
        "EInvoiceApplyController.correct",
    ),
    (
        "POST",
        "/user/invoice/apply/cancelCorrection",
        "EInvoiceApplyController.cancelCorrection",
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
        .route("/user/invoice/apply/list", get(list_applies))
        .route("/user/invoice/apply/detail", get(apply_detail))
        .route("/user/invoice/apply/correct", post(correct))
        .route(
            "/user/invoice/apply/cancelCorrection",
            post(cancel_correction),
        )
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

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ApplyQuery {
    apply_id: Option<i32>,
    page: Option<i64>,
    size: Option<i64>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
struct ApplyProjection {
    id: i32,
    user_id: i32,
    order_id: i32,
    invoice_type: i32,
    title_type: i32,
    company_name: String,
    company_code: String,
    company_address: String,
    company_phone: String,
    company_bank: String,
    company_account: String,
    mobile: String,
    email: String,
    amount: Decimal,
    add_time: i32,
    invoice_no: String,
    invoice_attachment: String,
    invoicing_time: Option<i32>,
    apply_status: i32,
    invoice_mode: i32,
    channel_bill_no: String,
    last_error: String,
    red_amount: Decimal,
    red_status: i32,
    source_type: i32,
    handler_shop_id: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct EInvoiceRelation {
    source_type: i32,
    source_id: i32,
    source_sn: String,
    apply_amount: String,
    shop_id: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct EInvoiceApply {
    id: i32,
    apply_sn: String,
    apply_kind: i32,
    apply_status: i32,
    invoice_mode: i32,
    buyer_version: i32,
    apply_amount: String,
    issued_amount: String,
    status_text: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    status_sub_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    wait_reason: Option<String>,
    order_sns: Vec<String>,
    add_time: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    invoice_no: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    invoice_attachment: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    invoicing_time: Option<i32>,
    invoice_type: i32,
    title_type: i32,
    company_name: String,
    company_code: String,
    company_address: String,
    company_phone: String,
    company_bank: String,
    company_account: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    receive_email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    receive_mobile: Option<String>,
    /// 与来源订单一一对应的分摊；合并申请有值，普通单订单申请为空。
    #[serde(skip_serializing_if = "Vec::is_empty")]
    relations: Vec<EInvoiceRelation>,
    #[serde(skip_serializing_if = "Option::is_none")]
    correction_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    correction_status: Option<i32>,
    can_correct: bool,
    can_cancel_correction: bool,
    can_withdraw: bool,
    can_review: bool,
    can_terminate: bool,
    can_retry_issue: bool,
    can_book_by_channel: bool,
    can_book_red: bool,
    can_retry_red: bool,
    can_review_correction: bool,
    can_register: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct EInvoicePage<T> {
    records: Vec<T>,
    total: i64,
    current: i64,
    size: i64,
}

fn apply_status_label(s: i32) -> &'static str {
    match s {
        1 => "待处理",
        2 => "已驳回",
        3 => "待开票",
        4 => "开票中",
        5 => "已开票",
        6 => "开票失败",
        7 => "已撤回",
        8 => "已关闭",
        _ => "未知",
    }
}

async fn project_apply(state: &PublicState, row: ApplyProjection) -> Result<EInvoiceApply, Error> {
    let order_ids: Vec<i32> = if row.order_id > 0 {
        vec![row.order_id]
    } else {
        Vec::new()
    };
    let mut order_sns = Vec::new();
    for order_id in &order_ids {
        if let Some(sn) = sqlx::query_scalar::<_, String>(
            "SELECT order_sn FROM \"order\" WHERE order_id = $1 LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        {
            order_sns.push(sn);
        }
    }
    let allocations: Vec<(i32, Decimal)> = sqlx::query_as(
        "SELECT order_id, amount FROM invoice_apply_order WHERE apply_id = $1 ORDER BY order_id",
    )
    .bind(row.id)
    .fetch_all(&state.repos.pool)
    .await
    .map_err(|e| Error::Database(e.to_string()))?;
    let mut relations = Vec::new();
    for (order_id, amount) in allocations {
        let source_sn = sqlx::query_scalar::<_, String>(
            "SELECT order_sn FROM \"order\" WHERE order_id = $1 LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .unwrap_or_default();
        relations.push(EInvoiceRelation {
            source_type: 1,
            source_id: order_id,
            source_sn,
            apply_amount: amount.to_string(),
            shop_id: row.handler_shop_id,
        });
    }
    let latest_correction: Option<(i64, i32)> = sqlx::query_as(
        "SELECT id, status FROM invoice_correction WHERE apply_id = $1 ORDER BY id DESC LIMIT 1",
    )
    .bind(row.id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(|e| Error::Database(e.to_string()))?;
    let (correction_id, correction_status) = match latest_correction {
        Some((id, status)) => (Some(id), Some(status)),
        None => (None, None),
    };
    let active_correction = matches!(correction_status, Some(1 | 3));
    let issued = if row.apply_status == 5 {
        (row.amount - row.red_amount).max(Decimal::ZERO)
    } else {
        Decimal::ZERO
    };
    let apply_sn = if row.channel_bill_no.is_empty() {
        format!("INV{}", row.id)
    } else {
        row.channel_bill_no.clone()
    };
    let last_error = row.last_error.trim().to_string();
    let nonempty = |s: String| (!s.trim().is_empty()).then_some(s);
    Ok(EInvoiceApply {
        id: row.id,
        apply_sn,
        apply_kind: row.source_type,
        apply_status: row.apply_status,
        invoice_mode: row.invoice_mode,
        buyer_version: 1,
        apply_amount: row.amount.to_string(),
        issued_amount: issued.to_string(),
        status_text: apply_status_label(row.apply_status),
        status_sub_text: nonempty(last_error.clone()),
        wait_reason: nonempty(last_error),
        order_sns,
        add_time: row.add_time,
        invoice_no: nonempty(row.invoice_no),
        invoice_attachment: nonempty(row.invoice_attachment),
        invoicing_time: row.invoicing_time,
        invoice_type: row.invoice_type,
        title_type: row.title_type,
        company_name: row.company_name,
        company_code: row.company_code,
        company_address: row.company_address,
        company_phone: row.company_phone,
        company_bank: row.company_bank,
        company_account: row.company_account,
        receive_email: nonempty(row.email),
        receive_mobile: nonempty(row.mobile),
        relations,
        correction_id,
        correction_status,
        can_correct: row.apply_status == 5 && row.red_status != 4 && !active_correction,
        can_cancel_correction: correction_status == Some(1),
        can_withdraw: matches!(row.apply_status, 1 | 3),
        can_review: false,
        can_terminate: false,
        can_retry_issue: false,
        can_book_by_channel: false,
        can_book_red: false,
        can_retry_red: false,
        can_review_correction: false,
        can_register: false,
    })
}

const APPLY_SELECT: &str = "SELECT id, user_id, order_id, invoice_type, title_type, \
    company_name, company_code, company_address, company_phone, company_bank, company_account, \
    mobile, email, amount, add_time, invoice_no, \
    COALESCE(invoice_attachment::text,'') AS invoice_attachment, invoicing_time, \
    COALESCE(apply_status,1) AS apply_status, COALESCE(invoice_mode,1) AS invoice_mode, \
    COALESCE(channel_bill_no,'') AS channel_bill_no, COALESCE(last_error,'') AS last_error, \
    COALESCE(red_amount,0) AS red_amount, COALESCE(red_status,0) AS red_status, \
    COALESCE(source_type,1) AS source_type, COALESCE(handler_shop_id,0) AS handler_shop_id \
    FROM order_invoice";

async fn list_applies(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<ApplyQuery>,
) -> ApiResult<EInvoicePage<EInvoiceApply>> {
    let current = q.page.unwrap_or(1).max(1);
    let size = q.size.unwrap_or(10).clamp(1, 100);
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM order_invoice WHERE user_id = $1")
        .bind(auth.id)
        .fetch_one(&state.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
    let rows: Vec<ApplyProjection> = sqlx::query_as(&format!(
        "{APPLY_SELECT} WHERE user_id = $1 ORDER BY add_time DESC, id DESC LIMIT $2 OFFSET $3"
    ))
    .bind(auth.id)
    .bind(size)
    .bind((current - 1) * size)
    .fetch_all(&state.repos.pool)
    .await
    .map_err(|e| Error::Database(e.to_string()))?;
    let mut records = Vec::with_capacity(rows.len());
    for row in rows {
        records.push(project_apply(&state, row).await?);
    }
    ok(EInvoicePage {
        records,
        total,
        current,
        size,
    })
}

async fn apply_detail(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Query(q): Query<ApplyQuery>,
) -> ApiResult<EInvoiceApply> {
    let id = q
        .apply_id
        .filter(|id| *id > 0)
        .ok_or_else(|| Error::Validation("applyId不能为空".into()))?;
    let row: Option<ApplyProjection> = sqlx::query_as(&format!(
        "{APPLY_SELECT} WHERE id = $1 AND user_id = $2 LIMIT 1"
    ))
    .bind(id)
    .bind(auth.id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(|e| Error::Database(e.to_string()))?;
    let row = row.ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
    ok(project_apply(&state, row).await?)
}

/// v6 `correctInvoice(Partial<InvoiceBuyer> & { applyId, reason })`：
/// 公司抬头六字段平铺在顶层，其余未知字段原样收进更正 changes。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ECorrectParam {
    apply_id: Option<i32>,
    reason: Option<String>,
    title_type: Option<i32>,
    invoice_type: Option<i32>,
    #[serde(flatten)]
    changes: serde_json::Map<String, serde_json::Value>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct CorrectionIdParam {
    correction_id: Option<i64>,
}

async fn correct(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<ECorrectParam>,
) -> ApiResult<i64> {
    let apply_id = param
        .apply_id
        .filter(|id| *id > 0)
        .ok_or_else(|| Error::Validation("applyId不能为空".into()))?;
    let reason = param.reason.unwrap_or_default().trim().to_string();
    if reason.is_empty() {
        return Err(Error::Validation("请填写纠错原因".into()).into());
    }
    let correction = nextrade_services::trade::invoice_chain::CorrectionParam {
        apply_id,
        reason: Some(reason),
        changes: Some(serde_json::Value::Object(param.changes)),
    };
    ok(state
        .trade
        .invoice_chain
        .create_correction(&correction, auth.id, Some(auth.id))
        .await?)
}

async fn cancel_correction(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(param): Json<CorrectionIdParam>,
) -> ApiResult<()> {
    let correction_id = param
        .correction_id
        .filter(|id| *id > 0)
        .ok_or_else(|| Error::Validation("correctionId不能为空".into()))?;
    let now = nextrade_common::utils::now_seconds();
    let apply_id: Option<i32> = sqlx::query_scalar(
        "UPDATE invoice_correction c SET status = 5, update_time = $3 \
           FROM order_invoice o \
          WHERE c.id = $1 AND c.apply_id = o.id AND o.user_id = $2 AND c.status = 1 \
          RETURNING c.apply_id",
    )
    .bind(correction_id)
    .bind(auth.id)
    .bind(now)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(|e| Error::Database(e.to_string()))?;
    let Some(apply_id) = apply_id else {
        return Err(Error::biz_msg("更正单不存在或状态已变化").into());
    };
    let _ = sqlx::query(
        "INSERT INTO invoice_operation_log (apply_id, action, operator_id, detail, add_time) \
         VALUES ($1, 'correctionCancel', $2, $3, $4)",
    )
    .bind(apply_id)
    .bind(auth.id)
    .bind(format!("correctionId={correction_id}"))
    .bind(now)
    .execute(&state.repos.pool)
    .await;
    ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_match_v6_title_contract() {
        let docs = implemented_routes();
        assert_eq!(docs.len(), 11);
        assert_eq!(docs[0].method, "GET");
        assert_eq!(docs[0].path, "/api/user/invoice/title/list");
        assert_eq!(docs[1].path, "/api/user/invoice/title/create");
        assert_eq!(docs[4].path, "/api/user/invoice/title/setDefault");
        assert_eq!(docs[5].path, "/api/user/invoice/apply/submit");
        assert_eq!(docs[6].path, "/api/user/invoice/apply/submitRecharge");
        assert_eq!(docs[7].method, "GET");
        assert_eq!(docs[7].path, "/api/user/invoice/apply/list");
        assert_eq!(docs[8].path, "/api/user/invoice/apply/detail");
        assert_eq!(docs[9].path, "/api/user/invoice/apply/correct");
        assert_eq!(docs[10].path, "/api/user/invoice/apply/cancelCorrection");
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

    #[test]
    fn apply_status_labels_match_v6_chain() {
        assert_eq!(apply_status_label(1), "待处理");
        assert_eq!(apply_status_label(5), "已开票");
        assert_eq!(apply_status_label(7), "已撤回");
        assert_eq!(apply_status_label(99), "未知");
    }

    #[test]
    fn correction_flat_buyer_fields_become_changes_map() {
        let p: ECorrectParam = serde_json::from_value(serde_json::json!({
            "applyId": 5, "reason": "抬头写错", "titleType": 2, "invoiceType": 1,
            "companyName": "新名称", "companyCode": "91330000", "companyBank": "新银行"
        }))
        .unwrap();
        assert_eq!(p.apply_id, Some(5));
        assert_eq!(p.title_type, Some(2));
        assert_eq!(
            p.changes.get("companyName").and_then(|v| v.as_str()),
            Some("新名称")
        );
        assert_eq!(
            p.changes.get("companyBank").and_then(|v| v.as_str()),
            Some("新银行")
        );
    }
}
