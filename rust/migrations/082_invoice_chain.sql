-- 补缺线 C-INV：发票全链（冲红/更正/作废/归档导出/充值开票复核/开票主体注册表）。
-- 来源：原版有 v6.0.1（InvoiceRedServiceImpl / InvoiceCorrectionServiceImpl /
-- InvoiceRecordExportService / InvoiceRechargeApplyServiceImpl /
-- InvoiceRecheckServiceImpl / InvoiceSellerSubjectServiceImpl）。
-- 编号占位 0XX，合并统一改序（072 起顺延）；部署先执行本 SQL 再发后端。
-- 全部 IF NOT EXISTS，可重复执行。时间列 bigint epoch 秒（新规矩）。
BEGIN;

-- 1. 申请头扩展：来源（订单/充值）、红冲累计、作废、归档、复核、销售主体。
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS source_type smallint NOT NULL DEFAULT 1;
COMMENT ON COLUMN order_invoice.source_type IS '来源：1订单 2充值';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS recharge_order_id integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.recharge_order_id IS '充值单ID（source_type=2）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS seller_subject_id bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.seller_subject_id IS '开票主体ID（invoice_seller_subject，0=配置座位主体）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS red_amount numeric(15,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.red_amount IS '累计已红冲金额';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS red_status smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.red_status IS '红冲状态：0无 1待红冲 2红冲中 3部分红冲 4全部红冲 5红冲失败';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS void_time bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.void_time IS '作废时间（epoch秒，0=未作废）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS void_reason varchar(255) NOT NULL DEFAULT '';
COMMENT ON COLUMN order_invoice.void_reason IS '作废原因';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS archive_status smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.archive_status IS '归档状态：0未归档 1已归档';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS archived_time bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.archived_time IS '归档时间（epoch秒）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS recheck_status smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.recheck_status IS '复核状态：0未复核 1复核通过 2复核异常';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS recheck_time bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN order_invoice.recheck_time IS '复核时间（epoch秒）';
ALTER TABLE order_invoice ADD COLUMN IF NOT EXISTS recheck_note varchar(500) NOT NULL DEFAULT '';
COMMENT ON COLUMN order_invoice.recheck_note IS '复核结论/异常说明';
CREATE INDEX IF NOT EXISTS idx_order_invoice_recharge
    ON order_invoice (recharge_order_id) WHERE recharge_order_id > 0;
CREATE INDEX IF NOT EXISTS idx_order_invoice_red_status
    ON order_invoice (red_status) WHERE red_status > 0;

-- 2. 红冲单：退款触发/更正触发/人工发起，一笔红冲一行；
--    同申请同时只许一笔在途（部分唯一），同退款只建一笔（幂等）。
CREATE TABLE IF NOT EXISTS invoice_red_apply (
    id               bigserial     PRIMARY KEY,
    apply_id         integer       NOT NULL,
    refund_id        integer       NOT NULL DEFAULT 0,
    correction_id    bigint        NOT NULL DEFAULT 0,
    kind             smallint      NOT NULL DEFAULT 1,
    amount           numeric(15,2) NOT NULL DEFAULT 0,
    status           smallint      NOT NULL DEFAULT 1,
    reason_code      varchar(8)    NOT NULL DEFAULT '1',
    reason           varchar(255)  NOT NULL DEFAULT '',
    origin_invoice_no varchar(64)  NOT NULL DEFAULT '',
    red_invoice_no   varchar(64)   NOT NULL DEFAULT '',
    channel_code     varchar(32)   NOT NULL DEFAULT '',
    channel_confirm_id varchar(128) NOT NULL DEFAULT '',
    retry_count      integer       NOT NULL DEFAULT 0,
    last_error       varchar(500)  NOT NULL DEFAULT '',
    operator_id      integer       NOT NULL DEFAULT 0,
    add_time         bigint        NOT NULL DEFAULT 0,
    update_time      bigint        NOT NULL DEFAULT 0
);
COMMENT ON TABLE invoice_red_apply IS '发票红冲单：kind 1退款红冲 2更正红冲 3人工红冲；status 1待红冲 2红冲中 3已红冲 4失败 5已取消';
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_red_active
    ON invoice_red_apply (apply_id) WHERE status IN (1, 2);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_red_refund
    ON invoice_red_apply (refund_id) WHERE refund_id > 0 AND status <> 5;
CREATE INDEX IF NOT EXISTS idx_invoice_red_apply ON invoice_red_apply (apply_id, id DESC);

-- 3. 更正单：已开票信息有误 → 更正申请 → 审核 → 红冲原票 + 按更正后信息重开。
CREATE TABLE IF NOT EXISTS invoice_correction (
    id           bigserial    PRIMARY KEY,
    apply_id     integer      NOT NULL,
    status       smallint     NOT NULL DEFAULT 1,
    reason       varchar(255) NOT NULL DEFAULT '',
    changes      jsonb        NOT NULL DEFAULT '{}'::jsonb,
    new_apply_id integer      NOT NULL DEFAULT 0,
    operator_id  integer      NOT NULL DEFAULT 0,
    add_time     bigint       NOT NULL DEFAULT 0,
    update_time  bigint       NOT NULL DEFAULT 0
);
COMMENT ON TABLE invoice_correction IS '发票更正单：status 1待审核 2已驳回 3红冲中 4已重开 5已失效';
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_correction_active
    ON invoice_correction (apply_id) WHERE status IN (1, 3);
CREATE INDEX IF NOT EXISTS idx_invoice_correction_apply ON invoice_correction (apply_id, id DESC);

-- 4. 开票主体注册表：平台/店铺销售主体多主体，默认主体唯一（每店铺一默认）。
CREATE TABLE IF NOT EXISTS invoice_seller_subject (
    id           bigserial     PRIMARY KEY,
    shop_id      bigint        NOT NULL DEFAULT 0,
    name         varchar(128)  NOT NULL DEFAULT '',
    tax_no       varchar(64)   NOT NULL DEFAULT '',
    address      varchar(255)  NOT NULL DEFAULT '',
    phone        varchar(64)   NOT NULL DEFAULT '',
    bank         varchar(128)  NOT NULL DEFAULT '',
    account      varchar(128)  NOT NULL DEFAULT '',
    tax_code     varchar(64)   NOT NULL DEFAULT '',
    tax_name     varchar(128)  NOT NULL DEFAULT '',
    tax_rate     numeric(8,4)  NOT NULL DEFAULT 0.13,
    is_default   smallint      NOT NULL DEFAULT 0,
    status       smallint      NOT NULL DEFAULT 1,
    add_time     bigint        NOT NULL DEFAULT 0,
    update_time  bigint        NOT NULL DEFAULT 0
);
COMMENT ON TABLE invoice_seller_subject IS '开票主体注册表：shop_id 0=平台主体；status 1启用 0停用';
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_subject_default
    ON invoice_seller_subject (shop_id) WHERE is_default = 1 AND status = 1;
CREATE INDEX IF NOT EXISTS idx_invoice_subject_shop ON invoice_seller_subject (shop_id, status);

-- 5. 操作日志：红冲/更正/作废/归档/复核全链留痕（照 v6 InvoiceOperationLog）。
CREATE TABLE IF NOT EXISTS invoice_operation_log (
    id          bigserial    PRIMARY KEY,
    apply_id    integer      NOT NULL,
    action      varchar(64)  NOT NULL DEFAULT '',
    operator_id integer      NOT NULL DEFAULT 0,
    detail      varchar(1000) NOT NULL DEFAULT '',
    add_time    bigint       NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_invoice_op_log_apply ON invoice_operation_log (apply_id, id DESC);

COMMIT;
