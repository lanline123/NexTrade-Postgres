-- R2 授信退款拆腿（占位编号，合并时统一编号；部署先 SQL 后后端）
-- refund_apply 新增账期腿构成列：本笔退款中恢复授信额度的金额，
-- 与 online_balance/offline_balance 现金腿并列。存量行默认 0，
-- 完成点钩子对存量行回落总额口径恢复（封顶未结算剩余）。
ALTER TABLE refund_apply
    ADD COLUMN IF NOT EXISTS credit_balance numeric(15,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN refund_apply.credit_balance IS '账期退款金额（恢复授信额度构成，R2 拆腿）';
