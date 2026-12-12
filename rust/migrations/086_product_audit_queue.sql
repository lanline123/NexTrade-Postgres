-- 商品审核队列（C-MID-C，原版有·v6 V20261130_1170 对应面）。
-- 编号占位 0XX，合并时统一编号。部署顺序：先执行本 SQL 再发后端
-- （update_product_audit 与队列查询引用新列，未执行时审核路径报错）。
-- 幂等，可重复执行。不回填 audit_reviewed：照 v6，存量已通过商品
-- 不进队列历史，存量驳回（标记 NULL）进队列。
BEGIN;

ALTER TABLE product ADD COLUMN IF NOT EXISTS audit_submitted_at BIGINT;
ALTER TABLE product ADD COLUMN IF NOT EXISTS audit_reviewed SMALLINT;

-- 权限目录种子：商品审核菜单（仅 admin 端，治理专属）+ 审核操作。
-- 未执行时仅超级权限 all 可调用队列端点，角色页勾不到、拒绝提示
-- 回「尚未配置」。
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type)
SELECT 'productAuditManage', '商品审核',
       COALESCE((SELECT authority_id FROM authority WHERE authority_sn = 'product' AND admin_type = 'admin' LIMIT 1), 0),
       63, 1,
       '[{"authName":"审核","authSn":"productAuditModifyManage"}]',
       'productAuditManage', '', 0, 'admin'
WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'productAuditManage' AND admin_type = 'admin');

-- 菜单行已存在但缺审核操作时补 child_auth（照 v6 同名迁移）。
UPDATE authority
SET child_auth = (COALESCE(NULLIF(child_auth, ''), '[]')::jsonb
    || jsonb_build_array(jsonb_build_object('authName', '审核', 'authSn', 'productAuditModifyManage')))::text
WHERE authority_sn = 'productAuditManage' AND admin_type = 'admin'
  AND NOT (COALESCE(NULLIF(child_auth, ''), '[]')::jsonb @> '[{"authSn": "productAuditModifyManage"}]'
        OR COALESCE(NULLIF(child_auth, ''), '[]')::jsonb @> '[{"auth_sn": "productAuditModifyManage"}]');

COMMIT;
