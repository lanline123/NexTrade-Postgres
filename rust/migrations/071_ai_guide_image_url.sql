-- AI 导购带图消息图片 URL（多形式咨询 AI3 子线3，
-- 对照 AiVisionService：买家图片进 AI 理解）。
-- 迁移 071（AI 客服补齐波统一编号，部署须先于后端——
-- guide 引擎消息查询已带 image_url 列，先发后端会使会话历史读空）。
-- 仅买家带图消息（role=1）写值；图只在带图轮进模型，历史轮次
-- 只留文字注记（引擎口径），本列供回显与转人工摘要。
ALTER TABLE ai_guide_message
    ADD COLUMN IF NOT EXISTS image_url VARCHAR(2000);

COMMENT ON COLUMN ai_guide_message.image_url IS
    '买家带图消息的图片 URL（多形式咨询）；非图片消息为 NULL';
