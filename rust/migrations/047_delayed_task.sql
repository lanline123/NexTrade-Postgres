-- 通用延迟任务落库 + 补偿扫描（v6 优化3 模型借鉴，我方 Rust 实现）。
-- 替代内存假 MQ：任务先落库，scheduler 周期领取到期任务在进程内分发；
-- 失败退避重试（5 分钟翻倍、上限 1 小时），超过上限转死信保留待人工处理；
-- 执行中超时（实例中断）由补偿扫描重置。幂等：全部 IF NOT EXISTS，
-- 可重复执行。生产 auto_migrate=false，部署时先执行本 SQL 再发后端。
BEGIN;

CREATE TABLE IF NOT EXISTS delayed_task (
    id             bigserial PRIMARY KEY,
    task_type      varchar(128) NOT NULL DEFAULT '',  -- 任务类型（分发键）
    biz_key        varchar(128) NOT NULL DEFAULT '',  -- 业务幂等键（空=不去重）
    payload        jsonb        NOT NULL DEFAULT '{}'::jsonb,
    status         smallint     NOT NULL DEFAULT 0,   -- 0待执行 1执行中 2完成 3失败待重试 4取消 5死信
    execute_time   bigint       NOT NULL DEFAULT 0,   -- 计划执行时间（epoch 秒）
    dispatch_count integer      NOT NULL DEFAULT 0,   -- 领取/分发次数
    fail_count     integer      NOT NULL DEFAULT 0,   -- 失败次数
    last_error     varchar(500) NOT NULL DEFAULT '',
    add_time       bigint       NOT NULL DEFAULT 0,
    update_time    bigint       NOT NULL DEFAULT 0
);

-- 同类型同业务键同时只允许一条未终结任务（schedule 去重）。
CREATE UNIQUE INDEX IF NOT EXISTS uq_delayed_task_active_biz
    ON delayed_task (task_type, biz_key)
    WHERE biz_key <> '' AND status IN (0, 1, 3);

-- 补偿扫描领取：按状态 + 到期时间。
CREATE INDEX IF NOT EXISTS idx_delayed_task_due
    ON delayed_task (status, execute_time);

COMMIT;
