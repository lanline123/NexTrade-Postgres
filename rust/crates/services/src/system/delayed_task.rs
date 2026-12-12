//! 通用延迟任务落库 + 补偿扫描（v6 优化3 模型借鉴，我方 Rust 实现）。
//!
//! 替代内存假 MQ（`infrastructure::queue` 已明确未接线）：任务先落
//! `delayed_task` 表（迁移 047），scheduler 周期领取到期任务在进程内
//! 按 `task_type` 分发；语义对齐 v6 `DelayedTaskServiceImpl`：
//! - 失败退避：首次 5 分钟、翻倍、上限 1 小时；
//! - 最多自动重试 [`MAX_DISPATCH`] 次，超过转死信保留待人工处理；
//! - 执行中超过 [`STALE_SECONDS`] 视为实例中断，补偿扫描重置为失败待重试；
//! - 领取用 `FOR UPDATE SKIP LOCKED` + 状态条件更新，多实例不重复执行
//!   （处理器仍须幂等，领取后进程崩溃会由 stale 重置重放）。
//!
//! 取舍（最小完整版）：不引入 RabbitMQ，DB 即队列；处理器注册表为
//! 进程内 match，新增任务类型在此加分支。现有 scheduler 轮询 loop
//! （订单超时取消等）与支付 outbox 不迁移到本表——它们已有幂等补偿
//! 语义，本表承接今后需要「延迟 + 可靠投递」的新链路。
//!
//! admin 座位（FIX3-C）：`list_admin` 分页列表（含死信）+ `retry` /
//! `cancel` 手动处置，端点见 `api/admin` 的 `setting/delayedTask/*`。

use std::sync::Arc;

use serde_json::Value;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 状态：待执行。
pub const STATUS_PENDING: i16 = 0;
/// 状态：执行中。
pub const STATUS_RUNNING: i16 = 1;
/// 状态：完成。
pub const STATUS_DONE: i16 = 2;
/// 状态：失败待重试。
pub const STATUS_FAILED: i16 = 3;
/// 状态：已取消。
pub const STATUS_CANCELLED: i16 = 4;
/// 状态：死信（超过自动重试上限，保留待人工处理）。
pub const STATUS_DEAD: i16 = 5;

/// 退避基数（秒）：首次失败后 5 分钟重试。
pub const BACKOFF_BASE_SECONDS: i64 = 5 * 60;
/// 退避上限（秒）：1 小时。
pub const BACKOFF_MAX_SECONDS: i64 = 60 * 60;
/// 最多自动分发次数，超过转死信。
pub const MAX_DISPATCH: i32 = 5;
/// 执行中超过该时长（秒）视为实例中断。
pub const STALE_SECONDS: i64 = 10 * 60;
/// 每轮补偿扫描最多领取任务数。
pub const BATCH_SIZE: i64 = 100;

/// 状态中文名（admin 列表展示；未知状态回「未知」不伪造）。
#[must_use]
pub fn status_label(status: i16) -> &'static str {
    match status {
        STATUS_PENDING => "待执行",
        STATUS_RUNNING => "执行中",
        STATUS_DONE => "已完成",
        STATUS_FAILED => "失败待重试",
        STATUS_CANCELLED => "已取消",
        STATUS_DEAD => "死信",
        _ => "未知",
    }
}

/// 可手动重试的状态：待执行（提前到期）/失败待重试/死信。
#[must_use]
pub fn can_retry(status: i16) -> bool {
    matches!(status, STATUS_PENDING | STATUS_FAILED | STATUS_DEAD)
}

/// 可手动取消的状态：待执行/失败待重试/死信（丢弃死信）。
/// 执行中不取消（处理器可能正在跑，取消会与完成/失败落账竞态）；
/// 已完成/已取消为终态。
#[must_use]
pub fn can_cancel(status: i16) -> bool {
    matches!(status, STATUS_PENDING | STATUS_FAILED | STATUS_DEAD)
}

