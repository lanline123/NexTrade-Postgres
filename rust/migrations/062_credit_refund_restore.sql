-- 待结算账期订单退款恢复授信额度台账（我方修复）。
-- 主键 refund_id 即幂等认领键：同一退款申请只恢复一次额度，
-- 五个退款完成点/重放重复调用恒不重复恢复。amount=0 行表示
-- 该退款完成时账期订单已结算/已取消（不恢复），防结算撤销后
-- 重放误恢复。部署时先执行本 SQL 再发后端；未执行时退款完成
-- 点钩子只告警、不阻断退款，额度恢复需补执行后人工重放。
BEGIN;

CREATE TABLE IF NOT EXISTS credit_refund_restore (
    refund_id       integer       PRIMARY KEY,
    credit_order_id integer       NOT NULL DEFAULT 0,
    order_id        integer       NOT NULL DEFAULT 0,
    user_id         integer       NOT NULL DEFAULT 0,
    amount          numeric(12,2) NOT NULL DEFAULT 0,
    create_time     bigint        NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_credit_refund_restore_order
    ON credit_refund_restore (order_id);

COMMIT;
