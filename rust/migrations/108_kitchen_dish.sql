-- Only explicitly configured dishes participate. Never infer eligibility from weight.
ALTER TABLE product ADD COLUMN IF NOT EXISTS is_dish boolean NOT NULL DEFAULT false,
                    ADD COLUMN IF NOT EXISTS kitchen_batch boolean NOT NULL DEFAULT true;
ALTER TABLE order_item ADD COLUMN IF NOT EXISTS is_dish boolean NOT NULL DEFAULT false,
                       ADD COLUMN IF NOT EXISTS kitchen_batch boolean NOT NULL DEFAULT false;

-- All checkout channels (including POS) use the same immutable preparation policy.
CREATE OR REPLACE FUNCTION snapshot_kitchen_dish() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- A split copies the parent's purchase even if the catalog changed meanwhile.
    SELECT i.is_dish, i.kitchen_batch INTO NEW.is_dish, NEW.kitchen_batch
      FROM "order" o JOIN order_item i ON i.order_id = o.parent_order_id
     WHERE o.order_id = NEW.order_id AND o.parent_order_id > 0
       AND i.product_id = NEW.product_id AND i.sku_id IS NOT DISTINCT FROM NEW.sku_id
     ORDER BY i.item_id LIMIT 1;
    IF FOUND THEN RETURN NEW; END IF;

    SELECT p.product_type = 1 AND p.is_dish, p.kitchen_batch
      INTO NEW.is_dish, NEW.kitchen_batch
      FROM product p WHERE p.product_id = NEW.product_id;
    NEW.is_dish := coalesce(NEW.is_dish, false);
    NEW.kitchen_batch := NEW.is_dish AND coalesce(NEW.kitchen_batch, false);
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS order_item_kitchen_dish ON order_item;
CREATE TRIGGER order_item_kitchen_dish BEFORE INSERT ON order_item
    FOR EACH ROW EXECUTE FUNCTION snapshot_kitchen_dish();
CREATE INDEX IF NOT EXISTS order_item_dish_orders ON order_item(order_id) WHERE is_dish;
