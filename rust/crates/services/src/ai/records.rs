//! 智能客服接待概况、明细和单轮消息。沿用现有会话、欢迎卡和反馈数据。
use std::sync::Arc;

use chrono::{Days, NaiveDate};
use nextrade_core::{
    time::{format_epoch_seconds, platform_day_start_epoch, platform_today_date},
    Error, Result,
};
use nextrade_infrastructure::db::Repositories;
use serde::Deserialize;
use serde_json::{json, Value};

use super::{reception::AiReceptionService, unmatched::AiUnmatchedService};

const RECORDS: &str = include_str!("records.sql");
const IDLE_SECONDS: i64 = 600;

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RecordQuery {
    start_date: Option<String>,
    end_date: Option<String>,
    page: Option<i64>,
    size: Option<i64>,
    keyword: Option<String>,
    result: Option<String>,
}

impl RecordQuery {
    fn bounds(&self) -> Result<(i64, i64)> {
        let parse = |s: &str| {
            NaiveDate::parse_from_str(s, "%Y-%m-%d")
                .map_err(|_| Error::Validation("日期格式不正确".into()))
        };
        let invalid = || Error::Validation("日期范围应为 1 到 90 天".into());
        let end = self
            .end_date
            .as_deref()
            .map(parse)
            .transpose()?
            .unwrap_or_else(platform_today_date);
        let start = match self.start_date.as_deref() {
            Some(s) => parse(s)?,
            None => end.checked_sub_days(Days::new(6)).ok_or_else(invalid)?,
        };
        if !(0..90).contains(&(end - start).num_days()) {
            return Err(invalid());
        }
        Ok((
            platform_day_start_epoch(start),
            platform_day_start_epoch(end.succ_opt().ok_or_else(invalid)?),
        ))
    }

    fn result_code(&self) -> Result<Option<i32>> {
        Ok(match self.result.as_deref().unwrap_or("").trim() {
            "" | "all" => None,
            "ongoing" | "0" => Some(0),
            "resolved" | "1" => Some(1),
            "handoff" | "2" => Some(2),
            "takeover" | "3" => Some(3),
            _ => return Err(Error::Validation("接待结果不正确".into())),
        })
    }
}

pub struct ReceptionRecords {
    repos: Arc<Repositories>,
    shop_id: i32,
}

#[derive(sqlx::FromRow)]
struct Record {
    id: i32,
    conversation_id: i32,
    started: i64,
    until: Option<i64>,
    user_id: Option<i32>,
    user_from: Option<String>,
    nickname: String,
    username: String,
    result: i32,
    reason: String,
    replies: i64,
    unhelpful: i64,
}

impl Record {
    fn view(&self) -> Value {
        let result_text = match self.result {
            0 => "接待中",
            1 => "已解决",
            2 => "转人工",
            3 => "客服接入",
            _ => "",
        };
        let reason = match self.reason.as_str() {
            "buyer_asks_human" => "买家要求转人工",
            "sensitive_word" => "触发敏感词",
            "refund_intent" => "退款或售后咨询",
            "unsupported_type" => "不支持的消息类型",
            "ai_error" => "智能客服暂不可用",
            "ai_miss" => "未匹配到答案",
            "disabled" => "智能客服已关闭",
            "human_takeover" => "客服主动接入",
            _ => "",
        };
        json!({
            "id": self.id, "conversationId": self.conversation_id,
            "cycleStart": format_epoch_seconds(self.started), "userFrom": self.user_from,
            "user": {"userId": self.user_id, "nickname": self.nickname, "username": self.username},
            "replyCount": self.replies, "unhelpfulCount": self.unhelpful,
            "result": self.result, "resultText": result_text,
            "handoffReasonText": reason
        })
    }
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Internal(e.to_string())
}

fn rate(n: i64, total: i64) -> Option<f64> {
    (total > 0).then(|| (n as f64 * 1000.0 / total as f64).round() / 10.0)
}

