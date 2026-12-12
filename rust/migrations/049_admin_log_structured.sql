-- 管理日志结构化筛选字段（对齐 v6.0.1 admin_log 字段集）。
-- module/action/biz_type/biz_id/username 快照列与索引集。
-- 存量行新列为空串（legacy 未标注），结构化筛选只命中新写入行；
-- 所属 scope_type/scope_id 既有列不变。
-- 编号 049（047 延迟任务、048 TOTP 已落 main，本迁移顺延至 049）。
-- 部署顺序：先跑本迁移再上后端（新列缺失时日志列表/写入 SQL 报错）。

ALTER TABLE admin_log ADD COLUMN IF NOT EXISTS module VARCHAR(32) NOT NULL DEFAULT '';
ALTER TABLE admin_log ADD COLUMN IF NOT EXISTS action VARCHAR(32) NOT NULL DEFAULT '';
ALTER TABLE admin_log ADD COLUMN IF NOT EXISTS biz_type VARCHAR(32) NOT NULL DEFAULT '';
ALTER TABLE admin_log ADD COLUMN IF NOT EXISTS biz_id VARCHAR(64) NOT NULL DEFAULT '';
ALTER TABLE admin_log ADD COLUMN IF NOT EXISTS username VARCHAR(128) NOT NULL DEFAULT '';

COMMENT ON COLUMN admin_log.module IS '业务模块（API 路径首段，如 product/order）';
COMMENT ON COLUMN admin_log.action IS '动作（create/update/delete/audit/login 等）';
COMMENT ON COLUMN admin_log.biz_type IS '操作对象类型（如 product/coupon）';
COMMENT ON COLUMN admin_log.biz_id IS '操作对象ID';
COMMENT ON COLUMN admin_log.username IS '操作人名称快照（写入时）';

CREATE INDEX IF NOT EXISTS idx_admin_log_time ON admin_log (log_time);
CREATE INDEX IF NOT EXISTS idx_admin_log_scope_time ON admin_log (scope_type, scope_id, log_time);
CREATE INDEX IF NOT EXISTS idx_admin_log_biz_time ON admin_log (biz_id, log_time);
CREATE INDEX IF NOT EXISTS idx_admin_log_user_time ON admin_log (user_id, log_time);
CREATE INDEX IF NOT EXISTS idx_admin_log_module_time ON admin_log (module, log_time);

-- 菜单整理对齐（S-C）：前端新增「数据」一级组（销售/用户统计从面板拆出），
-- 权限目录同步新增「数据」节点并把两统计组改挂其下，使权限不足点名
-- 路径与新菜单一致（数据 / 销售统计），不再报旧「面板 / 销售统计」。
-- 只动 admin 侧；统计组 authority_id 不变，存量角色授权不受影响。幂等。
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type)
SELECT 'data', '数据', 0, 50, 1, '[]', '', 'iconfont-tig icon-jingying', 0, 'admin'
WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'data' AND admin_type = 'admin');

UPDATE authority
SET parent_id = (SELECT authority_id FROM authority WHERE authority_sn = 'data' AND admin_type = 'admin' LIMIT 1)
WHERE admin_type = 'admin'
  AND authority_sn IN ('salesOverview', 'userOverview')
  AND EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'data' AND admin_type = 'admin');
