-- T1 时间统一批1（止血）：平台时区 config 座位
-- 用户 2026-12-13 定案：时刻 bigint epoch 秒、平台时区 config
-- （默认 Asia/Shanghai，等价现行 +8，上线零漂移）、API 出参统一秒。
-- 部署顺序：先跑本迁移再上后端（后端缺行时回落默认 +8，可容忍反序，
-- 但 admin 保存 platformTimezone 前须有此行或由保存链先删后插自建）。
-- 幂等：已存在同 biz_code 行不覆盖（运营改值不回滚）。
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
update_time, update_by_id, update_by_name, is_del)
SELECT 'platformTimezone', 'Asia/Shanghai',
EXTRACT(EPOCH FROM now())::bigint, 0, 'system',
EXTRACT(EPOCH FROM now())::bigint, 0, 'system', 0
WHERE NOT EXISTS (
SELECT 1 FROM config WHERE biz_code = 'platformTimezone' AND (is_del = 0 OR is_del IS NULL)
);
