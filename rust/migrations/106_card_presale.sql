-- 卡密预售：预售名额与实体卡库存分开。订单行保留下单时的交付约定。
ALTER TABLE product_presale ADD COLUMN IF NOT EXISTS restock_limit integer NOT NULL DEFAULT 0;
ALTER TABLE product_presale ADD COLUMN IF NOT EXISTS restock_mode integer NOT NULL DEFAULT 1;
ALTER TABLE upstream_order_log ADD COLUMN IF NOT EXISTS presale_product_id integer;
ALTER TABLE upstream_order_log ADD COLUMN IF NOT EXISTS release_policy varchar(24);
ALTER TABLE upstream_order_log ADD COLUMN IF NOT EXISTS release_after bigint NOT NULL DEFAULT 0;
ALTER TABLE upstream_order_log ADD COLUMN IF NOT EXISTS release_at bigint NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_card_presale_wait ON upstream_order_log(presale_product_id,status,local_order_id) WHERE presale_product_id IS NOT NULL;