/// admin 列表一行（payload 原样回传供排查，不做业务解释）。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DelayedTaskAdminRow {
    pub id: i64,
    pub task_type: String,
    pub biz_key: String,
    pub payload: Value,
    pub status: i16,
    pub status_label: String,
    /// 计划/下次执行时间（epoch 秒）。
    pub execute_time: i64,
    pub dispatch_count: i32,
    pub fail_count: i32,
    pub last_error: String,
    pub add_time: i64,
    pub update_time: i64,
    pub can_retry: bool,
    pub can_cancel: bool,
}

/// admin 列表分页结果（ListPage `{records,total}` 信封）。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DelayedTaskAdminList {
    pub records: Vec<DelayedTaskAdminRow>,
    pub total: i64,
    /// 各状态计数（下标=状态码 0..=5），供死信可见性提示。
    pub status_counts: Vec<i64>,
}

/// admin 列表筛选（状态/类型精确 + 关键词模糊 biz_key/task_type）。
#[derive(Debug, Clone, Default)]
pub struct DelayedTaskAdminQuery {
    pub page: i64,
    pub size: i64,
    pub status: Option<i16>,
    pub task_type: Option<String>,
    pub keyword: Option<String>,
}

/// 失败退避秒数：第 n 次失败后 `5min * 2^(n-1)`，上限 1 小时（v6 同口径）。
#[must_use]
pub fn backoff_seconds(fail_count: i32) -> i64 {
    let shift = (fail_count - 1).clamp(0, 10);
    (BACKOFF_BASE_SECONDS << shift).min(BACKOFF_MAX_SECONDS)
}