impl ReceptionRecords {
    pub fn new(repos: Arc<Repositories>, shop_id: i32) -> Self {
        Self { repos, shop_id }
    }

    async fn bot_name(&self) -> Result<String> {
        let name = sqlx::query_scalar::<_, Option<String>>(
            "SELECT ai_name FROM ai_kefu_config WHERE shop_id = $1",
        )
        .bind(self.shop_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?
        .flatten();
        if let Some(name) = name.filter(|s| !s.trim().is_empty()) {
            return Ok(name);
        }
        Ok(AiReceptionService::new(self.repos.clone())
            .platform_config()
            .await
            .bot_name)
    }

    pub async fn overview(&self, q: RecordQuery) -> Result<Value> {
        let (start, end) = q.bounds()?;
        let sql = format!(
            "{RECORDS} SELECT count(*), count(*) FILTER (WHERE result = 1 AND unhelpful = 0),
            count(*) FILTER (WHERE result = 2), COALESCE(sum(unhelpful), 0)::bigint FROM records"
        );
        let (total, resolved, handoff, unhelpful): (i64, i64, i64, i64) = sqlx::query_as(&sql)
            .bind(self.shop_id)
            .bind(start)
            .bind(end)
            .bind(super::now_secs() - IDLE_SECONDS)
            .bind(None::<i32>)
            .fetch_one(&self.repos.pool)
            .await
            .map_err(db_err)?;
        let pending = AiUnmatchedService::new(self.repos.clone())
            .pending_count(self.shop_id)
            .await?;
        Ok(
            json!({"receptions": total,"resolvedRate":rate(resolved,total),"handoffRate":rate(handoff,total),
            "unhelpfulCount":unhelpful,"pendingQuestions":pending,"aiName":self.bot_name().await?}),
        )
    }

    pub async fn list(&self, q: RecordQuery) -> Result<Value> {
        let (start, end) = q.bounds()?;
        let result = q.result_code()?;
        let size = q.size.unwrap_or(20).clamp(1, 100);
        let offset = (q.page.unwrap_or(1).max(1) - 1).saturating_mul(size);
        let keyword = q.keyword.as_deref().unwrap_or("").trim();
        // 同一快照内计算总数和分页，翻到空页也保留匹配总数。strpos 按字面匹配 % 和 _。
        let sql = format!("{RECORDS}, matched AS (
            SELECT * FROM records WHERE ($6::int IS NULL OR result = $6)
            AND ($7 = '' OR strpos(lower(nickname), lower($7)) > 0 OR strpos(lower(username), lower($7)) > 0)
        ) SELECT (SELECT count(*) FROM matched) AS total, page.*
          FROM (VALUES (1)) AS anchor(n) LEFT JOIN (
            SELECT * FROM matched ORDER BY started DESC, id DESC LIMIT $8 OFFSET $9
          ) page ON true ORDER BY started DESC, id DESC");
        use sqlx::{FromRow, Row};
        let rows = sqlx::query(&sql)
            .bind(self.shop_id)
            .bind(start)
            .bind(end)
            .bind(super::now_secs() - IDLE_SECONDS)
            .bind(None::<i32>)
            .bind(result)
            .bind(keyword)
            .bind(size)
            .bind(offset)
            .fetch_all(&self.repos.pool)
            .await
            .map_err(db_err)?;
        let mut records = Vec::new();
        let mut total = 0i64;
        for row in rows {
            total = row.try_get("total").map_err(db_err)?;
            if row
                .try_get::<Option<i32>, _>("id")
                .map_err(db_err)?
                .is_some()
            {
                records.push(Record::from_row(&row).map_err(db_err)?.view());
            }
        }
        Ok(json!({"records":records,"total":total}))
    }

    pub async fn detail(&self, id: i32) -> Result<Value> {
        let missing = || Error::Validation("接待记录不存在".into());
        if id == 0 || id == i32::MIN {
            return Err(missing());
        }
        let sql = format!("{RECORDS} SELECT * FROM records");
        let record: Record = sqlx::query_as(&sql)
            .bind(self.shop_id)
            .bind(0i64)
            .bind(i64::MAX)
            .bind(super::now_secs() - IDLE_SECONDS)
            .bind(id)
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(db_err)?
            .ok_or_else(missing)?;
        // 人工接入后的聊天不属于 AI 接待详情。只显示本轮买家与 AI 的正常消息。
        let rows: Vec<(i32,i16,i64,Option<String>)> = sqlx::query_as(
            r#"SELECT id, type, send_time::bigint, content FROM im_message
            WHERE shop_id = $1 AND conversation_id = $2 AND status = 1
              AND send_time >= $3::bigint AND send_time < $4::bigint
              AND (type = 1 OR (type = 2 AND servant_id = 0 AND extend ~ '"ai"\s*:\s*true'))
              AND id < COALESCE((SELECT min(id) FROM im_message WHERE shop_id = $1 AND conversation_id = $2
                  AND send_time >= $3 AND type = 2 AND servant_id > 0), 2147483647)
            ORDER BY send_time, id"#)
            .bind(self.shop_id).bind(record.conversation_id).bind(record.started).bind(record.until.unwrap_or(i64::MAX))
            .fetch_all(&self.repos.pool).await.map_err(db_err)?;
        let name = self.bot_name().await?;
        let messages: Vec<_> = rows
            .into_iter()
            .map(|(id, ty, ts, raw)| {
                let raw = raw.unwrap_or_default();
                let content = serde_json::from_str::<Value>(&raw)
                    .ok()
                    .and_then(|v| v.get("content").and_then(Value::as_str).map(str::to_owned))
                    .unwrap_or(raw);
                json!({"id":id, "senderType":ty, "sendTime":format_epoch_seconds(ts),
                 "content":content,"aiName":name})
            })
            .collect();
        Ok(json!({"record":record.view(),"messages":messages}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn date_bounds_and_results() {
        let mut q = RecordQuery {
            start_date: Some("2024-01-01".into()),
            end_date: Some("2024-03-30".into()),
            ..Default::default()
        };
        let (start, end) = q.bounds().unwrap();
        assert_eq!(end - start, 90 * 86400);
        for date in ["2024-03-31", "2023-12-31", "invalid"] {
            q.end_date = Some(date.into());
            assert!(q.bounds().is_err());
        }
        for (code, name) in ["ongoing", "resolved", "handoff", "takeover"]
            .iter()
            .enumerate()
        {
            for value in [name.to_string(), code.to_string()] {
                q.result = Some(value);
                assert_eq!(q.result_code().unwrap(), Some(code as i32));
            }
        }
        q.result = Some("unexpected".into());
        assert!(q.result_code().is_err());
        assert_eq!(rate(1, 3), Some(33.3));
        assert_eq!(rate(0, 0), None);
    }

    #[tokio::test]
    #[ignore = "requires TEST_DATABASE_URL (PostgreSQL, temporary tables only)"]
    async fn records_postgres() {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .max_connections(1)
            .connect(&std::env::var("TEST_DATABASE_URL").unwrap())
            .await
            .unwrap();
        sqlx::raw_sql(r#"
            CREATE TEMP TABLE im_conversation (id int, shop_id int, user_id int, user_from text, ai_cycle_start bigint,
                ai_status smallint, status smallint, ai_handoff_reason text, last_update_time int, is_delete smallint);
            CREATE TEMP TABLE im_message (id int, conversation_id int, shop_id int, type smallint, servant_id int,
                send_time int, status smallint, extend text, content text);
            CREATE TEMP TABLE "user" (user_id int, nickname text, username text);
            CREATE TEMP TABLE ai_reception_log (id bigint, conversation_id int, shop_id int, create_time bigint, decision text);
            CREATE TEMP TABLE ai_message_feedback (message_id int, conversation_id int, shop_id int, helpful smallint);
            CREATE TEMP TABLE ai_kefu_config (shop_id int, ai_name text);
            CREATE TEMP TABLE ai_unmatched_question (shop_id int, status smallint);
            INSERT INTO ai_kefu_config VALUES (3,'小星'), (4,'其他店'), (5,'空店');
            INSERT INTO ai_unmatched_question VALUES (3,0), (3,1), (4,0);
            INSERT INTO "user" VALUES (1,'小满%','demo'), (2,'另一位','other');
            INSERT INTO im_conversation VALUES
                (11,3,1,'h5',2000,0,1,'buyer_asks_human',2010,0),
                (12,4,2,'pc',2000,1,1,'',2000,0),
                (13,3,1,'pc',2000,1,1,'',2000,1),
                (14,3,2,'pc',2001,0,1,'human_takeover',2001,0),
                (15,3,1,'pc',0,0,1,'',2000,0);
            INSERT INTO im_message VALUES
                (10,11,3,2,0,1000,1,'{"ai":true,"welcome":true}','欢迎'),
                (11,11,3,1,0,1001,1,'not-json','{"content":"咨询"}'),
                (12,11,3,2,0,1002,1,'{"ai":true,"canFeedback":true,"feedback":"up"}','答复'),
                (13,11,3,1,0,1003,3,null,'撤回'),
                (20,11,3,2,0,2000,1,'{"ai": true, "welcome": true}','欢迎'),
                (21,11,3,2,0,2001,1,'{"ai":true,"canFeedback":true}','转人工'),
                (22,11,3,2,8,2002,1,null,'人工接入'),
                (23,11,3,1,8,2003,1,null,'人工聊天'),
                (24,11,4,1,0,2003,1,null,'其他店'),
                (30,12,4,2,0,2000,1,'{"ai":true,"welcome":true}','其他会话');
            INSERT INTO ai_message_feedback VALUES (12,11,3,0), (21,11,3,0);
        "#).execute(&pool).await.unwrap();
        let repos = Arc::new(Repositories::new(pool));
        let svc = ReceptionRecords::new(repos.clone(), 3);
        let query = || RecordQuery {
            start_date: Some("1969-12-31".into()),
            end_date: Some("1970-01-02".into()),
            ..Default::default()
        };
        let overview = svc.overview(query()).await.unwrap();
        assert_eq!(
            overview,
            json!({"receptions":3,"resolvedRate":33.3,"handoffRate":33.3,
            "unhelpfulCount":1,"pendingQuestions":1,"aiName":"小星"})
        );
        let list = svc
            .list(RecordQuery {
                keyword: Some("%".into()),
                size: Some(1),
                ..query()
            })
            .await
            .unwrap();
        assert_eq!(list["total"], 2);
        assert_eq!(list["records"][0]["id"], 20);
        assert_eq!(list["records"][0]["replyCount"], 1);
        let past = svc
            .list(RecordQuery {
                result: Some("resolved".into()),
                ..query()
            })
            .await
            .unwrap();
        assert_eq!(past["total"], 1);
        assert_eq!(past["records"][0]["id"], 10);
        let empty = svc
            .list(RecordQuery {
                page: Some(100),
                ..query()
            })
            .await
            .unwrap();
        assert_eq!(empty, json!({"total":3,"records":[]}));
        let old = svc.detail(10).await.unwrap();
        assert_eq!(old["messages"].as_array().unwrap().len(), 3);
        assert_eq!(old["messages"][1]["content"], "咨询");
        assert_eq!(
            svc.detail(20).await.unwrap()["messages"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert!(svc.detail(30).await.is_err());
        assert!(svc.detail(-13).await.is_err());
        assert_eq!(svc.detail(-14).await.unwrap()["record"]["result"], 3);
        let blank = ReceptionRecords::new(repos, 5)
            .overview(query())
            .await
            .unwrap();
        assert_eq!(blank["receptions"], 0);
        assert!(blank["resolvedRate"].is_null());
    }
}
