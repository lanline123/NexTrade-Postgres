-- 我方新增：商品后台多供应商，按选择顺序保存，首项兼容 suppliers_id。
-- 可重复执行。先执行本迁移并按落仓 sha256 登记 sys_schema_migration，再发布后端。
-- 回滚时先回退后端，备份次供应商关系后执行 ALTER TABLE product DROP COLUMN IF EXISTS supplier_ids;
ALTER TABLE product ADD COLUMN IF NOT EXISTS supplier_ids integer[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_product_supplier_ids ON product USING gin (supplier_ids);
