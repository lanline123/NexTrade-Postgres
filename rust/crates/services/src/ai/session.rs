//! AI 客服买家会话面（B-AI 补口线，AiSessionController）。
//!
//! 补齐移动端组件群（U-AI）缺的后端接口，路径按我方挂载口径适配
//! （v6 `/im/ai/*` → 我方 `/ai/*`，与既有 `/ai/kefu/*` 同座位）：
//! - `GET /ai/session`：欢迎卡/快捷入口/服务时间/客服形象/接待态下发
//! （AiSessionVO 形状照 v6，含一期字段 aiActive/aiName/aiAvatar/faqs）；
//! - `POST /ai/feedback`：AI 回复有帮助/没帮助（extend.feedback 落位 +
//! ai_message_feedback 台账，down 记未匹配问题供知识库补齐）；
//! - `POST /ai/leaveMessage` / `POST /ai/continueBot`：没人在线卡片
//! 二选一（ai_leave_message 状态机，重复选择 409 照 v6）；
//! - `GET /ai/orders`：本店近 90 天订单（AiOrderVO 形状照 v6，
//! limit 默认 3 最多 10，状态只收 0/1/2/5）。
//!
//! 与 v6 的口径差异（我方接待模型更简，明示）：
//! - v6 session 进店即 ensureCycle 建会话/开周期；我方接待周期由买家
//! 首条消息的 pre_decide 开启，session 只读下发、不建会话不写库
//! （conversationId 可为 null，前端发首条消息后回拉即可）；
//! - ai_status 三值：0 未接待/人工、1 AI 接待中、2 已转人工待接入
//! （v6 同）；ai_leave_message：0 无、1 没人在线卡待选、2 已留言；
//! - 形象/服务时间：平台 config JSON（botName/botAvatar/humanHours/
//! serviceTimeShow）+ 店铺 ai_kefu_config 列覆盖，无配置座位时
//! bot 名回落「AI客服」、服务时间不展示（不伪造）；
//! - 欢迎问题取知识库启用条目（本店优先+平台，最多 6 条），
//! v6 为独立 welcomeQuestions 配置，我方复用知识库不另建一套。

use std::sync::Arc;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;
use serde::Serialize;
use serde_json::{json, Value};

use super::kefu::AiKefuService;
use super::reception::AiReceptionService;
use super::{channel, guide};

