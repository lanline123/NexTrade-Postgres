-- Backfill only missing product numbers. Preserve manual codes and skip collisions.
-- Match Java updateSn: configured prefix plus at least seven digits, never truncate IDs.
WITH settings AS (
    SELECT COALESCE((
        SELECT NULLIF(btrim(biz_val), '') FROM config
        WHERE biz_code = 'snPrefix' AND is_del = 0 LIMIT 1
    ), 'SN') AS prefix
), candidates AS (
    SELECT product_id, prefix || lpad(product_id::text, greatest(7, length(product_id::text)), '0') AS sn
    FROM product CROSS JOIN settings
    WHERE is_delete = 0 AND COALESCE(product_sn, '') ~ '^[[:space:]]*$'
)
UPDATE product AS p
SET product_sn = c.sn
FROM candidates AS c
WHERE p.product_id = c.product_id AND COALESCE(p.product_sn, '') ~ '^[[:space:]]*$'
  AND NOT EXISTS (
      SELECT 1 FROM product AS other
      WHERE other.product_id <> c.product_id
        AND (lower(other.product_sn) = lower(c.sn) OR lower(other.product_tsn) = lower(c.sn))
  );
