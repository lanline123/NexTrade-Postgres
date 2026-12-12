-- AI 智能客服退款代办确认卡（能力批 C2-A，）
-- 迁移 050（能力批 C2 合并统一编号），部署须先于后端。
-- 一次性令牌：status pending → submitted/dismissed/failed，30 分钟过期；
-- 原子 UPDATE 消费防并发重放。aftersale_id 回填既有售后单号。
CREATE TABLE IF NOT EXISTS ai_kefu_agent_confirm (
confirm_id VARCHAR(64) PRIMARY KEY,
user_id INTEGER NOT NULL,
shop_id INTEGER NOT NULL DEFAULT 0,
order_id INTEGER NOT NULL,
action VARCHAR(32) NOT NULL DEFAULT 'refund',
status VARCHAR(16) NOT NULL DEFAULT 'pending',
aftersale_id INTEGER,
expires_at BIGINT NOT NULL,
create_time BIGINT NOT NULL,
update_time BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_kefu_agent_confirm_user
ON ai_kefu_agent_confirm (user_id, status);