fn now_secs() -> i64 {
    nextrade_core::time::now_seconds()
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

#[derive(Debug, Clone, sqlx::FromRow)]
struct DelayedTaskRow {
    id: i64,
    task_type: String,
    biz_key: String,
    payload: Value,
    dispatch_count: i32,
    fail_count: i32,
}

/// 通用延迟任务服务。构造方式与其它服务一致：现场 `new(repos.clone())`。
pub struct DelayedTaskService {
    repos: Arc<Repositories>,
}

impl DelayedTaskService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 落库调度一个延迟任务，返回任务 id。
    ///
    /// `biz_key` 非空时同类型同业务键的未终结任务去重：已存在则返回
    /// 既有 id，不重复落行。`delay_secs <= 0` 表示立即到期（下一轮扫描执行）。
    ///
    /// # Errors
    /// 数据库写入失败（表不存在时亦在此报错，调用方须感知，不得假成功）。
    pub async fn schedule(
        &self,
        task_type: &str,
        biz_key: &str,
        payload: Value,
        delay_secs: i64,
    ) -> Result<i64> {
        let now = now_secs();
        let execute_time = now + delay_secs.max(0);
        let inserted: Option<i64> = sqlx::query_scalar(
            "INSERT INTO delayed_task \
             (task_type, biz_key, payload, status, execute_time, add_time, update_time) \
             VALUES ($1, $2, $3, 0, $4, $5, $5) \
             ON CONFLICT (task_type, biz_key) WHERE biz_key <> '' AND status IN (0, 1, 3) \
             DO NOTHING RETURNING id",
        )
        .bind(task_type)
        .bind(biz_key)
        .bind(&payload)
        .bind(execute_time)
        .bind(now)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        if let Some(id) = inserted {
            return Ok(id);
        }
        // 去重命中：返回既有未终结任务 id。
        let existing: Option<i64> = sqlx::query_scalar(
            "SELECT id FROM delayed_task WHERE task_type=$1 AND biz_key=$2 \
             AND status IN (0, 1, 3) ORDER BY id LIMIT 1",
        )
        .bind(task_type)
        .bind(biz_key)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        existing.ok_or_else(|| Error::Internal("延迟任务落库去重后未找到既有任务".into()))
    }

    /// 是否存在计划时间晚于 `execute_after` 的待执行任务（v6 hasPendingAfter）。
    ///
    /// # Errors
    /// 数据库读取失败。
    pub async fn has_pending_after(
        &self,
        task_type: &str,
        biz_key: &str,
        execute_after: i64,
    ) -> Result<bool> {
        let count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM delayed_task WHERE task_type=$1 AND biz_key=$2 \
             AND status=$3 AND execute_time > $4",
        )
        .bind(task_type)
        .bind(biz_key)
        .bind(STATUS_PENDING)
        .bind(execute_after)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(db_err)?;
        Ok(count > 0)
    }

    /// 人工重试：死信/失败/待执行任务重置为立即到期并清零分发计数（v6 retry）。
    ///
    /// # Errors
    /// 数据库写入失败。
    pub async fn retry(&self, task_id: i64) -> Result<bool> {
        let now = now_secs();
        let affected = sqlx::query(
            "UPDATE delayed_task SET status=$1, dispatch_count=0, fail_count=0, \
             execute_time=$2, update_time=$2 WHERE id=$3 AND status IN ($1, $4, $5)",
        )
        .bind(STATUS_PENDING)
        .bind(now)
        .bind(task_id)
        .bind(STATUS_FAILED)
        .bind(STATUS_DEAD)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?
        .rows_affected();
        Ok(affected == 1)
    }

    /// 取消未终结任务（v6 cancel；admin 座位扩至死信=丢弃）。
    /// 执行中/已完成/已取消不可取消，返回 `false`。
    ///
    /// # Errors
    /// 数据库写入失败。
    pub async fn cancel(&self, task_id: i64) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE delayed_task SET status=$1, update_time=$2 \
             WHERE id=$3 AND status IN ($4, $5, $6)",
        )
        .bind(STATUS_CANCELLED)
        .bind(now_secs())
        .bind(task_id)
        .bind(STATUS_PENDING)
        .bind(STATUS_FAILED)
        .bind(STATUS_DEAD)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?
        .rows_affected();
        Ok(affected == 1)
    }

    /// admin 分页列表：按 id 倒序（新任务在前），死信与其它状态同表
    /// 可见、可按状态筛选；附各状态计数供死信提示。
    ///
    /// # Errors
    /// 数据库读取失败（表不存在时亦在此报错，不假装空列表）。
    pub async fn list_admin(
        &self,
        query: &DelayedTaskAdminQuery,
    ) -> Result<DelayedTaskAdminList> {
        let page = query.page.max(1);
        let size = query.size.clamp(1, 100);
        let task_type = query
            .task_type
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let keyword = query
            .keyword
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{s}%"));
        // 筛选条件以参数化 OR 空判表达，避免拼 SQL。
        let total: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM delayed_task \
             WHERE ($1::smallint IS NULL OR status=$1) \
             AND ($2::text IS NULL OR task_type=$2) \
             AND ($3::text IS NULL OR biz_key ILIKE $3 OR task_type ILIKE $3)",
        )
        .bind(query.status)
        .bind(task_type)
        .bind(keyword.as_deref())
        .fetch_one(&self.repos.pool)
        .await
        .map_err(db_err)?;
        #[allow(clippy::type_complexity)]
        let rows: Vec<(
            i64,
            String,
            String,
            Value,
            i16,
            i64,
            i32,
            i32,
            String,
            i64,
            i64,
        )> = sqlx::query_as(
            "SELECT id, task_type, biz_key, payload, status, execute_time, \
             dispatch_count, fail_count, last_error, add_time, update_time \
             FROM delayed_task \
             WHERE ($1::smallint IS NULL OR status=$1) \
             AND ($2::text IS NULL OR task_type=$2) \
             AND ($3::text IS NULL OR biz_key ILIKE $3 OR task_type ILIKE $3) \
             ORDER BY id DESC LIMIT $4 OFFSET $5",
        )
        .bind(query.status)
        .bind(task_type)
        .bind(keyword.as_deref())
        .bind(size)
        .bind((page - 1) * size)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let counts: Vec<(i16, i64)> = sqlx::query_as(
            "SELECT status, COUNT(*) FROM delayed_task GROUP BY status",
        )
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let mut status_counts = vec![0_i64; 6];
        for (status, count) in counts {
            if (0..6).contains(&status) {
                status_counts[status as usize] = count;
            }
        }
        Ok(DelayedTaskAdminList {
            records: rows
                .into_iter()
                .map(
                    |(
                        id,
                        task_type,
                        biz_key,
                        payload,
                        status,
                        execute_time,
                        dispatch_count,
                        fail_count,
                        last_error,
                        add_time,
                        update_time,
                    )| DelayedTaskAdminRow {
                        id,
                        task_type,
                        biz_key,
                        payload,
                        status,
                        status_label: status_label(status).to_string(),
                        execute_time,
                        dispatch_count,
                        fail_count,
                        last_error,
                        add_time,
                        update_time,
                        can_retry: can_retry(status),
                        can_cancel: can_cancel(status),
                    },
                )
                .collect(),
            total,
            status_counts,
        })
    }

    /// 补偿扫描一轮：先重置 stale 执行中任务，再领取到期任务逐个分发。
    /// 返回本轮分发数。表不存在（迁移未执行）时返回 Err，由 scheduler
    /// 记日志，不影响现行链路。
    ///
    /// # Errors
    /// 数据库读写失败。
    pub async fn process_due(&self, limit: i64) -> Result<usize> {
        self.reset_stale().await?;
        let tasks = self.claim_due(limit.clamp(1, BATCH_SIZE)).await?;
        let count = tasks.len();
        for task in tasks {
            match self.dispatch(&task).await {
                Ok(()) => self.mark_done(task.id).await?,
                Err(e) => self.mark_failed(&task, &e.to_string()).await?,
            }
        }
        Ok(count)
    }

    /// 执行中超时重置为失败待重试（实例中断/消费卡住，v6 resetStale）。
    async fn reset_stale(&self) -> Result<u64> {
        let now = now_secs();
        let affected = sqlx::query(
            "UPDATE delayed_task SET status=$1, execute_time=$2, \
             last_error='执行中超时（实例中断或消费卡住）', update_time=$2 \
             WHERE status=$3 AND update_time < $4",
        )
        .bind(STATUS_FAILED)
        .bind(now)
        .bind(STATUS_RUNNING)
        .bind(now - STALE_SECONDS)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?
        .rows_affected();
        if affected > 0 {
            tracing::warn!("延迟任务补偿：重置 stale 执行中任务 {affected} 条");
        }
        Ok(affected)
    }

    /// 领取到期任务：事务内 SKIP LOCKED 选行并置执行中+分发计数。
    async fn claim_due(&self, limit: i64) -> Result<Vec<DelayedTaskRow>> {
        let now = now_secs();
        let mut tx = self.repos.pool.begin().await.map_err(db_err)?;
        let rows: Vec<DelayedTaskRow> = sqlx::query_as(
            "SELECT id, task_type, biz_key, payload, dispatch_count, fail_count \
             FROM delayed_task WHERE status IN ($1, $2) AND execute_time <= $3 \
             ORDER BY execute_time, id LIMIT $4 FOR UPDATE SKIP LOCKED",
        )
        .bind(STATUS_PENDING)
        .bind(STATUS_FAILED)
        .bind(now)
        .bind(limit)
        .fetch_all(&mut *tx)
        .await
        .map_err(db_err)?;
        for row in &rows {
            sqlx::query(
                "UPDATE delayed_task SET status=$1, dispatch_count=dispatch_count+1, \
                 update_time=$2 WHERE id=$3",
            )
            .bind(STATUS_RUNNING)
            .bind(now)
            .bind(row.id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        }
        tx.commit().await.map_err(db_err)?;
        Ok(rows)
    }

    async fn mark_done(&self, task_id: i64) -> Result<()> {
        sqlx::query(
            "UPDATE delayed_task SET status=$1, update_time=$2 \
             WHERE id=$3 AND status=$4",
        )
        .bind(STATUS_DONE)
        .bind(now_secs())
        .bind(task_id)
        .bind(STATUS_RUNNING)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?;
        Ok(())
    }

    async fn mark_failed(&self, task: &DelayedTaskRow, error: &str) -> Result<()> {
        let now = now_secs();
        let fail_count = task.fail_count + 1;
        let dispatch_count = task.dispatch_count + 1;
        let (status, execute_time) = if dispatch_count >= MAX_DISPATCH {
            (STATUS_DEAD, now)
        } else {
            (STATUS_FAILED, now + backoff_seconds(fail_count))
        };
        let truncated: String = error.chars().take(500).collect();
        sqlx::query(
            "UPDATE delayed_task SET status=$1, fail_count=$2, execute_time=$3, \
             last_error=$4, update_time=$5 WHERE id=$6 AND status=$7",
        )
        .bind(status)
        .bind(fail_count)
        .bind(execute_time)
        .bind(&truncated)
        .bind(now)
        .bind(task.id)
        .bind(STATUS_RUNNING)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?;
        if status == STATUS_DEAD {
            tracing::error!(
                "延迟任务转死信: id={} type={} biz_key={} err={truncated}",
                task.id,
                task.task_type,
                task.biz_key
            );
        } else {
            tracing::warn!(
                "延迟任务失败待重试: id={} type={} 第{fail_count}次 err={truncated}",
                task.id,
                task.task_type
            );
        }
        Ok(())
    }

    /// 进程内分发注册表。新增任务类型在此加分支；未知类型显式失败
    /// （退避重试后转死信），绝不静默丢弃。
    async fn dispatch(&self, task: &DelayedTaskRow) -> Result<()> {
        match task.task_type.as_str() {
            // 冒烟/运维探活任务：仅记日志，验证落库→领取→完成全链。
            "system.log" => {
                tracing::info!(
                    "延迟任务 system.log: id={} biz_key={} payload={}",
                    task.id,
                    task.biz_key,
                    task.payload
                );
                Ok(())
            }
            // 微信小程序发货信息录入补偿（v6 WechatShippingRetryTask 对位）。
            crate::trade::wechat_shipping::TASK_TYPE => {
                crate::trade::wechat_shipping::dispatch_delayed(
                    self.repos.clone(),
                    &task.payload,
                )
                .await
            }
            other => Err(Error::Internal(format!("未知延迟任务类型: {other}"))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backoff_doubles_from_five_minutes_capped_at_one_hour() {
        assert_eq!(backoff_seconds(1), 300);
        assert_eq!(backoff_seconds(2), 600);
        assert_eq!(backoff_seconds(3), 1200);
        assert_eq!(backoff_seconds(4), 2400);
        assert_eq!(backoff_seconds(5), 3600);
        assert_eq!(backoff_seconds(20), 3600);
        assert_eq!(backoff_seconds(0), 300);
        assert_eq!(backoff_seconds(-3), 300);
    }

    #[test]
    fn admin_status_labels_and_actions() {
        assert_eq!(status_label(STATUS_PENDING), "待执行");
        assert_eq!(status_label(STATUS_DEAD), "死信");
        assert_eq!(status_label(99), "未知");
        // 重试/取消：待执行、失败待重试、死信可；执行中与终态不可。
        for status in [STATUS_PENDING, STATUS_FAILED, STATUS_DEAD] {
            assert!(can_retry(status), "retry {status}");
            assert!(can_cancel(status), "cancel {status}");
        }
        for status in [STATUS_RUNNING, STATUS_DONE, STATUS_CANCELLED] {
            assert!(!can_retry(status), "retry {status}");
            assert!(!can_cancel(status), "cancel {status}");
        }
    }

    #[test]
    fn status_codes_are_stable() {
        assert_eq!(
            (
                STATUS_PENDING,
                STATUS_RUNNING,
                STATUS_DONE,
                STATUS_FAILED,
                STATUS_CANCELLED,
                STATUS_DEAD
            ),
            (0, 1, 2, 3, 4, 5)
        );
    }
}
