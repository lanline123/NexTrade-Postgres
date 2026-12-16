//! AI 客服知识库（AI2，）。
//!
//! 对照 v6 `service/ai/AiKnowledge*`（条目/分组/导入/命中/向量表），在
//! NexTrade 既有 AI 座位上补知识库域，消费面三处：AI 帮回（kefu::suggest）、
//! AI 导购（guide::run_turn）、AI 接待（`reception_context` 接口，接待引擎
//! 落地时调用；精确命中 + verbatim 时可原样发送不调模型）。
//!
//! 作用域口径（与 v6 单店铺口径的差异，明示）：`shop_id = 0` 平台级、
//! `> 0` 店铺级。管理面只能看改本作用域条目（店铺列表额外只读展示平台
//! 条目并标 `editable=false`）；检索时店铺面 = 本店 + 平台（本店同分优先），
//! 平台面（导购）只检索平台级，店铺知识不外泄到平台面。
//!
//! 检索：关键词打底（分词/虚词过滤/命中词数排序，照 v6 `keywords/score`），
//! 精确命中（忽略标点空格大小写与礼貌前后缀，照 v6 `exactMatch`）排最前。
//! 已配置向量模型时，仅对本租户非精确候选重排，接口不可用则保留关键词顺序。
//!
//! 注入拼装 [`prompt_block`]：每条带引用标记 `[K{id}]` 与来源作用域，
//! 并明示「无依据不编造」；命中落 `ai_knowledge_hit` 可溯。

use std::collections::HashSet;
use std::sync::Arc;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;
use serde::{Deserialize, Serialize};

use super::now_secs;

/// 检索返回上限（v6 RETRIEVE_LIMIT 同口径量级）。
pub const RETRIEVE_LIMIT: usize = 3;
/// 相似问法上限（v6 SIMILAR_MAX）。
pub const SIMILAR_MAX: usize = 20;
/// 问题/相似问法单条字数上限（v6 QUESTION_MAX）。
pub const QUESTION_MAX: usize = 100;
/// 答案字数上限（我方口径，防注入撑爆上下文）。
pub const ANSWER_MAX: usize = 2000;
/// 导入行数上限（v6 500）。
pub const IMPORT_MAX_ROWS: usize = 500;

pub const SEND_REWRITE: &str = "rewrite";
pub const SEND_VERBATIM: &str = "verbatim";

/// 知识条目（管理面 VO；`editable=false` 为平台条目在店铺面的只读展示）。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeVO {
    pub id: i64,
    pub shop_id: i32,
    pub group_id: i64,
    pub group_name: String,
    pub question: String,
    pub similar_questions: Vec<String>,
    pub answer: String,
    pub send_mode: String,
    pub status: i16,
    pub hit_count30d: i64,
    pub editable: bool,
    pub update_time: i64,
}

/// 分组 VO。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeGroupVO {
    pub id: i64,
    pub shop_id: i32,
    pub name: String,
    pub entry_count: i64,
    pub editable: bool,
}

/// 保存入参（id=0 新建）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct KnowledgeSave {
    pub id: i64,
    pub group_id: i64,
    pub question: String,
    pub similar_questions: Vec<String>,
    pub answer: String,
    pub send_mode: Option<String>,
    pub status: Option<i16>,
}

/// 检索命中（注入拼装与引用溯源的最小形）。
#[derive(Debug, Clone, Default)]
pub struct KnowledgeHit {
    pub id: i64,
    pub shop_id: i32,
    pub question: String,
    pub answer: String,
    pub send_mode: String,
    pub score: i32,
    /// 精确命中（问题/相似问法与买家问法等值，忽略标点与礼貌前后缀）。
    pub exact: bool,
}

/// 导入结果（v6 同形：created/updated/createdGroups/failed[{row,reason}]）。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub created: usize,
    pub updated: usize,
    pub created_groups: Vec<String>,
    pub failed: Vec<ImportFailure>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFailure {
    pub row: usize,
    pub reason: String,
}

/// 向量检索预留接口：仓内暂无 embedding 座位，现行实现恒返回空
/// （不伪造）；接入向量模型后在此返回按相似度排序的条目 id。
pub trait VectorRetriever: Send + Sync {
    fn similar_ids(&self, _shop_id: i32, _message: &str, _limit: usize) -> Vec<i64> {
        Vec::new()
    }
}

/// 无向量实现（当前唯一实现）。
pub struct NoVector;
impl VectorRetriever for NoVector {}

