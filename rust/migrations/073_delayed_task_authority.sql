-- 延迟任务 admin 座位权限目录种子（FIX3-C，我方新增）。
-- 编号 073（FIX 波统一编号，072 权限种子之后）。
-- 部署顺序：先执行本 SQL 再发后端；未执行时仅超级权限 all 可调用
-- delayedTask 三端点（权限表已登记 delayedTaskManage，目录无此行
-- 则角色页勾不到、拒绝提示回「尚未配置」），列表/重试/取消本身
-- 不依赖本表行。幂等，可重复执行。
BEGIN;

INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type)
SELECT 'delayedTaskManage', '延迟任务',
       COALESCE((SELECT authority_id FROM authority WHERE authority_sn = 'setting' AND admin_type = 'admin' LIMIT 1), 0),
       62, 1,
       '[{"authName":"手动重试","authSn":"delayedTaskRetryManage"},{"authName":"手动取消","authSn":"delayedTaskCancelManage"}]',
       'delayedTaskManage', '', 0, 'admin'
WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'delayedTaskManage' AND admin_type = 'admin');

COMMIT;
