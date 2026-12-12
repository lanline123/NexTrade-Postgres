-- DB4 状态列 CHECK 值域（核心域：订单/售后/退款/提现/审核）。
-- 编号 065（合并定版）。部署：先跑预检 docs/db-structure/db4-precheck.sql，
-- 非法值清零后再执行本文件；本文件以 NOT VALID 落地（新写入立即受约束、存量不扫表），
-- 清理完成后逐条 VALIDATE CONSTRAINT（语句见文件尾注释）才算全量生效。
-- 幂等：DO 块查 pg_constraint 存在则跳过，可重复执行。生产先 SQL 后后端。
-- 注意迁移执行器按分号切分：DO 块含分号，须用 psql 手工执行本文件，勿走 auto_migrate。

-- "order".order_status IN (0, 1, 2, 3, 4, 5)：OrderStatus enum core/models/trade/order_admin.rs:220；基线注释同
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_order_order_status_db4') THEN
        ALTER TABLE "order" ADD CONSTRAINT ck_order_order_status_db4
            CHECK (order_status IN (0, 1, 2, 3, 4, 5)) NOT VALID;
    END IF;
END $$;

-- "order".shipping_status IN (0, 1, 2, 4)：基线注释 0未发货1已发货2已收货4退货（3 未定义）
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_order_shipping_status_db4') THEN
        ALTER TABLE "order" ADD CONSTRAINT ck_order_shipping_status_db4
            CHECK (shipping_status IN (0, 1, 2, 4)) NOT VALID;
    END IF;
END $$;

-- "order".pay_status IN (0, 1, 2, 3, 4)：基线注释 0未支付1支付中2已支付3退款中4已退款
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_order_pay_status_db4') THEN
        ALTER TABLE "order" ADD CONSTRAINT ck_order_pay_status_db4
            CHECK (pay_status IN (0, 1, 2, 3, 4)) NOT VALID;
    END IF;
END $$;

-- aftersales.status IN (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22)：aftersales_status 常量 core/models/trade/aftersales.rs:25（8/9 换货我方新增，21/22 供应商）；0 为列默认值哨兵保留
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_aftersales_status_db4') THEN
        ALTER TABLE aftersales ADD CONSTRAINT ck_aftersales_status_db4
            CHECK (status IN (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22)) NOT VALID;
    END IF;
END $$;

-- refund_apply.refund_status IN (0, 1, 2, 3)：基线注释 0未处理1处理中2已处理3取消；代码 IN (0,1)/(1,2) 交叉核
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_refund_apply_refund_status_db4') THEN
        ALTER TABLE refund_apply ADD CONSTRAINT ck_refund_apply_refund_status_db4
            CHECK (refund_status IN (0, 1, 2, 3)) NOT VALID;
    END IF;
END $$;

-- shop_withdraw.status IN (0, 1, 2, 3, 4)：withdraw_status_text core/models/merchant/shop_withdraw.rs:21（含 1 正在处理，基线注释漏 1）
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_shop_withdraw_status_db4') THEN
        ALTER TABLE shop_withdraw ADD CONSTRAINT ck_shop_withdraw_status_db4
            CHECK (status IN (0, 1, 2, 3, 4)) NOT VALID;
    END IF;
END $$;

-- vendor_withdraw.status IN (0, 1, 2, 3, 4)：基线注释 0/2/3/4，与 shop_withdraw 同枚举族保留 1
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_vendor_withdraw_status_db4') THEN
        ALTER TABLE vendor_withdraw ADD CONSTRAINT ck_vendor_withdraw_status_db4
            CHECK (status IN (0, 1, 2, 3, 4)) NOT VALID;
    END IF;
END $$;

