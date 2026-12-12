//! 支付/退款事件 outbox 仓储（我方新增，PR #6 PAY-001 / PR #7 §5 /
//! PR #8 §4 INV-6 架构收口）。
//!
//! 事件与业务处理同事务落库（生产点在 paylog / order 仓储的事务
//! 变体内），消费者（请求内快路径 + scheduler worker）按事件状态机
//! 推进：待处理 → 处理中（认领租约 + `attempts` 围栏）→ 已完成 /
//! 失败回待处理按退避重试，`attempts` 达上限转死信待人工重放。
//!
//! 迁移未执行（表不存在）时本仓储调用返回数据库错误，由服务层
//! 按「降级回落现行行为」口径处理（见 `is_outbox_table_missing`）。

use serde_json::Value as JsonValue;
use sqlx::{PgPool, Postgres, Transaction};

use nextrade_core::{Error, Result};

// ————————————————————— 事件类型与状态 —————————————————————

/// 支付成功待结算（生产点：paylog 置已付的同事务）。
pub const EVENT_PAY_SETTLE: &str = "pay_settle";
/// 退款回调成功待累加 `paylog.refund_amount`（生产点：退款状态流转的同事务）。
pub const EVENT_REFUND_SETTLE: &str = "refund_settle";
/// 退款执行任务（生产点：审核/自动/买家取消三条执行决策路径）。
pub const EVENT_REFUND_EXECUTE: &str = "refund_execute";
/// 取消订单库存回补（生产点：订单取消流转的同事务，逐订单行一条）。
pub const EVENT_STOCK_RESTORE: &str = "stock_restore";

/// 待处理。
pub const STATUS_PENDING: i16 = 0;
/// 处理中（已被认领，租约内）。
pub const STATUS_PROCESSING: i16 = 1;
/// 已完成（终态）。
pub const STATUS_SUCCEEDED: i16 = 2;
/// 已死信（终态，待人工重放）。
pub const STATUS_DEAD: i16 = 3;

/// 认领次数上限，达到后 release 直接转死信。
pub const MAX_ATTEMPTS: i32 = 10;
/// 处理中租约时长（秒）：`locked_at` 早于 `now - STALE_LOCK_SECS`
/// 的处理中事件视为认领失效（执行者崩溃），可被重新认领。
pub const STALE_LOCK_SECS: i64 = 120;

/// 失败退避（秒）：`min(15 * 2^attempts, 900)`。
#[must_use]
pub fn backoff_secs(attempts: i32) -> i64 {
    let shift = attempts.clamp(0, 6);
    std::cmp::min(15i64 << shift, 900)
}

// ————————————————————— 幂等键 —————————————————————

/// `pay_settle` 幂等键：同一支付单同一渠道交易号只结算一次。
#[must_use]
pub fn pay_settle_key(pay_sn: &str, transaction_id: &str) -> String {
    format!("pay_settle:{pay_sn}:{transaction_id}")
}

/// `refund_settle` 幂等键：一笔渠道退款流水只累加一次。
#[must_use]
pub fn refund_settle_key(paylog_refund_id: i32) -> String {
    format!("refund_settle:{paylog_refund_id}")
}

/// `refund_execute` 幂等键：一笔退款申请只有一个执行任务。
#[must_use]
pub fn refund_execute_key(refund_id: i32) -> String {
    format!("refund_execute:{refund_id}")
}

/// `stock_restore` 幂等键：一个订单行只回补一次。
#[must_use]
pub fn stock_restore_key(order_id: i32, item_id: i32) -> String {
    format!("stock_restore:{order_id}:{item_id}")
}

/// 判断错误是否为「outbox 表不存在」（SQLSTATE 42P01 或错误文本
/// 命中表名缺失）——迁移未执行期的降级判定，服务层据此回落现行
/// 行为。仓储层错误已被映射为文本，故按文本特征匹配。
#[must_use]
pub fn is_outbox_table_missing(err: &Error) -> bool {
    let text = err.to_string();
    text.contains("pay_outbox_event") && text.contains("does not exist")
}

fn now_secs() -> i64 {
    nextrade_core::time::now_seconds()
}