type Row = (i64, i32, i64, String, String, String, String, i16, i64);

const ROW_COLS: &str =
    "id, shop_id, group_id, question, similar_questions, answer, send_mode, status, update_time";

pub struct AiKnowledgeService {
    repos: Arc<Repositories>,
}

impl AiKnowledgeService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    // ————————————————————— 管理面 —————————————————————

    /// 列表：本作用域条目 + （店铺面）平台条目只读展示。
    pub async fn list(
        &self,
        shop_id: i32,
        page: i64,
        size: i64,
        keyword: Option<&str>,
        group_id: Option<i64>,
        status: Option<i16>,
    ) -> Result<(Vec<KnowledgeVO>, i64)> {
        let page = page.max(1);
        let size = size.clamp(1, 100);
        let kw = keyword.map(str::trim).filter(|s| !s.is_empty());
        let like = kw.map(|k| format!("%{}%", escape_like(k)));
        let rows: Vec<Row> = sqlx::query_as(&format!(
            "SELECT {ROW_COLS} FROM ai_knowledge
WHERE (shop_id = $1 OR ($1 > 0 AND shop_id = 0))
AND ($2::text IS NULL OR question ILIKE $2 ESCAPE '!' OR answer ILIKE $2 ESCAPE '!')
AND ($3::bigint IS NULL OR group_id = $3)
AND ($4::smallint IS NULL OR status = $4)
ORDER BY shop_id DESC, id DESC LIMIT $5 OFFSET $6"
        ))
        .bind(shop_id)
        .bind(like.clone())
        .bind(group_id)
        .bind(status)
        .bind(size)
        .bind((page - 1) * size)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let total: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM ai_knowledge
WHERE (shop_id = $1 OR ($1 > 0 AND shop_id = 0))
AND ($2::text IS NULL OR question ILIKE $2 ESCAPE '!' OR answer ILIKE $2 ESCAPE '!')
AND ($3::bigint IS NULL OR group_id = $3)
AND ($4::smallint IS NULL OR status = $4)",
        )
        .bind(shop_id)
        .bind(like.clone())
        .bind(group_id)
        .bind(status)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        let groups = self.group_names(shop_id).await;
        let mut out = Vec::with_capacity(rows.len());
        for row in rows {
            let hits = self.hit_count30d(row.0).await;
            out.push(vo_of(row, shop_id, &groups, hits));
        }
        Ok((out, total.0))
    }

    /// 保存（新建/更新）：只能写本作用域；分组须属本作用域（0=未分组）。
    pub async fn save(&self, shop_id: i32, dto: &KnowledgeSave) -> Result<KnowledgeVO> {
        let (question, similar, answer, send_mode) = validate(dto)?;
        if dto.group_id > 0 && !self.group_belongs(shop_id, dto.group_id).await {
            return Err(Error::Validation("分组不存在".to_string()));
        }
        let now = now_secs();
        let similar_text = similar_to_text(&similar);
        let status = dto.status.unwrap_or(1);
        let id = if dto.id > 0 {
            let done = sqlx::query(
                "UPDATE ai_knowledge SET group_id=$1, question=$2, similar_questions=$3,
answer=$4, send_mode=$5, status=$6, update_time=$7
WHERE id=$8 AND shop_id=$9",
            )
            .bind(dto.group_id)
            .bind(&question)
            .bind(&similar_text)
            .bind(&answer)
            .bind(&send_mode)
            .bind(status)
            .bind(now)
            .bind(dto.id)
            .bind(shop_id)
            .execute(self.pool())
            .await
            .map_err(db_err)?;
            if done.rows_affected() == 0 {
                return Err(Error::biz(404, "知识条目不存在"));
            }
            dto.id
        } else {
            let row: (i64,) = sqlx::query_as(
"INSERT INTO ai_knowledge
(shop_id, group_id, question, similar_questions, answer, send_mode, status, create_time, update_time)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id",
)
.bind(shop_id)
.bind(dto.group_id)
.bind(&question)
.bind(&similar_text)
.bind(&answer)
.bind(&send_mode)
.bind(status)
.bind(now)
.fetch_one(self.pool())
.await
.map_err(db_err)?;
            row.0
        };
        self.get(shop_id, id)
            .await?
            .ok_or_else(|| Error::biz(404, "知识条目不存在"))
    }

    pub async fn get(&self, shop_id: i32, id: i64) -> Result<Option<KnowledgeVO>> {
        let row: Option<Row> = sqlx::query_as(&format!(
            "SELECT {ROW_COLS} FROM ai_knowledge
WHERE id = $1 AND (shop_id = $2 OR ($2 > 0 AND shop_id = 0))"
        ))
        .bind(id)
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        match row {
            None => Ok(None),
            Some(r) => {
                let groups = self.group_names(shop_id).await;
                let hits = self.hit_count30d(r.0).await;
                Ok(Some(vo_of(r, shop_id, &groups, hits)))
            }
        }
    }

    pub async fn update_status(&self, shop_id: i32, id: i64, status: i16) -> Result<()> {
        if status != 0 && status != 1 {
            return Err(Error::Validation("状态不合法".to_string()));
        }
        let done = sqlx::query(
            "UPDATE ai_knowledge SET status=$1, update_time=$2 WHERE id=$3 AND shop_id=$4",
        )
        .bind(status)
        .bind(now_secs())
        .bind(id)
        .bind(shop_id)
        .execute(self.pool())
        .await
        .map_err(db_err)?;
        if done.rows_affected() == 0 {
            return Err(Error::biz(404, "知识条目不存在"));
        }
        Ok(())
    }

    pub async fn delete(&self, shop_id: i32, id: i64) -> Result<()> {
        let done = sqlx::query("DELETE FROM ai_knowledge WHERE id=$1 AND shop_id=$2")
            .bind(id)
            .bind(shop_id)
            .execute(self.pool())
            .await
            .map_err(db_err)?;
        if done.rows_affected() == 0 {
            return Err(Error::biz(404, "知识条目不存在"));
        }
        Ok(())
    }

    // ————————————————————— 分组 —————————————————————

    pub async fn list_groups(&self, shop_id: i32) -> Result<Vec<KnowledgeGroupVO>> {
        let rows: Vec<(i64, i32, String, i64)> = sqlx::query_as(
            "SELECT g.id, g.shop_id, g.name,
(SELECT COUNT(*) FROM ai_knowledge k WHERE k.group_id = g.id AND k.shop_id = g.shop_id)
FROM ai_knowledge_group g
WHERE g.shop_id = $1 OR ($1 > 0 AND g.shop_id = 0)
ORDER BY g.shop_id DESC, g.id",
        )
        .bind(shop_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rows
            .into_iter()
            .map(|(id, scope, name, count)| KnowledgeGroupVO {
                id,
                shop_id: scope,
                name,
                entry_count: count,
                editable: scope == shop_id,
            })
            .collect())
    }

    pub async fn save_group(&self, shop_id: i32, id: i64, name: &str) -> Result<KnowledgeGroupVO> {
        let name = one_line(name);
        if name.is_empty() || name.chars().count() > 50 {
            return Err(Error::Validation("分组名称为 1 至 50 字".to_string()));
        }
        let now = now_secs();
        let gid = if id > 0 {
            let done = sqlx::query(
                "UPDATE ai_knowledge_group SET name=$1, update_time=$2 WHERE id=$3 AND shop_id=$4",
            )
            .bind(&name)
            .bind(now)
            .bind(id)
            .bind(shop_id)
            .execute(self.pool())
            .await
            .map_err(|e| group_name_err(&e))?;
            if done.rows_affected() == 0 {
                return Err(Error::biz(404, "分组不存在"));
            }
            id
        } else {
            let row: (i64,) = sqlx::query_as(
                "INSERT INTO ai_knowledge_group (shop_id, name, create_time, update_time)
VALUES ($1,$2,$3,$3) RETURNING id",
            )
            .bind(shop_id)
            .bind(&name)
            .bind(now)
            .fetch_one(self.pool())
            .await
            .map_err(|e| group_name_err(&e))?;
            row.0
        };
        Ok(KnowledgeGroupVO {
            id: gid,
            shop_id,
            name,
            entry_count: 0,
            editable: true,
        })
    }

    /// 删分组：组内条目回未分组（v6 同口径，不删条目）。
    pub async fn delete_group(&self, shop_id: i32, id: i64) -> Result<()> {
        let done = sqlx::query("DELETE FROM ai_knowledge_group WHERE id=$1 AND shop_id=$2")
            .bind(id)
            .bind(shop_id)
            .execute(self.pool())
            .await
            .map_err(db_err)?;
        if done.rows_affected() == 0 {
            return Err(Error::biz(404, "分组不存在"));
        }
        sqlx::query("UPDATE ai_knowledge SET group_id=0 WHERE group_id=$1 AND shop_id=$2")
            .bind(id)
            .bind(shop_id)
            .execute(self.pool())
            .await
            .map_err(db_err)?;
        Ok(())
    }

    async fn group_belongs(&self, shop_id: i32, group_id: i64) -> bool {
        sqlx::query_as::<_, (i64,)>("SELECT id FROM ai_knowledge_group WHERE id=$1 AND shop_id=$2")
            .bind(group_id)
            .bind(shop_id)
            .fetch_optional(self.pool())
            .await
            .ok()
            .flatten()
            .is_some()
    }

    async fn group_names(&self, shop_id: i32) -> Vec<(i64, String)> {
        sqlx::query_as(
            "SELECT id, name FROM ai_knowledge_group
WHERE shop_id = $1 OR ($1 > 0 AND shop_id = 0)",
        )
        .bind(shop_id)
        .fetch_all(self.pool())
        .await
        .unwrap_or_default()
    }

    async fn hit_count30d(&self, knowledge_id: i64) -> i64 {
        let since = now_secs() - 30 * 24 * 3600;
        sqlx::query_as::<_, (i64,)>(
            "SELECT COUNT(*) FROM ai_knowledge_hit WHERE knowledge_id=$1 AND create_time >= $2",
        )
        .bind(knowledge_id)
        .bind(since)
        .fetch_one(self.pool())
        .await
        .map(|r| r.0)
        .unwrap_or(0)
    }

    // ————————————————————— 导入 —————————————————————

    /// Excel 导入（列：问题、相似问法（用“｜”隔开）、答案、分组；照 v6 模板）。
    /// 同作用域同问题更新、否则新建；分组不存在自动建；逐行失败不阻断其余行。
    pub async fn import_xlsx(&self, shop_id: i32, bytes: &[u8]) -> Result<ImportResult> {
        if bytes.len() > 2 * 1024 * 1024 {
            return Err(Error::Validation("请上传不超过2MB的xlsx文件".to_string()));
        }
        let rows = crate::system::excel::read_xlsx(bytes)
            .map_err(|_| Error::Validation("无法读取xlsx文件，请检查导入模板".to_string()))?;
        let Some((head, body)) = rows.split_first() else {
            return Err(Error::Validation("文件里没有读到问答数据".to_string()));
        };
        if !valid_header(head) {
            return Err(Error::Validation(
                "请使用问答导入模板（列：问题、相似问法、答案、分组）".to_string(),
            ));
        }
        self.import_rows(shop_id, body).await
    }

    /// 文本粘贴导入：每行「问题<TAB>相似问法（｜隔开）<TAB>答案<TAB>分组」，
    /// 无表头；与 Excel 同落库口径。
    pub async fn import_text(&self, shop_id: i32, text: &str) -> Result<ImportResult> {
        let rows: Vec<Vec<String>> = text
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(|l| l.split('\t').map(str::to_string).collect())
            .collect();
        if rows.is_empty() {
            return Err(Error::Validation("没有可导入的内容".to_string()));
        }
        self.import_rows(shop_id, &rows).await
    }

    async fn import_rows(&self, shop_id: i32, body: &[Vec<String>]) -> Result<ImportResult> {
        if body.len() > IMPORT_MAX_ROWS {
            return Err(Error::Validation(format!(
                "问答导入最多{IMPORT_MAX_ROWS}行"
            )));
        }
        let mut result = ImportResult::default();
        for (idx, cells) in body.iter().enumerate() {
            let row_no = idx + 2;
            if cells.iter().all(|c| c.trim().is_empty()) {
                continue;
            }
            match self
                .import_one(shop_id, cells, &mut result.created_groups)
                .await
            {
                Ok(true) => result.created += 1,
                Ok(false) => result.updated += 1,
                Err(e) => result.failed.push(ImportFailure {
                    row: row_no,
                    reason: e.to_string().replace("参数校验失败: ", ""),
                }),
            }
        }
        if result.created + result.updated == 0 && result.failed.is_empty() {
            return Err(Error::Validation(
                "文件里没有读到问答数据，请按模板从第2行开始填写".to_string(),
            ));
        }
        Ok(result)
    }

    /// 返回 Ok(true)=新建、Ok(false)=更新。
    async fn import_one(
        &self,
        shop_id: i32,
        cells: &[String],
        created_groups: &mut Vec<String>,
    ) -> Result<bool> {
        let get = |i: usize| cells.get(i).cloned().unwrap_or_default();
        let question = one_line(&get(0));
        let mut dto = KnowledgeSave {
            question: question.clone(),
            similar_questions: split_imported(&get(1)),
            answer: get(2).trim().to_string(),
            status: Some(1),
            ..Default::default()
        };
        validate(&dto)?;
        // 同作用域同问题更新（保留原状态/发送方式/分组，v6 同口径）。
        let existing: Option<(i64, i64, i16, String)> = sqlx::query_as(
            "SELECT id, group_id, status, send_mode FROM ai_knowledge
WHERE shop_id=$1 AND question=$2 ORDER BY id LIMIT 1",
        )
        .bind(shop_id)
        .bind(&question)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let created = existing.is_none();
        if let Some((id, group_id, status, send_mode)) = existing {
            dto.id = id;
            dto.group_id = group_id;
            dto.status = Some(status);
            dto.send_mode = Some(send_mode);
        }
        let group_name = one_line(&get(3));
        if !group_name.is_empty() {
            dto.group_id = self
                .find_or_create_group(shop_id, &group_name, created_groups)
                .await?;
        }
        self.save(shop_id, &dto).await?;
        Ok(created)
    }

    async fn find_or_create_group(
        &self,
        shop_id: i32,
        name: &str,
        created_groups: &mut Vec<String>,
    ) -> Result<i64> {
        if let Some((id,)) = sqlx::query_as::<_, (i64,)>(
            "SELECT id FROM ai_knowledge_group WHERE shop_id=$1 AND name=$2",
        )
        .bind(shop_id)
        .bind(name)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?
        {
            return Ok(id);
        }
        let vo = self.save_group(shop_id, 0, name).await?;
        created_groups.push(name.to_string());
        Ok(vo.id)
    }

    // ————————————————————— 检索与注入 —————————————————————

    /// 关键词检索：本店 + 平台（shop_id=0 时仅平台），启用条目，
    /// 精确命中最前、其余按命中词数（同分本店优先、再按 id）。
    pub async fn retrieve(&self, shop_id: i32, message: &str) -> Vec<KnowledgeHit> {
        let mut hits = self.retrieve_with(shop_id, message, &NoVector).await;
        super::embedding::rerank(self.pool(), shop_id, message, &mut hits).await;
        hits
    }

    pub async fn retrieve_with(
        &self,
        shop_id: i32,
        message: &str,
        vectors: &dyn VectorRetriever,
    ) -> Vec<KnowledgeHit> {
        let include_similar = super::policy::Policy::load(&self.repos).await
            .is_ok_and(|p| p.features.similar);
        let terms = keywords(message);
        let mut hits: Vec<KnowledgeHit> = Vec::new();
        if !terms.is_empty() {
            let mut cond = String::new();
            for (i, _) in terms.iter().enumerate() {
                if i > 0 {
                    cond.push_str(" OR ");
                }
                if !include_similar {
                    cond.push_str(&format!("question ILIKE ${} ESCAPE '!'", i + 2));
                    continue;
                }
                cond.push_str(&format!(
                    "(question ILIKE ${0} ESCAPE '!' OR similar_questions ILIKE ${0} ESCAPE '!')",
                    i + 2
                ));
            }
            let sql = format!(
                "SELECT {ROW_COLS} FROM ai_knowledge
WHERE status = 1 AND (shop_id = $1 OR ($1 > 0 AND shop_id = 0)) AND ({cond})"
            );
            let mut q = sqlx::query_as::<_, Row>(&sql).bind(shop_id);
            for term in &terms {
                q = q.bind(format!("%{}%", escape_like(term)));
            }
            if let Ok(rows) = q.fetch_all(self.pool()).await {
                for row in rows {
                    let similar = if include_similar { parse_similar(&row.4) } else { Vec::new() };
                    let score = score_of(&row.3, &similar, &terms);
                    if score <= 0 {
                        continue;
                    }
                    let exact = is_exact(&row.3, &similar, message);
                    hits.push(KnowledgeHit {
                        id: row.0,
                        shop_id: row.1,
                        question: row.3,
                        answer: row.5,
                        send_mode: row.6,
                        score,
                        exact,
                    });
                }
            }
        }
        // 向量预留：现行 NoVector 恒空；接入后向量序在前、关键词补齐（v6 口径）。
        let vector_ids = vectors.similar_ids(shop_id, message, RETRIEVE_LIMIT);
        if !vector_ids.is_empty() {
            let mut merged: Vec<KnowledgeHit> = Vec::new();
            for id in &vector_ids {
                if let Some(pos) = hits.iter().position(|h| h.id == *id) {
                    merged.push(hits.remove(pos));
                }
            }
            merged.extend(hits);
            hits = merged;
        }
        sort_hits(&mut hits, shop_id);
        hits.truncate(RETRIEVE_LIMIT);
        hits
    }

    /// 落命中记录（引用可溯）；失败不阻断主链。
    pub async fn record_hits(
        &self,
        shop_id: i32,
        conversation_id: i64,
        surface: &str,
        hits: &[KnowledgeHit],
    ) {
        let now = now_secs();
        for hit in hits {
            let _ = sqlx::query(
"INSERT INTO ai_knowledge_hit (shop_id, knowledge_id, conversation_id, surface, create_time)
VALUES ($1,$2,$3,$4,$5)",
)
.bind(shop_id)
.bind(hit.id)
.bind(conversation_id)
.bind(surface)
.bind(now)
.execute(self.pool())
.await;
        }
    }

    /// AI 接待消费接口（接待引擎落地时调用）：返回可注入的依据块与命中；
    /// 精确命中且 send_mode=verbatim 时 `verbatim` 给出可原样发送的答案
    /// （不调模型，v6 同口径）。无命中返回空块，接待面须明确不编造。
    pub async fn reception_context(
        &self,
        shop_id: i32,
        message: &str,
    ) -> (String, Vec<KnowledgeHit>, Option<String>) {
        let hits = self.retrieve(shop_id, message).await;
        let verbatim = hits
            .iter()
            .find(|h| h.exact && h.send_mode == SEND_VERBATIM)
            .map(|h| h.answer.clone());
        (prompt_block(&hits), hits, verbatim)
    }
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Internal(e.to_string())
}

