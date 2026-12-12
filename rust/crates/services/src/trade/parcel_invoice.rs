//! 能力批 C2-B：单独退运费 + 线上开票（合并/金财自动）。
//!
//! - 单独退运费：部分退款运费范围（refund_scope=2），
//! 买家申请金额、商家人工审核（可调低不可调高、调低须写原因），
//! 额度 = min(运费剩余可退, 订单剩余可退)；同意后复用既有财务退款链。
//! 开关 `afterSalesPartialRefund` 默认关（照 v6）。
//! - 合并开票：多订单一申请头 + 逐单分摊表，
//! 同会员同店铺、已支付、逐单可开票金额（实付构成-已处理退款）>0，
//! 已退款/已占用订单守卫拦截。
//! - 金财自动开票：配置完整才启用（无配置自动关闭、
//! 转手动不报错）；状态机 1待处理→3待开票→4开票中→5已开票/6失败，
//! 失败退避重试（上限 5 次）+ 人工转手动兜底；bill_no 申请维度幂等。

use std::sync::Arc;

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::json;

use nextrade_common::utils::now_seconds;
use nextrade_core::entities::Aftersales;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

use super::invoice_channel_jcsk::{JcskClient, JcskConfig};

/// 部分退款范围：运费（单独退运费）。
pub const REFUND_SCOPE_SHIPPING: i32 = 2;
/// 开票方式：手动 / 自动。
pub const INVOICE_MODE_MANUAL: i32 = 1;
pub const INVOICE_MODE_AUTO: i32 = 2;
/// 申请状态机（照 v6 apply_status）。
pub const APPLY_PENDING: i32 = 1;
pub const APPLY_WAIT_ISSUE: i32 = 3;
pub const APPLY_ISSUING: i32 = 4;
pub const APPLY_ISSUED: i32 = 5;
pub const APPLY_FAILED: i32 = 6;
/// 自动开票重试上限。
pub const MAX_AUTO_RETRY: i32 = 5;

const CFG_PARTIAL_REFUND: &str = "afterSalesPartialRefund";
const CFG_AUTO_ENABLED: &str = "invoiceAutoEnabled";

/// 单独退运费可申请额度。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShippingRefundOptions {
pub available: bool,
pub shipping_refundable_amount: Decimal,
pub unavailable_reason: Option<String>,
}

/// 合并开票申请参数（抬头字段与单订单申请同构）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergedInvoiceParam {
pub order_ids: Vec<i32>,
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

/// 合并开票结果。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergedInvoiceResult {
pub apply_id: i32,
pub is_merged: bool,
pub amount: Decimal,
pub invoice_mode: i32,
pub apply_status: i32,
}

/// 自动开票执行结果。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoIssueResult {
pub apply_id: i32,
pub apply_status: i32,
pub invoice_no: String,
pub message: String,
}

pub struct ParcelInvoiceService {
repos: Arc<Repositories>,
}

#[derive(sqlx::FromRow)]
struct OrderRow {
order_id: i32,
user_id: i32,
shop_id: i32,
vendor_id: Option<i32>,
order_status: i32,
shipping_status: i32,
pay_status: i32,
order_source: String,
is_exchange_order: i32,
is_card_order: i32,
is_presale: i32,
shipping_fee: Decimal,
total_amount: Decimal,
}

const ORDER_COLS: &str = "order_id, user_id, shop_id, vendor_id, order_status, \
shipping_status, pay_status, order_source, COALESCE(is_exchange_order, 0) AS is_exchange_order, is_card_order, \
is_presale, shipping_fee, total_amount";