/// outbox 事件行。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OutboxEvent {
    pub event_id: i64,
    pub event_type: String,
    pub event_key: String,
    pub payload: JsonValue,
    pub status: i16,
    pub attempts: i32,
    pub next_attempt_at: i64,
    pub locked_at: Option<i64>,
    pub last_error: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub finished_at: Option<i64>,
}

#[derive(Clone)]
pub struct OutboxRepository {
    pool: PgPool,
}

impl OutboxRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 落一条事件（幂等：同 `event_key` 已存在则不重复插入）。
    /// 返回是否真正插入（false = 已有同键事件，含已完成）。
    pub async fn enqueue(
        &self,
        event_type: &str,
        event_key: &str,
        payload: JsonValue,
    ) -> Result<bool> {
        let now = now_secs();
        let affected = sqlx::query(
            "INSERT INTO pay_outbox_event
             (event_type, event_key, payload, status, attempts,
              next_attempt_at, created_at, updated_at)
             VALUES ($1, $2, $3, 0, 0, $4, $4, $4)
             ON CONFLICT (event_key) DO NOTHING",
        )
        .bind(event_type)
        .bind(event_key)
        .bind(payload)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 按幂等键查事件（运维/快路径判定用）。
    pub async fn find_by_key(&self, event_key: &str) -> Result<Option<OutboxEvent>> {
        sqlx::query_as::<_, OutboxEvent>(
            "SELECT * FROM pay_outbox_event WHERE event_key = $1",
        )
        .bind(event_key)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按状态分页查询（可查面：死信/积压排查）。
    pub async fn list_by_status(
        &self,
        status: i16,
        limit: i64,
    ) -> Result<Vec<OutboxEvent>> {
        sqlx::query_as::<_, OutboxEvent>(
            "SELECT * FROM pay_outbox_event WHERE status = $1
             ORDER BY event_id LIMIT $2",
        )
        .bind(status)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 认领单个事件（按幂等键）：待处理、或处理中但租约已失效
    /// （执行者崩溃）时可认领；已完成/死信/租约内处理中返回 None。
    /// 认领即 `attempts + 1` 并刷新 `locked_at`，返回值即围栏凭据。
    pub async fn claim_by_key(&self, event_key: &str) -> Result<Option<OutboxEvent>> {
        let now = now_secs();
        sqlx::query_as::<_, OutboxEvent>(
            "UPDATE pay_outbox_event
             SET status = 1, attempts = attempts + 1,
                 locked_at = $2, updated_at = $2
             WHERE event_key = $1
               AND (status = 0 OR (status = 1 AND locked_at <= $3))
             RETURNING *",
        )
        .bind(event_key)
        .bind(now)
        .bind(now - STALE_LOCK_SECS)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 认领单个事件（按 ID，worker 对已入队事件的快路径执行用）。
    pub async fn claim_by_id(&self, event_id: i64) -> Result<Option<OutboxEvent>> {
        let now = now_secs();
        sqlx::query_as::<_, OutboxEvent>(
            "UPDATE pay_outbox_event
             SET status = 1, attempts = attempts + 1,
                 locked_at = $2, updated_at = $2
             WHERE event_id = $1
               AND (status = 0 OR (status = 1 AND locked_at <= $3))
             RETURNING *",
        )
        .bind(event_id)
        .bind(now)
        .bind(now - STALE_LOCK_SECS)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 批量认领到期事件（worker 主入口）：待处理且已到
    /// `next_attempt_at`、或处理中但租约失效的事件，按 ID 升序
    /// 取至多 `limit` 条，`FOR UPDATE SKIP LOCKED` 保证多实例
    /// 不重复认领同一条。
    pub async fn claim_due(&self, limit: i64) -> Result<Vec<OutboxEvent>> {
        let now = now_secs();
        sqlx::query_as::<_, OutboxEvent>(
            "UPDATE pay_outbox_event AS e
             SET status = 1, attempts = e.attempts + 1,
                 locked_at = $2, updated_at = $2
             WHERE e.event_id IN (
                 SELECT event_id FROM pay_outbox_event
                 WHERE (status = 0 AND next_attempt_at <= $2)
                    OR (status = 1 AND locked_at <= $3)
                 ORDER BY event_id
                 LIMIT $1
                 FOR UPDATE SKIP LOCKED
             )
             RETURNING e.*",
        )
        .bind(limit)
        .bind(now)
        .bind(now - STALE_LOCK_SECS)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 标记完成（围栏：必须仍是认领时的 `attempts` 且处于处理中，
    /// 否则说明租约已被回收、另有执行者接管，本次完成不生效）。
    pub async fn complete(&self, event_id: i64, attempts: i32) -> Result<bool> {
        let now = now_secs();
        let affected = sqlx::query(
            "UPDATE pay_outbox_event
             SET status = 2, finished_at = $3, updated_at = $3, locked_at = NULL
             WHERE event_id = $1 AND status = 1 AND attempts = $2",
        )
        .bind(event_id)
        .bind(attempts)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 事务内标记完成（与业务效果同事务提交，构成恰好一次）：
    /// 围栏语义同 [`Self::complete`]，0 行由调用方回滚整事务。
    pub async fn complete_in_tx(
        &self,
        tx: &mut Transaction<'_, Postgres>,
        event_id: i64,
        attempts: i32,
    ) -> Result<bool> {
        let now = now_secs();
        let affected = sqlx::query(
            "UPDATE pay_outbox_event
             SET status = 2, finished_at = $3, updated_at = $3, locked_at = NULL
             WHERE event_id = $1 AND status = 1 AND attempts = $2",
        )
        .bind(event_id)
        .bind(attempts)
        .bind(now)
        .execute(&mut **tx)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 释放认领（执行失败）：未达上限回待处理并按退避设定下次
    /// 可认领时间；已达上限转死信。围栏语义同 [`Self::complete`]。
    pub async fn release(
        &self,
        event_id: i64,
        attempts: i32,
        error: &str,
    ) -> Result<bool> {
        let now = now_secs();
        let (status, next_attempt_at) = if attempts >= MAX_ATTEMPTS {
            (STATUS_DEAD, 0)
        } else {
            (STATUS_PENDING, now + backoff_secs(attempts))
        };
        let affected = sqlx::query(
            "UPDATE pay_outbox_event
             SET status = $3, next_attempt_at = $4, last_error = $5,
                 updated_at = $6, locked_at = NULL
             WHERE event_id = $1 AND status = 1 AND attempts = $2",
        )
        .bind(event_id)
        .bind(attempts)
        .bind(status)
        .bind(next_attempt_at)
        .bind(error)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        if affected > 0 && status == STATUS_DEAD {
            tracing::error!(
                "outbox 事件转死信（attempts={attempts}）: event_id={event_id} last_error={error}"
            );
        }
        Ok(affected > 0)
    }

    /// 人工重放死信：重置为待处理、attempts 归零，等待 worker
    /// 或快路径再次执行。仅对死信生效。
    pub async fn requeue_dead(&self, event_id: i64) -> Result<bool> {
        let now = now_secs();
        let affected = sqlx::query(
            "UPDATE pay_outbox_event
             SET status = 0, attempts = 0, next_attempt_at = $2,
                 updated_at = $2, locked_at = NULL, last_error = NULL
             WHERE event_id = $1 AND status = 3",
        )
        .bind(event_id)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => Error::NotFound("outbox 事件不存在".into()),
        other => Error::Database(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backoff_grows_and_caps() {
        assert_eq!(backoff_secs(0), 15);
        assert_eq!(backoff_secs(1), 30);
        assert_eq!(backoff_secs(2), 60);
        assert_eq!(backoff_secs(3), 120);
        assert_eq!(backoff_secs(6), 900);
        assert_eq!(backoff_secs(20), 900);
        assert_eq!(backoff_secs(-3), 15);
    }

    #[test]
    fn event_keys_are_stable() {
        assert_eq!(pay_settle_key("PS1", "TX9"), "pay_settle:PS1:TX9");
        assert_eq!(refund_settle_key(7), "refund_settle:7");
        assert_eq!(refund_execute_key(8), "refund_execute:8");
        assert_eq!(stock_restore_key(3, 4), "stock_restore:3:4");
    }

    #[test]
    fn table_missing_detection_matches_pg_message() {
        let err = Error::Database(
            "error returned from database: relation \"pay_outbox_event\" does not exist"
                .to_string(),
        );
        assert!(is_outbox_table_missing(&err));
        let other = Error::Database("connection reset".to_string());
        assert!(!is_outbox_table_missing(&other));
    }
}
