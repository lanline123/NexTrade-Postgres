-- AI 自动接待（AI 客服补齐线 AI1，）
-- 迁移 068（AI 客服补齐波统一编号），部署须先于后端。
-- 平台级设置存 config.aiReceptionSettings JSON（默认关，无种子行即关）；
-- 店铺级覆盖 ai_kefu_config 按 shop_id 一行（字段为空继承平台）。
-- im_conversation 增 AI 周期列；ai_reception_log 记每次判定（含不接原因），
-- 解决 v6 存量会话冷却静默不接管无提示问题。
CREATE TABLE IF NOT EXISTS ai_kefu_config (
shop_id INTEGER PRIMARY KEY,
enabled SMALLINT,
reception_mode VARCHAR(16),
fallback_no_agent SMALLINT NOT NULL DEFAULT 1,
cooldown_minutes INTEGER,
create_time BIGINT NOT NULL DEFAULT 0,
update_time BIGINT NOT NULL DEFAULT 0
);
ALTER TABLE im_conversation ADD COLUMN IF NOT EXISTS ai_status SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE im_conversation ADD COLUMN IF NOT EXISTS ai_cycle_start BIGINT NOT NULL DEFAULT 0;
ALTER TABLE im_conversation ADD COLUMN IF NOT EXISTS ai_miss_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE im_conversation ADD COLUMN IF NOT EXISTS ai_handoff_reason VARCHAR(64) NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS ai_reception_log (
id BIGSERIAL PRIMARY KEY,
shop_id INTEGER NOT NULL DEFAULT 0,
conversation_id INTEGER NOT NULL DEFAULT 0,
decision VARCHAR(64) NOT NULL,
mode VARCHAR(16) NOT NULL DEFAULT '',
create_time BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ai_reception_log_conv
ON ai_reception_log (conversation_id, create_time);
CREATE INDEX IF NOT EXISTS idx_ai_reception_log_shop
ON ai_reception_log (shop_id, create_time);
