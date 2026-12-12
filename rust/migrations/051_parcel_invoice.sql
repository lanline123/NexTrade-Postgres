-- 能力批 C2-B：包裹单独退运费 + 成本价快照 + 线上开票（金财自动/合并开票）。
-- 来源：原版有 v6.0.1（包裹/部分退款/成本快照）、v5.8.65（线上开票）。
-- 迁移 051（能力批 C2 合并统一编号）。
-- 部署须先执行本 SQL 再发后端；全部 IF NOT EXISTS，可重复执行。
BEGIN;

-- 1. 成本价快照：下单时点冻结（供应商行=供货价，自营/店铺行=SKU 成本价，
--    无 SKU=商品成本价）。存量行 NULL=未知，报表不得用当前成本价回填冒充快照。
ALTER TABLE order_item ADD COLUMN IF NOT EXISTS cost_price numeric(20,2);
COMMENT ON COLUMN order_item.cost_price IS '成本价快照（下单时点，v6.0.1）；NULL=存量未知';

-- 2. 单独退运费：部分退款范围标记（v6 AftersalesRefundScopeEnum：
--    0 旧类型/整单，1 商品款，2 运费）+ 买家申请金额（审核调低留痕）。
ALTER TABLE aftersales ADD COLUMN IF NOT EXISTS refund_scope smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN aftersales.refund_scope IS '部分退款范围：0旧类型 1商品款 2运费（单独退运费）';
ALTER TABLE aftersales ADD COLUMN IF NOT EXISTS apply_amount numeric(20,2);
COMMENT ON COLUMN aftersales.apply_amount IS '买家申请金额（部分退款审核调低时与 refund_amount 区分）';
CREATE INDEX IF NOT EXISTS idx_aftersales_order_scope
    ON aftersales (order_id, refund_scope, status);

-- 3. 线上开票申请头扩展（v5.8.65 口径子集：合并/方式/渠道/处理方/状态机/重试）。
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS is_merged smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.is_merged IS '是否合并开票：0否 1是';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS invoice_mode smallint NOT NULL DEFAULT 1;
COMMENT ON COLUMN order_invoice.invoice_mode IS '开票方式：1手动 2自动（创建时固定）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS channel_code varchar(32) NOT NULL DEFAULT '';
COMMENT ON COLUMN order_invoice.channel_code IS '自动开票渠道编码（如 jcsk 金财），手动为空';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS handler_type smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.handler_type IS '处理方：0平台 1店铺 2门店';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS handler_shop_id bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.handler_shop_id IS '处理方店铺ID，平台为0';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS apply_status smallint NOT NULL DEFAULT 1;
COMMENT ON COLUMN order_invoice.apply_status IS '申请状态：1待处理 2已驳回 3待开票(自动) 4开票中(自动) 5已开票 6开票失败(自动) 7已撤回 8已关闭';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS channel_bill_no varchar(64) NOT NULL DEFAULT '';
COMMENT ON COLUMN order_invoice.channel_bill_no IS '渠道幂等单号（bill_no，申请维度唯一）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.retry_count IS '自动开票已重试次数';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS last_error varchar(500) NOT NULL DEFAULT '';
COMMENT ON COLUMN order_invoice.last_error IS '自动开票最近失败原因（脱敏后）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS next_retry_time integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.next_retry_time IS '下次可重试时间（秒，0=可立即）';

-- 存量申请状态对齐：已开票→5，失败/作废→2，其余待处理→1（仅首次迁移行）。
UPDATE order_invoice SET apply_status = CASE status WHEN 1 THEN 5 WHEN 2 THEN 2 ELSE 1 END
WHERE apply_status = 1 AND status IN (1, 2);

-- 4. 合并开票逐单分摊（合并申请头 order_id=首单，全部订单在此登记；
--    单订单申请不写本表，沿用 order_invoice.order_id）。
CREATE TABLE IF NOT EXISTS invoice_apply_order (
    apply_id  integer       NOT NULL,
    order_id  integer       NOT NULL,
    amount    numeric(20,2) NOT NULL DEFAULT 0,
    add_time  integer       NOT NULL DEFAULT 0,
    PRIMARY KEY (apply_id, order_id)
);
CREATE INDEX IF NOT EXISTS idx_invoice_apply_order_order
    ON invoice_apply_order (order_id);

COMMIT;
