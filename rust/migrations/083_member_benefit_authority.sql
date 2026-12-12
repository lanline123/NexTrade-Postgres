-- ============================================================
-- 0XX_member_benefit_authority.sql (C-MID-A 会员权益; 编号合并时定)
-- v6 MemberBenefitService 无独立权益配置表: 折扣/赠分
-- 倍率/包邮即 user_rank.discount/rank_point/free_shipping 三字段,
-- 本批不建新表、不改列。迁移仅补新端点 GET
-- /adminapi/user/memberBenefit/list 登记所用权限的 authority
-- 种子占位 (FIX1 口径: 登记 + 种子, 幂等 NOT EXISTS 可重跑;
-- userRankManage 已由 072 种子, 此处补 levelManageManage /
-- userLevelProManage 两名, admin/shop/vendor 三端各一份照 072 先例)。
-- 部署顺序: 先本迁移再后端。语句内勿写分号 (执行器分号切分)。
-- ============================================================

INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'levelManageManage', 'levelManageManage', 0, 90, 1, '[]', '', '', 0, 'admin' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'levelManageManage' AND admin_type = 'admin');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'levelManageManage', 'levelManageManage', 0, 90, 1, '[]', '', '', 0, 'shop' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'levelManageManage' AND admin_type = 'shop');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'levelManageManage', 'levelManageManage', 0, 90, 1, '[]', '', '', 0, 'vendor' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'levelManageManage' AND admin_type = 'vendor');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'userLevelProManage', 'userLevelProManage', 0, 90, 1, '[]', '', '', 0, 'admin' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'userLevelProManage' AND admin_type = 'admin');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'userLevelProManage', 'userLevelProManage', 0, 90, 1, '[]', '', '', 0, 'shop' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'userLevelProManage' AND admin_type = 'shop');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'userLevelProManage', 'userLevelProManage', 0, 90, 1, '[]', '', '', 0, 'vendor' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'userLevelProManage' AND admin_type = 'vendor');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'userRankManage', 'userRankManage', 0, 90, 1, '[]', '', '', 0, 'admin' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'userRankManage' AND admin_type = 'admin');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'userRankManage', 'userRankManage', 0, 90, 1, '[]', '', '', 0, 'shop' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'userRankManage' AND admin_type = 'shop');
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type) SELECT 'userRankManage', 'userRankManage', 0, 90, 1, '[]', '', '', 0, 'vendor' WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'userRankManage' AND admin_type = 'vendor');
