-- 支付/退款事件 outbox 表补建（我方新增）—— 2027-01-01。
-- 原建表脚本 rust/deploy/pg/2026-12-10_pay_outbox_event.sql 未进编号迁移，
-- shop 迁站时漏执行，worker 每 5 秒报缺表走降级路径。本迁移幂等补建：
-- pay_settle 支付结算 / refund_settle 退款累加 / refund_execute 退款执行 /
-- stock_restore 取消库存回补。状态 0 待处理 / 1 处理中 / 2 已完成 / 3 死信。
CREATE TABLE IF NOT EXISTS pay_outbox_event (
    event_id       BIGSERIAL PRIMARY KEY,
    event_type     VARCHAR(32)  NOT NULL,
    event_key      VARCHAR(191) NOT NULL,
    payload        JSONB        NOT NULL DEFAULT '{}'::jsonb,
    status         SMALLINT     NOT NULL DEFAULT 0,
    attempts       INTEGER      NOT NULL DEFAULT 0,
    next_attempt_at BIGINT      NOT NULL DEFAULT 0,
    locked_at      BIGINT,
    last_error     TEXT,
    created_at     BIGINT       NOT NULL,
    updated_at     BIGINT       NOT NULL,
    finished_at    BIGINT
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pay_outbox_event_key ON pay_outbox_event (event_key);
CREATE INDEX IF NOT EXISTS idx_pay_outbox_event_due ON pay_outbox_event (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_pay_outbox_event_type_status ON pay_outbox_event (event_type, status);
COMMENT ON TABLE pay_outbox_event IS '支付/退款事件 outbox：0 待处理 / 1 处理中 / 2 已完成 / 3 已死信';
