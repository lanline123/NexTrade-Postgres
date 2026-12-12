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

/// 失败退避秒数：第 n 次失败后 `5min * 2^(n-1)`，上限 1 小时（v6 同口径）。
#[must_use]
pub fn backoff_seconds(fail_count: i32) -> i64 {
    let shift = (fail_count - 1).clamp(0, 10);
    (BACKOFF_BASE_SECONDS << shift).min(BACKOFF_MAX_SECONDS)
}

fn now_secs() -> i64 {
    nextrade_common::utils::now_seconds()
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

    /// 取消未终结任务（v6 cancel）。
    ///
    /// # Errors
    /// 数据库写入失败。
    pub async fn cancel(&self, task_id: i64) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE delayed_task SET status=$1, update_time=$2 \
             WHERE id=$3 AND status IN ($4, $5)",
        )
        .bind(STATUS_CANCELLED)
        .bind(now_secs())
        .bind(task_id)
        .bind(STATUS_PENDING)
        .bind(STATUS_FAILED)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?
        .rows_affected();
        Ok(affected == 1)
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
