-- DB4 预检（只读，部署前在生产执行）：CHECK 非法值扫描 + 索引重名/已覆盖核对 + 金额列现类型核对。
-- 每条返回非法值分布；全部为空才可 VALIDATE CONSTRAINT。
SELECT '"order".order_status' AS target, order_status AS bad_value, count(*) AS rows FROM "order" WHERE order_status NOT IN (0, 1, 2, 3, 4, 5) GROUP BY order_status;
SELECT '"order".shipping_status' AS target, shipping_status AS bad_value, count(*) AS rows FROM "order" WHERE shipping_status NOT IN (0, 1, 2, 4) GROUP BY shipping_status;
SELECT '"order".pay_status' AS target, pay_status AS bad_value, count(*) AS rows FROM "order" WHERE pay_status NOT IN (0, 1, 2, 3, 4) GROUP BY pay_status;
SELECT 'aftersales.status' AS target, status AS bad_value, count(*) AS rows FROM aftersales WHERE status NOT IN (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22) GROUP BY status;
SELECT 'refund_apply.refund_status' AS target, refund_status AS bad_value, count(*) AS rows FROM refund_apply WHERE refund_status NOT IN (0, 1, 2, 3) GROUP BY refund_status;
SELECT 'shop_withdraw.status' AS target, status AS bad_value, count(*) AS rows FROM shop_withdraw WHERE status NOT IN (0, 1, 2, 3, 4) GROUP BY status;
SELECT 'vendor_withdraw.status' AS target, status AS bad_value, count(*) AS rows FROM vendor_withdraw WHERE status NOT IN (0, 1, 2, 3, 4) GROUP BY status;
SELECT 'user_withdraw_apply.status' AS target, status AS bad_value, count(*) AS rows FROM user_withdraw_apply WHERE status NOT IN (0, 1, 2) GROUP BY status;
SELECT 'service_staff_withdraw.status' AS target, status AS bad_value, count(*) AS rows FROM service_staff_withdraw WHERE status NOT IN (0, 1, 2) GROUP BY status;
SELECT 'paylog.pay_status' AS target, pay_status AS bad_value, count(*) AS rows FROM paylog WHERE pay_status NOT IN (0, 1, 2) GROUP BY pay_status;
SELECT 'paylog_refund.status' AS target, status AS bad_value, count(*) AS rows FROM paylog_refund WHERE status NOT IN (0, 1) GROUP BY status;
SELECT 'shop_deposit.penalty_status' AS target, penalty_status AS bad_value, count(*) AS rows FROM shop_deposit WHERE penalty_status NOT IN (0, 1, 2) GROUP BY penalty_status;
SELECT 'shop_deposit_recharge.status' AS target, status AS bad_value, count(*) AS rows FROM shop_deposit_recharge WHERE status NOT IN (0, 1, 2) GROUP BY status;
SELECT 'shop_deposit_refund.status' AS target, status AS bad_value, count(*) AS rows FROM shop_deposit_refund WHERE status NOT IN (0, 1, 2) GROUP BY status;
SELECT 'merchant_apply.status' AS target, status AS bad_value, count(*) AS rows FROM merchant_apply WHERE status NOT IN (1, 10, 20) GROUP BY status;
SELECT 'credit_settlement.settlement_status' AS target, settlement_status AS bad_value, count(*) AS rows FROM credit_settlement WHERE settlement_status NOT IN (0, 1, 2) GROUP BY settlement_status;
SELECT 'statement.settlement_status' AS target, settlement_status AS bad_value, count(*) AS rows FROM statement WHERE settlement_status NOT IN (1, 2) GROUP BY settlement_status;
SELECT 'user_recharge_order.status' AS target, status AS bad_value, count(*) AS rows FROM user_recharge_order WHERE status NOT IN (0, 1, 2) GROUP BY status;
SELECT 'groupon_promotion_record.join_status' AS target, join_status AS bad_value, count(*) AS rows FROM groupon_promotion_record WHERE join_status NOT IN (1, 2, 3) GROUP BY join_status;

-- 索引批：同名已存在或同列已有首列索引的，执行前从迁移中剔除（避免重复索引）
SELECT indexname, tablename, indexdef FROM pg_indexes WHERE schemaname = 'public'
  AND (indexname LIKE 'idx_db4_%' OR tablename IN ('im_message','im_conversation','im_servant','order','aftersales','refund_apply'))
  ORDER BY tablename, indexname;
-- 金额列现类型（与盘点表对账，类型已 >= numeric(15,2) 的剔除）
SELECT table_name, column_name, numeric_precision, numeric_scale FROM information_schema.columns
WHERE table_schema = 'public' AND data_type = 'numeric' AND numeric_scale = 2 AND numeric_precision <= 10
ORDER BY table_name, column_name;
