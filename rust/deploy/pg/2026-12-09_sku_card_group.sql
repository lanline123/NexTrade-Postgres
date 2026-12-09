-- 2026-12-09: 卡券组下沉到 SKU 级（卡券组 × 上游绑定「双层对称」改造，我方新增）。
-- product_sku.card_group_id：SKU 级卡券组，0 = 未挂、回落商品级
-- product.card_group_id；> 0 时该规格的订单行优先从此组发卡。
-- 口径与 product_sku.is_inquiry 两级模型对称（SKU 级优先、商品级回落）。
-- 幂等：ADD COLUMN IF NOT EXISTS，可重复执行。
BEGIN;

ALTER TABLE product_sku ADD COLUMN IF NOT EXISTS card_group_id integer NOT NULL DEFAULT 0;

COMMIT;
