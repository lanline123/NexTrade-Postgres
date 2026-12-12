-- 060_huifu_delay_confirm.sql
-- 【原版有·v6修复移植】v5.8.67 优化1 汇付延时分账确认金额与请求日期。
-- 对照 v6 迁移 V20261202_1140__v5_8_67_huifu_delay_confirm.sql（PG 版）逐列移植。
-- 060（合并时统一编号，055-062 顺延，内容幂等）。
-- 可重复执行（IF NOT EXISTS）。

ALTER TABLE profit_sharing_order ADD COLUMN IF NOT EXISTS confirm_amount numeric(12,2);
COMMENT ON COLUMN profit_sharing_order.confirm_amount IS '渠道确认总金额(元)，已扣交易手续费，仅汇付';
ALTER TABLE profit_sharing_order ADD COLUMN IF NOT EXISTS confirm_req_date varchar(8);
COMMENT ON COLUMN profit_sharing_order.confirm_req_date IS '渠道确认请求日期yyyyMMdd，仅汇付';
ALTER TABLE profit_sharing_return_order ADD COLUMN IF NOT EXISTS confirm_return_amount numeric(12,2);
COMMENT ON COLUMN profit_sharing_return_order.confirm_return_amount IS '渠道确认退款总金额(元)，仅汇付';
ALTER TABLE profit_sharing_return_order ADD COLUMN IF NOT EXISTS refund_fee_amount numeric(12,2);
COMMENT ON COLUMN profit_sharing_return_order.refund_fee_amount IS '本次应退交易手续费(元)，仅汇付';
ALTER TABLE profit_sharing_return_order ADD COLUMN IF NOT EXISTS req_date varchar(8);
COMMENT ON COLUMN profit_sharing_return_order.req_date IS '渠道确认退款请求日期yyyyMMdd，仅汇付';
