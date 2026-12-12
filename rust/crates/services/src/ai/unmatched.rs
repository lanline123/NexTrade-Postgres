//! AI 未匹配问题池（C-MID-B，cap-part3 AI-6）。
//!
//! 原版有：v6 `AiUnmatchedQuestionService` + `KnowledgeUnmatched.vue`
//! （收集/忽略/解决/恢复/合并同义）+ `AiUnmatchedMergeService`
//! （向量合并）。接待答不了（miss）与买家点没帮助的问题沉淀入池，
//! 同一句话按 question_key 累计，运营补充答案转知识库后闭环。
//!
//! 我方口径（明示差异）：
//! - 作用域与知识库一致：shop_id=0 平台级、>0 店铺级，池面只看本作用域。
//! - 收集点：接待 miss（found=false，含低置信等价信号）source=1；
//!   买家没帮助反馈 source=2（`record` 接口供反馈端点调用，买家反馈
//!   端点在 B-AI staging，合并时接线）。
//! - 合并同类：仓内无 embedding 座位（知识库 VectorRetriever 同现状），
//!   不伪造向量合并；改为运营手动合并（`merge`，说法进 variants、
//!   次数相加）+ 字面相似候选提示（`similar_candidates`，字符二元组
//!   Jaccard）。向量座位落地后可按 v6 阈值自动合并，表形已兼容。
//! - 忽略 30 天：忽略后 30 天内同问只累计不出现，过期再问重新出现、
//!   次数从 1 起（v6 同口径，upsert 原子完成）。
//! - 解决转知识：`draft` 预填（问得最多的说法 + 相似问法 + 人工客服
//!   回复脱敏），`supplement` 建知识条目并置已解决，重复提交幂等。

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;
use serde::{Deserialize, Serialize};

use super::knowledge::{AiKnowledgeService, KnowledgeSave, KnowledgeVO};
use super::now_secs;