impl ParcelInvoiceService {
#[must_use]
pub fn new(repos: Arc<Repositories>) -> Self {
Self { repos}
}

async fn config_map(&self, codes: &[&str]) -> Result<std::collections::HashMap<String, String>> {
let rows = self.repos.system.config_basic.find_by_codes(codes).await?;
Ok(rows.into_iter().collect())
}

async fn partial_refund_enabled(&self) -> Result<bool> {
let map = self.config_map(&[CFG_PARTIAL_REFUND]).await?;
Ok(map.get(CFG_PARTIAL_REFUND).map(String::as_str) == Some("1"))
}

async fn find_order(&self, order_id: i32) -> Result<Option<OrderRow>> {
let row = sqlx::query_as::<_, OrderRow>(&format!(
"SELECT {ORDER_COLS} FROM \"order\" WHERE order_id = $1 AND is_del = 0"
))
.bind(order_id)
.fetch_optional(&self.repos.pool)
.await
.map_err(|e| Error::Database(e.to_string()))?;
Ok(row)
}

// ————————————————— 单独退运费 —————————————————

/// 运费可退上限（纯函数，照 v6 AftersalesRefundQuota.shippingCap）。
#[must_use]
pub fn shipping_cap(
shipping_fee: Decimal,
shipping_decided: Decimal,
order_remaining: Decimal,
) -> Decimal {
(shipping_fee - shipping_decided)
.min(order_remaining)
.max(Decimal::ZERO)
}

/// 已占用退款额：部分退款（scope>0）待审/通过/完成均占用；
/// 旧类型仅通过/完成占用（照 v6 quota 口径）。返回 (运费占用, 全部占用, 运费待审)。
async fn refund_quota(
&self,
order_id: i32,
exclude_aftersale_id: Option<i32>,
) -> Result<(Decimal, Decimal, bool)> {
let row: (Option<Decimal>, Option<Decimal>, i64) = sqlx::query_as(
"SELECT \
COALESCE(SUM(refund_amount) FILTER (WHERE refund_scope = 2), 0), \
COALESCE(SUM(refund_amount), 0), \
COUNT(*) FILTER (WHERE refund_scope = 2 AND status = 1) \
FROM aftersales WHERE order_id = $1 \
AND ($2::int IS NULL OR aftersale_id <> $2) \
AND ((refund_scope > 0 AND status IN (1, 2, 6)) \
OR (refund_scope = 0 AND status IN (2, 6)))",
)
.bind(order_id)
.bind(exclude_aftersale_id)
.fetch_one(&self.repos.pool)
.await
.map_err(|e| Error::Database(e.to_string()))?;
Ok((
row.0.unwrap_or(Decimal::ZERO),
row.1.unwrap_or(Decimal::ZERO),
row.2 > 0,
))
}

fn shipping_unavailable_reason(order: &OrderRow, enabled: bool) -> Option<&'static str> {
if!enabled {
return Some("暂不支持申请部分退款");
}
if order.pay_status!= 2 {
return Some("未支付订单不支持申请退运费");
}
if order.order_source == "pos" {
return Some("POS订单不支持申请退运费");
}
if order.is_exchange_order == 1 {
return Some("积分兑换订单不支持部分退款");
}
if order.is_card_order == 1 {
return Some("次卡订单不支持部分退款");
}
if order.is_presale == 1 {
return Some("预售订单不支持部分退款");
}
if order.order_status < 2 && order.shipping_status == 0 {
return Some("订单发货后才能申请退运费");
}
if order.shipping_fee <= Decimal::ZERO {
return Some("该订单没有运费，不能申请退运费");
}
None
}

/// 单独退运费额度查询（买家端入口显隐与上限）。
pub async fn shipping_refund_options(
&self,
user_id: i32,
order_id: i32,
) -> Result<ShippingRefundOptions> {
let Some(order) = self.find_order(order_id).await? else {
return Ok(ShippingRefundOptions {
available: false,
shipping_refundable_amount: Decimal::ZERO,
unavailable_reason: Some("订单不存在".into()),
});
};
if order.user_id!= user_id {
return Err(Error::biz_msg("订单不存在"));
}
let enabled = self.partial_refund_enabled().await?;
if let Some(reason) = Self::shipping_unavailable_reason(&order, enabled) {
return Ok(ShippingRefundOptions {
available: false,
shipping_refundable_amount: Decimal::ZERO,
unavailable_reason: Some(reason.into()),
});
}
let (shipping_decided, decided, pending) = self.refund_quota(order_id, None).await?;
if pending {
return Ok(ShippingRefundOptions {
available: false,
shipping_refundable_amount: Decimal::ZERO,
unavailable_reason: Some("运费已有正在处理的退款申请".into()),
});
}
let cap = Self::shipping_cap(
order.shipping_fee,
shipping_decided,
order.total_amount - decided,
);
Ok(ShippingRefundOptions {
available: cap > Decimal::ZERO,
shipping_refundable_amount: cap,
unavailable_reason: (cap <= Decimal::ZERO)
.then(|| "该订单已没有可以退的运费".to_string()),
})
}

