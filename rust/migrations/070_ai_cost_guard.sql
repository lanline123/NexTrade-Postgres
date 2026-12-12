-- AI 成本守卫（能力批 AI3 子线2，AiCostGuard 口径）
-- 迁移 070（AI 客服补齐波统一编号）。无新表/新列：预算配置复用
-- config.aiGuideSettings JSON 成本键（默认 0 = 不限），判定按
-- ai_usage 台账聚合（scene IN guide/kefu/translate/reception）。
-- 本迁移只补聚合索引与 scene 口径注释；未执行时守卫仍可工作
-- （走既有 idx_ai_usage_scene_user_time / idx_ai_usage_shop），
-- 部署顺序不敏感，建议随后端同批执行。
CREATE INDEX IF NOT EXISTS idx_ai_usage_scene_time
ON ai_usage (scene, create_time DESC);
COMMENT ON COLUMN ai_usage.scene IS
'场景：admin=运营助手 / guide=买家导购 / kefu=AI帮回 / translate=消息翻译（token列记字符数）/ reception=AI接待';