pub const STATUS_PENDING: i16 = 0;
pub const STATUS_RESOLVED: i16 = 1;
pub const STATUS_IGNORED: i16 = 2;
pub const SOURCE_MISS: i16 = 1;
pub const SOURCE_UNHELPFUL: i16 = 2;
/// 合并说法上限（v6 MAX_VARIANTS）。
pub const MAX_VARIANTS: usize = 20;
/// 忽略隐藏时长（v6 IGNORE_SECONDS，30 天）。
pub const IGNORE_SECONDS: i64 = 30 * 24 * 3600;
/// 相似候选阈值（字符二元组 Jaccard，我方口径）。
pub const SIMILAR_THRESHOLD: f64 = 0.35;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnmatchedItem {
    pub id: i64,
    /// 问得最多的说法。
    pub question: String,
    pub variant_count: usize,
    pub variants: Vec<Variant>,
    pub ask_count: i32,
    pub source: i16,
    pub status: i16,
    pub last_time: i64,
    /// miss 答不上 / unhelpful 买家点没帮助。
    pub handled: String,
    /// 买家问到后人工客服的第一条文字回复（无则空串）。
    pub servant_reply: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Variant {
    pub text: String,
    pub count: i32,
}

/// 补充答案预填（v6 Draft 对位）。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnmatchedDraft {
    pub id: i64,
    pub knowledge: KnowledgeSaveOut,
    pub from_servant_reply: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct KnowledgeSaveOut {
    pub group_id: i64,
    pub question: String,
    pub similar_questions: Vec<String>,
    pub answer: String,
    pub send_mode: String,
    pub status: i16,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SimilarCandidate {
    pub id: i64,
    pub question: String,
    pub ask_count: i32,
    pub score: f64,
}

type Row = (
    i64,
    i32,
    String,
    i32,
    i16,
    i16,
    i32,
    i64,
    i64,
    Option<String>,
    i64,
);
const ROW_COLS: &str = "id, shop_id, question, ask_count, source, status, \
last_conversation_id, last_message_id, last_time, variants, ignore_time";

pub struct AiUnmatchedService {
    repos: Arc<Repositories>,
}

impl AiUnmatchedService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    // ————————————————————— 收集 —————————————————————

    /// 收集一条未匹配问题（接待 miss / 没帮助反馈调用）。
    /// 失败只记日志不抛：收集不挡回答主链（v6 同口径）。
    pub async fn record(
        &self,
        shop_id: i32,
        conversation_id: i32,
        message_id: i64,
        text: &str,
        source: i16,
    ) {
        let question = truncate(text.trim(), 200);
        let key = question_key(text);
        if key.chars().count() < 2 {
            return;
        }
        let now = now_secs();
        // PG upsert：已忽略且未过 30 天只累计保持忽略；已忽略过期则
        // 重新出现次数从 1 起并清 variants；其余累计并置待补充。
        // CASE 读的均为更新前旧值（PG 语义），与 v6 mapper 口径一致。
        let result = sqlx::query(
            "INSERT INTO ai_unmatched_question \
(shop_id, question, question_key, ask_count, source, status, last_conversation_id, \
last_message_id, last_time, create_time, update_time) \
VALUES ($1,$2,$3,1,$4,0,$5,$6,$7,$7,$7) \
ON CONFLICT (shop_id, question_key) DO UPDATE SET \
ask_count = CASE WHEN ai_unmatched_question.status = 2 \
AND ai_unmatched_question.ignore_time < $8 THEN 1 \
ELSE ai_unmatched_question.ask_count + 1 END, \
variants = CASE WHEN ai_unmatched_question.status = 2 \
AND ai_unmatched_question.ignore_time < $8 THEN NULL \
ELSE ai_unmatched_question.variants END, \
source = EXCLUDED.source, \
last_conversation_id = EXCLUDED.last_conversation_id, \
last_message_id = EXCLUDED.last_message_id, \
last_time = EXCLUDED.last_time, update_time = EXCLUDED.update_time, \
status = CASE WHEN ai_unmatched_question.status = 2 \
AND ai_unmatched_question.ignore_time >= $8 THEN 2 ELSE 0 END",
        )
        .bind(shop_id)
        .bind(&question)
        .bind(&key)
        .bind(source)
        .bind(conversation_id)
        .bind(message_id)
        .bind(now)
        .bind(now - IGNORE_SECONDS)
        .execute(self.pool())
        .await;
        if let Err(e) = result {
            tracing::warn!("AI 未匹配问题收集失败（表未迁移？）: {e}");
        }
    }

    /// 接待 miss 收集：以会话内最近一条买家文本消息为准（接待链只有
    /// 文本、无消息 id 时用），查不到消息则用传入文本、message_id=0。
    pub async fn record_reception_miss(&self, shop_id: i32, conversation_id: i32, text: &str) {
        let message_id: i64 = sqlx::query_scalar(
            "SELECT COALESCE(MAX(id), 0)::bigint FROM im_message \
WHERE conversation_id = $1 AND \"type\" = 1 AND message_type = 'text'",
        )
        .bind(conversation_id)
        .fetch_optional(self.pool())
        .await
        .ok()
        .flatten()
        .unwrap_or(0);
        self.record(shop_id, conversation_id, message_id, text, SOURCE_MISS)
            .await;
    }

    // ————————————————————— 池面 —————————————————————

    pub async fn list(
        &self,
        shop_id: i32,
        page: i64,
        size: i64,
        status: i16,
    ) -> Result<(Vec<UnmatchedItem>, i64)> {
        if !(0..=2).contains(&status) {
            return Err(Error::Validation("问题状态不合法".into()));
        }
        let page = page.max(1);
        let size = size.clamp(1, 100);
        let rows: Vec<Row> = sqlx::query_as(&format!(
            "SELECT {ROW_COLS} FROM ai_unmatched_question \
WHERE shop_id = $1 AND status = $2 \
ORDER BY ask_count DESC, last_time DESC, id DESC LIMIT $3 OFFSET $4"
        ))
        .bind(shop_id)
        .bind(status)
        .bind(size)
        .bind((page - 1) * size)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let total: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM ai_unmatched_question WHERE shop_id = $1 AND status = $2",
        )
        .bind(shop_id)
        .bind(status)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        let mut out = Vec::with_capacity(rows.len());
        for row in rows {
            out.push(self.item_of(row).await);
        }
        Ok((out, total.0))
    }

    pub async fn pending_count(&self, shop_id: i32) -> Result<i64> {
        let row: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM ai_unmatched_question WHERE shop_id = $1 AND status = 0",
        )
        .bind(shop_id)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        Ok(row.0)
    }

    /// 忽略（待补充→已忽略，记 ignore_time，30 天内同问不出现）。
    pub async fn ignore(&self, shop_id: i32, id: i64) -> Result<()> {
        self.transition(shop_id, id, STATUS_PENDING, STATUS_IGNORED)
            .await
    }

    /// 标记解决（待补充→已解决，不建知识）。
    pub async fn resolve(&self, shop_id: i32, id: i64) -> Result<()> {
        self.transition(shop_id, id, STATUS_PENDING, STATUS_RESOLVED)
            .await
    }

    /// 恢复（已忽略→待补充）。
    pub async fn restore(&self, shop_id: i32, id: i64) -> Result<()> {
        self.transition(shop_id, id, STATUS_IGNORED, STATUS_PENDING)
            .await
    }

    async fn transition(&self, shop_id: i32, id: i64, from: i16, to: i16) -> Result<()> {
        let now = now_secs();
        let done = sqlx::query(
            "UPDATE ai_unmatched_question SET status = $1, \
ignore_time = CASE WHEN $1 = 2 THEN $2 ELSE ignore_time END, update_time = $2 \
WHERE id = $3 AND shop_id = $4 AND status = $5",
        )
        .bind(to)
        .bind(now)
        .bind(id)
        .bind(shop_id)
        .bind(from)
        .execute(self.pool())
        .await
        .map_err(db_err)?;
        if done.rows_affected() == 0 {
            return Err(Error::biz(409, "问题不存在、无权访问或状态已变化"));
        }
        Ok(())
    }

    /// 手动合并同类：source 并入 target（次数相加、说法进 variants、
    /// 最近会话取较新者），source 删除。两者须同作用域且非已解决。
    pub async fn merge(&self, shop_id: i32, target_id: i64, source_id: i64) -> Result<()> {
        if target_id == source_id {
            return Err(Error::Validation("不能合并到自身".into()));
        }
        let target = self
            .find(shop_id, target_id)
            .await?
            .ok_or_else(|| Error::biz(404, "目标问题不存在"))?;
        let source = self
            .find(shop_id, source_id)
            .await?
            .ok_or_else(|| Error::biz(404, "待合并问题不存在"))?;
        if target.5 == STATUS_RESOLVED || source.5 == STATUS_RESOLVED {
            return Err(Error::biz(409, "已解决的问题不能合并"));
        }
        let variants = merged_variants(&target.2, target.9.as_deref(), &source);
        let newer = source.8 >= target.8;
        let mut tx = self.pool().begin().await.map_err(db_err)?;
        let updated = sqlx::query(
            "UPDATE ai_unmatched_question SET ask_count = ask_count + $1, variants = $2, \
last_conversation_id = CASE WHEN $3 THEN $4 ELSE last_conversation_id END, \
last_message_id = CASE WHEN $3 THEN $5 ELSE last_message_id END, \
last_time = GREATEST(last_time, $6), update_time = $7 \
WHERE id = $8 AND shop_id = $9 AND ask_count = $10",
        )
        .bind(source.3)
        .bind(&variants)
        .bind(newer)
        .bind(source.6)
        .bind(source.7)
        .bind(source.8)
        .bind(now_secs())
        .bind(target_id)
        .bind(shop_id)
        .bind(target.3)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        let deleted = sqlx::query(
            "DELETE FROM ai_unmatched_question WHERE id = $1 AND shop_id = $2 AND ask_count = $3",
        )
        .bind(source_id)
        .bind(shop_id)
        .bind(source.3)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        if updated.rows_affected() != 1 || deleted.rows_affected() != 1 {
            return Err(Error::biz(409, "问题状态已变化，请刷新后重试"));
        }
        tx.commit().await.map_err(db_err)?;
        Ok(())
    }

    /// 字面相似候选（同作用域待补充/已忽略内，Jaccard 降序）。
    pub async fn similar_candidates(
        &self,
        shop_id: i32,
        id: i64,
    ) -> Result<Vec<SimilarCandidate>> {
        let row = self
            .find(shop_id, id)
            .await?
            .ok_or_else(|| Error::biz(404, "问题不存在"))?;
        let rows: Vec<(i64, String, i32)> = sqlx::query_as(
            "SELECT id, question, ask_count FROM ai_unmatched_question \
WHERE shop_id = $1 AND id <> $2 AND status IN (0, 2) \
ORDER BY ask_count DESC, id DESC LIMIT 2000",
        )
        .bind(shop_id)
        .bind(id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let mut out: Vec<SimilarCandidate> = rows
            .into_iter()
            .filter_map(|(cid, question, ask_count)| {
                let score = bigram_jaccard(&row.2, &question);
                (score >= SIMILAR_THRESHOLD).then_some(SimilarCandidate {
                    id: cid,
                    question,
                    ask_count,
                    score,
                })
            })
            .collect();
        out.sort_by(|a, b| {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then(b.ask_count.cmp(&a.ask_count))
        });
        out.truncate(20);
        Ok(out)
    }

    // ————————————————————— 转知识 —————————————————————

    /// 补充答案预填：问题取问得最多的说法、其余说法进相似问法、
    /// 答案取人工客服回复并脱敏（手机号/长数字串打码）。
    pub async fn draft(&self, shop_id: i32, id: i64) -> Result<UnmatchedDraft> {
        let row = self
            .find(shop_id, id)
            .await?
            .ok_or_else(|| Error::biz(403, "问题不存在或无权访问"))?;
        let forms = forms_of(&row.2, row.3, row.9.as_deref());
        let question = one_line(&forms[0].text, 100);
        let mut seen: HashSet<String> = HashSet::from([question_key(&question)]);
        let mut similar = Vec::new();
        for form in forms.iter().skip(1) {
            let text = one_line(&form.text, 100);
            if !text.is_empty() && seen.insert(question_key(&text)) && similar.len() < MAX_VARIANTS
            {
                similar.push(text);
            }
        }
        let reply = self.servant_reply(&row).await;
        Ok(UnmatchedDraft {
            id: row.0,
            knowledge: KnowledgeSaveOut {
                group_id: 0,
                question,
                similar_questions: similar,
                answer: truncate(&scrub(&reply), 1000),
                send_mode: "rewrite".to_string(),
                status: 1,
            },
            from_servant_reply: !reply.is_empty(),
        })
    }

    /// 补充答案转知识：先条件置已解决抢占（防并发重复建），再建知识
    /// 条目；同作用域已有同问题条目则幂等返回既有；建失败回滚状态。
    pub async fn supplement(
        &self,
        shop_id: i32,
        id: i64,
        draft: &KnowledgeSaveOut,
    ) -> Result<KnowledgeVO> {
        if id <= 0 || draft.question.trim().is_empty() || draft.answer.trim().is_empty() {
            return Err(Error::Validation("请提交待补充问题及新增知识内容".into()));
        }
        let knowledge = AiKnowledgeService::new(self.repos.clone());
        if self
            .transition(shop_id, id, STATUS_PENDING, STATUS_RESOLVED)
            .await
            .is_err()
        {
            // 重复提交：已解决且已有同问题知识 → 返回既有（v6 幂等口径）。
            let row = self.find(shop_id, id).await?;
            match row {
                None => return Err(Error::biz(403, "问题不存在或无权访问")),
                Some(r) if r.5 == STATUS_RESOLVED => {
                    if let Some(existing) =
                        self.knowledge_by_question(shop_id, draft.question.trim()).await
                    {
                        return Ok(existing);
                    }
                    return Err(Error::biz(409, "问题状态已变化，请刷新后重试"));
                }
                Some(_) => return Err(Error::biz(409, "问题状态已变化，请刷新后重试")),
            }
        }
        if let Some(existing) = self
            .knowledge_by_question(shop_id, draft.question.trim())
            .await
        {
            return Ok(existing);
        }
        let save = KnowledgeSave {
            id: 0,
            group_id: draft.group_id,
            question: draft.question.clone(),
            similar_questions: draft.similar_questions.clone(),
            answer: draft.answer.clone(),
            send_mode: Some(draft.send_mode.clone()),
            status: Some(draft.status),
        };
        match knowledge.save(shop_id, &save).await {
            Ok(vo) => Ok(vo),
            Err(e) => {
                let _ = self
                    .transition(shop_id, id, STATUS_RESOLVED, STATUS_PENDING)
                    .await;
                Err(e)
            }
        }
    }

    async fn knowledge_by_question(&self, shop_id: i32, question: &str) -> Option<KnowledgeVO> {
        let id: Option<(i64,)> = sqlx::query_as(
            "SELECT id FROM ai_knowledge WHERE shop_id = $1 AND question = $2 \
ORDER BY id LIMIT 1",
        )
        .bind(shop_id)
        .bind(question)
        .fetch_optional(self.pool())
        .await
        .ok()
        .flatten();
        let (id,) = id?;
        AiKnowledgeService::new(self.repos.clone())
            .get(shop_id, id)
            .await
            .ok()
            .flatten()
    }

    // ————————————————————— 内部 —————————————————————

    async fn find(&self, shop_id: i32, id: i64) -> Result<Option<Row>> {
        sqlx::query_as(&format!(
            "SELECT {ROW_COLS} FROM ai_unmatched_question WHERE id = $1 AND shop_id = $2"
        ))
        .bind(id)
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)
    }

    async fn item_of(&self, row: Row) -> UnmatchedItem {
        let forms = forms_of(&row.2, row.3, row.9.as_deref());
        UnmatchedItem {
            id: row.0,
            question: forms[0].text.clone(),
            variant_count: forms.len() - 1,
            variants: forms.into_iter().skip(1).collect(),
            ask_count: row.3,
            source: row.4,
            status: row.5,
            last_time: row.8,
            handled: if row.4 == SOURCE_UNHELPFUL {
                "unhelpful".to_string()
            } else {
                "miss".to_string()
            },
            servant_reply: self.servant_reply(&row).await,
        }
    }

    /// 买家问到后同会话人工客服第一条文字回复（AI/自动回复不算：
    /// type=2 且 servant_id>0 且 extend 不含 ai/autoReply 标记）。
    async fn servant_reply(&self, row: &Row) -> String {
        if row.7 <= 0 {
            return String::new();
        }
        let content: Option<(Option<String>,)> = sqlx::query_as(
            "SELECT content FROM im_message WHERE conversation_id = $1 AND id > $2 \
AND \"type\" = 2 AND status = 1 AND message_type = 'text' AND servant_id > 0 \
AND COALESCE(extend, '') NOT LIKE '%\"ai\"%' \
AND COALESCE(extend, '') NOT LIKE '%autoReply%' \
ORDER BY id LIMIT 1",
        )
        .bind(row.6)
        .bind(row.7)
        .fetch_optional(self.pool())
        .await
        .ok()
        .flatten();
        let Some((Some(content),)) = content else {
            return String::new();
        };
        extract_text(&content)
    }
}

