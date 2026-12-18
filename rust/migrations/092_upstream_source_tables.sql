-- 092: 上游货源六表 + product_sku.card_group_id 补迁移。
--
-- 根因：2026-12-09 上游货源建表 SQL 只落在 rust/deploy/pg/
-- （2026-12-09_upstream_source.sql / 2026-12-09_sku_card_group.sql），
-- 未进 rust/migrations 编号序列；shop.recy.cc 库由 2026-12-13 备份恢复
-- + 075-091 迁移补齐，两份 deploy/pg SQL 从未在该库执行。现网库无
-- upstream_source / upstream_product / product_source_binding /
-- upstream_order_log / upstream_fulfillment_link /
-- upstream_fulfillment_submission 六表，product_sku 亦无 card_group_id
-- 列，admin 上游货源页三区接口（sources/products/orders）查询缺表，
-- 统一报「系统繁忙，请稍后重试」。
--
-- 本迁移把两份 SQL 原样收编进编号序列（仅去掉 BEGIN/COMMIT 包裹，
-- 表结构/索引与原文件逐字一致）。幂等：CREATE TABLE/INDEX IF NOT
-- EXISTS、ADD COLUMN IF NOT EXISTS，可重复执行；已建表的库执行无副作用。
-- 部署顺序：先 SQL 后后端（或同批），执行后登记 sys_schema_migration
-- （sha256 以落仓文件为准）。

-- 2026-12-09: Shop Bot 上游货源对接（我方新增）。
-- 方案：~/workspace/goals/downstream-product-sharing-api/files/shop-bot货源对接方案.md
-- 时间列统一 bigint Unix 秒（epoch 秒，2026-12-18 由 integer 改 bigint 对齐时间列 lint）；金额 numeric；API Key 与交付内容 AES-256-GCM
-- 密文存（services::ai::vault，主密钥走服务器环境变量），库里不落明文。

-- 货源配置（多上游）：一个 Shop Bot 账号 = 一行
CREATE TABLE IF NOT EXISTS upstream_source (
    id                      serial PRIMARY KEY,
    name                    varchar(100)  NOT NULL DEFAULT '',
    source_type             varchar(32)   NOT NULL DEFAULT 'shop_bot',
    base_url                varchar(255)  NOT NULL DEFAULT '',
    api_key_enc             text          NOT NULL DEFAULT '',
    api_key_nonce           varchar(64)   NOT NULL DEFAULT '',
    enabled                 smallint      NOT NULL DEFAULT 1,
    sync_interval_mins      integer       NOT NULL DEFAULT 30,
    balance_alert_threshold numeric(18,4) NOT NULL DEFAULT 0,
    balance_vnd             numeric(18,4) NOT NULL DEFAULT 0,
    balance_usdt            numeric(18,4) NOT NULL DEFAULT 0,
    rate_vnd                numeric(18,4) NOT NULL DEFAULT 0,
    last_sync_time          bigint       NOT NULL DEFAULT 0,
    add_time                bigint       NOT NULL DEFAULT 0,
    update_time             bigint       NOT NULL DEFAULT 0
);

