//! 会员积分日志 域仓储（member::user_points_log）。
//!
//! 表名/列名必须来自权威 schema `java/database/pure.sql`
//! （`cd rust && python tools/schema_parser.py --table <表名>`）；
//! SQL 一律运行时 `sqlx::query_as`，**不用** `query!` 宏；每条 SQL 单行字面量。
//!
//! # 本片对应的 Java 查询
//!
//! `UserPointsLogServiceImpl#getPoints`（`UserPointsLogServiceImpl.java:59-66`）：
//!
//! ```java
//! User currentUser = userMapper.selectOne(
//!         Wrappers.lambdaQuery(User.class).eq(User::getUserId, SecurityUtils.getCurrentAdminId()));
//! return currentUser.getPoints();
//! ```
//!
//! 即 `SELECT * FROM user WHERE user_id = <当前管理员ID>` 取单行，只用 `points`
//! 一个字段。这里直接投影 `points`（`user.points` 为 `int unsigned NOT NULL`），
//! 语义等价且不必读 36 列。
//!
//! # 列名核对
//!
//! `python tools/schema_parser.py --table user` → 36 列，本文件只用
//! `user_id`（主键）与 `points`。
//!
//! # 为什么 `selectOne` 的「多行」分支不复刻
//!
//! MyBatis-Plus 的 `selectOne` 在命中 >1 行时抛
//! `TooManyResultsException`；`user_id` 是 `user` 表唯一主键
//! （`schema_parser` 输出 `主键: user_id`），物理上不可能多行，
//! 故 Rust 侧用 `fetch_optional` 即可（`tools/check_sql_columns.py`
//! 也会校验该语句只涉及 `user` 一张表）。

use sqlx::PgPool;
use nextrade_core::{Error, Result};

/// `user` 表中本域查询涉及的列（单行常量，便于按 schema 核对）。
pub const USER_POINTS_COLUMNS: &str = "user_id, points";

/// 会员积分日志 域仓储。
#[derive(Clone)]
pub struct UserPointsLogRepository {
    pool: PgPool,
}

