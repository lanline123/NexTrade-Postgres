//! 状态机终态守卫（DB4 结构整改）。
//!
//! 背景：状态列 CHECK 只能管值域，管不了流转——管理员 CRUD
//! （`update` / `updateField` 通用面）可把终态改回待处理再审，
//! 结构层无拦截（审计 db-structure-nexrade.md §2.3、第一波残差）。
//! 触发器 vs 代码守卫二选一结论：选代码守卫。理由：触发器对
//! 322 表逐表维护流转表与代码枚举双份真相、报错不可控、
//! 数据订正/补数须临时禁用触发器；代码守卫与枚举同仓同审、
//! 错误文案可控。代价：直连 DB 的手工 SQL 不受守卫，靠
//! CHECK 值域 + 操作纪律兜底（报告已明示）。
//!
//! 本模块只守「值域合法 + 终态不可逆」两条底线，不建完整
//! 流转图：正常业务流转由各域 CAS/状态门负责，通用 CRUD 面
//! 允许非终态间调整（与现行运营口径一致，不收紧）。

/// 一个状态机的值域与终态集。
#[derive(Debug, Clone, Copy)]
pub struct StatusMachine {
    /// 机器名（错误文案用，如「店铺提现」）。
    pub name: &'static str,
    /// 合法值集（与 DB CHECK 约束同源，改一处须同步迁移）。
    pub valid: &'static [i32],
    /// 终态集：进入后不可再变更（同值重写放行，幂等）。
    pub terminal: &'static [i32],
}

/// 订单 `order.order_status`（OrderStatus 枚举 0–5；终态 3 取消/4 无效/5 完成）。
pub const ORDER_STATUS: StatusMachine = StatusMachine {
    name: "订单",
    valid: &[0, 1, 2, 3, 4, 5],
    terminal: &[3, 4, 5],
};

/// 售后 `aftersales.status`（1–7 + 换货 8/9 + 供应商 21/22；0 为默认值哨兵）。
pub const AFTERSALES_STATUS: StatusMachine = StatusMachine {
    name: "售后",
    valid: &[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22],
    terminal: &[3, 6, 7],
};

/// 退款申请 `refund_apply.refund_status`（0 未处理/1 处理中/2 已处理/3 取消）。
pub const REFUND_APPLY_STATUS: StatusMachine = StatusMachine {
    name: "退款申请",
    valid: &[0, 1, 2, 3],
    terminal: &[2, 3],
};

/// 店铺/供应商提现 `shop_withdraw.status` / `vendor_withdraw.status`
/// （0 待审核/1 正在处理/2 审核不通过/3 完成/4 待打款）。
pub const SHOP_WITHDRAW_STATUS: StatusMachine = StatusMachine {
    name: "提现",
    valid: &[0, 1, 2, 3, 4],
    terminal: &[2, 3],
};

/// 会员提现 `user_withdraw_apply.status`（0 待处理/1 已完成/2 拒绝）。
pub const USER_WITHDRAW_STATUS: StatusMachine = StatusMachine {
    name: "会员提现",
    valid: &[0, 1, 2],
    terminal: &[1, 2],
};

/// 校验一次状态变更：目标值须合法；当前为终态时只许同值重写。
///
/// 返回 Err(文案) 由调用方包装为业务错误。
pub fn validate_transition(machine: &StatusMachine, from: i32, to: i32) -> Result<(), String> {
    if !machine.valid.contains(&to) {
        return Err(format!("{}状态值 {to} 不合法", machine.name));
    }
    if from != to && machine.terminal.contains(&from) {
        return Err(format!(
            "{}已处于终态（{from}），不可再变更为 {to}",
            machine.name
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn terminal_cannot_revert_to_pending() {
        // 第一波残差原案：提现完成（3）被 CRUD 改回待审核（0）。
        assert!(validate_transition(&SHOP_WITHDRAW_STATUS, 3, 0).is_err());
        assert!(validate_transition(&SHOP_WITHDRAW_STATUS, 2, 4).is_err());
        assert!(validate_transition(&USER_WITHDRAW_STATUS, 1, 0).is_err());
        assert!(validate_transition(&ORDER_STATUS, 5, 1).is_err());
        assert!(validate_transition(&AFTERSALES_STATUS, 6, 1).is_err());
        assert!(validate_transition(&REFUND_APPLY_STATUS, 2, 0).is_err());
    }

    #[test]
    fn same_value_rewrite_is_idempotent() {
        assert!(validate_transition(&SHOP_WITHDRAW_STATUS, 3, 3).is_ok());
        assert!(validate_transition(&ORDER_STATUS, 5, 5).is_ok());
    }

    #[test]
    fn non_terminal_transitions_pass() {
        assert!(validate_transition(&SHOP_WITHDRAW_STATUS, 0, 4).is_ok());
        assert!(validate_transition(&SHOP_WITHDRAW_STATUS, 4, 3).is_ok());
        assert!(validate_transition(&AFTERSALES_STATUS, 21, 22).is_ok());
        assert!(validate_transition(&AFTERSALES_STATUS, 8, 9).is_ok());
    }

    #[test]
    fn invalid_target_rejected() {
        assert!(validate_transition(&ORDER_STATUS, 0, 10).is_err());
        assert!(validate_transition(&SHOP_WITHDRAW_STATUS, 0, 9).is_err());
        assert!(validate_transition(&USER_WITHDRAW_STATUS, 0, -1).is_err());
    }
}
