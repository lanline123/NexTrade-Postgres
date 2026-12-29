-- 099 游客购买。先执行并登记 sys_schema_migration。回退应用时保留凭证和关联记录。
-- 游客购物会话仅用于购物车和地址，不授予历史订单访问权。
CREATE TABLE IF NOT EXISTS guest_cart_session (
    token_hash bytea PRIMARY KEY,
    user_id integer NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS guest_cart_expiry ON guest_cart_session (expires_at);

-- 每次结算独立一行，拆单后沿用父单凭证。
CREATE TABLE IF NOT EXISTS guest_order_access (
    order_id integer PRIMARY KEY,
    contact text NOT NULL,
    password_hash bytea NOT NULL,
    claimed_by integer
);
CREATE INDEX IF NOT EXISTS guest_order_lookup ON guest_order_access (contact, password_hash);

-- 付款授权只对应一次成功提交或查询匹配的订单，改密和认领时失效。
CREATE TABLE IF NOT EXISTS guest_order_grant (
    token_hash bytea NOT NULL,
    order_id integer NOT NULL REFERENCES guest_order_access(order_id),
    expires_at timestamptz NOT NULL,
    PRIMARY KEY(token_hash, order_id)
);
CREATE INDEX IF NOT EXISTS guest_grant_expiry ON guest_order_grant (expires_at);
CREATE INDEX IF NOT EXISTS guest_grant_order ON guest_order_grant (order_id);

CREATE TABLE IF NOT EXISTS guest_request_limit (
    bucket bytea PRIMARY KEY,
    reset_at timestamptz NOT NULL,
    hits integer NOT NULL
);
CREATE INDEX IF NOT EXISTS guest_limit_expiry ON guest_request_limit (reset_at);
