-- FIX2-B 孤儿入口接通（顺丰呼叫面/供应商双模式面/改约 admin 面）。
-- 编号 074（FIX 波统一编号）。
-- 内容仅改约策略 config 种子（与后端默认 3 次/2 小时同值，种子后
-- 设置面回显与生效值一致；已手写过 config 的存量值不覆盖）。
-- 顺丰/双模式/供应商三菜单种子已在 057/059 落地，本批不重复。
-- 幂等可重跑。

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'orderRescheduleMaxCount', '3', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'orderRescheduleMaxCount' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'orderRescheduleDeadlineHours', '2', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'orderRescheduleDeadlineHours' AND is_del = 0);