-- user_withdraw_apply.status IN (0, 1, 2)：基线注释 0待处理1已完成2拒绝
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_user_withdraw_apply_status_db4') THEN
        ALTER TABLE user_withdraw_apply ADD CONSTRAINT ck_user_withdraw_apply_status_db4
            CHECK (status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- service_staff_withdraw.status IN (0, 1, 2)：基线注释 0待审核1已打款2已驳回
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_service_staff_withdraw_status_db4') THEN
        ALTER TABLE service_staff_withdraw ADD CONSTRAINT ck_service_staff_withdraw_status_db4
            CHECK (status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- paylog.pay_status IN (0, 1, 2)：基线注释 0待支付1已支付2支付失败
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_paylog_pay_status_db4') THEN
        ALTER TABLE paylog ADD CONSTRAINT ck_paylog_pay_status_db4
            CHECK (pay_status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- paylog_refund.status IN (0, 1)：基线注释 0申请中1成功（失败态缺失，见报告）
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_paylog_refund_status_db4') THEN
        ALTER TABLE paylog_refund ADD CONSTRAINT ck_paylog_refund_status_db4
            CHECK (status IN (0, 1)) NOT VALID;
    END IF;
END $$;

-- shop_deposit.penalty_status IN (0, 1, 2)：基线注释 0正常1限制上架2全店下架
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_shop_deposit_penalty_status_db4') THEN
        ALTER TABLE shop_deposit ADD CONSTRAINT ck_shop_deposit_penalty_status_db4
            CHECK (penalty_status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- shop_deposit_recharge.status IN (0, 1, 2)：基线注释 0待审核1已入账2驳回
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_shop_deposit_recharge_status_db4') THEN
        ALTER TABLE shop_deposit_recharge ADD CONSTRAINT ck_shop_deposit_recharge_status_db4
            CHECK (status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- shop_deposit_refund.status IN (0, 1, 2)：基线注释 0待审核1已通过2未通过
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_shop_deposit_refund_status_db4') THEN
        ALTER TABLE shop_deposit_refund ADD CONSTRAINT ck_shop_deposit_refund_status_db4
            CHECK (status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- merchant_apply.status IN (1, 10, 20)：基线注释 1待审核10通过20未通过（默认值 1）
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_merchant_apply_status_db4') THEN
        ALTER TABLE merchant_apply ADD CONSTRAINT ck_merchant_apply_status_db4
            CHECK (status IN (1, 10, 20)) NOT VALID;
    END IF;
END $$;

-- credit_settlement.settlement_status IN (0, 1, 2)：基线注释 1已结算2已撤销；0 为待结算哨兵保留待预检确认
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_credit_settlement_settlement_status_db4') THEN
        ALTER TABLE credit_settlement ADD CONSTRAINT ck_credit_settlement_settlement_status_db4
            CHECK (settlement_status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- statement.settlement_status IN (1, 2)：基线注释 1待结算2已结算（可空列，NULL 不受 CHECK 限制）
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_statement_settlement_status_db4') THEN
        ALTER TABLE statement ADD CONSTRAINT ck_statement_settlement_status_db4
            CHECK (settlement_status IN (1, 2)) NOT VALID;
    END IF;
END $$;

-- user_recharge_order.status IN (0, 1, 2)：基线注释 0待支付1已支付2无效
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_user_recharge_order_status_db4') THEN
        ALTER TABLE user_recharge_order ADD CONSTRAINT ck_user_recharge_order_status_db4
            CHECK (status IN (0, 1, 2)) NOT VALID;
    END IF;
END $$;

-- groupon_promotion_record.join_status IN (1, 2, 3)：基线注释 1待成团2成功3失败
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_groupon_promotion_record_join_status_db4') THEN
        ALTER TABLE groupon_promotion_record ADD CONSTRAINT ck_groupon_promotion_record_join_status_db4
            CHECK (join_status IN (1, 2, 3)) NOT VALID;
    END IF;
END $$;

-- VALIDATE（预检清零后逐条执行，SHARE UPDATE EXCLUSIVE 锁不阻塞读写）：
-- ALTER TABLE "order" VALIDATE CONSTRAINT ck_order_order_status_db4;
-- ALTER TABLE "order" VALIDATE CONSTRAINT ck_order_shipping_status_db4;
-- ALTER TABLE "order" VALIDATE CONSTRAINT ck_order_pay_status_db4;
-- ALTER TABLE aftersales VALIDATE CONSTRAINT ck_aftersales_status_db4;
-- ALTER TABLE refund_apply VALIDATE CONSTRAINT ck_refund_apply_refund_status_db4;
-- ALTER TABLE shop_withdraw VALIDATE CONSTRAINT ck_shop_withdraw_status_db4;
-- ALTER TABLE vendor_withdraw VALIDATE CONSTRAINT ck_vendor_withdraw_status_db4;
-- ALTER TABLE user_withdraw_apply VALIDATE CONSTRAINT ck_user_withdraw_apply_status_db4;
-- ALTER TABLE service_staff_withdraw VALIDATE CONSTRAINT ck_service_staff_withdraw_status_db4;
-- ALTER TABLE paylog VALIDATE CONSTRAINT ck_paylog_pay_status_db4;
-- ALTER TABLE paylog_refund VALIDATE CONSTRAINT ck_paylog_refund_status_db4;
-- ALTER TABLE shop_deposit VALIDATE CONSTRAINT ck_shop_deposit_penalty_status_db4;
-- ALTER TABLE shop_deposit_recharge VALIDATE CONSTRAINT ck_shop_deposit_recharge_status_db4;
-- ALTER TABLE shop_deposit_refund VALIDATE CONSTRAINT ck_shop_deposit_refund_status_db4;
-- ALTER TABLE merchant_apply VALIDATE CONSTRAINT ck_merchant_apply_status_db4;
-- ALTER TABLE credit_settlement VALIDATE CONSTRAINT ck_credit_settlement_settlement_status_db4;
-- ALTER TABLE statement VALIDATE CONSTRAINT ck_statement_settlement_status_db4;
-- ALTER TABLE user_recharge_order VALIDATE CONSTRAINT ck_user_recharge_order_status_db4;
-- ALTER TABLE groupon_promotion_record VALIDATE CONSTRAINT ck_groupon_promotion_record_join_status_db4;
