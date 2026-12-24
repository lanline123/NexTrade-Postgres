-- 0 inherits the product group. Order lines retain the resolved group across edits.
ALTER TABLE product_sku ADD COLUMN IF NOT EXISTS gift_card_groups_id integer NOT NULL DEFAULT 0;
ALTER TABLE order_item ADD COLUMN IF NOT EXISTS gift_card_groups_id integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_product_sku_gift_group ON product_sku(gift_card_groups_id) WHERE gift_card_groups_id > 0;
