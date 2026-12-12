-- 物流接口日志补齐 + 权限种子（C-LOW-1，原版有）。
-- 编号占位 0XX，合并时统一编号（现行 main 至 074，R 波 075-081 已预占）。
-- 部署顺序：先执行本 SQL 再发后端（实体新增 shipment_id、add_time
-- 拓宽 bigint，未迁移时 orderPrintBill 的 SELECT * 映射会失败）。
-- 幂等，可重复执行。
BEGIN;

-- v6 logistics_api_log.shipment_id（面单所属包裹ID，0为历史数据；
-- 多包裹 E6 未落地前恒 0）+ 索引。
ALTER TABLE logistics_api_log
    ADD COLUMN IF NOT EXISTS shipment_id bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN logistics_api_log.shipment_id IS '面单所属包裹ID；0为历史数据';
CREATE INDEX IF NOT EXISTS idx_logistics_api_log_shipment
    ON logistics_api_log (shipment_id);

-- v6 add_time 为 bigint（我方基线 integer），拓宽与 v6 一致。
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'logistics_api_log'
          AND column_name = 'add_time'
          AND data_type = 'integer'
    ) THEN
        ALTER TABLE logistics_api_log ALTER COLUMN add_time TYPE bigint;
    END IF;
END $$;

-- 物流接口日志 admin 查询面权限目录种子（菜单 key logisticsApiLogManage）。
INSERT INTO authority (authority_sn, authority_name, parent_id, sort_order, is_show, child_auth, route_link, authority_ico, is_system, admin_type)
SELECT 'logisticsApiLogManage', '物流接口日志',
       COALESCE((SELECT authority_id FROM authority WHERE authority_sn = 'setting' AND admin_type = 'admin' LIMIT 1), 0),
       63, 1, '[]', 'logisticsApiLogManage', '', 0, 'admin'
WHERE NOT EXISTS (SELECT 1 FROM authority WHERE authority_sn = 'logisticsApiLogManage' AND admin_type = 'admin');

COMMIT;
