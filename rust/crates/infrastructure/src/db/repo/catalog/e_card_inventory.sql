-- Only the management view requests this snapshot. Never return card secrets or link content.
WITH groups AS (
    SELECT group_id, group_name, is_use, remark, add_time, up_time, link_url IS NOT NULL AS fixed
    FROM e_card_group WHERE shop_id = $1
), products AS (
    SELECT product_id, product_name, card_group_id FROM product
    WHERE shop_id = $1 AND is_delete = 0 AND product_type = 3
), bindings AS (
    SELECT card_group_id AS group_id, product_id FROM products WHERE card_group_id > 0
    UNION
    SELECT s.card_group_id, s.product_id FROM product_sku s JOIN products USING (product_id)
    WHERE s.card_group_id > 0
    UNION
    SELECT -b.upstream_product_id, b.product_id FROM product_source_binding b JOIN products USING (product_id)
    WHERE b.upstream_product_id < 0 AND b.enabled = 1
), inventory AS (
    SELECT c.group_id, count(*) AS total, count(*) FILTER (WHERE c.is_use = 0) AS remaining
    FROM e_card c JOIN groups g USING (group_id) WHERE NOT g.fixed GROUP BY c.group_id
), deliveries AS (
    SELECT d.group_id, count(*) AS sent
    FROM e_card_link_delivery d JOIN groups g USING (group_id) WHERE g.fixed GROUP BY d.group_id
), matched AS (
    SELECT g.*, coalesce(i.remaining, 0) AS remaining, coalesce(i.total, 0) AS total,
           coalesce(d.sent, 0) AS sent,
           NOT EXISTS (SELECT 1 FROM bindings b WHERE b.group_id = g.group_id) AS unbound
    FROM groups g LEFT JOIN inventory i USING (group_id) LEFT JOIN deliveries d USING (group_id)
    WHERE $2 = '' OR g.group_name ILIKE '%' || $2 || '%' OR g.group_id::text = $2
       OR EXISTS (SELECT 1 FROM bindings b JOIN products p USING (product_id)
                  WHERE b.group_id = g.group_id AND
                  (p.product_name ILIKE '%' || $2 || '%' OR p.product_id::text = $2))
), filtered AS (
    SELECT * FROM matched WHERE CASE $3
        WHEN 'available' THEN NOT fixed AND remaining > 0
        WHEN 'empty' THEN NOT fixed AND remaining = 0
        WHEN 'unbound' THEN unbound
        WHEN 'fixed' THEN fixed
        ELSE true END
), page AS (
    SELECT *, row_number() OVER (ORDER BY
        CASE WHEN $4 = 'groupName' THEN group_name END ASC,
        CASE WHEN $4 = 'upTime' THEN up_time END DESC, group_id DESC) AS position
    FROM filtered ORDER BY position LIMIT $5 OFFSET $6
)
SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM filtered),
    'summary', (SELECT jsonb_build_object(
        'all', count(*), 'available', count(*) FILTER (WHERE NOT fixed AND remaining > 0),
        'empty', count(*) FILTER (WHERE NOT fixed AND remaining = 0),
        'unbound', count(*) FILTER (WHERE unbound), 'fixed', count(*) FILTER (WHERE fixed),
        'affected', (SELECT count(DISTINCT b.product_id) FROM bindings b JOIN matched m USING (group_id)
                     WHERE NOT m.fixed AND m.remaining = 0)
    ) FROM matched),
    'records', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'groupId', g.group_id, 'groupName', g.group_name, 'isUse', g.is_use, 'remark', g.remark,
        'deliveryType', CASE WHEN g.fixed THEN 'link' ELSE 'code' END,
        'addTime', CASE WHEN g.add_time > 0 THEN to_char(to_timestamp(g.add_time) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI:SS') END,
        'upTime', CASE WHEN g.up_time > 0 THEN to_char(to_timestamp(g.up_time) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI:SS') END,
        'remaining', CASE WHEN NOT g.fixed THEN g.remaining END,
        'used', CASE WHEN g.fixed THEN g.sent ELSE g.total - g.remaining END,
        'cardTotal', CASE WHEN NOT g.fixed THEN g.total END,
        'products', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.product_id, 'name', p.product_name)
                              ORDER BY p.product_id) FROM bindings b JOIN products p USING (product_id)
                              WHERE b.group_id = g.group_id), '[]'::jsonb)
    ) ORDER BY g.position) FROM page g), '[]'::jsonb)
)
