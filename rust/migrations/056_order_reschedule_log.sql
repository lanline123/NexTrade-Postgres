-- 预约/自提改约（原版有·v5.8.67）：改约日志表。
-- 056（合并时统一编号，055-062 顺延）。
-- 用途：①改约次数计数源（每单每类行数，kind 1=预约 2=自提）；
-- ②改约审计（旧值→新值、操作买家）。与占用换占/自提时间更新同事务写入。
-- 幂等：IF NOT EXISTS，可重复执行。生产 auto_migrate=false，
-- 部署时先执行本 SQL 再发后端（后端对缺表 fail-closed：改约动作不下发）。
BEGIN;

CREATE TABLE IF NOT EXISTS order_reschedule_log (
id serial PRIMARY KEY,
order_id integer NOT NULL DEFAULT 0,
kind smallint NOT NULL DEFAULT 0, -- 1 预约改约 / 2 自提改约
old_value varchar(128) NOT NULL DEFAULT '',
new_value varchar(128) NOT NULL DEFAULT '',
user_id integer NOT NULL DEFAULT 0, -- 操作买家
add_time integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_order_reschedule_log_order
ON order_reschedule_log (order_id, kind);

COMMIT;
