-- ============================================================
-- 061_vendor_sku_weight_numeric_10_3.sql
-- 供应商规格重量统一为三位小数（克）
-- v6 5.8.66.1 升级脚本 D1247：vendor_product_sku.sku_weight 改为
-- decimal(10,3) unsigned，未设置保持 NULL，存量负数与
-- >= 10,000,000 的重量置 NULL。PG 无 unsigned，以 numeric(10,3)
-- + 写入侧校验（normalize_vendor_sku_weight 拦截负数/超限）等价。
-- 顺序：先清理越限存量再改类型，否则 numeric(10,2) 的
-- 99,999,999.99 级存量在 ALTER 时溢出 numeric(10,3) 上限
-- 9,999,999.999 而使迁移失败。
-- 061（合并时统一编号，055-062 顺延）。
-- 注意：迁移执行器按分号逐条执行且会剥离 -- 注释行，语句内勿写分号。
-- ============================================================

UPDATE vendor_product_sku SET sku_weight = NULL WHERE sku_weight < 0 OR sku_weight >= 10000000;

ALTER TABLE vendor_product_sku ALTER COLUMN sku_weight TYPE numeric(10,3);