/// 没人在线卡待选（ai_leave_message）。
pub const LEAVE_PENDING: i32 = 1;
/// 已留言待客服上线（ai_leave_message）。
pub const LEAVE_LEFT: i32 = 2;
/// orders 近 90 天窗口（秒）。
const ORDER_RANGE_SECS: i64 = 90 * 24 * 3600;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSessionVO {
pub conversation_id: Option<i32>,
pub ai_enabled: bool,
pub bot: BotVO,
pub greeting: String,
pub welcome_message: Option<Value>,
pub quick_entries: Vec<Value>,
pub service_time: ServiceTimeVO,
pub reception: ReceptionVO,
pub capabilities: CapabilitiesVO,
pub ai_active: bool,
pub ai_name: String,
pub ai_avatar: String,
pub faqs: Vec<Value>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotVO {
pub name: String,
pub avatar: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceTimeVO {
pub show: bool,
pub human_hours: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceptionVO {
/// bot / queue / human / offline / waiting / none（照 v6）。
pub state: String,
pub queue_ahead: i32,
pub servant: Option<Value>,
}

impl Default for ReceptionVO {
fn default() -> Self {
Self {
state: "none".to_string(),
queue_ahead: 0,
servant: None,
}
}
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapabilitiesVO {
pub voice_input: bool,
pub image_send: bool,
pub image_understand: bool,
}

/// 会话行（接待判定所需列；ai_* 列未迁移时查询失败按无会话处理）。
struct ConvRow {
id: i32,
user_id: i32,
shop_id: i32,
status: i32,
last_servant_id: i32,
ai_status: i32,
ai_leave_message: i32,
ai_cycle_start: i64,
}

/// 接待态判定（纯函数，照 v6 reception() 语义适配我方三值 ai_status）。
#[must_use]
pub fn reception_state(conv: Option<&ConvRow>, ai_active: bool) -> &'static str {
let Some(c) = conv else { return "none"};
if c.status == 2 {
return "none";
}
if c.status == 1 && c.last_servant_id > 0 {
return "human";
}
if c.ai_status == 1 {
return if ai_active { "bot"} else { "queue"};
}
if c.ai_status == 2 {
return match c.ai_leave_message {
LEAVE_PENDING => "offline",
LEAVE_LEFT => "waiting",
_ => "queue",
};
}
"waiting"
}

/// 快捷入口（照 v6 quickEntries 预置组：查订单/查物流/退换货/转人工；
/// 自定义入口无配置座位不下发，不伪造）。
#[must_use]
pub fn quick_entries() -> Vec<Value> {
vec![
json!({"code": "order", "preset": true, "text": "查订单",
"action": {"type": "send", "sendText": "查订单"}}),
json!({"code": "logistics", "preset": true, "text": "查物流",
"action": {"type": "send", "sendText": "查物流"}}),
json!({"code": "aftersale", "preset": true, "text": "退换货",
"action": {"type": "send", "sendText": "退换货"}}),
json!({"code": "handoff", "preset": true, "text": "转人工",
"action": {"type": "handoff"}}),
]
}

/// 订单状态买家文案（照 v6 buyerStatus + 售后中覆盖）。
#[must_use]
pub fn order_status_name(status: i32, in_aftersale: bool) -> &'static str {
if in_aftersale {
return "售后中";
}
match status {
0 => "待付款",
1 => "待发货",
2 => "待收货",
3 => "已取消",
4 => "已失效",
5 => "已完成",
_ => "处理中",
}
}

/// orders limit 钳制（默认 3、1..=10，照 v6）。
#[must_use]
pub fn clamp_order_limit(limit: Option<i32>) -> i64 {
i64::from(limit.unwrap_or(3).clamp(1, 10))
}

pub struct AiSessionService {
repos: Arc<Repositories>,
}

impl AiSessionService {
#[must_use]
pub fn new(repos: Arc<Repositories>) -> Self {
Self { repos}
}

fn pool(&self) -> &sqlx::PgPool {
&self.repos.pool
}

async fn load_conv(
&self,
user_id: i32,
shop_id: i32,
conversation_id: Option<i32>,
) -> Option<ConvRow> {
let row: Option<(i32, i32, i32, i32, i32, i32, i32, i64)> = match conversation_id {
Some(cid) if cid > 0 => sqlx::query_as(
"SELECT id, user_id, shop_id, COALESCE(status,0), COALESCE(last_servant_id,0), \
COALESCE(ai_status,0), COALESCE(ai_leave_message,0), COALESCE(ai_cycle_start,0)::bigint \
FROM im_conversation WHERE id = $1 AND COALESCE(is_delete,0) = 0",
)
.bind(cid)
.fetch_optional(self.pool())
.await
.ok()
.flatten(),
_ => sqlx::query_as(
"SELECT id, user_id, shop_id, COALESCE(status,0), COALESCE(last_servant_id,0), \
COALESCE(ai_status,0), COALESCE(ai_leave_message,0), COALESCE(ai_cycle_start,0)::bigint \
FROM im_conversation WHERE user_id = $1 AND shop_id = $2 \
AND COALESCE(is_delete,0) = 0 ORDER BY id DESC LIMIT 1",
)
.bind(user_id)
.bind(shop_id)
.fetch_optional(self.pool())
.await
.ok()
.flatten(),
};
row.map(
|(id, uid, sid, status, servant, ai_status, leave, cycle)| ConvRow {
id,
user_id: uid,
shop_id: sid,
status,
last_servant_id: servant,
ai_status,
ai_leave_message: leave,
ai_cycle_start: cycle,
},
)
.filter(|c| c.user_id == user_id && c.shop_id == shop_id)
}

async fn ai_available(&self, shop_id: i32) -> bool {
let settings = guide::load_guide_settings(&self.repos).await;
settings.enabled
&& super::policy::Policy::load(&self.repos).await.is_ok_and(|p| p.features.reply)
&& channel::resolve_channel_model(self.pool(), shop_id, None, None)
.await
.is_ok()
}

/// 店铺形象/服务时间覆盖（ai_kefu_config 新列；未迁移/无行回落平台）。
async fn shop_face(&self, shop_id: i32) -> (Option<String>, Option<String>, Option<String>) {
let row: Option<(Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
"SELECT ai_name, ai_avatar, human_hours FROM ai_kefu_config WHERE shop_id = $1",
)
.bind(shop_id)
.fetch_optional(self.pool())
.await
.ok()
.flatten();
row.unwrap_or((None, None, None))
}

async fn faqs(&self, shop_id: i32) -> Vec<Value> {
let rows: Vec<(i64, String)> = sqlx::query_as(
"SELECT id, question FROM ai_knowledge \
WHERE status = 1 AND shop_id IN (0, $1) \
ORDER BY (shop_id = $1) DESC, id ASC LIMIT 6",
)
.bind(shop_id)
.fetch_all(self.pool())
.await
.unwrap_or_default();
rows.into_iter()
.map(|(id, q)| json!({"questionId": id, "question": q}))
.collect()
}

async fn welcome_message(&self, conv: &ConvRow) -> Option<Value> {
let row: Option<(i32, Option<String>, Option<String>, i64)> = sqlx::query_as(
"SELECT id, content, extend, COALESCE(send_time,0)::bigint FROM im_message \
WHERE conversation_id = $1 AND \"type\" = 2 AND status = 1 \
AND send_time >= $2 AND extend LIKE '%\"welcome\":true%' \
ORDER BY id DESC LIMIT 1",
)
.bind(conv.id)
.bind(conv.ai_cycle_start)
.fetch_optional(self.pool())
.await
.ok()
.flatten();
let (id, content, extend, send_time) = row?;
let content_v: Value = content
.as_deref()
.and_then(|c| serde_json::from_str(c).ok())
.unwrap_or_else(|| json!({"messageType": "text", "content": ""}));
Some(json!({
"id": id,
"conversationId": conv.id,
"content": content_v,
"messageType": "text",
"type": 2,
"userId": conv.user_id,
"servantId": 0,
"shopId": conv.shop_id,
"sendTime": send_time,
"extend": extend.unwrap_or_else(|| "{}".to_string()),
}))
}

/// GET /ai/session（只读下发，不建会话；见模块口径注记）。
pub async fn session(
&self,
shop_id: i32,
user_id: i32,
conversation_id: Option<i32>,
) -> Result<AiSessionVO> {
if user_id <= 0 {
return Err(Error::biz(401, "token数据验证失败"));
}
let shop_id = shop_id.max(0);
let reception_svc = AiReceptionService::new(self.repos.clone());
let platform = reception_svc.platform_config().await;
let eff = reception_svc.effective(shop_id).await;
let conv = self.load_conv(user_id, shop_id, conversation_id).await;
let ai_active = conv.as_ref().is_some_and(|c| c.ai_status == 1 && c.status == 1);
let ai_enabled = (eff.enabled && self.ai_available(shop_id).await) || ai_active;

let mut vo = AiSessionVO {
conversation_id: conv.as_ref().map(|c| c.id),
ai_enabled,
reception: ReceptionVO {
state: reception_state(conv.as_ref(), ai_active).to_string(),
queue_ahead: 0,
servant: None,
},
..Default::default()
};
if vo.reception.state == "human" {
if let Some(c) = conv.as_ref() {
let admin: Option<(Option<String>, Option<String>)> = sqlx::query_as(
"SELECT username, avatar FROM admin_user WHERE admin_id = $1 LIMIT 1",
)
.bind(c.last_servant_id)
.fetch_optional(self.pool())
.await
.ok()
.flatten();
let (name, avatar) = admin.unwrap_or((None, None));
vo.reception.servant = Some(json!({
"adminId": c.last_servant_id,
"name": name.unwrap_or_default(),
"avatar": avatar.unwrap_or_default(),
}));
}
}
if!ai_enabled {
return Ok(vo);
}
let (shop_name, shop_avatar, shop_hours) = self.shop_face(shop_id).await;
let bot_name = shop_name
.filter(|s|!s.trim().is_empty())
.unwrap_or_else(|| platform.bot_name.clone());
let bot_avatar = shop_avatar
.filter(|s|!s.trim().is_empty())
.unwrap_or_else(|| platform.bot_avatar.clone());
let human_hours = shop_hours
.filter(|s|!s.trim().is_empty())
.unwrap_or_else(|| platform.human_hours.clone());
vo.bot = BotVO {
name: bot_name.clone(),
avatar: bot_avatar.clone(),
};
vo.ai_name = bot_name;
vo.ai_avatar = bot_avatar;
vo.greeting = eff.welcome_text.clone();
vo.quick_entries = quick_entries();
vo.service_time = ServiceTimeVO {
show: platform.service_time_show &&!human_hours.trim().is_empty(),
human_hours,
};
let status = AiKefuService::new(self.repos.clone())
.status(shop_id, 0)
.await;
vo.capabilities = CapabilitiesVO {
voice_input: status.voice_input,
image_send: true,
image_understand: status.image_understand,
};
if ai_active {
vo.ai_active = true;
vo.faqs = self.faqs(shop_id).await;
if let Some(c) = conv.as_ref() {
vo.welcome_message = self.welcome_message(c).await;
}
}
Ok(vo)
}

/// POST /ai/feedback：只能评价本周期 AI 回复（欢迎语不可评，
/// canFeedback=false 不可评，照 v6）；重复同值幂等返回。
pub async fn feedback(
&self,
user_id: i32,
message_id: i32,
helpful: Option<bool>,
) -> Result<Value> {
let Some(helpful) = helpful else {
return Err(Error::biz(400, "请选择有帮助或没帮助"));
};
if message_id <= 0 {
return Err(Error::biz(400, "请选择有帮助或没帮助"));
}
let row: Option<(i32, i32, i32, i32, i32, Option<String>)> = sqlx::query_as(
"SELECT conversation_id, user_id, shop_id, COALESCE(\"type\",0), \
COALESCE(status,0), extend FROM im_message WHERE id = $1",
)
.bind(message_id)
.fetch_optional(self.pool())
.await
.map_err(|e| Error::Internal(e.to_string()))?;
let Some((conv_id, msg_user, shop_id, msg_type, status, extend_raw)) = row else {
return Err(Error::biz(403, "无权评价该消息"));
};
if msg_user!= user_id {
return Err(Error::biz(403, "无权评价该消息"));
}
let mut extend: Value = extend_raw
.as_deref()
.and_then(|e| serde_json::from_str(e).ok())
.unwrap_or_else(|| json!({}));
let is_ai = extend.get("ai").and_then(Value::as_bool) == Some(true);
if msg_type!= 2
|| status!= 1
||!is_ai
|| extend.get("welcome").and_then(Value::as_bool) == Some(true)
{
return Err(Error::biz(400, "只能评价AI回复，欢迎语不能评价"));
}
if extend.get("canFeedback").and_then(Value::as_bool) == Some(false) {
return Err(Error::biz(400, "这条回答不能评价"));
}
// 本周期校验：会话仍在 AI 接待且周期一致（旧周期评价不串新周期）。
let conv = self.load_conv(user_id, shop_id, Some(conv_id)).await;
let cycle = extend.get("aiCycleStart").and_then(Value::as_i64);
let cycle_ok = conv.as_ref().is_some_and(|c| {
c.ai_status == 1 && cycle.is_none_or(|cy| cy == c.ai_cycle_start)
});
if!cycle_ok {
return Err(Error::biz(400, "本次AI接待已结束，不能修改评价"));
}
let next = if helpful { "up"} else { "down"};
if extend.get("feedback").and_then(Value::as_str) == Some(next) {
return Ok(json!({"feedback": next}));
}
extend["feedback"] = json!(next);
let changed = sqlx::query(
"UPDATE im_message SET extend = $2 WHERE id = $1 AND user_id = $3 \
AND extend IS NOT DISTINCT FROM $4",
)
.bind(message_id)
.bind(extend.to_string())
.bind(user_id)
.bind(extend_raw.as_deref())
.execute(self.pool())
.await
.map_err(|e| Error::Internal(e.to_string()))?
.rows_affected();
if changed!= 1 {
return Err(Error::biz(409, "评价已变化，请重试"));
}
// 台账（表未迁移时静默，extend 已落位为权威）。
let _ = sqlx::query(
"INSERT INTO ai_message_feedback (message_id, conversation_id, shop_id, user_id, \
helpful, create_time, update_time) VALUES ($1,$2,$3,$4,$5,$6,$6) \
ON CONFLICT (message_id) DO UPDATE SET helpful = EXCLUDED.helpful, \
update_time = EXCLUDED.update_time",
)
.bind(message_id)
.bind(conv_id)
.bind(shop_id)
.bind(user_id)
.bind(i32::from(helpful))
.bind(super::now_secs())
.execute(self.pool())
.await;
Ok(json!({"feedback": next}))
}

/// 没人在线卡二选一的共同守卫：会话归属 + 待选态 CAS（重复选 409）。
async fn pending_conv(
&self,
shop_id: i32,
user_id: i32,
conversation_id: i32,
) -> Result<ConvRow> {
let conv = self
.load_conv(user_id, shop_id.max(0), Some(conversation_id))
.await
.ok_or_else(|| Error::biz(403, "无权操作该会话"))?;
if conv.ai_status!= 2 || conv.ai_leave_message!= LEAVE_PENDING {
return Err(Error::biz(409, "已经选过了，请刷新后查看"));
}
Ok(conv)
}

/// 更新没人在线卡片状态并推送（aiCardUpdate，照 v6 updateOfflineCard）。
async fn update_offline_card(
&self,
conv: &ConvRow,
card_message_id: Option<i32>,
state: &str,
state_text: &str,
) {
let Some(mid) = card_message_id.filter(|id| *id > 0) else {
return;
};
let row: Option<Option<String>> = sqlx::query_scalar(
"SELECT content FROM im_message WHERE id = $1 AND conversation_id = $2",
)
.bind(mid)
.bind(conv.id)
.fetch_optional(self.pool())
.await
.ok()
.flatten();
let Some(Some(raw)) = row else { return};
let Ok(mut content) = serde_json::from_str::<Value>(&raw) else {
return;
};
if content
.get("card")
.and_then(|c| c.get("kind"))
.and_then(Value::as_str)
!= Some("offline")
{
return;
}
content["card"]["state"] = json!(state);
content["card"]["stateText"] = json!(state_text);
let _ = sqlx::query("UPDATE im_message SET content = $2 WHERE id = $1")
.bind(mid)
.bind(content.to_string())
.execute(self.pool())
.await;
let payload = json!({
"type": "aiCardUpdate",
"data": {"messageId": mid, "conversationId": conv.id, "card": content["card"]},
})
.to_string();
nextrade_security::ws_registry::send_to_user(
&nextrade_security::ws_registry::user_key(false, &conv.user_id.to_string()),
&payload,
);
}

/// POST /ai/leaveMessage：进待接入留言态，之后买家消息不由 AI 回答。
pub async fn leave_message(
&self,
shop_id: i32,
user_id: i32,
conversation_id: i32,
card_message_id: Option<i32>,
) -> Result<ReceptionVO> {
let conv = self.pending_conv(shop_id, user_id, conversation_id).await?;
let changed = sqlx::query(
"UPDATE im_conversation SET ai_leave_message = $2, last_update_time = $3 \
WHERE id = $1 AND ai_status = 2 AND ai_leave_message = $4",
)
.bind(conv.id)
.bind(LEAVE_LEFT)
.bind(super::now_secs())
.bind(LEAVE_PENDING)
.execute(self.pool())
.await
.map_err(|e| Error::Internal(e.to_string()))?
.rows_affected();
if changed!= 1 {
return Err(Error::biz(409, "已经选过了，请刷新后查看"));
}
self.update_offline_card(&conv, card_message_id, "leftMessage", "已留言，客服上线后回复您")
.await;
Ok(ReceptionVO {
state: "waiting".to_string(),
queue_ahead: 0,
servant: None,
})
}

/// POST /ai/continueBot：回 AI 接待（miss 清零）；AI 不可用 400 照 v6。
pub async fn continue_bot(
&self,
shop_id: i32,
user_id: i32,
conversation_id: i32,
card_message_id: Option<i32>,
) -> Result<ReceptionVO> {
let conv = self.pending_conv(shop_id, user_id, conversation_id).await?;
let eff = AiReceptionService::new(self.repos.clone())
.effective(conv.shop_id)
.await;
if!eff.enabled ||!self.ai_available(conv.shop_id).await {
return Err(Error::biz(400, "智能客服暂不可用，请留言"));
}
let changed = sqlx::query(
"UPDATE im_conversation SET status = 1, ai_status = 1, ai_leave_message = 0, \
ai_miss_count = 0, ai_handoff_reason = '', last_update_time = $2 \
WHERE id = $1 AND ai_status = 2 AND ai_leave_message = $3",
)
.bind(conv.id)
.bind(super::now_secs())
.bind(LEAVE_PENDING)
.execute(self.pool())
.await
.map_err(|e| Error::Internal(e.to_string()))?
.rows_affected();
if changed!= 1 {
return Err(Error::biz(409, "已经选过了，请刷新后查看"));
}
self.update_offline_card(&conv, card_message_id, "continued", "已继续问AI客服")
.await;
Ok(ReceptionVO {
state: "bot".to_string(),
queue_ahead: 0,
servant: None,
})
}

/// GET /ai/orders：本人本店近 90 天订单（AiOrderVO 照 v6）。
pub async fn orders(
&self,
shop_id: i32,
user_id: i32,
order_status: Option<i32>,
limit: Option<i32>,
) -> Result<Vec<Value>> {
if user_id <= 0 || shop_id < 0 {
return Ok(Vec::new());
}
let status_filter = order_status.filter(|s| [0, 1, 2, 5].contains(s));
let since = super::now_secs() - ORDER_RANGE_SECS;
let rows: Vec<(i32, String, i32, Option<i64>, String)> = sqlx::query_as(
"SELECT order_id, COALESCE(order_sn,''), COALESCE(order_status,0), add_time::bigint, \
COALESCE(total_amount,0)::text FROM \"order\" \
WHERE user_id = $1 AND shop_id = $2 AND COALESCE(is_del,0) = 0 \
AND COALESCE(add_time,0) >= $3 \
AND ($4::int IS NULL OR order_status = $4) \
ORDER BY order_id DESC LIMIT $5",
)
.bind(user_id)
.bind(shop_id)
.bind(since)
.bind(status_filter)
.bind(clamp_order_limit(limit))
.fetch_all(self.pool())
.await
.map_err(|e| Error::Internal(e.to_string()))?;
let mut out = Vec::with_capacity(rows.len());
for (order_id, order_sn, status, add_time, total) in rows {
let item: Option<(Option<String>, Option<String>, Option<i32>)> = sqlx::query_as(
"SELECT product_name, pic_thumb, product_type FROM order_item \
WHERE order_id = $1 ORDER BY item_id ASC LIMIT 1",
)
.bind(order_id)
.fetch_optional(self.pool())
.await
.ok()
.flatten();
let product_num: i64 = sqlx::query_scalar(
"SELECT COALESCE(SUM(quantity),0)::bigint FROM order_item WHERE order_id = $1",
)
.bind(order_id)
.fetch_one(self.pool())
.await
.unwrap_or(0);
let in_aftersale: bool = sqlx::query_scalar(
"SELECT EXISTS(SELECT 1 FROM aftersales WHERE order_id = $1 \
AND COALESCE(status,0) IN (1,2,3,4,21,22))",
)
.bind(order_id)
.fetch_one(self.pool())
.await
.unwrap_or(false);
let (product_name, pic_url, product_type) =
item.unwrap_or((None, None, None));
out.push(json!({
"orderId": order_id,
"orderSn": order_sn,
"orderSnTail": order_sn.chars().rev().take(4).collect::<String>()
.chars().rev().collect::<String>(),
"picUrl": pic_url.unwrap_or_default(),
"productName": product_name.unwrap_or_default(),
"productNum": product_num,
"totalAmount": format_amount(&total),
"orderStatus": status,
"orderStatusName": order_status_name(status, in_aftersale),
"addTimeText": add_time_text(add_time.unwrap_or(0)),
"productType": product_type.unwrap_or(0),
}));
}
Ok(out)
}
}

/// 金额两位小数（numeric text → 固定两位，不经浮点）。
#[must_use]
pub fn format_amount(raw: &str) -> String {
let raw = raw.trim();
match raw.split_once('.') {
Some((int, frac)) => {
let frac2: String = format!("{frac}00").chars().take(2).collect();
format!("{int}.{frac2}")
}
None if raw.is_empty() => "0.00".to_string(),
None => format!("{raw}.00"),
}
}

/// 「MM-DD 下单」（UTC+8 口径，与全站展示一致）。
#[must_use]
pub fn add_time_text(epoch_secs: i64) -> String {
if epoch_secs <= 0 {
return String::new();
}
let days = (epoch_secs + 8 * 3600).div_euclid(86_400);
// civil-from-days（Howard Hinnant 算法），避免引入日期库依赖。
let z = days + 719_468;
let era = z.div_euclid(146_097);
let doe = z.rem_euclid(146_097);
let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
let mp = (5 * doy + 2) / 153;
let day = doy - (153 * mp + 2) / 5 + 1;
let month = if mp < 10 { mp + 3} else { mp - 9};
format!("{month:02}-{day:02} 下单")
}

#[cfg(test)]
mod tests {
use super::*;

fn conv(ai_status: i32, leave: i32, servant: i32, status: i32) -> ConvRow {
ConvRow {
id: 1,
user_id: 7,
shop_id: 3,
status,
last_servant_id: servant,
ai_status,
ai_leave_message: leave,
ai_cycle_start: 100,
}
}

#[test]
fn reception_states_match_v6() {
assert_eq!(reception_state(None, false), "none");
assert_eq!(reception_state(Some(&conv(0, 0, 0, 2)), false), "none");
assert_eq!(reception_state(Some(&conv(0, 0, 9, 1)), false), "human");
assert_eq!(reception_state(Some(&conv(1, 0, 0, 1)), true), "bot");
assert_eq!(reception_state(Some(&conv(1, 0, 0, 1)), false), "queue");
assert_eq!(
reception_state(Some(&conv(2, LEAVE_PENDING, 0, 1)), false),
"offline"
);
assert_eq!(
reception_state(Some(&conv(2, LEAVE_LEFT, 0, 1)), false),
"waiting"
);
assert_eq!(reception_state(Some(&conv(2, 0, 0, 1)), false), "queue");
assert_eq!(reception_state(Some(&conv(0, 0, 0, 1)), false), "waiting");
}

#[test]
fn quick_entries_preset_group() {
let entries = quick_entries();
assert_eq!(entries.len(), 4);
assert_eq!(entries[3]["code"], "handoff");
assert_eq!(entries[3]["action"]["type"], "handoff");
assert_eq!(entries[0]["action"]["sendText"], "查订单");
}

#[test]
fn order_helpers() {
assert_eq!(clamp_order_limit(None), 3);
assert_eq!(clamp_order_limit(Some(99)), 10);
assert_eq!(clamp_order_limit(Some(0)), 1);
assert_eq!(order_status_name(1, false), "待发货");
assert_eq!(order_status_name(5, true), "售后中");
assert_eq!(format_amount("12"), "12.00");
assert_eq!(format_amount("12.3"), "12.30");
assert_eq!(format_amount("12.345"), "12.34");
assert_eq!(format_amount(""), "0.00");
// 2026-11-28 12:00 UTC+8 = epoch 1795838400 - 8h 校验月日。
assert_eq!(add_time_text(1_795_838_400), "11-28 下单");
assert_eq!(add_time_text(0), "");
}
}