/// 全部说法按次数降序：主说法次数 = ask_count - variants 次数和（至少 1）。
fn forms_of(question: &str, ask_count: i32, variants_json: Option<&str>) -> Vec<Variant> {
    let merged = parse_variants(variants_json);
    let others: i32 = merged.iter().map(|v| v.count).sum();
    let mut all = vec![Variant {
        text: question.to_string(),
        count: (ask_count - others).max(1),
    }];
    all.extend(merged);
    // 稳定排序：并列时主说法在前（v6 同口径）。
    all.sort_by_key(|v| std::cmp::Reverse(v.count));
    all
}

fn parse_variants(json: Option<&str>) -> Vec<Variant> {
    let Some(json) = json.filter(|s| !s.trim().is_empty()) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<Variant>>(json)
        .unwrap_or_default()
        .into_iter()
        .filter(|v| !v.text.trim().is_empty() && v.count > 0)
        .collect()
}

/// source 全部说法并入 target variants：同说法（question_key 口径）
/// 次数相加，不含 target 主说法，按次数留前 20。
fn merged_variants(
    target_question: &str,
    target_variants: Option<&str>,
    source: &Row,
) -> Option<String> {
    let target_key = question_key(target_question);
    let mut by_key: HashMap<String, Variant> = HashMap::new();
    let mut order: Vec<String> = Vec::new();
    let mut push = |variant: Variant, by_key: &mut HashMap<String, Variant>| {
        let key = question_key(&variant.text);
        match by_key.get_mut(&key) {
            Some(existing) => existing.count += variant.count,
            None => {
                order.push(key.clone());
                by_key.insert(key, variant);
            }
        }
    };
    for variant in parse_variants(target_variants) {
        push(variant, &mut by_key);
    }
    for variant in forms_of(&source.2, source.3, source.9.as_deref()) {
        if question_key(&variant.text) == target_key {
            continue;
        }
        push(variant, &mut by_key);
    }
    let mut list: Vec<Variant> = order
        .into_iter()
        .filter_map(|key| by_key.remove(&key))
        .collect();
    list.sort_by_key(|v| std::cmp::Reverse(v.count));
    list.truncate(MAX_VARIANTS);
    if list.is_empty() {
        None
    } else {
        serde_json::to_string(&list).ok()
    }
}