impl UserPointsLogRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 暴露连接池（供服务层做事务编排）。
    #[must_use]
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    /// 取指定账号绑定会员的积分（Java `getPoints` 里 `selectOne` 的那一行）。
    ///
    /// `admin_user_id` 为 Java `SecurityUtils.getCurrentAdminId()` 的取值，
    /// Rust 侧由 JWT 解析出的 `AuthUser.id` 传入（见路由层）。
    ///
    /// 返回 `Ok(None)` 表示 `user` 表没有 `user_id = admin_user_id` 的行
    /// （Java 会在此处 NPE，服务层把它转成明确的业务错误）。
    ///
    /// # Errors
    /// 数据库错误向上抛出（`Error::Database`）。
    pub async fn points_of_user(&self, admin_user_id: i32) -> Result<Option<i32>> {
        let row: Option<(Option<i32>,)> = sqlx::query_as(
            "SELECT \"points\" FROM \"user\" WHERE \"user_id\" = $1 LIMIT 1",
        )
        .bind(admin_user_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.and_then(|r| r.0))
    }

    /// 增加会员积分并记录日志（对齐 Java `UserPointsLogServiceImpl#incPoints`）。
    pub async fn inc_points(
        &self,
        points: i32,
        user_id: i32,
        desc: &str,
        relation_id: Option<i32>,
    ) -> Result<()> {
        if points <= 0 {
            return Ok(());
        }
        let now = nextrade_common::utils::now_seconds() as i32;
        // DB2：订单赠分带 event_key 且流水先行认领——同订单同名赠分
        // 重放时流水冲突即整笔跳过，积分不重复入账；无 relation 的
        // 调用不带键（可合法重复）。
        let event_key = relation_id.and_then(|rid| {
            nextrade_core::models::payment::funds_event::funds_event_key(
                "points",
                &format!("order{rid}user{user_id}{desc}"),
                "grant",
            )
        });
        let claimed = sqlx::query(
            "INSERT INTO \"user_points_log\" (\"user_id\", \"points\", \"change_time\", \"change_desc\", \"change_type\", \"relation_type\", \"relation_id\", \"event_key\") VALUES ($1, $2, $3, $4, 1, 1, $5, $6) ON CONFLICT (event_key) WHERE event_key IS NOT NULL AND event_key <> '' DO NOTHING",
        )
        .bind(user_id)
        .bind(points)
        .bind(now)
        .bind(desc)
        .bind(relation_id)
        .bind(&event_key)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        if claimed == 0 {
            return Ok(());
        }
        sqlx::query(
            "UPDATE \"user\" SET \"points\" = \"points\" + $1 WHERE \"user_id\" = $2",
        )
        .bind(points)
        .bind(user_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;

        Ok(())
    }

    /// 幂等增加积分【原版有·v6修复移植】：同一 `(user_id,
    /// relation_id, change_desc)` 只入账一次，返回是否实际入账。
    ///
    /// 退款返还积分以「退款申请号」编入 `change_desc`（见服务层
    /// `refund_points_desc`），同一退款申请的完成点钩子被并发/
    /// 重试重复触发时靠本方法收敛。`user_points_log` 无唯一约束，
    /// 故事务内先 `SELECT ... FOR UPDATE` 锁用户行串行化同一用户
    /// 的幂等入账，再查存、更新余额、写流水，同一事务提交——
    /// 与既有 `inc_points`（两条独立语句、无防重）相比，本方法
    /// 保证「余额增加」与「流水落库」原子且只发生一次。
    pub async fn inc_points_once(
        &self,
        points: i32,
        user_id: i32,
        desc: &str,
        relation_id: i32,
    ) -> Result<bool> {
        if points <= 0 || user_id <= 0 {
            return Ok(false);
        }
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        // 锁用户行：同一用户的并发幂等入账在此串行化；用户不存在
        // 时无从入账，返回未入账由调用方告警。
        let locked: Option<(i32,)> = sqlx::query_as(
            "SELECT \"user_id\" FROM \"user\" WHERE \"user_id\" = $1 FOR UPDATE",
        )
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(map_err)?;
        if locked.is_none() {
            return Ok(false);
        }
        let exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM \"user_points_log\" WHERE \"user_id\" = $1 AND \"relation_type\" = 1 AND \"relation_id\" = $2 AND \"change_desc\" = $3",
        )
        .bind(user_id)
        .bind(relation_id)
        .bind(desc)
        .fetch_one(&mut *tx)
        .await
        .map_err(map_err)?;
        if exists > 0 {
            return Ok(false);
        }
        sqlx::query(
            "UPDATE \"user\" SET \"points\" = \"points\" + $1 WHERE \"user_id\" = $2",
        )
        .bind(points)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(map_err)?;
        let now = nextrade_common::utils::now_seconds() as i32;
        sqlx::query(
            "INSERT INTO \"user_points_log\" (\"user_id\", \"points\", \"change_time\", \"change_desc\", \"change_type\", \"relation_type\", \"relation_id\") VALUES ($1, $2, $3, $4, 1, 1, $5)",
        )
        .bind(user_id)
        .bind(points)
        .bind(now)
        .bind(desc)
        .bind(relation_id)
        .execute(&mut *tx)
        .await
        .map_err(map_err)?;
        tx.commit().await.map_err(map_err)?;
        Ok(true)
    }

    /// 一组订单（本单 + 父单/兄弟子单）已返还的抵扣积分累计
    /// 【原版有·v6修复移植】：只计退款返还流水（`change_desc`
    /// 含「退款返还」，服务层 `refund_points_desc` 的固定标记），
    /// 供返还计算做本单份额与父单总份额双重封顶，防拆单子单
    /// 存量全额复制 `use_points` 时多倍返还。
    pub async fn sum_refund_returned_points(
        &self,
        user_id: i32,
        order_ids: &[i32],
    ) -> Result<i32> {
        if user_id <= 0 || order_ids.is_empty() {
            return Ok(0);
        }
        let placeholders = vec!["?"; order_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT COALESCE(SUM(\"points\"), 0) FROM \"user_points_log\" \
             WHERE \"user_id\" = ? AND \"relation_type\" = 1 \
               AND \"relation_id\" IN ({placeholders}) \
               AND \"change_desc\" LIKE '%退款返还%'"
        ));
        let mut q = sqlx::query_scalar::<_, i64>(&sql).bind(user_id);
        for id in order_ids {
            q = q.bind(*id);
        }
        let total = q.fetch_one(&self.pool).await.map_err(map_err)?;
        Ok(i32::try_from(total.max(0)).unwrap_or(i32::MAX))
    }

    /// 该订单是否已发放过同名赠分流水（PR #8 INV-5 积分钩子防重）。
    ///
    /// `inc_points` 写流水时 `change_type=1`、`relation_type=1`、
    /// `relation_id=订单ID`；按 (user_id, relation_id, change_desc)
    /// 查存即可判定同一订单的同名赠分是否已发生。
    pub async fn has_order_point_grant(
        &self,
        user_id: i32,
        order_id: i32,
        desc: &str,
    ) -> Result<bool> {
        let count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM \"user_points_log\" WHERE \"user_id\" = $1 AND \"relation_type\" = 1 AND \"relation_id\" = $2 AND \"change_desc\" = $3",
        )
        .bind(user_id)
        .bind(order_id)
        .bind(desc)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(count > 0)
    }
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => Error::NotFound("会员不存在".into()),
        other => Error::Database(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn points_columns_match_schema() {
        // 逐列对照 `schema_parser.py --table user`
        for col in ["user_id", "points"] {
            assert!(
                USER_POINTS_COLUMNS.split(", ").any(|c| c == col),
                "USER_POINTS_COLUMNS 缺少列 {col}"
            );
        }
        assert_eq!(USER_POINTS_COLUMNS.split(", ").count(), 2);
    }

    #[test]
    fn repository_is_cheap_to_clone() {
        fn assert_clone<T: Clone>() {}
        assert_clone::<UserPointsLogRepository>();
    }
}