fn group_name_err(e: &sqlx::Error) -> Error {
    if e.to_string().contains("uk_ai_knowledge_group_scope_name") {
        Error::Validation("分组名称已存在".to_string())
    } else {
        db_err_ref(e)
    }
}

fn db_err_ref(e: &sqlx::Error) -> Error {
    Error::Internal(e.to_string())
}

fn vo_of(row: Row, scope: i32, groups: &[(i64, String)], hit_count30d: i64) -> KnowledgeVO {
    let group_name = groups
        .iter()
        .find(|(id, _)| *id == row.2)
        .map(|(_, n)| n.clone())
        .unwrap_or_else(|| "未分组".to_string());
    KnowledgeVO {
        id: row.0,
        shop_id: row.1,
        group_id: if group_name == "未分组" { 0 } else { row.2 },
        group_name,
        question: row.3,
        similar_questions: parse_similar(&row.4),
        answer: row.5,
        send_mode: if row.6 == SEND_VERBATIM {
            SEND_VERBATIM.to_string()
        } else {
            SEND_REWRITE.to_string()
        },
        status: row.7,
        hit_count30d,
        editable: row.1 == scope,
        update_time: row.8,
    }
}

/// 校验并归一（问题/相似问法/答案/发送方式），口径照 v6 validate。
fn validate(dto: &KnowledgeSave) -> Result<(String, Vec<String>, String, String)> {
    let question = one_line(&dto.question);
    if question.is_empty() || question.chars().count() > QUESTION_MAX {
        return Err(Error::Validation(format!("问题为 1 至 {QUESTION_MAX} 字")));
    }
    let answer = dto.answer.trim().to_string();
    if answer.is_empty() || answer.chars().count() > ANSWER_MAX {
        return Err(Error::Validation(format!("答案为 1 至 {ANSWER_MAX} 字")));
    }
    let similar = normalize_similar(&dto.similar_questions, &question)?;
    let send_mode = match dto.send_mode.as_deref() {
        None | Some(SEND_REWRITE) => SEND_REWRITE.to_string(),
        Some(SEND_VERBATIM) => SEND_VERBATIM.to_string(),
        Some(_) => return Err(Error::Validation("发送方式不合法".to_string())),
    };
    if let Some(s) = dto.status {
        if s != 0 && s != 1 {
            return Err(Error::Validation("状态不合法".to_string()));
        }
    }
    Ok((question, similar, answer, send_mode))
}