/// 归一化键：小写、只留字母数字、截 200 字（v6 key 同口径）。
#[must_use]
pub fn question_key(text: &str) -> String {
    let cleaned: String = text
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect();
    truncate(&cleaned, 200)
}

/// 字符二元组 Jaccard 相似度（合并候选提示用）。
#[must_use]
pub fn bigram_jaccard(a: &str, b: &str) -> f64 {
    fn bigrams(text: &str) -> HashSet<(char, char)> {
        let chars: Vec<char> = question_key(text).chars().collect();
        chars.windows(2).map(|w| (w[0], w[1])).collect()
    }
    let (sa, sb) = (bigrams(a), bigrams(b));
    if sa.is_empty() || sb.is_empty() {
        return if question_key(a) == question_key(b) && !question_key(a).is_empty() {
            1.0
        } else {
            0.0
        };
    }
    let inter = sa.intersection(&sb).count() as f64;
    let union = sa.union(&sb).count() as f64;
    inter / union
}

/// 脱敏：连续 7 位以上数字串（手机号/订单号）打码保留前 3 后 2。
fn scrub(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut digits = String::new();
    let flush = |digits: &mut String, out: &mut String| {
        if digits.len() >= 7 {
            let head: String = digits.chars().take(3).collect();
            let tail: String = digits
                .chars()
                .skip(digits.chars().count() - 2)
                .collect();
            out.push_str(&format!("{head}****{tail}"));
        } else {
            out.push_str(digits);
        }
        digits.clear();
    };
    for c in text.chars() {
        if c.is_ascii_digit() {
            digits.push(c);
        } else {
            flush(&mut digits, &mut out);
            out.push(c);
        }
    }
    flush(&mut digits, &mut out);
    out
}

