-- ============================================================
-- 0XX_govern_override_authority.sql (R3 治理写拦截, 编号合并时统一)
-- 越权介入权限 governOverrideManage 补 authority 节点 (仅 admin 端,
-- 治理介入是平台专属), 使其可在平台角色管理中勾选授予。
-- 幂等: NOT EXISTS 守卫, 可重跑。部署先本迁移再后端。
-- 语句内勿写分号 (执行器分号切分)。
-- ============================================================
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'governOverrideManage', '治理越权介入', 0, 90, 1, '[]', '', '', 0, 'admin' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'governOverrideManage' AND admin_type = 'admin');
