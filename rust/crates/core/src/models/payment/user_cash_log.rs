//! 用户现金日志 DTO / VO / 纯函数（payment::user_cash_log）。
//!
//! 来源与口径（C-LOW-3 / 审计 C20）：
//! - **原版有**：v6 `UserCashLog`（user_cash_log 表）：现金收款的
//!   实收现金 `cash_amount` 与找零 `cash_change_amount`，
//!   `order_type` 1=充值订单 / 2=订单；v6 写入点为 POS 现金充值
//!   （校验 cash = 充值额 + 找零，同单先删后插即一单一 行）。
//! - **原版有·我方改口径**：补 `user_id`/`add_time` 两列供独立
//!   查询面按会员/时间追溯（v6 表无此两列，只能 join 订单）；
//!   存量行两列为空，查询侧 join 充值单/订单回填。
//! - **与余额日志分工**：`user_balance_log` 记会员余额账户的
//!   增减与变更前后余额（资金归属）；`user_cash_log` 只记线下
//!   现金柜台的实收/找零（现金对账），不驱动余额、不入账，
//!   两者以 order_id/order_type 关联同一笔现金业务。

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

/// order_type：1 充值订单 / 2 订单（v6 UserCashLog 注释原值）。
pub const CASH_ORDER_TYPE_RECHARGE: i32 = 1;
pub const CASH_ORDER_TYPE_ORDER: i32 = 2;

#[must_use]
pub fn cash_order_type_text(order_type: i32) -> &'static str {
    match order_type {
        CASH_ORDER_TYPE_RECHARGE => "充值订单",
        CASH_ORDER_TYPE_ORDER => "订单",
        _ => "未知",
    }
}

/// 现金校验（照 v6 POS 充值口径推广）：实收 ≥ 0、找零 ≥ 0、
/// 找零 ≤ 实收，且实收 − 找零 = 应收额（net_amount）。
/// 返回净收额。金额统一保留 2 位小数比较，防浮点尾差误拒。
pub fn validate_cash(
    cash_amount: Decimal,
    cash_change_amount: Decimal,
    net_amount: Decimal,
) -> Result<Decimal, String> {
    let cash = cash_amount.round_dp(2);
    let change = cash_change_amount.round_dp(2);
    let net = net_amount.round_dp(2);
    if cash < Decimal::ZERO || change < Decimal::ZERO {
        return Err("现金金额与找零金额不得为负".into());
    }
    if change > cash {
        return Err("找零金额不得大于实收现金".into());
    }
    if cash - change != net {
        return Err("实收现金减找零须等于应收金额".into());
    }
    Ok(net)
}

/// 记录入参（平台/POS 内部调用与管理端补录共用）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UserCashLogRecordDTO {
    pub order_id: Option<i32>,
    pub order_type: Option<i32>,
    pub cash_amount: Option<Decimal>,
    pub cash_change_amount: Option<Decimal>,
}

/// 列表查询（平台专属）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UserCashLogListQuery {
    pub page: Option<i64>,
    pub size: Option<i64>,
    pub order_type: Option<i32>,
    pub user_id: Option<i32>,
    pub keyword: Option<String>,
    pub start_time: Option<i64>,
    pub end_time: Option<i64>,
}

impl UserCashLogListQuery {
    #[must_use]
    pub fn page_params(&self) -> (i64, i64) {
        let page = self.page.unwrap_or(1).max(1);
        let size = self.size.unwrap_or(15).clamp(1, 100);
        (page, size)
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserCashLogVO {
    pub cash_log_id: i32,
    pub order_id: i32,
    pub order_type: i32,
    pub order_type_text: String,
    pub order_sn: String,
    pub user_id: i32,
    pub username: String,
    pub cash_amount: Decimal,
    pub cash_change_amount: Decimal,
    /// 净收额 = 实收 − 找零（派生，不落库）。
    pub net_amount: Decimal,
    pub add_time: i64,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(v: i64) -> Decimal {
        Decimal::new(v, 2)
    }

    #[test]
    fn cash_validation_matches_v6_pos_rule() {
        // 实收 100、找零 20、应收 80
        assert_eq!(validate_cash(d(10000), d(2000), d(8000)).unwrap(), d(8000));
        // 无找零
        assert_eq!(validate_cash(d(8000), d(0), d(8000)).unwrap(), d(8000));
        // 不等式不成立 / 找零超实收 / 负数 均拒
        assert!(validate_cash(d(10000), d(1000), d(8000)).is_err());
        assert!(validate_cash(d(5000), d(6000), d(-1000)).is_err());
        assert!(validate_cash(d(-100), d(0), d(-100)).is_err());
        assert!(validate_cash(d(10000), d(-100), d(10100)).is_err());
    }

    #[test]
    fn order_type_text_v6_values() {
        assert_eq!(cash_order_type_text(1), "充值订单");
        assert_eq!(cash_order_type_text(2), "订单");
        assert_eq!(cash_order_type_text(9), "未知");
    }
}
