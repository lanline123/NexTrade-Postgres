//! 补缺线 C-INV：发票全链（冲红/更正/作废/归档导出/充值开票复核/开票主体）。
//!
//! 口径照 v6.0.1 发票域（InvoiceRedServiceImpl / InvoiceCorrectionServiceImpl /
//! InvoiceRecordExportService / InvoiceRechargeApplyServiceImpl /
//! InvoiceRecheckServiceImpl / InvoiceSellerSubjectServiceImpl），落我方
//! `order_invoice` 申请头 + C2-B 金财自动开票之上：
//! - 红冲：已开票订单退款完成 → 自动建红冲单（同退款幂等、同申请一笔在途），
//!   金额 = min(本笔退款, 发票金额-累计已红冲-在途红冲)，累计不超票面；
//!   自动渠道走金财红冲三段（submit→detail→issue），未配置/手动票转人工
//!   填红票号入账。全部红冲后申请头 red_status=4。
//! - 更正：已开票信息有误 → 更正单审核 → 全额红冲原票 → 按更正后抬头
//!   新建申请重开（新申请 apply_status 待处理/待开票同创建口径）。
//! - 作废：未开票申请可作废（终结占用）；已开票不得直接作废，须走红冲。
//! - 归档/导出：已开票/已红冲可归档留痕；开票记录 CSV 导出（财务口径）。
//! - 充值开票：已支付充值单可申请开票（source_type=2），金额=充值实付
//!   （不含赠送），同充值单只占一申请；复核重检金额/占用/状态一致性。
//! - 开票主体注册表：平台/店铺多主体 CRUD + 默认主体，自动开票优先取
//!   申请头绑定主体，其次店铺默认、平台默认，最后配置座位主体。

use std::collections::HashMap;
use std::sync::Arc;

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::json;

use nextrade_common::utils::now_seconds;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

use super::invoice_channel_jcsk::{JcskClient, JcskConfig};

pub const SOURCE_ORDER: i32 = 1;
pub const SOURCE_RECHARGE: i32 = 2;

pub const RED_NONE: i32 = 0;
pub const RED_PENDING: i32 = 1;
pub const RED_ISSUING: i32 = 2;
pub const RED_PARTIAL: i32 = 3;
pub const RED_FULL: i32 = 4;
pub const RED_FAILED: i32 = 5;

pub const RED_KIND_REFUND: i32 = 1;
pub const RED_KIND_CORRECTION: i32 = 2;
pub const RED_KIND_MANUAL: i32 = 3;

const RED_ST_PENDING: i32 = 1;
const RED_ST_ISSUING: i32 = 2;
const RED_ST_DONE: i32 = 3;
const RED_ST_FAILED: i32 = 4;
const RED_ST_CANCELLED: i32 = 5;

