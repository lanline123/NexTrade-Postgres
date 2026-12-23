-- 按店铺保存可复用的填单模板，商品绑定保存模板快照。
CREATE TABLE IF NOT EXISTS upstream_form_template (
    id serial PRIMARY KEY,
    shop_id integer NOT NULL,
    name varchar(80) NOT NULL,
    config jsonb NOT NULL,
    UNIQUE (shop_id, name)
);
ALTER TABLE upstream_order_log ADD COLUMN IF NOT EXISTS binding_snapshot jsonb;
