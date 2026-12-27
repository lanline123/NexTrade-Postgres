-- 与 UpstreamSourceService::chain / capacity(false) 一致：规格独立绑定优先，
-- 无规格绑定时继承商品默认组。一次购买不能跨来源拼库存。
SELECT item.*, supply.supply_stock, supply.supply_source
FROM (
    SELECT p.product_id, p.product_name, p.product_stock, p.product_unit, p.shop_id,
           p.pic_thumb AS product_pic_thumb, p.product_sn, p.product_tsn, p.add_time,
           p.product_type, p.cost_price AS product_cost, p.card_group_id,
           ps.sku_id, ps.sku_value AS product_sku_name,
           ps.sku_stock AS product_sku_stock, ps.cost_price AS product_sku_cost,
           ps.card_group_id AS sku_card_group_id
    FROM product p LEFT JOIN product_sku ps ON ps.product_id = p.product_id
    {where_sql}
    ORDER BY p.add_time, p.product_id, ps.sku_id LIMIT ? OFFSET ?
) item
LEFT JOIN LATERAL (
    SELECT MAX(CASE
               WHEN b.upstream_product_id < 0 THEN (
                   SELECT LEAST(COUNT(*), 2147483647)::integer
                   FROM e_card_group g JOIN e_card c ON c.group_id = g.group_id
                   WHERE g.group_id = -b.upstream_product_id AND g.shop_id = item.shop_id
                     AND item.product_type = 3 AND g.is_use = 1 AND c.is_use = 0
               )
               WHEN u.enabled = 1 AND u.status <> 3 AND s.enabled = 1 THEN GREATEST(u.stock, 0)
               ELSE 0 END) AS supply_stock,
           CASE WHEN BOOL_AND(b.upstream_product_id < 0) THEN 'card'
                WHEN BOOL_AND(b.upstream_product_id > 0) THEN 'upstream'
                ELSE 'mixed' END AS supply_source
    FROM product_source_binding b
    LEFT JOIN upstream_product u ON u.id = b.upstream_product_id
    LEFT JOIN upstream_source s ON s.id = u.source_id
    WHERE b.product_id = item.product_id AND b.enabled = 1
      AND b.sku_id = CASE WHEN EXISTS (
          SELECT 1 FROM product_source_binding exact
          WHERE exact.product_id = item.product_id AND exact.sku_id = item.sku_id AND exact.enabled = 1
      ) THEN item.sku_id ELSE 0 END
    HAVING COUNT(*) > 0
) supply ON TRUE
ORDER BY item.add_time, item.product_id, item.sku_id
