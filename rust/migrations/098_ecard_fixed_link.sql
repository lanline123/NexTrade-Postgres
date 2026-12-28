-- 098 固定链接卡券及订单发放快照【我方新增】。add_time 为 Unix 时间戳（秒）。
-- 可重复执行。先执行本文件并按入库文件 SHA-256 登记 sys_schema_migration，再发布后端和前端。
-- 回滚时先停用固定链接组并回退应用。保留历史发放快照，避免丢失订单数据。
-- 仅在未发放且已备份配置时可清理结构，依次执行以下语句。
-- DROP VIEW IF EXISTS e_card_group_stock;
-- DROP TABLE IF EXISTS e_card_link_delivery;
-- ALTER TABLE e_card_group DROP COLUMN IF EXISTS link_url;

-- NULL 表示原有的逐张卡密。固定链接组不消耗 e_card 库存。
ALTER TABLE e_card_group ADD COLUMN IF NOT EXISTS link_url text;

-- 一条订单明细只发一次。保留发放快照，分组停用或删除后仍可查看。
CREATE TABLE IF NOT EXISTS e_card_link_delivery (
    order_item_id integer PRIMARY KEY,
    order_id integer NOT NULL,
    group_id integer NOT NULL,
    link_url text NOT NULL,
    add_time bigint NOT NULL
);
COMMENT ON COLUMN e_card_link_delivery.add_time IS '发放时间，Unix 时间戳（秒）';
CREATE INDEX IF NOT EXISTS idx_e_card_link_delivery_order ON e_card_link_delivery (order_id);
CREATE INDEX IF NOT EXISTS idx_e_card_link_delivery_group ON e_card_link_delivery (group_id);

-- 固定链接沿用虚拟商品的可售数量，避免在商品、规格和各库存查询中重复判断。
CREATE OR REPLACE VIEW e_card_group_stock AS
SELECT g.group_id, g.shop_id, g.group_name,
       CASE WHEN g.link_url IS NOT NULL THEN 999999::bigint
            ELSE (SELECT count(*) FROM e_card c WHERE c.group_id = g.group_id AND c.is_use = 0)
       END AS stock
FROM e_card_group g WHERE g.is_use = 1;
