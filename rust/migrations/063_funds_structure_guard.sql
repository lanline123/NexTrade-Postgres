-- 资金结构防线（DB2，我方修复·结构防线）：paylog / refund_sn / 资金日志 event_key。
-- 编号 063（合并定版）；部署顺序：先跑本迁移，再发含接线代码的后端。
-- 幂等：全部 IF NOT EXISTS，可重跑；不删/不改任何存量资金记录。
--
-- 背景与口径：
-- 1. paylog.pay_sn 不能全量唯一：拆单子记录复用同一 pay_sn（v6 1009 迁移
--    注释明言，NexTrade order_split 复制父单 paylog 同口径）。故只加普通
--    索引 idx_pay_sn（回调按 pay_sn 定位）+ 部分唯一
--    (pay_sn, order_id, order_type) WHERE pay_sn <> ''：同单同支付号只许
--    一行，拆单子单 order_id 不同不受影响；代码侧 insert 冲突时取回既有行。
-- 2. refund_sn：收编 deploy/pg/2026-12-10_refund_sn_unique.sql（此前未
--    执行）为正式迁移，内容等价：refund_apply 加列 + 两处非空部分唯一。
--    执行后该 deploy/pg 文件可退役（合并时注明，避免双轨重复执行——重复
--    执行本身幂等无害）。
-- 3. 资金日志 event_key：user_balance_log / user_points_log /
--    user_cash_log / vendor_account_log 加列 + 非空部分唯一（照
--    shop_account_log.event_key / pay_outbox_event 样板）。存量行 NULL
--    不参与唯一；新写入的确定性业务事件（充值入账/退款到账/提现冻结与
--    审核/结算佣金/订单赠分/拍卖保证金等）带键，重复入账在结构层被拒；
--    人工调整等可合法重复的事件留 NULL（口径见 REPORT）。
--
-- 执行前预检（存量重复会使唯一索引创建失败，须先人工核对，资金记录
-- 不自动删；以下查询应全部返回 0 行再执行本迁移）：
--   SELECT pay_sn, order_id, order_type, COUNT(*) FROM paylog
--    WHERE pay_sn <> '' GROUP BY 1,2,3 HAVING COUNT(*) > 1;
--   SELECT refund_sn, COUNT(*) FROM paylog_refund
--    WHERE refund_sn IS NOT NULL AND refund_sn <> ''
--    GROUP BY 1 HAVING COUNT(*) > 1;
--   -- refund_apply.refund_sn 列可能尚不存在，先查列存在再跑：
--   SELECT refund_sn, COUNT(*) FROM refund_apply
--    WHERE refund_sn IS NOT NULL AND refund_sn <> ''
--    GROUP BY 1 HAVING COUNT(*) > 1;
-- 重复处置口径：逐组核对是否为同一业务事件的重复落行（查 order_id/
-- 金额/状态/时间）；确属重复入账的走财务订正流程并留痕，不得直接删行
-- 凑唯一；核对不清的组清单上报人工裁定后再执行。
--
-- 回滚：DROP INDEX IF EXISTS 对应索引名；event_key/refund_sn 列保留
-- （删列会丢已写入的幂等键，不回滚列）。

BEGIN;

-- 1) paylog：定位索引 + 同单同支付号部分唯一
CREATE INDEX IF NOT EXISTS idx_paylog_pay_sn ON paylog (pay_sn);
CREATE UNIQUE INDEX IF NOT EXISTS uq_paylog_pay_sn_order
    ON paylog (pay_sn, order_id, order_type)
    WHERE pay_sn <> '';

-- 2) refund_sn（收编 2026-12-10 deploy/pg 脚本）
ALTER TABLE refund_apply ADD COLUMN IF NOT EXISTS refund_sn VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uq_refund_apply_refund_sn
    ON refund_apply (refund_sn)
    WHERE refund_sn IS NOT NULL AND refund_sn <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_paylog_refund_refund_sn
    ON paylog_refund (refund_sn)
    WHERE refund_sn IS NOT NULL AND refund_sn <> '';
COMMENT ON COLUMN refund_apply.refund_sn IS '退款单号：申请创建时由 refund_id 确定性生成 RF{refund_id}，执行/重试恒用同一单号作渠道幂等键';

-- 3) 资金日志 event_key
ALTER TABLE user_balance_log ADD COLUMN IF NOT EXISTS event_key VARCHAR(191);
ALTER TABLE user_points_log ADD COLUMN IF NOT EXISTS event_key VARCHAR(191);
ALTER TABLE user_cash_log ADD COLUMN IF NOT EXISTS event_key VARCHAR(191);
ALTER TABLE vendor_account_log ADD COLUMN IF NOT EXISTS event_key VARCHAR(191);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_balance_log_event_key
    ON user_balance_log (event_key)
    WHERE event_key IS NOT NULL AND event_key <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_points_log_event_key
    ON user_points_log (event_key)
    WHERE event_key IS NOT NULL AND event_key <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_cash_log_event_key
    ON user_cash_log (event_key)
    WHERE event_key IS NOT NULL AND event_key <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_account_log_event_key
    ON vendor_account_log (event_key)
    WHERE event_key IS NOT NULL AND event_key <> '';

COMMENT ON COLUMN user_balance_log.event_key IS '资金事件幂等键（来源:业务单号:动作），非空唯一；人工调整等可重复事件为 NULL';
COMMENT ON COLUMN user_points_log.event_key IS '资金事件幂等键（来源:业务单号:动作），非空唯一；人工调整等可重复事件为 NULL';
COMMENT ON COLUMN user_cash_log.event_key IS '资金事件幂等键（来源:业务单号:动作），非空唯一';
COMMENT ON COLUMN vendor_account_log.event_key IS '资金事件幂等键（来源:业务单号:动作），非空唯一';

COMMIT;
