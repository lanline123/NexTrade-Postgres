-- 自用查看和送礼按根订单互斥。
CREATE TABLE IF NOT EXISTS order_digital_access (
    order_id integer PRIMARY KEY REFERENCES "order"(order_id),
    mode text NOT NULL CHECK (mode IN ('sealed', 'opened', 'gift')),
    recipient_contact text,
    recipient_hash bytea,
    CHECK ((recipient_contact IS NULL) = (recipient_hash IS NULL)),
    CHECK (recipient_contact IS NULL OR mode = 'gift')
);
