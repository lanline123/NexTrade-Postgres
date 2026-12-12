-- 店铺 AI 数据/试聊（AI-11 补缺）：ai_kefu_config 增 extra_settings
-- JSON 列，shopData 四类开关存于其 shopData 键（v6 AiKefuExtras 同形）。
-- 迁移号 082 为占位（main 现至 074，staging 已有 081 等在途），合并时
-- 按合并队列顺序重编号；部署须先 SQL 后后端。可重复执行。
ALTER TABLE ai_kefu_config ADD COLUMN IF NOT EXISTS extra_settings TEXT NOT NULL DEFAULT '';
