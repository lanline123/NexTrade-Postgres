//! AI 共享层（2026-11-21 随买家导购立项建立）。
//!
//! 渠道注册表、密钥库、上游调用与用量台账原先只存在于 admin 二进制的运营
//! 助手引擎里（以管理员身份 `AiTenant` 为上下文）。买家导购（public 二进制）
//! 需要同一套底座，故下沉到 services：
//! - `vault`：AES-256-GCM 密钥库（自 admin 整文件迁入，代码不变）；
//! - `channel`：渠道/模型解析与密钥读取（作用域以 owner_shop_id 参数化）；
//! - `upstream`：OpenAI 兼容上游流式调用（连接重试 + SSE 解析）；
//! - `usage`：用量台账写入（admin/guide 双场景维度）；
//! - `guide`：买家导购引擎（只读工具 + 价格红线 + 三级预算熔断）；
//! - `kefu`：AI 智能客服（转人工/退款代办/AI 帮回/消息翻译）；
//! - `reception`：AI 自动接待（两级开关/三档模式/转人工条件/决策日志）；
//! - `session`：AI 客服买家会话面（session/feedback/留言二选一/orders，B-AI）；
//! - `knowledge`：AI 客服知识库（平台/店铺两级条目/检索注入/命中可溯）；
//! - `cost_guard`：成本守卫 + 分钟限流（平台/店铺日月预算、
//!   账号/店铺限流，超限降级转人工；接待线复用同一接口）；
//! - `multimodal`：多形式咨询（语音转写 + 图片理解，能力标记判定）。
//!
//! admin 运营助手改为调用本层，行为不变（见各模块的口径注记）。

pub mod channel;
pub mod cost_guard;
pub mod guide;
pub mod kefu;
mod embedding;
pub mod policy;
pub mod knowledge;
pub mod multimodal;
pub mod reception;
pub mod records;
pub mod session;
pub mod unmatched;
pub mod shop_data;
pub mod trial;
pub mod upstream;
pub mod usage;
pub mod vault;

/// 当前 Unix 秒（本地各 AI 表的 create_time/update_time 口径：epoch 秒）。
#[must_use]
pub fn now_secs() -> i64 {
    nextrade_core::time::now_seconds()
}