fn extract_text(content: &str) -> String {
    if let Ok(value) = serde_json::from_str::<serde_json::Value>(content) {
        if let Some(text) = value.get("content").and_then(|v| v.as_str()) {
            return text.trim().to_string();
        }
    }
    content.trim().to_string()
}

fn one_line(value: &str, max: usize) -> String {
    truncate(
        &value.split_whitespace().collect::<Vec<_>>().join(" "),
        max,
    )
}

fn truncate(value: &str, max: usize) -> String {
    value.chars().take(max).collect()
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Internal(e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn question_key_normalizes() {
        assert_eq!(question_key("花呗能分期吗？"), "花呗能分期吗");
        assert_eq!(question_key(" Hello, World! "), "helloworld");
        assert_eq!(question_key("？？"), "");
    }

    #[test]
    fn forms_main_count_derived_and_sorted() {
        let forms = forms_of(
            "能分期吗",
            5,
            Some(r#"[{"text":"花呗能分期吗","count":3},{"text":"可以分期付款吗","count":1}]"#),
        );
        assert_eq!(forms[0].text, "花呗能分期吗");
        assert_eq!(forms[0].count, 3);
        // 主说法次数 = 5 - (3+1) = 1
        assert!(forms.iter().any(|v| v.text == "能分期吗" && v.count == 1));
    }

    #[test]
    fn merged_variants_sums_and_excludes_target_main() {
        let source: Row = (
            2,
            0,
            "能分期吗".into(),
            4,
            1,
            0,
            1,
            1,
            100,
            Some(r#"[{"text":"花呗分期","count":1}]"#.into()),
            0,
        );
        let merged = merged_variants("花呗能分期吗", None, &source).expect("应有 variants");
        let parsed = parse_variants(Some(&merged));
        // 主说法 3 次 + 花呗分期 1 次
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].count, 3);
    }

    #[test]
    fn bigram_jaccard_similar_questions() {
        assert!(bigram_jaccard("花呗能分期吗", "花呗可以分期吗") >= SIMILAR_THRESHOLD);
        assert!(bigram_jaccard("花呗能分期吗", "什么时候发货") < SIMILAR_THRESHOLD);
        assert_eq!(bigram_jaccard("能分期吗", "能分期吗"), 1.0);
    }

    #[test]
    fn scrub_masks_long_digit_runs() {
        assert_eq!(scrub("电话13812345678联系"), "电话138****78联系");
        assert_eq!(scrub("3天到货"), "3天到货");
    }

    #[test]
    fn parse_variants_tolerates_broken_json() {
        assert!(parse_variants(Some("not json")).is_empty());
        assert!(parse_variants(None).is_empty());
    }
}
