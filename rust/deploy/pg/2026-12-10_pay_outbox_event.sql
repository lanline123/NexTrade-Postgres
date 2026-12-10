-- 支付/退款事件 outbox 表（我方新增）—— 2026-12-10。
--
-- 来源：PR #6 §4 PAY-001 / §2 整改 4、PR #7 §5、PR #8 §4（INV-6）三份
-- 审计点名的同一笔架构欠账：回调/退款/取消事件此前来即当场处理，
-- 缺持久化事件队列与状态收口。本表承载四类事件：
--   pay_settle    支付成功待结算（与 paylog 置已付同一事务落库）
--   refund_settle 退款回调成功待累加 paylog.refund_amount（同上）
--   refund_execute 退款执行任务（审核/自动/买家取消三条决策路径）
--   stock_restore 取消订单库存回补（与订单取消流转同一事务落库）
-- 事件状态机：0 待处理 → 1 处理中（认领租约 + attempts 围栏）→
-- 2 已完成 / 失败回 0 按退避重试，attempts ≥ 10 转 3 已死信待人工重放。
-- 设计文档：工作区 outbox-statemachine/design/DESIGN.md。
--
-- ⚠️ 本文件**未执行**。部署含 outbox 代码的二进制时应在部署窗口内
-- 执行本迁移。代码侧已做降级：本表不存在（SQLSTATE 42P01）时，
-- 支付/退款/取消链路自动回落迁移前行为（单语句更新 + 内联执行，
-- worker 轮次仅记日志），故二进制先行上线不中断支付；本迁移执行
-- 后 outbox 自动生效，无需再发版。
--
-- 回滚：DROP TABLE IF EXISTS pay_outbox_event;（表为纯新增，无存量
-- 数据依赖；回滚后代码自动走降级路径）。
--
-- 类型口径（本仓现行）：时间列用 epoch 秒 BIGINT；金额不入本表
-- （refund_settle 的金额在 payload JSONB 内以字符串承载，执行时
-- 按 Decimal 解析）。

BEGIN;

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

CREATE UNIQUE INDEX IF NOT EXISTS uq_pay_outbox_event_key
    ON pay_outbox_event (event_key);

CREATE INDEX IF NOT EXISTS idx_pay_outbox_event_due
    ON pay_outbox_event (status, next_attempt_at);

CREATE INDEX IF NOT EXISTS idx_pay_outbox_event_type_status
    ON pay_outbox_event (event_type, status);

COMMENT ON TABLE pay_outbox_event IS '支付/退款事件 outbox（PR6 PAY-001 / PR7 §5 / PR8 INV-6）：0 待处理 / 1 处理中 / 2 已完成 / 3 已死信';
COMMENT ON COLUMN pay_outbox_event.event_key IS '幂等键（唯一）：pay_settle:{pay_sn}:{transaction_id} / refund_settle:{paylog_refund_id} / refund_execute:{refund_id} / stock_restore:{order_id}:{item_id}';
COMMENT ON COLUMN pay_outbox_event.attempts IS '认领次数，兼作认领围栏（fencing）：complete/release 必须带认领时的 attempts 值才生效';

COMMIT;