-- 货源表：上游产品全量镜像（含 stock=0 无货产品，不做过滤）
-- status：1 有货 / 2 无货 / 3 失效（上游列表消失）
CREATE TABLE IF NOT EXISTS upstream_product (
    id                  serial PRIMARY KEY,
    source_id           integer       NOT NULL,
    upstream_product_id varchar(64)   NOT NULL,
    name                varchar(255)  NOT NULL DEFAULT '',
    name_zh             varchar(255)  NOT NULL DEFAULT '',
    name_zh_source      smallint      NOT NULL DEFAULT 0,
    description         text          NOT NULL DEFAULT '',
    description_zh      text          NOT NULL DEFAULT '',
    desc_zh_source      smallint      NOT NULL DEFAULT 0,
    price_vnd           numeric(18,4) NOT NULL DEFAULT 0,
    price_usdt          numeric(18,4) NOT NULL DEFAULT 0,
    stock               integer       NOT NULL DEFAULT 0,
    status              smallint      NOT NULL DEFAULT 2,
    enabled             smallint      NOT NULL DEFAULT 1,
    last_synced_at      bigint       NOT NULL DEFAULT 0,
    add_time            bigint       NOT NULL DEFAULT 0,
    update_time         bigint       NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_upstream_product ON upstream_product (source_id, upstream_product_id);
CREATE INDEX IF NOT EXISTS idx_upstream_product_source ON upstream_product (source_id, status);

-- 规格绑定：一个绑定 = 一个规格选项 = 一个 product_sku（source_binding_id 即本表 id）
-- fulfillment_type：stock 即时库存型 / buff 填单服务型
-- fulfillment_mode：immediate 付款后立即提交 / link 履约链接模式（仅 buff）
CREATE TABLE IF NOT EXISTS product_source_binding (
    id               serial PRIMARY KEY,
    product_id       integer       NOT NULL,
    sku_id           integer       NOT NULL DEFAULT 0,
    upstream_product_id integer    NOT NULL,
    display_name     varchar(255)  NOT NULL DEFAULT '',
    sale_price       numeric(12,2) NOT NULL DEFAULT 0,
    sort             integer       NOT NULL DEFAULT 0,
    enabled          smallint      NOT NULL DEFAULT 1,
    fulfillment_type varchar(16)   NOT NULL DEFAULT 'stock',
    fulfillment_mode varchar(16)   NOT NULL DEFAULT 'immediate',
    quota_field      varchar(64)   NOT NULL DEFAULT 'quantity',
    quota_per_unit   numeric(18,4) NOT NULL DEFAULT 0,
    link_valid_days  integer       NOT NULL DEFAULT 0,
    form_schema      jsonb         NOT NULL DEFAULT '{}'::jsonb,
    submit_template  jsonb         NOT NULL DEFAULT '{}'::jsonb,
    result_mapping   jsonb         NOT NULL DEFAULT '{}'::jsonb,
    add_time         bigint       NOT NULL DEFAULT 0,
    update_time      bigint       NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_binding_product ON product_source_binding (product_id, sort);
CREATE INDEX IF NOT EXISTS idx_binding_sku ON product_source_binding (sku_id);
CREATE INDEX IF NOT EXISTS idx_binding_upstream ON product_source_binding (upstream_product_id);

-- 采购/履约日志：一行 = 一个订单行的一次上游履约
-- status：awaiting_payment / pending_purchase / purchasing / processing /
--         completed / failed / manual
-- quota_total 仅 link 模式用（总额度 = 购买件数 × quota_per_unit）
CREATE TABLE IF NOT EXISTS upstream_order_log (
    id                 serial PRIMARY KEY,
    local_order_id     integer       NOT NULL,
    local_order_sn     varchar(64)   NOT NULL DEFAULT '',
    order_item_id      integer       NOT NULL DEFAULT 0,
    user_id            integer       NOT NULL DEFAULT 0,
    binding_id         integer       NOT NULL DEFAULT 0,
    source_id          integer       NOT NULL DEFAULT 0,
    upstream_product_id varchar(64)  NOT NULL DEFAULT '',
    fulfillment_type   varchar(16)   NOT NULL DEFAULT 'stock',
    fulfillment_mode   varchar(16)   NOT NULL DEFAULT 'immediate',
    quantity           integer       NOT NULL DEFAULT 1,
    currency           varchar(8)    NOT NULL DEFAULT 'usdt',
    cost_amount        numeric(18,4) NOT NULL DEFAULT 0,
    status             varchar(24)   NOT NULL DEFAULT 'awaiting_payment',
    form_values        jsonb         NOT NULL DEFAULT '{}'::jsonb,
    orders_text        text          NOT NULL DEFAULT '',
    batch_id           varchar(128)  NOT NULL DEFAULT '',
    upstream_order_group varchar(128) NOT NULL DEFAULT '',
    items_enc          text          NOT NULL DEFAULT '',
    items_nonce        varchar(64)   NOT NULL DEFAULT '',
    result_text        text          NOT NULL DEFAULT '',
    error_en           text          NOT NULL DEFAULT '',
    error_zh           text          NOT NULL DEFAULT '',
    quota_total        numeric(18,4) NOT NULL DEFAULT 0,
    retry_count        integer       NOT NULL DEFAULT 0,
    add_time           bigint       NOT NULL DEFAULT 0,
    update_time        bigint       NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_upstream_log_item ON upstream_order_log (local_order_id, order_item_id);
CREATE INDEX IF NOT EXISTS idx_upstream_log_status ON upstream_order_log (status, id);
CREATE INDEX IF NOT EXISTS idx_upstream_log_order ON upstream_order_log (local_order_id);

-- 履约链接（link 模式）：token 只存 SHA-256 摘要 + AES 密文（供订单详情向买家回显）
CREATE TABLE IF NOT EXISTS upstream_fulfillment_link (
    id           serial PRIMARY KEY,
    order_log_id integer      NOT NULL,
    order_id     integer      NOT NULL DEFAULT 0,
    user_id      integer      NOT NULL DEFAULT 0,
    token_hash   varchar(64)  NOT NULL DEFAULT '',
    token_enc    text         NOT NULL DEFAULT '',
    token_nonce  varchar(64)  NOT NULL DEFAULT '',
    status       smallint     NOT NULL DEFAULT 1,
    expires_at   bigint      NOT NULL DEFAULT 0,
    add_time     bigint      NOT NULL DEFAULT 0,
    update_time  bigint      NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_fulfill_link_log ON upstream_fulfillment_link (order_log_id);
CREATE UNIQUE INDEX IF NOT EXISTS uk_fulfill_link_token ON upstream_fulfillment_link (token_hash);

-- 履约链接内的每笔提交（一笔提交可多行、共用一个 batch_id；逐行回写状态）
-- status：processing / completed / failed / manual
CREATE TABLE IF NOT EXISTS upstream_fulfillment_submission (
    id           serial PRIMARY KEY,
    link_id      integer       NOT NULL,
    order_log_id integer       NOT NULL DEFAULT 0,
    line_no      integer       NOT NULL DEFAULT 0,
    form_values  jsonb         NOT NULL DEFAULT '{}'::jsonb,
    orders_text  text          NOT NULL DEFAULT '',
    quota_used   numeric(18,4) NOT NULL DEFAULT 0,
    batch_id     varchar(128)  NOT NULL DEFAULT '',
    status       varchar(24)   NOT NULL DEFAULT 'processing',
    result_text  text          NOT NULL DEFAULT '',
    error_en     text          NOT NULL DEFAULT '',
    error_zh     text          NOT NULL DEFAULT '',
    submitted_at bigint       NOT NULL DEFAULT 0,
    started_at   bigint       NOT NULL DEFAULT 0,
    finished_at  bigint       NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_fulfill_sub_link ON upstream_fulfillment_submission (link_id, id);
CREATE INDEX IF NOT EXISTS idx_fulfill_sub_status ON upstream_fulfillment_submission (status, id);
CREATE INDEX IF NOT EXISTS idx_fulfill_sub_batch ON upstream_fulfillment_submission (batch_id);

-- 2026-12-09: 卡券组下沉到 SKU 级（卡券组 × 上游绑定「双层对称」改造，我方新增）。
-- product_sku.card_group_id：SKU 级卡券组，0 = 未挂、回落商品级
-- product.card_group_id；> 0 时该规格的订单行优先从此组发卡。
-- 口径与 product_sku.is_inquiry 两级模型对称（SKU 级优先、商品级回落）。
-- 幂等：ADD COLUMN IF NOT EXISTS，可重复执行。

ALTER TABLE product_sku ADD COLUMN IF NOT EXISTS card_group_id integer NOT NULL DEFAULT 0;