fn normalize_similar(values: &[String], question: &str) -> Result<Vec<String>> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for v in values {
        let s = one_line(v);
        if s.is_empty() || s == question || !seen.insert(s.clone()) {
            continue;
        }
        if s.chars().count() > QUESTION_MAX {
            return Err(Error::Validation(format!(
                "相似问法每条最多{QUESTION_MAX}字"
            )));
        }
        out.push(s);
    }
    if out.len() > SIMILAR_MAX {
        return Err(Error::Validation(format!("相似问法最多{SIMILAR_MAX}条")));
    }
    Ok(out)
}

fn similar_to_text(values: &[String]) -> String {
    if values.is_empty() {
        String::new()
    } else {
        serde_json::to_string(values).unwrap_or_default()
    }
}

/// 读相似问法：JSON 数组；兼容「、」分隔旧值（v6 同口径）。
fn parse_similar(raw: &str) -> Vec<String> {
    let value = raw.trim();
    if value.is_empty() {
        return Vec::new();
    }
    if value.starts_with('[') {
        if let Ok(list) = serde_json::from_str::<Vec<String>>(value) {
            return list
                .into_iter()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
        }
    }
    value
        .split('、')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// 导入相似问法以「｜」隔开（半角 | 也认，v6 同口径）。
fn split_imported(value: &str) -> Vec<String> {
    value.split(['｜', '|']).map(str::to_string).collect()
}

fn valid_header(head: &[String]) -> bool {
    let get = |i: usize| head.get(i).map(|s| s.trim()).unwrap_or("");
    get(0) == "问题" && get(1).starts_with("相似问法") && get(2) == "答案" && get(3) == "分组"
}

fn one_line(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn escape_like(value: &str) -> String {
    value
        .replace('!', "!!")
        .replace('%', "!%")
        .replace('_', "!_")
}

/// 分词（照 v6 keywords）：字母数字串 + 汉字二元组，滤虚词，上限 16 词。
fn keywords(message: &str) -> Vec<String> {
    let input: String = message.chars().take(400).collect::<String>().to_lowercase();
    let mut out: Vec<String> = Vec::new();
    let mut seen = HashSet::new();
    let mut push = |w: String, out: &mut Vec<String>| {
        if out.len() < 16 && !filler(&w) && seen.insert(w.clone()) {
            out.push(w);
        }
    };
    let mut word = String::new();
    let flush = |word: &mut String,
                 out: &mut Vec<String>,
                 push: &mut dyn FnMut(String, &mut Vec<String>)| {
        if word.chars().count() >= 2 {
            let w: String = word.chars().take(32).collect();
            push(w.clone(), out);
            let chars: Vec<char> = w.chars().collect();
            if chars.iter().any(|c| is_han(*c)) {
                for pair in chars.windows(2) {
                    push(pair.iter().collect(), out);
                }
            }
        }
        word.clear();
    };
    for c in input.chars() {
        if c.is_alphanumeric() {
            word.push(c);
        } else {
            flush(&mut word, &mut out, &mut push);
        }
    }
    flush(&mut word, &mut out, &mut push);
    out
}

fn is_han(c: char) -> bool {
    ('\u{4e00}'..='\u{9fff}').contains(&c)
}

const FILLERS: &[&str] = &[
    "怎么", "什么", "可以", "我的", "你们", "我们", "请问", "一下", "这个", "那个", "是否", "有没",
    "没有", "能不", "不能", "如何", "为什", "为何", "么时", "时候", "哪些", "哪里", "多少", "是不",
    "不是", "现在", "还是", "然后", "就是", "知道", "需要", "想要", "我想", "我要", "您好", "你好",
    "谢谢", "麻烦",
];

fn filler(word: &str) -> bool {
    if FILLERS.contains(&word) {
        return true;
    }
    let chars: Vec<char> = word.chars().collect();
    chars.len() == 2
        && chars.iter().all(|c| is_han(*c))
        && chars.iter().any(|c| "的了吗呢吧啊呀么哦嘛啦".contains(*c))
}

fn score_of(question: &str, similar: &[String], terms: &[String]) -> i32 {
    let text = format!("{} {}", question, similar.join(" ")).to_lowercase();
    terms.iter().filter(|t| text.contains(t.as_str())).count() as i32
}

/// 精确命中（照 v6 exactMatch）：忽略标点空格大小写与礼貌前后缀。
fn is_exact(question: &str, similar: &[String], message: &str) -> bool {
    let asked = plain(message);
    if asked.is_empty() {
        return false;
    }
    std::iter::once(question)
        .chain(similar.iter().map(String::as_str))
        .any(|form| {
            let known = plain(form);
            !known.is_empty() && (asked == known || polite(&asked) == known)
        })
}

fn plain(value: &str) -> String {
    value
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn polite(value: &str) -> String {
    let mut s = value;
    for prefix in ["请问", "麻烦问一下", "我想问一下", "想问一下", "请教一下"] {
        if let Some(rest) = s.strip_prefix(prefix) {
            s = rest;
            break;
        }
    }
    let s = s.strip_suffix("谢谢").unwrap_or(s);
    s.trim_end_matches(['呀', '啊', '呢', '哦', '嘛'])
        .to_string()
}

/// 排序：精确命中最前 → 分数高 → 本店优先于平台 → id 小。
fn sort_hits(hits: &mut [KnowledgeHit], shop_id: i32) {
    hits.sort_by(|a, b| {
        b.exact
            .cmp(&a.exact)
            .then(b.score.cmp(&a.score))
            .then((b.shop_id == shop_id).cmp(&(a.shop_id == shop_id)))
            .then(a.id.cmp(&b.id))
    });
}

/// 注入拼装：带引用标记与来源作用域；无命中返回空串（调用方明示不编造）。
#[must_use]
pub fn prompt_block(hits: &[KnowledgeHit]) -> String {
    if hits.is_empty() {
        return String::new();
    }
    let mut out = String::from(
        "以下是店铺知识库依据（仅可依据这些内容回答相关问题，引用时保留 [K编号] 标记；\
依据没有覆盖的内容不要编造，明确说明不清楚并建议转人工）：\n",
    );
    for hit in hits {
        let scope = if hit.shop_id == 0 { "平台" } else { "本店" };
        out.push_str(&format!(
            "[K{}]（{}）问：{}\n答：{}\n",
            hit.id, scope, hit.question, hit.answer
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hit(id: i64, shop_id: i32, score: i32, exact: bool) -> KnowledgeHit {
        KnowledgeHit {
            id,
            shop_id,
            question: format!("问题{id}"),
            answer: "答案".to_string(),
            send_mode: SEND_REWRITE.to_string(),
            score,
            exact,
        }
    }

    #[test]
    fn keywords_filter_fillers_and_split_han_pairs() {
        let terms = keywords("请问退货运费怎么算？");
        assert!(!terms.iter().any(|t| t == "请问" || t == "怎么"));
        assert!(terms.iter().any(|t| t == "退货"));
        assert!(terms.iter().any(|t| t == "运费"));
    }

    #[test]
    fn sort_exact_first_then_score_then_own_shop() {
        let mut hits = vec![hit(1, 0, 5, false), hit(2, 7, 5, false), hit(3, 0, 1, true)];
        sort_hits(&mut hits, 7);
        assert_eq!(hits.iter().map(|h| h.id).collect::<Vec<_>>(), vec![3, 2, 1]);
    }

    #[test]
    fn platform_scope_never_prefers_shop_rows() {
        // 平台面 shop_id=0：排序不把店铺行提前（检索 SQL 本就只取平台行）。
        let mut hits = vec![hit(1, 7, 3, false), hit(2, 0, 3, false)];
        sort_hits(&mut hits, 0);
        assert_eq!(hits[0].id, 2);
    }

    #[test]
    fn exact_match_ignores_punctuation_and_politeness() {
        assert!(is_exact("退货运费谁承担", &[], "请问，退货运费谁承担？"));
        assert!(!is_exact("退货运费谁承担", &[], "退货运费谁承担一半"));
        assert!(is_exact(
            "怎么开发票",
            &["发票怎么开".to_string()],
            "发票怎么开呀"
        ));
    }

    #[test]
    fn prompt_block_carries_citations_and_no_fabrication_rule() {
        let block = prompt_block(&[hit(9, 0, 2, false)]);
        assert!(block.contains("[K9]"));
        assert!(block.contains("不要编造"));
        assert!(prompt_block(&[]).is_empty());
    }

    #[test]
    fn similar_parse_json_and_legacy() {
        assert_eq!(parse_similar("[\"a\",\"b\"]"), vec!["a", "b"]);
        assert_eq!(parse_similar("a、b"), vec!["a", "b"]);
        assert!(parse_similar("").is_empty());
    }

    #[test]
    fn validate_rejects_overlong_and_bad_send_mode() {
        let bad = KnowledgeSave {
            question: "问".repeat(QUESTION_MAX + 1),
            answer: "答".to_string(),
            ..Default::default()
        };
        assert!(validate(&bad).is_err());
        let bad2 = KnowledgeSave {
            question: "问".to_string(),
            answer: "答".to_string(),
            send_mode: Some("auto".to_string()),
            ..Default::default()
        };
        assert!(validate(&bad2).is_err());
    }
}