const APPLY_PENDING: i32 = 1;
const APPLY_WAIT_ISSUE: i32 = 3;
const APPLY_ISSUED: i32 = 5;
const APPLY_CLOSED: i32 = 8;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RedApplyVO {
    pub id: i64,
    pub apply_id: i32,
    pub refund_id: i32,
    pub correction_id: i64,
    pub kind: i32,
    pub amount: Decimal,
    pub status: i32,
    pub reason: String,
    pub origin_invoice_no: String,
    pub red_invoice_no: String,
    pub channel_code: String,
    pub retry_count: i32,
    pub last_error: String,
    pub add_time: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CorrectionParam {
    pub apply_id: i32,
    pub reason: Option<String>,
    /// 更正后抬头字段（companyName/companyCode/...），缺省沿用原申请。
    pub changes: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CorrectionVO {
    pub id: i64,
    pub apply_id: i32,
    pub status: i32,
    pub reason: String,
    pub changes: serde_json::Value,
    pub add_time: i64,
    pub company_name: String,
    pub order_id: i64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SellerSubjectParam {
    pub id: Option<i64>,
    pub shop_id: Option<i64>,
    pub name: Option<String>,
    pub tax_no: Option<String>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub bank: Option<String>,
    pub account: Option<String>,
    pub tax_code: Option<String>,
    pub tax_name: Option<String>,
    pub tax_rate: Option<Decimal>,
    pub is_default: Option<i32>,
    pub status: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SellerSubjectVO {
    pub id: i64,
    pub shop_id: i64,
    pub name: String,
    pub tax_no: String,
    pub address: String,
    pub phone: String,
    pub bank: String,
    pub account: String,
    pub tax_code: String,
    pub tax_name: String,
    pub tax_rate: Decimal,
    pub is_default: i32,
    pub status: i32,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RechargeInvoiceParam {
    pub recharge_order_id: i32,
    pub invoice_type: Option<i32>,
    pub title_type: Option<i32>,
    pub company_name: Option<String>,
    pub company_code: Option<String>,
    pub company_address: Option<String>,
    pub company_phone: Option<String>,
    pub company_bank: Option<String>,
    pub company_account: Option<String>,
    pub invoice_content: Option<String>,
    pub mobile: Option<String>,
    pub email: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecheckResult {
    pub apply_id: i32,
    pub recheck_status: i32,
    pub note: String,
}

pub struct InvoiceChainService {
    repos: Arc<Repositories>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
struct ApplyRow {
    id: i32,
    user_id: i32,
    order_id: i32,
    invoice_type: i32,
    status: i32,
    apply_status: i32,
    invoice_mode: i32,
    amount: Decimal,
    red_amount: Decimal,
    red_status: i32,
    invoice_no: String,
    company_name: String,
    company_code: String,
    email: String,
    handler_shop_id: i64,
    seller_subject_id: i64,
    source_type: i32,
    recharge_order_id: i32,
    void_time: i64,
    invoicing_time: Option<i32>,
}

const APPLY_COLS: &str = "id, user_id, order_id, invoice_type, status, apply_status, \
    invoice_mode, amount, COALESCE(red_amount,0) AS red_amount, COALESCE(red_status,0) AS red_status, invoice_no, \
    company_name, company_code, email, handler_shop_id, COALESCE(seller_subject_id,0) AS seller_subject_id, \
    COALESCE(source_type,1) AS source_type, COALESCE(recharge_order_id,0) AS recharge_order_id, COALESCE(void_time,0) AS void_time, invoicing_time";

impl InvoiceChainService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn now() -> i64 {
        now_seconds()
    }

    async fn config_map(&self, codes: &[&str]) -> Result<HashMap<String, String>> {
        let rows = self.repos.system.config_basic.find_by_codes(codes).await?;
        Ok(rows.into_iter().collect())
    }

    async fn log(&self, apply_id: i32, action: &str, operator_id: i32, detail: &str) {
        let _ = sqlx::query(
            "INSERT INTO invoice_operation_log (apply_id, action, operator_id, detail, add_time) \
             VALUES ($1,$2,$3,$4,$5)",
        )
        .bind(apply_id)
        .bind(action)
        .bind(operator_id)
        .bind(detail.chars().take(1000).collect::<String>())
        .bind(Self::now())
        .execute(&self.repos.pool)
        .await;
    }

    async fn apply_row(&self, apply_id: i32) -> Result<Option<ApplyRow>> {
        sqlx::query_as(&format!(
            "SELECT {APPLY_COLS} FROM order_invoice WHERE id = $1"
        ))
        .bind(apply_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))
    }

    fn ensure_scope(row: &ApplyRow, scoped_shop_id: Option<i32>) -> Result<()> {
        if let Some(scoped) = scoped_shop_id {
            if row.handler_shop_id != i64::from(scoped) {
                return Err(Error::Forbidden("无权处理其他店铺的发票".into()));
            }
        }
        Ok(())
    }

    /// 本笔可红冲金额（纯函数）：退款额与剩余可红冲取小，下限 0。
    /// 剩余 = 票面 - 累计已红冲 - 在途红冲，防部分退款多次红冲超票面。
    #[must_use]
    pub fn red_amount_for(
        invoice_amount: Decimal,
        red_done: Decimal,
        red_inflight: Decimal,
        refund_amount: Decimal,
    ) -> Decimal {
        let remaining = invoice_amount - red_done - red_inflight;
        refund_amount.min(remaining).max(Decimal::ZERO)
    }

    /// 红冲后申请头状态（纯函数）。
    #[must_use]
    pub fn red_status_after(invoice_amount: Decimal, red_done: Decimal) -> i32 {
        if red_done <= Decimal::ZERO {
            RED_NONE
        } else if red_done >= invoice_amount {
            RED_FULL
        } else {
            RED_PARTIAL
        }
    }

    // ————————————————— 红冲 —————————————————

    /// 退款完成钩子：为订单已开票申请建红冲单（尽力而为，失败只告警）。
    /// 合并开票按分摊逐单匹配申请；同退款幂等（唯一索引 + 先查）。
    pub async fn enqueue_red_for_refund(&self, order_id: i32, refund_id: i32, refund_amount: Decimal) {
        if order_id <= 0 || refund_id <= 0 || refund_amount <= Decimal::ZERO {
            return;
        }
        if let Err(e) = self.enqueue_red_inner(order_id, refund_id, refund_amount).await {
            tracing::warn!(
                "发票红冲建单失败 order_id={order_id} refund_id={refund_id}: {e}"
            );
        }
    }

    async fn enqueue_red_inner(
        &self,
        order_id: i32,
        refund_id: i32,
        refund_amount: Decimal,
    ) -> Result<()> {
        // 已建过（同退款）直接返回，钩子重放幂等。
        let exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM invoice_red_apply WHERE refund_id = $1 AND status <> 5",
        )
        .bind(refund_id)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if exists > 0 {
            return Ok(());
        }
        // 订单关联的已开票申请：单订单头 + 合并分摊。
        let apply_ids: Vec<i32> = sqlx::query_scalar(
            "SELECT id FROM order_invoice \
              WHERE order_id = $1 AND apply_status = 5 AND COALESCE(void_time,0) AS void_time = 0 \
             UNION \
             SELECT oi.id FROM invoice_apply_order iao \
               JOIN order_invoice oi ON oi.id = iao.apply_id \
              WHERE iao.order_id = $1 AND oi.apply_status = 5 AND COALESCE(oi.void_time,0) = 0",
        )
        .bind(order_id)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        // 合并票按本单分摊占比折算本笔红冲额；单订单全额对应。
        let mut remaining_refund = refund_amount;
        for apply_id in apply_ids {
            if remaining_refund <= Decimal::ZERO {
                break;
            }
            let Some(row) = self.apply_row(apply_id).await? else {
                continue;
            };
            let alloc: Option<Decimal> = sqlx::query_scalar(
                "SELECT amount FROM invoice_apply_order WHERE apply_id = $1 AND order_id = $2",
            )
            .bind(apply_id)
            .bind(order_id)
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            let cap = alloc.unwrap_or(row.amount);
            let want = remaining_refund.min(cap);
            let created = self
                .create_red(apply_id, refund_id, 0, RED_KIND_REFUND, want, "1", "销货退回", 0)
                .await?;
            if created.is_some() {
                remaining_refund -= want;
            }
        }
        Ok(())
    }

    /// 建红冲单（在途唯一 + 金额封顶在事务内串行化）。
    async fn create_red(
        &self,
        apply_id: i32,
        refund_id: i32,
        correction_id: i64,
        kind: i32,
        want_amount: Decimal,
        reason_code: &str,
        reason: &str,
        operator_id: i32,
    ) -> Result<Option<i64>> {
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let row: Option<ApplyRow> = sqlx::query_as(&format!(
            "SELECT {APPLY_COLS} FROM order_invoice WHERE id = $1 FOR UPDATE"
        ))
        .bind(apply_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some(row) = row else {
            return Err(Error::biz_msg("发票申请不存在"));
        };
        if row.apply_status != APPLY_ISSUED || row.void_time > 0 {
            return Err(Error::biz_msg("仅已开票发票可红冲"));
        }
        if row.invoice_no.trim().is_empty() {
            return Err(Error::biz_msg("原蓝票号码缺失，需人工核实"));
        }
        let inflight: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(amount),0) FROM invoice_red_apply \
              WHERE apply_id = $1 AND status IN (1,2)",
        )
        .bind(apply_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let amount = Self::red_amount_for(row.amount, row.red_amount, inflight, want_amount);
        if amount <= Decimal::ZERO {
            return Ok(None);
        }
        let now = Self::now();
        let red_id: Option<i64> = sqlx::query_scalar(
            "INSERT INTO invoice_red_apply \
             (apply_id, refund_id, correction_id, kind, amount, status, reason_code, reason, \
              origin_invoice_no, channel_code, operator_id, add_time, update_time) \
             VALUES ($1,$2,$3,$4,$5,1,$6,$7,$8,$9,$10,$11,$11) \
             ON CONFLICT DO NOTHING RETURNING id",
        )
        .bind(apply_id)
        .bind(refund_id)
        .bind(correction_id)
        .bind(kind)
        .bind(amount)
        .bind(reason_code)
        .bind(reason)
        .bind(&row.invoice_no)
        .bind(if row.invoice_mode == 2 { "jcsk" } else { "" })
        .bind(operator_id)
        .bind(now)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some(red_id) = red_id else {
            // 在途唯一冲突：已有红冲处理中，本笔不重复建（退款钩子不报错）。
            tx.rollback().await.ok();
            return Ok(None);
        };
        sqlx::query(
            "UPDATE order_invoice SET red_status = $1 WHERE id = $2",
        )
        .bind(RED_PENDING)
        .bind(apply_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        self.log(apply_id, "redEnqueue", operator_id, &format!("redId={red_id} amount={amount}"))
            .await;
        Ok(Some(red_id))
    }

    /// 人工发起红冲（后台）：金额缺省=剩余可红冲全额。
    pub async fn manual_red(
        &self,
        scoped_shop_id: Option<i32>,
        operator_id: i32,
        apply_id: i32,
        amount: Option<Decimal>,
        reason: &str,
    ) -> Result<i64> {
        let row = self
            .apply_row(apply_id)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        Self::ensure_scope(&row, scoped_shop_id)?;
        let want = amount.unwrap_or(row.amount);
        self.create_red(
            apply_id,
            0,
            0,
            RED_KIND_MANUAL,
            want,
            "1",
            if reason.trim().is_empty() { "销货退回" } else { reason.trim() },
            operator_id,
        )
        .await?
        .ok_or_else(|| Error::biz_msg("已有红冲处理中或无可红冲金额"))
    }

    /// 执行红冲：自动渠道走金财三段；手动/未配置保持待红冲等人工填号。
    pub async fn execute_red(
        &self,
        scoped_shop_id: Option<i32>,
        operator_id: i32,
        red_id: i64,
    ) -> Result<RedApplyVO> {
        let red = self.red_row(red_id).await?;
        let row = self
            .apply_row(red.1)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        Self::ensure_scope(&row, scoped_shop_id)?;
        if red.5 != RED_ST_PENDING && red.5 != RED_ST_FAILED {
            return Err(Error::biz_msg("该红冲单当前不能执行"));
        }
        let Some(cfg) = self.jcsk_config().await? else {
            return Err(Error::biz_msg(
                "自动红冲未配置，请人工红冲后填红票号入账",
            ));
        };
        if row.invoice_mode != 2 {
            return Err(Error::biz_msg("手动开票的发票请人工红冲后填红票号入账"));
        }
        // CAS 认领待红冲/失败 → 红冲中。
        let claimed = sqlx::query(
            "UPDATE invoice_red_apply SET status = 2, update_time = $1 \
              WHERE id = $2 AND status IN (1,4)",
        )
        .bind(Self::now())
        .bind(red_id)
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if claimed == 0 {
            return Err(Error::biz_msg("红冲处理中，请稍后重试"));
        }
        let seller = self.seller_for(&row).await?;
        let client = JcskClient::new(cfg.clone());
        let outcome = self.red_via_channel(&client, &cfg, &row, &red, &seller).await;
        match outcome {
            Ok(red_invoice_no) => {
                self.book_red(red_id, &red_invoice_no, operator_id).await?;
            }
            Err(reason) => {
                sqlx::query(
                    "UPDATE invoice_red_apply SET status = 4, retry_count = retry_count + 1, \
                            last_error = $1, update_time = $2 WHERE id = $3 AND status = 2",
                )
                .bind(&reason)
                .bind(Self::now())
                .bind(red_id)
                .execute(&self.repos.pool)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
                sqlx::query(
                    "UPDATE order_invoice SET red_status = $1 WHERE id = $2",
                )
                .bind(RED_FAILED)
                .bind(red.1)
                .execute(&self.repos.pool)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
                self.log(red.1, "redFailed", operator_id, &reason).await;
                return Err(Error::biz_msg(&format!("红冲失败：{reason}")));
            }
        }
        self.red_vo(red_id).await
    }

    async fn red_via_channel(
        &self,
        client: &JcskClient,
        cfg: &JcskConfig,
        row: &ApplyRow,
        red: &RedRow,
        seller: &(String, String),
    ) -> std::result::Result<String, String> {
        // 已有确认单（重试）先查状态，避免重复提交。
        let confirm_id = if red.12.trim().is_empty() {
            let inv_type = if row.invoice_type == 2 { "81" } else { "82" };
            let issue_date = row
                .invoicing_time
                .map(|t| {
                    chrono::DateTime::from_timestamp(i64::from(t), 0)
                        .map(|d| (d.naive_utc() + chrono::Duration::hours(8)).format("%Y-%m-%d").to_string())
                        .unwrap_or_default()
                })
                .unwrap_or_default();
            let body = json!({
                "account_id": cfg.digital_account_id,
                "apply_type": 0,
                "sell_tax_no": seller.1,
                "sell_name": seller.0,
                "buy_tax_no": row.company_code,
                "buy_name": row.company_name,
                "inv_type": inv_type,
                "source_inv_type": inv_type,
                "reason": red.7,
                "email": row.email,
                "source_digital_inv_no": row.invoice_no,
                "source_inv_date": issue_date,
            });
            let id = client.red_submit(&body).await?;
            let _ = sqlx::query(
                "UPDATE invoice_red_apply SET channel_confirm_id = $1, update_time = $2 WHERE id = $3",
            )
            .bind(&id)
            .bind(Self::now())
            .bind(red.0)
            .execute(&self.repos.pool)
            .await;
            id
        } else {
            red.12.clone()
        };
        let confirm = client.red_confirm(&confirm_id).await?;
        if confirm.red_invoice_flag && !confirm.red_invoice_id.trim().is_empty() {
            return Ok(confirm.red_invoice_id);
        }
        let inv_type = if row.invoice_type == 2 { "81" } else { "82" };
        client.red_issue(&confirm_id, inv_type).await?;
        let confirm = client.red_confirm(&confirm_id).await?;
        if confirm.red_invoice_flag && !confirm.red_invoice_id.trim().is_empty() {
            Ok(confirm.red_invoice_id)
        } else {
            Err("渠道红冲已提交，红票尚未生成，请稍后重试查询".into())
        }
    }

    /// 红冲入账：填红票号（人工）或渠道结果，累计红冲额与申请头状态同步；
    /// 更正红冲入账后自动按更正信息重开新申请。
    pub async fn book_red(
        &self,
        red_id: i64,
        red_invoice_no: &str,
        operator_id: i32,
    ) -> Result<RedApplyVO> {
        if red_invoice_no.trim().is_empty() {
            return Err(Error::Validation("请填写红票号".into()));
        }
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let red: Option<RedRow> = sqlx::query_as(&format!(
            "SELECT {RED_COLS} FROM invoice_red_apply WHERE id = $1 FOR UPDATE"
        ))
        .bind(red_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some(red) = red else {
            return Err(Error::biz_msg("红冲单不存在"));
        };
        if red.5 == RED_ST_DONE {
            tx.rollback().await.ok();
            return self.red_vo(red_id).await;
        }
        if red.5 == RED_ST_CANCELLED {
            return Err(Error::biz_msg("红冲单已取消"));
        }
        let now = Self::now();
        sqlx::query(
            "UPDATE invoice_red_apply SET status = 3, red_invoice_no = $1, last_error = '', \
                    update_time = $2 WHERE id = $3",
        )
        .bind(red_invoice_no.trim())
        .bind(now)
        .bind(red_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        // 累计红冲额以已入账红冲单求和为准（防并发双计）。
        let done: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(amount),0) FROM invoice_red_apply \
              WHERE apply_id = $1 AND status = 3",
        )
        .bind(red.1)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let amount: Decimal = sqlx::query_scalar(
            "SELECT amount FROM order_invoice WHERE id = $1 FOR UPDATE",
        )
        .bind(red.1)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        sqlx::query(
            "UPDATE order_invoice SET red_amount = $1, red_status = $2 WHERE id = $3",
        )
        .bind(done)
        .bind(Self::red_status_after(amount, done))
        .bind(red.1)
        .execute(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        self.log(red.1, "redBooked", operator_id, &format!("redId={red_id} no={}", red_invoice_no.trim()))
            .await;
        if red.3 > 0 {
            // 更正链：红冲入账后按更正信息重开。
            if let Err(e) = self.reissue_after_correction(red.3, operator_id).await {
                tracing::warn!("更正重开失败 correction_id={}: {e}", red.3);
            }
        }
        self.red_vo(red_id).await
    }

    pub async fn cancel_red(
        &self,
        scoped_shop_id: Option<i32>,
        operator_id: i32,
        red_id: i64,
    ) -> Result<()> {
        let red = self.red_row(red_id).await?;
        let row = self
            .apply_row(red.1)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        Self::ensure_scope(&row, scoped_shop_id)?;
        let affected = sqlx::query(
            "UPDATE invoice_red_apply SET status = 5, update_time = $1 \
              WHERE id = $2 AND status IN (1,4)",
        )
        .bind(Self::now())
        .bind(red_id)
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if affected == 0 {
            return Err(Error::biz_msg("该红冲单当前不能取消"));
        }
        // 申请头红冲状态回落到累计口径。
        let done: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(amount),0) FROM invoice_red_apply WHERE apply_id = $1 AND status = 3",
        )
        .bind(red.1)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        sqlx::query("UPDATE order_invoice SET red_status = $1 WHERE id = $2")
            .bind(Self::red_status_after(row.amount, done))
            .bind(red.1)
            .execute(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        self.log(red.1, "redCancel", operator_id, &format!("redId={red_id}")).await;
        Ok(())
    }

    pub async fn red_list(&self, apply_id: i32) -> Result<Vec<RedApplyVO>> {
        let rows: Vec<RedRow> = sqlx::query_as(&format!(
            "SELECT {RED_COLS} FROM invoice_red_apply WHERE apply_id = $1 ORDER BY id DESC"
        ))
        .bind(apply_id)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        Ok(rows.into_iter().map(red_vo_of).collect())
    }

    async fn red_row(&self, red_id: i64) -> Result<RedRow> {
        sqlx::query_as(&format!(
            "SELECT {RED_COLS} FROM invoice_red_apply WHERE id = $1"
        ))
        .bind(red_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .ok_or_else(|| Error::biz_msg("红冲单不存在"))
    }

    async fn red_vo(&self, red_id: i64) -> Result<RedApplyVO> {
        Ok(red_vo_of(self.red_row(red_id).await?))
    }

    // ————————————————— 更正 / 作废 —————————————————

    /// 发起更正（买家或后台）：仅已开票且未全额红冲。
    pub async fn create_correction(
        &self,
        param: &CorrectionParam,
        operator_id: i32,
        owner_user_id: Option<i32>,
    ) -> Result<i64> {
        let row = self
            .apply_row(param.apply_id)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        if let Some(uid) = owner_user_id {
            if row.user_id != uid {
                return Err(Error::biz_msg("发票申请不存在"));
            }
        }
        if row.apply_status != APPLY_ISSUED || row.void_time > 0 {
            return Err(Error::biz_msg("仅已开票发票可申请更正"));
        }
        if row.red_status == RED_FULL {
            return Err(Error::biz_msg("发票已全部红冲，不能更正"));
        }
        let changes = param.changes.clone().unwrap_or_else(|| json!({}));
        if !changes.is_object() {
            return Err(Error::Validation("更正字段格式有误".into()));
        }
        let now = Self::now();
        let id: Option<i64> = sqlx::query_scalar(
            "INSERT INTO invoice_correction (apply_id, status, reason, changes, operator_id, add_time, update_time) \
             VALUES ($1,1,$2,$3,$4,$5,$5) ON CONFLICT DO NOTHING RETURNING id",
        )
        .bind(param.apply_id)
        .bind(param.reason.as_deref().unwrap_or_default())
        .bind(&changes)
        .bind(operator_id)
        .bind(now)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let id = id.ok_or_else(|| Error::biz_msg("已有更正处理中，请勿重复提交"))?;
        self.log(param.apply_id, "correctionCreate", operator_id, &format!("correctionId={id}"))
            .await;
        Ok(id)
    }

    /// 更正单列表（admin 座位补全线：此前只有审核端点无列表，审核页无从下手）。
    /// 店铺作用域经原申请 shop_id 过滤；status 可选过滤。
    pub async fn correction_list(
        &self,
        scoped_shop_id: Option<i32>,
        status: Option<i32>,
    ) -> Result<Vec<CorrectionVO>> {
        let rows: Vec<(i64, i32, i32, String, serde_json::Value, i64, String, i64)> =
            sqlx::query_as(
                "SELECT c.id, c.apply_id, c.status, c.reason, c.changes, c.add_time, \
                        COALESCE(o.company_name,''), COALESCE(o.order_id,0)::bigint \
                 FROM invoice_correction c \
                 LEFT JOIN order_invoice o ON o.id = c.apply_id \
                 WHERE ($1::int IS NULL OR o.handler_shop_id = $1) \
                   AND ($2::int IS NULL OR c.status = $2) \
                 ORDER BY c.id DESC LIMIT 500",
            )
            .bind(scoped_shop_id)
            .bind(status)
            .fetch_all(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|(id, apply_id, status, reason, changes, add_time, company_name, order_id)| {
                CorrectionVO {
                    id,
                    apply_id,
                    status,
                    reason,
                    changes,
                    add_time,
                    company_name,
                    order_id,
                }
            })
            .collect())
    }

    /// 审核更正：通过 → 全额红冲原票（入账后自动重开）；驳回须原因。
    pub async fn audit_correction(
        &self,
        scoped_shop_id: Option<i32>,
        operator_id: i32,
        correction_id: i64,
        approve: bool,
        reason: &str,
    ) -> Result<()> {
        let corr: Option<(i32, i32)> = sqlx::query_as(
            "SELECT apply_id, status FROM invoice_correction WHERE id = $1",
        )
        .bind(correction_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((apply_id, status)) = corr else {
            return Err(Error::biz_msg("更正单不存在"));
        };
        if status != 1 {
            return Err(Error::biz_msg("更正单状态已变化，请刷新后重试"));
        }
        let row = self
            .apply_row(apply_id)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        Self::ensure_scope(&row, scoped_shop_id)?;
        if !approve {
            if reason.trim().is_empty() {
                return Err(Error::Validation("驳回更正须填写原因".into()));
            }
            sqlx::query(
                "UPDATE invoice_correction SET status = 2, reason = $1, update_time = $2 \
                  WHERE id = $3 AND status = 1",
            )
            .bind(reason.trim())
            .bind(Self::now())
            .bind(correction_id)
            .execute(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            self.log(apply_id, "correctionReject", operator_id, reason.trim()).await;
            return Ok(());
        }
        // 先占更正状态，再建全额红冲；红冲建单失败回落待审核。
        let claimed = sqlx::query(
            "UPDATE invoice_correction SET status = 3, update_time = $1 WHERE id = $2 AND status = 1",
        )
        .bind(Self::now())
        .bind(correction_id)
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if claimed == 0 {
            return Err(Error::biz_msg("更正单状态已变化，请刷新后重试"));
        }
        match self
            .create_red(apply_id, 0, correction_id, RED_KIND_CORRECTION, row.amount, "2", "开票有误", operator_id)
            .await
        {
            Ok(Some(_)) => {
                self.log(apply_id, "correctionApprove", operator_id, &format!("correctionId={correction_id}"))
                    .await;
                Ok(())
            }
            Ok(None) => {
                let _ = sqlx::query(
                    "UPDATE invoice_correction SET status = 1, update_time = $1 WHERE id = $2 AND status = 3",
                )
                .bind(Self::now())
                .bind(correction_id)
                .execute(&self.repos.pool)
                .await;
                Err(Error::biz_msg("已有红冲处理中或无可红冲金额"))
            }
            Err(e) => {
                let _ = sqlx::query(
                    "UPDATE invoice_correction SET status = 1, update_time = $1 WHERE id = $2 AND status = 3",
                )
                .bind(Self::now())
                .bind(correction_id)
                .execute(&self.repos.pool)
                .await;
                Err(e)
            }
        }
    }

    /// 更正红冲入账后重开：按更正字段覆盖抬头新建申请（金额=原票-已红冲前累计，
    /// 即本次更正红冲额），新申请走原开票方式。
    async fn reissue_after_correction(&self, correction_id: i64, operator_id: i32) -> Result<i32> {
        let corr: Option<(i32, i32, serde_json::Value, i32)> = sqlx::query_as(
            "SELECT apply_id, status, changes, new_apply_id FROM invoice_correction WHERE id = $1",
        )
        .bind(correction_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((apply_id, status, changes, new_apply_id)) = corr else {
            return Err(Error::biz_msg("更正单不存在"));
        };
        if new_apply_id > 0 {
            return Ok(new_apply_id);
        }
        if status != 3 {
            return Err(Error::biz_msg("更正单状态已变化"));
        }
        let row = self
            .apply_row(apply_id)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        let red_amount: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(amount),0) FROM invoice_red_apply \
              WHERE correction_id = $1 AND status = 3",
        )
        .bind(correction_id)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if red_amount <= Decimal::ZERO {
            return Err(Error::biz_msg("更正红冲尚未入账"));
        }
        let get = |k: &str, fallback: &str| -> String {
            changes
                .get(k)
                .and_then(serde_json::Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or(fallback)
                .to_string()
        };
        // 原申请抬头全字段读回后覆盖更正字段。
        let orig: (i32, String, String, String, String, String, String, String, String, String) =
            sqlx::query_as(
                "SELECT title_type, company_code, company_name, company_address, company_phone, \
                        company_bank, company_account, invoice_content, mobile, email \
                   FROM order_invoice WHERE id = $1",
            )
            .bind(apply_id)
            .fetch_one(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let now = i32::try_from(Self::now()).unwrap_or(i32::MAX);
        let auto = row.invoice_mode == 2 && self.jcsk_config().await?.is_some();
        let new_id: i32 = sqlx::query_scalar(
            "INSERT INTO order_invoice \
             (user_id, order_id, invoice_type, status, apply_reply, title_type, company_code, \
              company_name, company_address, company_phone, company_bank, company_account, \
              invoice_content, invoice_no, amount, mobile, email, add_time, is_merged, \
              invoice_mode, channel_code, handler_type, handler_shop_id, apply_status, \
              channel_bill_no, source_type, recharge_order_id, seller_subject_id) \
             VALUES ($1,$2,$3,0,'',$4,$5,$6,$7,$8,$9,$10,$11,'',$12,$13,$14,$15,0,$16,$17,$18,$19,$20,'',$21,$22,$23) \
             RETURNING id",
        )
        .bind(row.user_id)
        .bind(row.order_id)
        .bind(row.invoice_type)
        .bind(orig.0)
        .bind(get("companyCode", &orig.1))
        .bind(get("companyName", &orig.2))
        .bind(get("companyAddress", &orig.3))
        .bind(get("companyPhone", &orig.4))
        .bind(get("companyBank", &orig.5))
        .bind(get("companyAccount", &orig.6))
        .bind(get("invoiceContent", &orig.7))
        .bind(red_amount)
        .bind(get("mobile", &orig.8))
        .bind(get("email", &orig.9))
        .bind(now)
        .bind(if auto { 2 } else { 1 })
        .bind(if auto { "jcsk" } else { "" })
        .bind(if row.handler_shop_id > 0 { 1 } else { 0 })
        .bind(row.handler_shop_id)
        .bind(if auto { APPLY_WAIT_ISSUE } else { APPLY_PENDING })
        .bind(row.source_type)
        .bind(row.recharge_order_id)
        .bind(row.seller_subject_id)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        sqlx::query("UPDATE order_invoice SET channel_bill_no = $1 WHERE id = $2")
            .bind(format!("INV{new_id}"))
            .bind(new_id)
            .execute(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        sqlx::query(
            "UPDATE invoice_correction SET status = 4, new_apply_id = $1, update_time = $2 WHERE id = $3",
        )
        .bind(new_id)
        .bind(Self::now())
        .bind(correction_id)
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        self.log(apply_id, "correctionReissue", operator_id, &format!("newApplyId={new_id}"))
            .await;
        Ok(new_id)
    }

    /// 作废：仅未开票申请；已开票须红冲（数电票无作废口径，照 v6）。
    pub async fn void_invoice(
        &self,
        scoped_shop_id: Option<i32>,
        operator_id: i32,
        apply_id: i32,
        reason: &str,
    ) -> Result<()> {
        if reason.trim().is_empty() {
            return Err(Error::Validation("作废须填写原因".into()));
        }
        let row = self
            .apply_row(apply_id)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        Self::ensure_scope(&row, scoped_shop_id)?;
        if row.apply_status == APPLY_ISSUED {
            return Err(Error::biz_msg("已开票发票不能作废，请走红冲"));
        }
        if row.void_time > 0 {
            return Err(Error::biz_msg("发票已作废"));
        }
        let affected = sqlx::query(
            "UPDATE order_invoice SET void_time = $1, void_reason = $2, apply_status = $3, status = 2 \
              WHERE id = $4 AND COALESCE(void_time,0) AS void_time = 0 AND apply_status <> 5",
        )
        .bind(Self::now())
        .bind(reason.trim())
        .bind(APPLY_CLOSED)
        .bind(apply_id)
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if affected == 0 {
            return Err(Error::biz_msg("发票状态已变化，请刷新后重试"));
        }
        self.log(apply_id, "void", operator_id, reason.trim()).await;
        Ok(())
    }

    // ————————————————— 归档 / 导出 / 复核 —————————————————

    pub async fn archive(
        &self,
        scoped_shop_id: Option<i32>,
        operator_id: i32,
        apply_id: i32,
    ) -> Result<()> {
        let row = self
            .apply_row(apply_id)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        Self::ensure_scope(&row, scoped_shop_id)?;
        if row.apply_status != APPLY_ISSUED && row.void_time == 0 {
            return Err(Error::biz_msg("仅已开票或已作废发票可归档"));
        }
        sqlx::query(
            "UPDATE order_invoice SET archive_status = 1, archived_time = $1 WHERE id = $2",
        )
        .bind(Self::now())
        .bind(apply_id)
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        self.log(apply_id, "archive", operator_id, "").await;
        Ok(())
    }

    /// 开票记录导出 CSV（财务口径，照 v6 InvoiceRecordExportService 字段集子集）。
    pub async fn export_csv(
        &self,
        scoped_shop_id: Option<i32>,
        status: Option<i32>,
        keyword: Option<&str>,
    ) -> Result<String> {
        let rows: Vec<(i32, String, String, Decimal, Decimal, i32, i32, i32, String, i32, String)> =
            sqlx::query_as(
                "SELECT oi.id, oi.invoice_no, oi.company_name, oi.amount, COALESCE(oi.red_amount,0), \
                        oi.invoice_type, oi.apply_status, COALESCE(oi.red_status,0), \
                        COALESCE(oi.invoice_attachment,''), COALESCE(oi.archive_status,0), \
                        COALESCE(o.order_sn,'') \
                   FROM order_invoice oi LEFT JOIN \"order\" o ON o.order_id = oi.order_id \
                  WHERE ($1::bigint IS NULL OR oi.handler_shop_id = $1) \
                    AND ($2::int IS NULL OR oi.apply_status = $2) \
                    AND ($3::text IS NULL OR oi.company_name LIKE '%' || $3 || '%' \
                         OR oi.invoice_no LIKE '%' || $3 || '%') \
                  ORDER BY oi.id DESC LIMIT 5000",
            )
            .bind(scoped_shop_id.map(i64::from))
            .bind(status)
            .bind(keyword.filter(|s| !s.trim().is_empty()))
            .fetch_all(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let mut out = String::from(
            "申请ID,发票号码,抬头,金额,累计红冲,发票类型,申请状态,红冲状态,归档,订单号,附件\n",
        );
        for r in rows {
            let esc = |s: &str| format!("\"{}\"", s.replace('"', "\"\""));
            out.push_str(&format!(
                "{},{},{},{},{},{},{},{},{},{},{}\n",
                r.0,
                esc(&r.1),
                esc(&r.2),
                r.3,
                r.4,
                if r.5 == 2 { "专用发票" } else { "普通发票" },
                apply_status_text(r.6),
                red_status_text(r.7),
                if r.8.contains("http") || r.9 == 1 { "已归档" } else { "未归档" },
                esc(&r.10),
                esc(&r.8),
            ));
        }
        Ok(out)
    }

    /// 复核重检（照 v6 InvoiceRecheck）：金额/占用/红冲累计一致性。
    pub async fn recheck(
        &self,
        scoped_shop_id: Option<i32>,
        operator_id: i32,
        apply_id: i32,
    ) -> Result<RecheckResult> {
        let row = self
            .apply_row(apply_id)
            .await?
            .ok_or_else(|| Error::biz_msg("发票申请不存在"))?;
        Self::ensure_scope(&row, scoped_shop_id)?;
        let mut issues: Vec<String> = Vec::new();
        // 红冲累计与红冲单求和一致。
        let done: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(amount),0) FROM invoice_red_apply WHERE apply_id = $1 AND status = 3",
        )
        .bind(apply_id)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if done != row.red_amount {
            issues.push(format!("红冲累计不一致：头表{} 单据{}", row.red_amount, done));
        }
        if done > row.amount {
            issues.push("累计红冲超过票面金额".into());
        }
        // 已开票须有票号；作废与已开票互斥。
        if row.apply_status == APPLY_ISSUED && row.invoice_no.trim().is_empty() {
            issues.push("已开票但发票号码缺失".into());
        }
        if row.apply_status == APPLY_ISSUED && row.void_time > 0 {
            issues.push("已开票同时作废，状态冲突".into());
        }
        // 订单来源：可开票金额复核（实付-已处理退款 >= 票面-已红冲）。
        if row.source_type == SOURCE_ORDER && row.order_id > 0 {
            let paid: Option<Decimal> = sqlx::query_scalar(
                "SELECT COALESCE(online_paid_amount,0) + COALESCE(offline_paid_amount,0) \
                        + COALESCE(cash_amount,0) - COALESCE(cash_change_amount,0) \
                        + COALESCE(balance,0) + COALESCE(credit_amount,0) \
                   FROM \"order\" WHERE order_id = $1",
            )
            .bind(row.order_id)
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            let refunded: Decimal = sqlx::query_scalar(
                "SELECT COALESCE(SUM(COALESCE(online_balance,0) + COALESCE(offline_balance,0) \
                        + COALESCE(refund_balance,0)),0) \
                   FROM refund_apply WHERE order_id = $1 AND refund_status = 2",
            )
            .bind(row.order_id)
            .fetch_one(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            if let Some(paid) = paid {
                if row.amount - done > (paid - refunded).max(Decimal::ZERO) + Decimal::new(1, 2) {
                    issues.push("有效票面超过订单可开票金额".into());
                }
            }
        }
        let (status, note) = if issues.is_empty() {
            (1, "复核通过".to_string())
        } else {
            (2, issues.join("；"))
        };
        sqlx::query(
            "UPDATE order_invoice SET recheck_status = $1, recheck_time = $2, recheck_note = $3 WHERE id = $4",
        )
        .bind(status)
        .bind(Self::now())
        .bind(&note)
        .bind(apply_id)
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        self.log(apply_id, "recheck", operator_id, &note).await;
        Ok(RecheckResult {
            apply_id,
            recheck_status: status,
            note,
        })
    }

    // ————————————————— 充值开票 —————————————————

    /// 充值开票申请（照 v6 InvoiceRechargeApply）：已支付充值单，
    /// 金额=充值实付（赠送不入票），同充值单占用唯一。
    pub async fn create_recharge_invoice(
        &self,
        user_id: i32,
        param: &RechargeInvoiceParam,
    ) -> Result<i32> {
        let company_name = param.company_name.as_deref().unwrap_or_default().trim();
        if company_name.is_empty() {
            return Err(Error::Validation("单位/个人名称不能为空".into()));
        }
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let recharge: Option<(i32, Decimal, i32)> = sqlx::query_as(
            "SELECT user_id, amount, status FROM user_recharge_order \
              WHERE order_id = $1 FOR UPDATE",
        )
        .bind(param.recharge_order_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((owner, amount, status)) = recharge else {
            return Err(Error::biz_msg("充值订单不存在"));
        };
        if owner != user_id {
            return Err(Error::biz_msg("充值订单不存在"));
        }
        if status != 1 {
            return Err(Error::biz_msg("未支付充值订单不能申请开票"));
        }
        if amount <= Decimal::ZERO {
            return Err(Error::biz_msg("充值金额为零，不能申请开票"));
        }
        let occupied: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM order_invoice \
              WHERE recharge_order_id = $1 AND COALESCE(source_type,1) AS source_type = 2 \
                AND apply_status NOT IN (2,7,8) AND COALESCE(void_time,0) AS void_time = 0",
        )
        .bind(param.recharge_order_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if occupied > 0 {
            return Err(Error::biz_msg("该充值订单已申请发票"));
        }
        let auto = self.jcsk_config().await?.is_some();
        let now = i32::try_from(Self::now()).unwrap_or(i32::MAX);
        let apply_id: i32 = sqlx::query_scalar(
            "INSERT INTO order_invoice \
             (user_id, order_id, invoice_type, status, apply_reply, title_type, company_code, \
              company_name, company_address, company_phone, company_bank, company_account, \
              invoice_content, invoice_no, amount, mobile, email, add_time, is_merged, \
              invoice_mode, channel_code, handler_type, handler_shop_id, apply_status, \
              channel_bill_no, source_type, recharge_order_id) \
             VALUES ($1,0,$2,0,'',$3,$4,$5,$6,$7,$8,$9,$10,'',$11,$12,$13,$14,0,$15,$16,0,0,$17,'',2,$18) \
             RETURNING id",
        )
        .bind(user_id)
        .bind(param.invoice_type.unwrap_or(1))
        .bind(param.title_type.unwrap_or(1))
        .bind(param.company_code.as_deref().unwrap_or_default())
        .bind(company_name)
        .bind(param.company_address.as_deref().unwrap_or_default())
        .bind(param.company_phone.as_deref().unwrap_or_default())
        .bind(param.company_bank.as_deref().unwrap_or_default())
        .bind(param.company_account.as_deref().unwrap_or_default())
        .bind(param.invoice_content.as_deref().unwrap_or("充值款"))
        .bind(amount)
        .bind(param.mobile.as_deref().unwrap_or_default())
        .bind(param.email.as_deref().unwrap_or_default())
        .bind(now)
        .bind(if auto { 2 } else { 1 })
        .bind(if auto { "jcsk" } else { "" })
        .bind(if auto { APPLY_WAIT_ISSUE } else { APPLY_PENDING })
        .bind(param.recharge_order_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        sqlx::query("UPDATE order_invoice SET channel_bill_no = $1 WHERE id = $2")
            .bind(format!("INV{apply_id}"))
            .bind(apply_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        self.log(apply_id, "rechargeApply", user_id, &format!("rechargeOrderId={}", param.recharge_order_id))
            .await;
        Ok(apply_id)
    }

    // ————————————————— 开票主体注册表 —————————————————

    pub async fn subject_list(&self, scoped_shop_id: Option<i32>) -> Result<Vec<SellerSubjectVO>> {
        let rows: Vec<SubjectRow> = sqlx::query_as(&format!(
            "SELECT {SUBJECT_COLS} FROM invoice_seller_subject \
              WHERE ($1::bigint IS NULL OR shop_id = $1 OR shop_id = 0) \
              ORDER BY shop_id, is_default DESC, id"
        ))
        .bind(scoped_shop_id.map(i64::from))
        .fetch_all(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        Ok(rows.into_iter().map(subject_vo_of).collect())
    }

    pub async fn subject_save(
        &self,
        scoped_shop_id: Option<i32>,
        param: &SellerSubjectParam,
    ) -> Result<i64> {
        let name = param.name.as_deref().unwrap_or_default().trim();
        let tax_no = param.tax_no.as_deref().unwrap_or_default().trim();
        if name.is_empty() || tax_no.is_empty() {
            return Err(Error::Validation("开票主体名称与税号不能为空".into()));
        }
        let shop_id = match scoped_shop_id {
            Some(s) => i64::from(s),
            None => param.shop_id.unwrap_or(0),
        };
        let now = Self::now();
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        if param.is_default == Some(1) {
            sqlx::query(
                "UPDATE invoice_seller_subject SET is_default = 0, update_time = $1 \
                  WHERE shop_id = $2 AND is_default = 1",
            )
            .bind(now)
            .bind(shop_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        }
        let id = if let Some(id) = param.id.filter(|v| *v > 0) {
            let affected = sqlx::query(
                "UPDATE invoice_seller_subject SET name=$1, tax_no=$2, address=$3, phone=$4, \
                        bank=$5, account=$6, tax_code=$7, tax_name=$8, tax_rate=$9, \
                        is_default=COALESCE($10,is_default), status=COALESCE($11,status), update_time=$12 \
                  WHERE id=$13 AND shop_id=$14",
            )
            .bind(name)
            .bind(tax_no)
            .bind(param.address.as_deref().unwrap_or_default())
            .bind(param.phone.as_deref().unwrap_or_default())
            .bind(param.bank.as_deref().unwrap_or_default())
            .bind(param.account.as_deref().unwrap_or_default())
            .bind(param.tax_code.as_deref().unwrap_or_default())
            .bind(param.tax_name.as_deref().unwrap_or_default())
            .bind(param.tax_rate.unwrap_or_else(|| Decimal::new(13, 2)))
            .bind(param.is_default)
            .bind(param.status)
            .bind(now)
            .bind(id)
            .bind(shop_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?
            .rows_affected();
            if affected == 0 {
                return Err(Error::biz_msg("开票主体不存在"));
            }
            id
        } else {
            sqlx::query_scalar(
                "INSERT INTO invoice_seller_subject \
                 (shop_id, name, tax_no, address, phone, bank, account, tax_code, tax_name, \
                  tax_rate, is_default, status, add_time, update_time) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) RETURNING id",
            )
            .bind(shop_id)
            .bind(name)
            .bind(tax_no)
            .bind(param.address.as_deref().unwrap_or_default())
            .bind(param.phone.as_deref().unwrap_or_default())
            .bind(param.bank.as_deref().unwrap_or_default())
            .bind(param.account.as_deref().unwrap_or_default())
            .bind(param.tax_code.as_deref().unwrap_or_default())
            .bind(param.tax_name.as_deref().unwrap_or_default())
            .bind(param.tax_rate.unwrap_or_else(|| Decimal::new(13, 2)))
            .bind(param.is_default.unwrap_or(0))
            .bind(param.status.unwrap_or(1))
            .bind(now)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?
        };
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        Ok(id)
    }

    pub async fn subject_delete(&self, scoped_shop_id: Option<i32>, id: i64) -> Result<()> {
        // 停用代替物理删除（已绑定申请的快照不受影响）。
        let affected = sqlx::query(
            "UPDATE invoice_seller_subject SET status = 0, is_default = 0, update_time = $1 \
              WHERE id = $2 AND ($3::bigint IS NULL OR shop_id = $3)",
        )
        .bind(Self::now())
        .bind(id)
        .bind(scoped_shop_id.map(i64::from))
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if affected == 0 {
            return Err(Error::biz_msg("开票主体不存在"));
        }
        Ok(())
    }

    /// 销售主体解析：申请绑定 > 店铺默认 > 平台默认 > 配置座位。
    async fn seller_for(&self, row: &ApplyRow) -> Result<(String, String)> {
        if row.seller_subject_id > 0 {
            let found: Option<(String, String)> = sqlx::query_as(
                "SELECT name, tax_no FROM invoice_seller_subject WHERE id = $1 AND status = 1",
            )
            .bind(row.seller_subject_id)
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            if let Some(v) = found {
                return Ok(v);
            }
        }
        let found: Option<(String, String)> = sqlx::query_as(
            "SELECT name, tax_no FROM invoice_seller_subject \
              WHERE status = 1 AND is_default = 1 AND shop_id IN ($1, 0) \
              ORDER BY shop_id DESC LIMIT 1",
        )
        .bind(row.handler_shop_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if let Some(v) = found {
            return Ok(v);
        }
        let map = self
            .config_map(&["invoiceSellerName", "invoiceSellerTaxNo"])
            .await?;
        Ok((
            map.get("invoiceSellerName").cloned().unwrap_or_default(),
            map.get("invoiceSellerTaxNo").cloned().unwrap_or_default(),
        ))
    }

    async fn jcsk_config(&self) -> Result<Option<JcskConfig>> {
        let map = self
            .config_map(&[
                "invoiceAutoEnabled",
                "invoiceJcskBaseUrl",
                "invoiceJcskUsername",
                "invoiceJcskPassword",
                "invoiceJcskAppKey",
                "invoiceJcskAppSecret",
                "invoiceJcskApiVersion",
                "invoiceJcskDigitalAccountId",
            ])
            .await?;
        if map.get("invoiceAutoEnabled").map(String::as_str) != Some("1") {
            return Ok(None);
        }
        let get = |k: &str| map.get(k).cloned().unwrap_or_default();
        let cfg = JcskConfig {
            base_url: get("invoiceJcskBaseUrl"),
            username: get("invoiceJcskUsername"),
            password: get("invoiceJcskPassword"),
            app_key: get("invoiceJcskAppKey"),
            app_secret: get("invoiceJcskAppSecret"),
            api_version: {
                let v = get("invoiceJcskApiVersion");
                if v.trim().is_empty() { "1.0".into() } else { v }
            },
            digital_account_id: get("invoiceJcskDigitalAccountId"),
        };
        Ok(cfg.is_complete().then_some(cfg))
    }
}

type RedRow = (
    i64,     // id
    i32,     // apply_id
    i32,     // refund_id
    i64,     // correction_id
    i32,     // kind
    i32,     // status
    Decimal, // amount
    String,  // reason_code
    String,  // reason
    String,  // origin_invoice_no
    String,  // red_invoice_no
    String,  // channel_code
    String,  // channel_confirm_id
    i32,     // retry_count
    String,  // last_error
    i64,     // add_time
);

const RED_COLS: &str = "id, apply_id, refund_id, correction_id, kind, status, amount, \
    reason_code, reason, origin_invoice_no, red_invoice_no, channel_code, \
    channel_confirm_id, retry_count, last_error, add_time";

fn red_vo_of(r: RedRow) -> RedApplyVO {
    RedApplyVO {
        id: r.0,
        apply_id: r.1,
        refund_id: r.2,
        correction_id: r.3,
        kind: r.4,
        amount: r.6,
        status: r.5,
        reason: r.8,
        origin_invoice_no: r.9,
        red_invoice_no: r.10,
        channel_code: r.11,
        retry_count: r.13,
        last_error: r.14,
        add_time: r.15,
    }
}

type SubjectRow = (
    i64, i64, String, String, String, String, String, String, String, String, Decimal, i32, i32,
);

const SUBJECT_COLS: &str = "id, shop_id, name, tax_no, address, phone, bank, account, \
    tax_code, tax_name, tax_rate, is_default, status";

fn subject_vo_of(r: SubjectRow) -> SellerSubjectVO {
    SellerSubjectVO {
        id: r.0,
        shop_id: r.1,
        name: r.2,
        tax_no: r.3,
        address: r.4,
        phone: r.5,
        bank: r.6,
        account: r.7,
        tax_code: r.8,
        tax_name: r.9,
        tax_rate: r.10,
        is_default: r.11,
        status: r.12,
    }
}

fn apply_status_text(s: i32) -> &'static str {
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

fn red_status_text(s: i32) -> &'static str {
    match s {
        RED_NONE => "无",
        RED_PENDING => "待红冲",
        RED_ISSUING => "红冲中",
        RED_PARTIAL => "部分红冲",
        RED_FULL => "全部红冲",
        RED_FAILED => "红冲失败",
        _ => "未知",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::str::FromStr as _;

    fn d(s: &str) -> Decimal {
        Decimal::from_str(s).unwrap()
    }

    #[test]
    fn red_amount_caps_at_remaining() {
        // 票面 100，已红 30，在途 20，本笔退款 80 → 只红 50
        assert_eq!(
            InvoiceChainService::red_amount_for(d("100"), d("30"), d("20"), d("80")),
            d("50")
        );
        // 部分退款小于剩余 → 按退款额
        assert_eq!(
            InvoiceChainService::red_amount_for(d("100"), d("0"), d("0"), d("25.50")),
            d("25.50")
        );
        // 已全红 → 0
        assert_eq!(
            InvoiceChainService::red_amount_for(d("100"), d("100"), d("0"), d("10")),
            Decimal::ZERO
        );
        // 在途占满 → 0（防并发超红）
        assert_eq!(
            InvoiceChainService::red_amount_for(d("100"), d("60"), d("40"), d("10")),
            Decimal::ZERO
        );
    }

    #[test]
    fn red_status_transitions() {
        assert_eq!(InvoiceChainService::red_status_after(d("100"), d("0")), RED_NONE);
        assert_eq!(InvoiceChainService::red_status_after(d("100"), d("40")), RED_PARTIAL);
        assert_eq!(InvoiceChainService::red_status_after(d("100"), d("100")), RED_FULL);
        assert_eq!(InvoiceChainService::red_status_after(d("100"), d("100.01")), RED_FULL);
    }

    #[test]
    fn export_status_texts() {
        assert_eq!(apply_status_text(5), "已开票");
        assert_eq!(red_status_text(RED_FULL), "全部红冲");
        assert_eq!(red_status_text(99), "未知");
    }
}
