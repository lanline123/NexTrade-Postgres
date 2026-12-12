//! 供应商对账结算单 DTO / VO / 纯函数（payment::vendor_settlement）。
//!
//! 来源与口径（C-LOW-3 / 审计 A7）：
//! - **原版有**：v6 `VendorSettlementOrder` 逐单收益明细
//!   （order_id/shop_id/vendor_id/amount/add_time，order_id 唯一）——
//!   本线保留该表作结算单明细，订单结算时落未归集行。
//! - **我方新增**：周期结算单 `vendor_settlement_statement` 的
//!   生成/审核链（v6 vendor 域实现剥离，无生成/审核面）：
//!   平台按周期生成 → 待审核 → 审核通过入供应商余额
//!   （vendor_money + vendor_account_log，event_key 幂等）→
//!   提现走既有 vendor_withdraw 链；驳回释放明细可重新生成。
//! - 金额构成照 v6 供应商应得口径：逐单
//!   `SUM(vendor_product_supply_price × quantity)`（供应价×数量，
//!   与 trade::settlement `vendor_order_amount` 同源）减已完成售后
//!   供应商退款（售后行数量×供应价，`vendor_refund_amount` 同源），
//!   明细 amount 为净应得，结算单 total_amount 为明细净额合计。

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

/// 结算单状态：1 待审核 / 2 审核通过（已入供应商余额）/ 3 已驳回。
pub const STATEMENT_PENDING: i32 = 1;
pub const STATEMENT_APPROVED: i32 = 2;
pub const STATEMENT_REJECTED: i32 = 3;

#[must_use]
pub fn statement_status_text(status: i32) -> &'static str {
    match status {
        STATEMENT_PENDING => "待审核",
        STATEMENT_APPROVED => "审核通过",
        STATEMENT_REJECTED => "已驳回",
        _ => "未知",
    }
}

/// 状态机守卫：仅待审核可审核（通过/驳回），终态不可再流转。
/// 返回 Err 文案供服务层直接抛业务错误（资金守卫不放松：
/// 已入账结算单禁止二次审核/驳回冲正，冲正须另走财务订正）。
pub fn assert_auditable(status: i32) -> Result<(), String> {
    match status {
        STATEMENT_PENDING => Ok(()),
        STATEMENT_APPROVED => Err("结算单已审核通过并入账，不可重复审核".into()),
        STATEMENT_REJECTED => Err("结算单已驳回，不可再审核；请重新生成".into()),
        _ => Err("结算单状态异常，不可审核".into()),
    }
}

/// 逐单净应得 = 供应价收益总额 − 供应商退款额（照 v6 口径）。
/// 退款超过收益时净额可为负（抵减同周期其他订单），不钳制为 0，
/// 否则平台多付；结算单总额 ≤ 0 时生成侧拒绝建单。
#[must_use]
pub fn net_amount(gross: Decimal, refund: Decimal) -> Decimal {
    (gross - refund).round_dp(2)
}

/// 周期校验：起止均为秒级时间戳、start < end、跨度 ≤ 366 天。
pub fn validate_period(start: i64, end: i64) -> Result<(), String> {
    if start <= 0 || end <= 0 {
        return Err("结算周期起止时间必填".into());
    }
    if start >= end {
        return Err("结算周期开始时间必须早于结束时间".into());
    }
    if end - start > 366 * 86_400 {
        return Err("结算周期跨度不得超过 366 天".into());
    }
    Ok(())
}

/// 生成入参（平台）：供应商 + 周期（秒级时间戳，[start, end)）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VendorSettlementGenerateDTO {
    pub vendor_id: Option<i32>,
    pub period_start: Option<i64>,
    pub period_end: Option<i64>,
}

/// 审核入参（平台）：approve=true 通过入账，false 驳回释放明细。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VendorSettlementAuditDTO {
    pub statement_id: Option<i32>,
    pub approve: Option<bool>,
    pub remark: Option<String>,
}

/// 列表查询（平台全量 / 供应商仅本人，作用域由路由层注入覆盖）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VendorSettlementListQuery {
    pub page: Option<i64>,
    pub size: Option<i64>,
    pub vendor_id: Option<i32>,
    pub status: Option<i32>,
    pub keyword: Option<String>,
}

impl VendorSettlementListQuery {
    #[must_use]
    pub fn page_params(&self) -> (i64, i64) {
        let page = self.page.unwrap_or(1).max(1);
        let size = self.size.unwrap_or(15).clamp(1, 100);
        (page, size)
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VendorSettlementVO {
    pub statement_id: i32,
    pub statement_sn: String,
    pub vendor_id: i32,
    pub vendor_name: String,
    pub period_start: i64,
    pub period_end: i64,
    pub order_count: i32,
    pub gross_amount: Decimal,
    pub refund_amount: Decimal,
    pub total_amount: Decimal,
    pub status: i32,
    pub status_text: String,
    pub audit_remark: String,
    pub audit_time: i64,
    pub add_time: i64,
}

/// 明细行（逐单收益，v6 VendorSettlementOrder 扩展 gross/refund 构成）。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VendorSettlementItemVO {
    pub vendor_settlement_order_id: i32,
    pub order_id: i32,
    pub order_sn: String,
    pub shop_id: i32,
    pub gross_amount: Decimal,
    pub refund_amount: Decimal,
    pub amount: Decimal,
    pub add_time: i64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn state_machine_only_pending_auditable() {
        assert!(assert_auditable(STATEMENT_PENDING).is_ok());
        assert!(assert_auditable(STATEMENT_APPROVED).is_err());
        assert!(assert_auditable(STATEMENT_REJECTED).is_err());
        assert!(assert_auditable(0).is_err());
        assert_eq!(statement_status_text(STATEMENT_PENDING), "待审核");
        assert_eq!(statement_status_text(99), "未知");
    }

    #[test]
    fn net_amount_deducts_vendor_refund_without_clamp() {
        assert_eq!(
            net_amount(Decimal::new(10000, 2), Decimal::new(2550, 2)),
            Decimal::new(7450, 2)
        );
        // 退款超收益：净额为负抵减同周期，不钳 0（防多付）
        assert_eq!(
            net_amount(Decimal::new(1000, 2), Decimal::new(1500, 2)),
            Decimal::new(-500, 2)
        );
    }

    #[test]
    fn period_validation_bounds() {
        assert!(validate_period(1_700_000_000, 1_702_592_000).is_ok());
        assert!(validate_period(0, 1_702_592_000).is_err());
        assert!(validate_period(1_702_592_000, 1_700_000_000).is_err());
        assert!(validate_period(1_700_000_000, 1_700_000_000).is_err());
        assert!(validate_period(1_700_000_000, 1_700_000_000 + 367 * 86_400).is_err());
    }

    #[test]
    fn list_query_page_clamp() {
        let q: VendorSettlementListQuery =
            serde_json::from_value(serde_json::json!({"page": 0, "size": 500})).unwrap();
        assert_eq!(q.page_params(), (1, 100));
    }
}
