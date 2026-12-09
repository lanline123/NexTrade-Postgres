-- 退款单号 refund_sn 落库 + 唯一约束（PR7-5，我方新增）—— 2026-12-10。
--
-- ⚠️ 本文件由 PR7 施工线备好，**未执行**（生产执行留待部署环节）。
-- 部署含 PR7 退款并发修复代码的二进制前应先跑本迁移：
--   - 代码侧 refund_sn 改为由 refund_id 确定性生成（RF{refund_id}），
--     不依赖本迁移即可工作；refund_apply.refund_sn 的落库为尽力而为
--     （列不存在时只告警不阻断创建），但唯一约束是 DB 层兜底，
--     未执行本迁移则该兜底缺失，须在部署报告中明示。
--
-- 内容：
-- 1. refund_apply 加 refund_sn 列（申请创建时生成并落库，同申请
--    重试/重放恒用同一单号）+ 非空唯一索引。
-- 2. paylog_refund.refund_sn 非空唯一索引（渠道退款意图的幂等键：
--    同单号只许一行，record_refund 凭单号幂等取回）。
--
-- 执行前置检查（存量重复单号会使建唯一索引失败，须先人工处理）：
--   SELECT refund_sn, COUNT(*) FROM paylog_refund
--    WHERE refund_sn IS NOT NULL AND refund_sn <> ''
--    GROUP BY refund_sn HAVING COUNT(*) > 1;
--   SELECT refund_sn, COUNT(*) FROM refund_apply
--    WHERE refund_sn IS NOT NULL AND refund_sn <> ''
--    GROUP BY refund_sn HAVING COUNT(*) > 1;
-- 历史单号为旧格式 RF{秒级时间戳}{refund_id}，同申请跨秒重试可能
-- 已产生多行不同单号——那类存量不冲突（单号互不相同），唯一约束
-- 只拦「同号多行」；同申请多单号的存量收敛属 PR7-4 对账范畴。
--
-- 类型口径（本仓现行）：单号 VARCHAR(64)；索引 IF NOT EXISTS 幂等。

BEGIN;

ALTER TABLE refund_apply ADD COLUMN IF NOT EXISTS refund_sn VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS uq_refund_apply_refund_sn
    ON refund_apply (refund_sn)
    WHERE refund_sn IS NOT NULL AND refund_sn <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_paylog_refund_refund_sn
    ON paylog_refund (refund_sn)
    WHERE refund_sn IS NOT NULL AND refund_sn <> '';

COMMENT ON COLUMN refund_apply.refund_sn IS '退款单号（PR7-5）：申请创建时由 refund_id 确定性生成 RF{refund_id}，执行/重试恒用同一单号作渠道幂等键';

COMMIT;