/// 买家申请单独退运费：一律人工审核（照 v6），不触发库存/退券逻辑。
pub async fn apply_shipping_refund(
&self,
user_id: i32,
order_id: i32,
amount: Decimal,
reason: Option<&str>,
description: Option<&str>,
) -> Result<i32> {
if amount <= Decimal::ZERO || amount.scale() > 2 {
return Err(Error::Validation("退款金额不正确".into()));
}
let options = self.shipping_refund_options(user_id, order_id).await?;
if!options.available {
return Err(Error::biz_msg(
options
.unavailable_reason
.unwrap_or_else(|| "暂不支持申请退运费".into()),
));
}
if amount > options.shipping_refundable_amount {
return Err(Error::biz_msg(format!(
"退款金额不能超过运费最多可退的 {}",
options.shipping_refundable_amount
)));
}
let order = self
.find_order(order_id)
.await?
.ok_or_else(|| Error::biz_msg("订单不存在"))?;
let now = i32::try_from(now_seconds()).unwrap_or(i32::MAX);
// 订单行锁串行化同单申请，锁内复核待审占用，防并发双申请。
let mut tx = self
.repos
.pool
.begin()
.await
.map_err(|e| Error::Database(e.to_string()))?;
sqlx::query("SELECT order_id FROM \"order\" WHERE order_id = $1 FOR UPDATE")
.bind(order_id)
.fetch_one(&mut *tx)
.await
.map_err(|e| Error::Database(e.to_string()))?;
let pending: i64 = sqlx::query_scalar(
"SELECT COUNT(*) FROM aftersales \
WHERE order_id = $1 AND refund_scope = 2 AND status = 1",
)
.bind(order_id)
.fetch_one(&mut *tx)
.await
.map_err(|e| Error::Database(e.to_string()))?;
if pending > 0 {
return Err(Error::biz_msg("运费已有正在处理的退款申请"));
}
let aftersale_id: i32 = sqlx::query_scalar(
"INSERT INTO aftersales \
(aftersale_type, status, pics, description, reply, add_time, tracking_no, \
logistics_name, aftersale_reason, aftersales_sn, order_id, user_id, \
refund_amount, shop_id, audit_time, deal_time, final_time, \
return_goods_tip, vendor_id, close_type, refund_scope, apply_amount) \
VALUES (2, 1, '[]', $1, '', $2, '', '', $3, $4, $5, $6, $7, $8, 0, 0, 0, '', $9, 0, 2, $7) \
RETURNING aftersale_id",
)
.bind(description.unwrap_or_default())
.bind(now)
.bind(reason)
.bind(format!("AS{now}{order_id}"))
.bind(order_id)
.bind(user_id)
.bind(amount)
.bind(order.shop_id)
.bind(order.vendor_id.filter(|v| *v > 0))
.fetch_one(&mut *tx)
.await
.map_err(|e| Error::Database(e.to_string()))?;
sqlx::query(
"INSERT INTO aftersales_log \
(aftersale_id, log_info, add_time, admin_name, refund_money, refund_type, \
refund_desc, user_name, shop_id, vendor_id) \
VALUES ($1, $2, $3, '', 0, 0, '', '', $4, $5)",
)
.bind(aftersale_id)
.bind(format!("会员发起了退运费：{amount}"))
.bind(now)
.bind(order.shop_id)
.bind(order.vendor_id.filter(|v| *v > 0))
.execute(&mut *tx)
.await
.map_err(|e| Error::Database(e.to_string()))?;
tx.commit()
.await
.map_err(|e| Error::Database(e.to_string()))?;
Ok(aftersale_id)
}

