-- 我方新增：独立透明商品图允许为空，不占用主图和轮播图。
-- 可重复执行。先执行本迁移并按落仓 sha256 登记 sys_schema_migration，再发布后端。
-- 回滚时先回退后端并备份图片关联，执行 ALTER TABLE product DROP COLUMN IF EXISTS transparent_pic_url;
ALTER TABLE product ADD COLUMN IF NOT EXISTS transparent_pic_url text;
