-- 线下支付后台登记收款：认款单来源 + 收款方式。
-- 迁移 054（能力批 C2 合并统一编号）。
-- 部署顺序：先执行本 SQL 再发后端（登记/买家提交的 INSERT 含新列；
-- 读路径实体带 sqlx(default)，迁移前旧 SELECT 不报错）。
-- 幂等：ADD COLUMN IF NOT EXISTS，可重复执行。
BEGIN;

ALTER TABLE offline_payment_claim
ADD COLUMN IF NOT EXISTS source smallint NOT NULL DEFAULT 0;
-- source：0 买家提交 / 1 后台登记（对齐 v6 OfflinePaymentClaimSource）

ALTER TABLE offline_payment_claim
ADD COLUMN IF NOT EXISTS pay_method varchar(32) NOT NULL DEFAULT '';
-- pay_method：bank_transfer/alipay/wechat/cash/other（后台登记填，买家提交为空）

-- 同一订单同时只允许一笔待审核认款：登记/提交并发防重的 DB 兜底
-- （服务层已有 latest 检查 + 审核条件更新，此索引防双写竞态建出两笔待审核）。
-- 注意：存量若已有同订单多笔待审核，本索引创建会失败——先人工处理
-- （保留最新一笔、其余驳回）再重跑本文件。
CREATE UNIQUE INDEX IF NOT EXISTS uq_offline_claim_pending_order
ON offline_payment_claim (order_id)
WHERE status = 0;

COMMIT;
