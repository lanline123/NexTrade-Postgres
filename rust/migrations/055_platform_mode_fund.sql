-- 055 平台经营/资金模式（原版有·v6.0.1，能力批 C3-A）
-- 订单资金模式不可变快照：1=门店入账（默认，存量订单行为不变）
-- 2=总部统收（支付成功时按当时模式写入，之后切换不回溯）。
-- 部署顺序：先跑本迁移，再上后端（快照写入/结算读取均容忍列缺失，
-- 但列缺失期间总部统收订单会按门店入账结算）。
ALTER TABLE "order" ADD COLUMN IF NOT EXISTS fund_mode INTEGER NOT NULL DEFAULT 1;
COMMENT ON COLUMN "order".fund_mode IS '资金模式快照:1门店入账 2总部统收';