/// 商家审核单独退运费：同意（可调低、调低须原因）/ 驳回（须原因）。
/// `scoped_shop_id` 为店铺账号作用域，平台账号传 None。
pub async fn audit_shipping_refund(
&self,
scoped_shop_id: Option<i32>,
aftersale_id: i32,
approve: bool,
agree_amount: Option<Decimal>,
reply: Option<&str>,
) -> Result<()> {
let row: Option<(i32, i32, i32, Decimal, Option<Decimal>, i32, Option<i32>, i32)> =
sqlx::query_as(
"SELECT status, refund_scope, order_id, refund_amount, apply_amount, \
shop_id, vendor_id, user_id \
FROM aftersales WHERE aftersale_id = $1",
)
.bind(aftersale_id)
.fetch_optional(&self.repos.pool)
.await
.map_err(|e| Error::Database(e.to_string()))?;
let Some((status, scope, order_id, refund_amount, apply_amount, shop_id, vendor_id, user_id)) =
row
else {
return Err(Error::biz_msg("售后信息不存在"));
};
if scope!= REFUND_SCOPE_SHIPPING {
return Err(Error::biz_msg("该售后不是退运费申请"));
}
if let Some(scoped) = scoped_shop_id {
if scoped!= shop_id {
return Err(Error::Forbidden("无权处理其他店铺的售后".into()));
}
}
if status!= 1 {
return Err(Error::biz_msg("该售后状态不能操作"));
}
let reply = reply.unwrap_or_default().trim();
let now = i32::try_from(now_seconds()).unwrap_or(i32::MAX);
if!approve {
if reply.is_empty() {
return Err(Error::Validation("拒绝请填原因".into()));
}
let affected = sqlx::query(
"UPDATE aftersales SET status = 3, reply = $1, close_type = 1, audit_time = $2 \
WHERE aftersale_id = $3 AND status = 1 AND refund_scope = 2",
)
.bind(reply)
.bind(now)
.bind(aftersale_id)
.execute(&self.repos.pool)
.await
.map_err(|e| Error::Database(e.to_string()))?
.rows_affected();
if affected == 0 {
return Err(Error::biz_msg("该售后状态不能操作"));
}
return Ok(());
}
let apply = apply_amount
.filter(|a| *a > Decimal::ZERO)
.unwrap_or(refund_amount);
let agree = agree_amount.unwrap_or(apply);
if agree <= Decimal::ZERO || agree.scale() > 2 {
return Err(Error::Validation("退款金额不正确".into()));
}
if agree > apply {
return Err(Error::biz_msg(format!(
"退款金额不能高于买家申请的 {apply}"
)));
}
if agree < apply && reply.is_empty() {
return Err(Error::Validation("调低退款金额时请填写调整原因".into()));
}
// 审核时点额度复核（排除本单占用），防其他退款先行耗尽额度。
let order = self
.find_order(order_id)
.await?
.ok_or_else(|| Error::biz_msg("订单不存在"))?;
let (shipping_decided, decided, _) =
self.refund_quota(order_id, Some(aftersale_id)).await?;
let cap = Self::shipping_cap(
order.shipping_fee,
shipping_decided,
order.total_amount - decided,
);
if agree > cap {
return Err(Error::biz_msg(format!(
"退款金额超过当前最多可退的 {cap}（该订单有其它退款），请调低后再同意"
)));
}
// CAS 认领：待审 → 完成，同意金额落 refund_amount，申请金额保留。
let affected = sqlx::query(
"UPDATE aftersales SET status = 6, refund_amount = $1, reply = $2, \
audit_time = $3, final_time = $3 \
WHERE aftersale_id = $4 AND status = 1 AND refund_scope = 2",
)
.bind(agree)
.bind(reply)
.bind(now)
.bind(aftersale_id)
.execute(&self.repos.pool)
.await
.map_err(|e| Error::Database(e.to_string()))?
.rows_affected();
if affected == 0 {
return Err(Error::biz_msg("该售后状态不能操作"));
}
// 复用既有财务退款链（余额/渠道原路、财务审核开关、结算收尾）。
let aftersales = Aftersales {
aftersale_id,
aftersale_type: 2,
status: 6,
order_id: Some(order_id),
user_id: Some(user_id),
refund_amount: agree,
shop_id,
vendor_id,
refund_scope: REFUND_SCOPE_SHIPPING,
apply_amount: Some(apply),
..Default::default()
};
let svc = super::aftersales::AftersalesService::new(self.repos.clone());
if let Err(e) = svc
.create_refund_apply_and_handle_finance(&aftersales, agree, "退运费申请通过")
.await
{
tracing::warn!("退运费创建财务退款申请失败 aftersale_id={aftersale_id}: {e}");
}
super::settlement::SettlementService::new(self.repos.clone())
.on_refund_completed(aftersale_id)
.await;
Ok(())
}

    // ————————————————— 线上开票（合并 + 金财自动） —————————————————

    /// 逐单可开票金额（纯函数，照 v6 InvoiceAmountService）：
    /// 实付构成（在线+线下+现金-找零+余额+账期）- 已处理退款，下限 0。
    #[must_use]
    pub fn invoiceable_amount(paid_base: Decimal, refunded_processed: Decimal) -> Decimal {
        (paid_base - refunded_processed).max(Decimal::ZERO)
    }

    /// 自动开票配置（配置座位；不完整返回 None → 手动兜底，不报错）。
    async fn jcsk_config(&self) -> Result<Option<JcskConfig>> {
        let map = self
            .config_map(&[
                CFG_AUTO_ENABLED,
                "invoiceJcskBaseUrl",
                "invoiceJcskUsername",
                "invoiceJcskPassword",
                "invoiceJcskAppKey",
                "invoiceJcskAppSecret",
                "invoiceJcskApiVersion",
                "invoiceJcskDigitalAccountId",
                "invoiceSellerName",
                "invoiceSellerTaxNo",
                "invoiceTaxCode",
            ])
            .await?;
        if map.get(CFG_AUTO_ENABLED).map(String::as_str) != Some("1") {
            return Ok(None);
        }
        let get = |k: &str| map.get(k).cloned().unwrap_or_default();
        // 销售主体/税收编码缺失同样关闭自动（渠道必备字段）。
        if get("invoiceSellerName").trim().is_empty()
            || get("invoiceSellerTaxNo").trim().is_empty()
            || get("invoiceTaxCode").trim().is_empty()
        {
            return Ok(None);
        }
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

    /// 合并开票申请：多订单一申请头，金额逐单核定后求和。
    pub async fn create_merged_invoice(
        &self,
        user_id: i32,
        param: &MergedInvoiceParam,
    ) -> Result<MergedInvoiceResult> {
        let company_name = param.company_name.as_deref().unwrap_or_default().trim();
        if company_name.is_empty() {
            return Err(Error::Validation("单位/个人名称不能为空".into()));
        }
        let mut order_ids: Vec<i32> = param
            .order_ids
            .iter()
            .copied()
            .filter(|id| *id > 0)
            .collect();
        order_ids.sort_unstable();
        order_ids.dedup();
        if order_ids.is_empty() {
            return Err(Error::Validation("请选择要开票的订单".into()));
        }
        if order_ids.len() > 50 {
            return Err(Error::Validation("合并开票一次最多 50 个订单".into()));
        }

        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let mut shop_id: Option<i32> = None;
        let mut allocations: Vec<(i32, Decimal)> = Vec::new();
        for order_id in &order_ids {
            // 订单行锁串行化同单开票申请，防并发重复占用。
            let row: Option<(i32, i32, i32, Decimal)> = sqlx::query_as(
                "SELECT user_id, shop_id, pay_status, \
                        COALESCE(online_paid_amount,0) + COALESCE(offline_paid_amount,0) \
                        + COALESCE(cash_amount,0) - COALESCE(cash_change_amount,0) \
                        + COALESCE(balance,0) + COALESCE(credit_amount,0) \
                 FROM \"order\" WHERE order_id = $1 AND is_del = 0 FOR UPDATE",
            )
            .bind(order_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            let Some((owner, order_shop, pay_status, paid_base)) = row else {
                return Err(Error::biz_msg("订单不存在"));
            };
            if owner != user_id {
                return Err(Error::biz_msg("订单不存在"));
            }
            match shop_id {
                None => shop_id = Some(order_shop),
                Some(s) if s != order_shop => {
                    return Err(Error::biz_msg("合并开票的订单须属于同一店铺"));
                }
                _ => {}
            }
            if pay_status != 2 {
                return Err(Error::biz_msg("未支付订单不能申请开票"));
            }
            let refunded: Decimal = sqlx::query_scalar(
                "SELECT COALESCE(SUM(COALESCE(online_balance,0) + COALESCE(offline_balance,0) \
                        + COALESCE(refund_balance,0)), 0) \
                 FROM refund_apply WHERE order_id = $1 AND refund_status = 2",
            )
            .bind(order_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            let amount = Self::invoiceable_amount(paid_base, refunded);
            if amount <= Decimal::ZERO {
                return Err(Error::biz_msg(
                    "订单已退款或无可开票金额，不能申请开票",
                ));
            }
            // 已占用守卫：单订单申请（待处理/已开）或合并分摊（未驳回/撤回/关闭）。
            let occupied: i64 = sqlx::query_scalar(
                "SELECT (SELECT COUNT(*) FROM order_invoice \
                          WHERE order_id = $1 AND status IN (0, 1)) \
                      + (SELECT COUNT(*) FROM invoice_apply_order iao \
                          JOIN order_invoice oi ON oi.id = iao.apply_id \
                          WHERE iao.order_id = $1 AND oi.apply_status NOT IN (2, 7, 8))",
            )
            .bind(order_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            if occupied > 0 {
                return Err(Error::biz_msg("该订单已申请发票"));
            }
            allocations.push((*order_id, amount));
        }
        let shop_id = shop_id.unwrap_or(0);
        let total: Decimal = allocations.iter().map(|(_, a)| *a).sum();
        let auto = self.jcsk_config().await?.is_some();
        let (mode, channel, apply_status) = if auto {
            (INVOICE_MODE_AUTO, "jcsk", APPLY_WAIT_ISSUE)
        } else {
            (INVOICE_MODE_MANUAL, "", APPLY_PENDING)
        };
        let now = i32::try_from(now_seconds()).unwrap_or(i32::MAX);
        let apply_id: i32 = sqlx::query_scalar(
            "INSERT INTO order_invoice \
             (user_id, order_id, invoice_type, status, apply_reply, title_type, \
              company_code, company_name, company_address, company_phone, company_bank, \
              company_account, invoice_content, invoice_no, amount, mobile, email, \
              add_time, is_merged, invoice_mode, channel_code, handler_type, \
              handler_shop_id, apply_status, channel_bill_no) \
             VALUES ($1,$2,$3,0,'',$4,$5,$6,$7,$8,$9,$10,$11,'',$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) \
             RETURNING id",
        )
        .bind(user_id)
        .bind(order_ids[0])
        .bind(param.invoice_type.unwrap_or(1))
        .bind(param.title_type.unwrap_or(1))
        .bind(param.company_code.as_deref().unwrap_or_default())
        .bind(company_name)
        .bind(param.company_address.as_deref().unwrap_or_default())
        .bind(param.company_phone.as_deref().unwrap_or_default())
        .bind(param.company_bank.as_deref().unwrap_or_default())
        .bind(param.company_account.as_deref().unwrap_or_default())
        .bind(param.invoice_content.as_deref().unwrap_or("商品明细"))
        .bind(total)
        .bind(param.mobile.as_deref().unwrap_or_default())
        .bind(param.email.as_deref().unwrap_or_default())
        .bind(now)
        .bind(i32::from(order_ids.len() > 1))
        .bind(mode)
        .bind(channel)
        .bind(if shop_id > 0 { 1 } else { 0 })
        .bind(i64::from(shop_id))
        .bind(apply_status)
        .bind(format!("INV{now}{}", order_ids[0]))
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        // bill_no 以申请 ID 定稿，保证渠道幂等键全局唯一且重试不变。
        sqlx::query("UPDATE order_invoice SET channel_bill_no = $1 WHERE id = $2")
            .bind(format!("INV{apply_id}"))
            .bind(apply_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        if order_ids.len() > 1 {
            for (order_id, amount) in &allocations {
                sqlx::query(
                    "INSERT INTO invoice_apply_order (apply_id, order_id, amount, add_time) \
                     VALUES ($1, $2, $3, $4)",
                )
                .bind(apply_id)
                .bind(order_id)
                .bind(amount)
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
            }
        }
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        Ok(MergedInvoiceResult {
            apply_id,
            is_merged: order_ids.len() > 1,
            amount: total,
            invoice_mode: mode,
            apply_status,
        })
    }

    /// 执行/重试自动开票（后台触发或调度调用）。
    /// CAS 认领防并发双开；失败退避并保留人工转手动入口。
    pub async fn auto_issue_invoice(
        &self,
        scoped_shop_id: Option<i32>,
        apply_id: i32,
        force: bool,
    ) -> Result<AutoIssueResult> {
        let Some(cfg) = self.jcsk_config().await? else {
            return Ok(AutoIssueResult {
                apply_id,
                apply_status: APPLY_PENDING,
                invoice_no: String::new(),
                message: "自动开票未配置，已转手动处理".into(),
            });
        };
        let now = i32::try_from(now_seconds()).unwrap_or(i32::MAX);
        // CAS 认领：待开票/失败（未超重试、到重试时点或强制）→ 开票中。
        let claimed: Option<(Decimal, i32, String, String, String, String, String, String, String, String, i32, i64)> =
            sqlx::query_as(
                "UPDATE order_invoice SET apply_status = 4 \
                 WHERE id = $1 AND invoice_mode = 2 \
                   AND ((apply_status = 3) \
                        OR (apply_status = 6 AND retry_count < $2 \
                            AND ($3 OR next_retry_time <= $4))) \
                 RETURNING amount, invoice_type, company_name, company_code, \
                           company_address, company_phone, company_bank, company_account, \
                           mobile, email, title_type, handler_shop_id",
            )
            .bind(apply_id)
            .bind(MAX_AUTO_RETRY)
            .bind(force)
            .bind(now)
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        let Some((
            amount,
            invoice_type,
            company_name,
            company_code,
            company_address,
            company_phone,
            company_bank,
            company_account,
            mobile,
            email,
            title_type,
            handler_shop_id,
        )) = claimed
        else {
            return Err(Error::biz_msg("该申请当前不能自动开票"));
        };
        if let Some(scoped) = scoped_shop_id {
            if handler_shop_id != i64::from(scoped) {
                // 作用域不符：回滚认领到待开票，不泄露他店申请。
                let _ = sqlx::query(
                    "UPDATE order_invoice SET apply_status = 3 WHERE id = $1 AND apply_status = 4",
                )
                .bind(apply_id)
                .execute(&self.repos.pool)
                .await;
                return Err(Error::Forbidden("无权处理其他店铺的发票".into()));
            }
        }
        let map = self
            .config_map(&[
                "invoiceSellerName",
                "invoiceSellerTaxNo",
                "invoiceTaxCode",
                "invoiceTaxName",
                "invoiceTaxRate",
                "invoiceMaker",
            ])
            .await?;
        let get = |k: &str| map.get(k).cloned().unwrap_or_default();
        let tax_rate: Decimal = get("invoiceTaxRate")
            .trim()
            .parse()
            .unwrap_or_else(|_| Decimal::new(13, 2));
        let tax_amount = (amount - amount / (Decimal::ONE + tax_rate)).round_dp(2);
        let body = json!({
            "bill_no": format!("INV{apply_id}"),
            "accountSelect": cfg.digital_account_id,
            // 数电票种：专票/普票编码以渠道字典为准，配置缺省走普票。
            "inv_type": if invoice_type == 2 { "02" } else { "01" },
            "tax_inclusive_mark": 0,
            "buy_name": company_name,
            "buy_tax_no": company_code,
            "buy_addr": company_address,
            "buy_tel": company_phone,
            "buy_bank": company_bank,
            "buy_account": company_account,
            "buy_natural_person": if title_type == 1 { "Y" } else { "N" },
            "show_buy_addr": !company_address.is_empty() || !company_phone.is_empty(),
            "show_buy_account": !company_bank.is_empty() || !company_account.is_empty(),
            "sell_name": get("invoiceSellerName"),
            "sell_tax_no": get("invoiceSellerTaxNo"),
            "show_sell_addr": false,
            "show_sell_account": false,
            "recipient_email": email,
            "collect_tel": mobile,
            "invoicer": get("invoiceMaker"),
            "remark": "",
            "items": [{
                "row_index": 1,
                "name": "商品明细",
                "goods_name_abbreviation": "",
                "tax_type_code": get("invoiceTaxCode"),
                "tax_name": get("invoiceTaxName"),
                "standard": "",
                "unit": "",
                "number": 1,
                "amount_with_tax": amount.to_string(),
                "amount_with_tax_1": amount.to_string(),
                "rate": tax_rate.to_string(),
                "taxAmount": tax_amount.to_string(),
                "preferential_policy": 0,
                "preferential_policy_type": "",
                "zero_rate_flag": "",
                "discount_line": 0,
            }],
            "total_amount": amount.to_string(),
            "total_amount_without_tax_no_red": tax_amount.to_string(),
            "total_amount_without_tax": (amount - tax_amount).to_string(),
        });
        match JcskClient::new(cfg).issue(&body).await {
            Ok(result) => {
                let urls: Vec<String> = [result.pdf_url, result.ofd_url, result.xml_url]
                    .into_iter()
                    .filter(|u| !u.is_empty())
                    .collect();
                let attachment = serde_json::to_string(&urls).unwrap_or_else(|_| "[]".into());
                sqlx::query(
                    "UPDATE order_invoice SET apply_status = 5, status = 1, \
                            invoice_no = $1, invoicing_time = $2, \
                            invoice_attachment = $3, last_error = '' \
                     WHERE id = $4 AND apply_status = 4",
                )
                .bind(&result.invoice_no)
                .bind(now)
                .bind(attachment)
                .bind(apply_id)
                .execute(&self.repos.pool)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
                Ok(AutoIssueResult {
                    apply_id,
                    apply_status: APPLY_ISSUED,
                    invoice_no: result.invoice_no,
                    message: "开票成功".into(),
                })
            }
            Err(reason) => {
                // 失败退避：5/15/30/60/120 分钟；超上限后只能人工转手动/强制重试。
                let retry: i32 = sqlx::query_scalar(
                    "SELECT retry_count FROM order_invoice WHERE id = $1",
                )
                .bind(apply_id)
                .fetch_one(&self.repos.pool)
                .await
                .unwrap_or(0);
                let backoff_min = [5, 15, 30, 60, 120]
                    .get(usize::try_from(retry).unwrap_or(4))
                    .copied()
                    .unwrap_or(120);
                sqlx::query(
                    "UPDATE order_invoice SET apply_status = 6, retry_count = retry_count + 1, \
                            last_error = $1, next_retry_time = $2 \
                     WHERE id = $3 AND apply_status = 4",
                )
                .bind(&reason)
                .bind(now + backoff_min * 60)
                .bind(apply_id)
                .execute(&self.repos.pool)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
                Ok(AutoIssueResult {
                    apply_id,
                    apply_status: APPLY_FAILED,
                    invoice_no: String::new(),
                    message: reason,
                })
            }
        }
    }

    /// 人工兜底：自动失败/待开票申请转手动（既有后台开票流程接管）。
    pub async fn invoice_to_manual(
        &self,
        scoped_shop_id: Option<i32>,
        apply_id: i32,
    ) -> Result<()> {
        let affected = sqlx::query(
            "UPDATE order_invoice SET invoice_mode = 1, channel_code = '', \
                    apply_status = 1, last_error = '' \
             WHERE id = $1 AND invoice_mode = 2 AND apply_status IN (3, 6) \
               AND ($2::bigint IS NULL OR handler_shop_id = $2)",
        )
        .bind(apply_id)
        .bind(scoped_shop_id.map(i64::from))
        .execute(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if affected == 0 {
            return Err(Error::biz_msg("该申请当前不能转手动开票"));
        }
        Ok(())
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
    fn shipping_cap_quota() {
        // 运费 10、已退 4、订单剩余 100 → 6
        assert_eq!(
            ParcelInvoiceService::shipping_cap(d("10"), d("4"), d("100")),
            d("6")
        );
        // 订单剩余先耗尽 → 以订单剩余封顶
        assert_eq!(
            ParcelInvoiceService::shipping_cap(d("10"), d("0"), d("3")),
            d("3")
        );
        // 已全退 → 0，不为负
        assert_eq!(
            ParcelInvoiceService::shipping_cap(d("10"), d("10"), d("100")),
            Decimal::ZERO
        );
        assert_eq!(
            ParcelInvoiceService::shipping_cap(d("10"), d("12"), d("100")),
            Decimal::ZERO
        );
    }

    #[test]
    fn invoiceable_deducts_processed_refunds() {
        assert_eq!(
            ParcelInvoiceService::invoiceable_amount(d("100"), d("30")),
            d("70")
        );
        // 全额退款 → 0（守卫拦截开票）
        assert_eq!(
            ParcelInvoiceService::invoiceable_amount(d("100"), d("100")),
            Decimal::ZERO
        );
        assert_eq!(
            ParcelInvoiceService::invoiceable_amount(d("100"), d("120")),
            Decimal::ZERO
        );
    }
}
