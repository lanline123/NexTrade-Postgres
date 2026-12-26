//! 支付日志域仓储：`paylog` / `paylog_refund`。
//! 对应原 Java `PaylogMapper` / `PaylogRefundMapper`。
//!
//! 列名严格对齐 `java/database/pure.sql`：
//! - `paylog`：`paylog_id` / `pay_sn` / `pay_name` / `order_id` / `order_sn` /
//!   `order_amount` / `order_type` / `pay_amount` / `pay_status` / `pay_code` /
//!   `profit_sharing_channel` / `add_time` / `transaction_id` / `notify_data` /
//!   `refund_amount` / `token_code` / `appid`
//! - `paylog_refund`：`paylog_refund_id` / `paylog_id` / `refund_sn` /
//!   `paylog_desc` / `order_id` / `refund_amount` / `add_time` / `admin_id` /
//!   `pay_code` / `status` / `notify_time`
//!
//! **重要**：`paylog` 被商品订单（`order_type = 0`）、充值单（1）、
//! 付费会员订单（2）共用，两张业务表主键各自独立会撞号，
//! 因此**所有按 order_id 的查询都必须同时限定 order_type**。

use rust_decimal::Decimal;
use sqlx::PgPool;
use nextrade_core::entities::{Paylog, PaylogRefund};
use nextrade_core::types::PageQuery;
use nextrade_core::{Error, Result};

// 基线库的 order_type/pay_status 是 smallint，升级库也有 integer。
// 显式投影为 INT4，兼容没有 appid 列的旧库。
macro_rules! paylog_sql {
    ($tail:literal) => {
        concat!(
            "SELECT paylog_id, pay_sn, pay_name, order_id, order_sn, order_amount, ",
            "order_type::int AS order_type, pay_amount, pay_status::int AS pay_status, ",
            "pay_code, profit_sharing_channel, add_time, transaction_id, notify_data, ",
            "refund_amount, token_code, to_jsonb(paylog)->>'appid' AS appid FROM paylog",
            $tail
        )
    };
}
pub(super) use paylog_sql;

/// 支付状态：待支付。
pub const PAYLOG_STATUS_UNPAID: i32 = 0;
/// 支付状态：已支付。
pub const PAYLOG_STATUS_PAID: i32 = 1;
/// 支付状态：已退款。
pub const PAYLOG_STATUS_REFUNDED: i32 = 2;

/// 业务类型：商品订单。
pub const ORDER_TYPE_PRODUCT: i32 = 0;
/// 业务类型：充值单。
pub const ORDER_TYPE_RECHARGE: i32 = 1;
/// 业务类型：付费会员订单。
pub const ORDER_TYPE_PREMIUM: i32 = 2;

#[derive(Clone)]
pub struct PaylogRepository {
    pool: PgPool,
}

impl PaylogRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 暴露连接池。
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    // ————————————————————— paylog —————————————————————

    /// 按主键查询。
    pub async fn find_by_id(&self, paylog_id: i32) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(paylog_sql!(" WHERE paylog_id = $1 LIMIT 1"))
            .bind(paylog_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 按支付号取最新一条（`pay_sn` 可能对应多行，如定金预售）。
    pub async fn find_latest_by_pay_sn(&self, pay_sn: &str) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!(" WHERE pay_sn = $1 ORDER BY paylog_id DESC LIMIT 1"),
        )
        .bind(pay_sn)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按支付号取原始支付记录（v6 `originalPaylog`）：同 paySn 多行
    /// （拆包裹子单沿用父单 paySn）取已支付里最早的一条，即下单写入
    /// 请求日期、回调写入全局流水号的原记录。NexTrade pay_status
    /// 2=已退款，故以「已支付优先」而非状态值降序表达同一口径。
    pub async fn find_original_by_pay_sn(&self, pay_sn: &str) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!(" WHERE pay_sn = $1
             ORDER BY CASE WHEN pay_status = $2 THEN 0 ELSE 1 END, paylog_id ASC
             LIMIT 1"),
        )
        .bind(pay_sn)
        .bind(PAYLOG_STATUS_PAID)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 取该业务单据最新一条支付日志。
    ///
    /// **必须同时限定 `order_type`**：`paylog` 被商品订单/充值单/付费会员
    /// 共用，`order_id` 跨类型会撞号（对应 Java `getLastByOrderId` 的注释警告）。
    pub async fn find_last_by_order(
        &self,
        order_id: i32,
        order_type: i32,
    ) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!("
             WHERE order_id = $1 AND order_type = $2
             ORDER BY paylog_id DESC
             LIMIT 1"),
        )
        .bind(order_id)
        .bind(order_type)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 取该业务单据最新一笔「已支付」支付日志。
    ///
    /// 对应 Java `FeieyunReceiptRenderer` 的
    /// `eq(payStatus, PAID).eq(orderId).eq(orderType, 0).orderByDesc(paylogId).last("limit 1")`。
    pub async fn find_last_paid_by_order(
        &self,
        order_id: i32,
        order_type: i32,
    ) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!("
             WHERE pay_status = $1 AND order_id = $2 AND order_type = $3
             ORDER BY paylog_id DESC
             LIMIT 1"),
        )
        .bind(PAYLOG_STATUS_PAID)
        .bind(order_id)
        .bind(order_type)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 查询「同订单 + 同支付方式」的最新支付日志（`creatPayLog` 复用判定用）。
    pub async fn find_latest_by_order_and_code(
        &self,
        order_id: i32,
        order_type: i32,
        order_sn: &str,
        pay_code: &str,
    ) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!("
             WHERE order_type = $1 AND order_id = $2 AND order_sn = $3 AND pay_code = $4
             ORDER BY paylog_id DESC
             LIMIT 1"),
        )
        .bind(order_type)
        .bind(order_id)
        .bind(order_sn)
        .bind(pay_code)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 取订单已支付、正金额、且带合法分账渠道快照的支付证据（分账发起依据）。
    pub async fn find_paid_profit_sharing(
        &self,
        order_id: i32,
        channels: &[&str],
    ) -> Result<Option<Paylog>> {
        if channels.is_empty() {
            return Ok(None);
        }
        let placeholders = vec!["?"; channels.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            paylog_sql!("
             WHERE order_id = $1
               AND order_type = $2
               AND pay_status = $3
               AND pay_amount > 0
               AND profit_sharing_channel IN ({placeholders})
             ORDER BY paylog_id DESC
             LIMIT 1"), placeholders = placeholders
        ));
        let mut q = sqlx::query_as::<_, Paylog>(&sql)
            .bind(order_id)
            .bind(ORDER_TYPE_PRODUCT)
            .bind(PAYLOG_STATUS_PAID);
        for c in channels {
            q = q.bind(*c);
        }
        q.fetch_optional(&self.pool).await.map_err(map_err)
    }

    /// 新增支付日志，返回 `paylog_id`。
    /// 后台确认收款：把该订单未支付的 paylog 置为已支付（线下汇款确认）。
    ///
    /// # Errors
    /// 数据库错误。
    pub async fn mark_order_paylogs_paid(&self, order_id: i32) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE paylog SET pay_status = $1 WHERE order_id = $2 AND order_type = 0 AND pay_status = 0",
        )
        .bind(PAYLOG_STATUS_PAID)
        .bind(order_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected)
    }

    pub async fn insert(&self, p: &Paylog) -> Result<i32> {
        // DB2 结构防线：(pay_sn, order_id, order_type) 部分唯一——同单
        // 同支付号重复落行（重试/重放）冲突时取回既有行，不误报失败；
        // 拆单子单 order_id 不同、复用 pay_sn 不受影响。pay_sn 为空串
        // 不参与唯一，恒走插入。
        let inserted: Option<i32> = sqlx::query_scalar(
            "INSERT INTO paylog
             (pay_sn, pay_name, order_id, order_sn, order_amount, order_type,
              pay_amount, pay_status, pay_code, profit_sharing_channel,
              add_time, transaction_id, notify_data, refund_amount,
              token_code)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
             ON CONFLICT (pay_sn, order_id, order_type) WHERE pay_sn <> '' DO NOTHING
             RETURNING paylog_id",
        )
        .bind(&p.pay_sn)
        .bind(&p.pay_name)
        .bind(p.order_id)
        .bind(&p.order_sn)
        .bind(p.order_amount)
        .bind(p.order_type)
        .bind(p.pay_amount)
        .bind(p.pay_status)
        .bind(&p.pay_code)
        .bind(&p.profit_sharing_channel)
        .bind(p.add_time)
        .bind(&p.transaction_id)
        .bind(&p.notify_data)
        .bind(p.refund_amount)
        .bind(&p.token_code)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?;
        if let Some(id) = inserted {
            return Ok(id);
        }
        // 冲突 = 同单同支付号已落行：取回既有 paylog_id（幂等）。
        let existing: i32 = sqlx::query_scalar(
            "SELECT paylog_id FROM paylog
              WHERE pay_sn = $1 AND order_id = $2 AND order_type = $3
              ORDER BY paylog_id ASC LIMIT 1",
        )
        .bind(&p.pay_sn)
        .bind(p.order_id)
        .bind(p.order_type)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(existing)
    }

    /// 取订单全部支付日志（拆单复制/激活同步用；按 paylog_id 升序）。
    pub async fn find_all_by_order(
        &self,
        order_id: i32,
        order_type: i32,
    ) -> Result<Vec<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!(" WHERE order_id = $1 AND order_type = $2 ORDER BY paylog_id ASC"),
        )
        .bind(order_id)
        .bind(order_type)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按订单 + 支付号取最新一条（子单退款执行时以同 paySn 查父单 paylog，
    /// 对应原版 RefundApplyServiceImpl 以 (parentOrderId, paySn) 取父单支付记录）。
    pub async fn find_by_order_and_pay_sn(
        &self,
        order_id: i32,
        pay_sn: &str,
    ) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!(" WHERE order_id = $1 AND pay_sn = $2 ORDER BY paylog_id DESC LIMIT 1"),
        )
        .bind(order_id)
        .bind(pay_sn)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 同步拆单子单 paylog 的金额与状态（对应原版 `syncSplitOrderPaylogAmount`：
    /// 激活/尾差后按子单当前金额重算 payAmount 并对齐状态与交易号）。
    pub async fn sync_split_amount(
        &self,
        paylog_id: i32,
        pay_amount: Decimal,
        order_amount: Decimal,
        pay_status: i32,
        transaction_id: &str,
    ) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE paylog SET pay_amount = $1, order_amount = $2, pay_status = $3, transaction_id = $4 WHERE paylog_id = $5",
        )
        .bind(pay_amount)
        .bind(order_amount)
        .bind(pay_status)
        .bind(transaction_id)
        .bind(paylog_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected)
    }

    /// 不可变地绑定分账渠道快照。
    ///
    /// 对应 Java `bindProfitSharingChannel`：
    /// - 已有快照且相同 → 幂等返回 `true`
    /// - 已有快照但不同 → 拒绝覆盖（返回 `false`）
    /// - 非待支付状态 → 拒绝（返回 `false`）
    ///
    /// SQL 层用 `(profit_sharing_channel IS NULL OR = '')` 做 CAS，
    /// 并发下只有一个请求能绑定成功。
    pub async fn bind_profit_sharing_channel(
        &self,
        paylog_id: i32,
        pay_sn: &str,
        channel: &str,
    ) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE paylog
             SET profit_sharing_channel = $1
             WHERE paylog_id = $2
               AND pay_sn = $3
               AND pay_status = $4
               AND (profit_sharing_channel IS NULL OR profit_sharing_channel = '')",
        )
        .bind(channel)
        .bind(paylog_id)
        .bind(pay_sn)
        .bind(PAYLOG_STATUS_UNPAID)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 标记支付成功（幂等：仅当仍为待支付时更新）。
    ///
    /// 返回 `true` 表示本次调用完成了状态流转；`false` 表示已是终态（重复回调）。
    pub async fn mark_paid(
        &self,
        paylog_id: i32,
        transaction_id: &str,
        pay_amount: Decimal,
        notify_data: &str,
    ) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE paylog
             SET pay_status = $1, transaction_id = $2, pay_amount = $3, notify_data = $4
             WHERE paylog_id = $5 AND pay_status = $6",
        )
        .bind(PAYLOG_STATUS_PAID)
        .bind(transaction_id)
        .bind(pay_amount)
        .bind(notify_data)
        .bind(paylog_id)
        .bind(PAYLOG_STATUS_UNPAID)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 按支付号标记支付成功（回调常只带商户单号）。
    ///
    /// 返回受影响行数，便于识别「合单/定金预售」多行场景。
    ///
    /// 交易号唯一性（PR6-1）：非空 `transaction_id` 若已被**其它** pay_sn
    /// 绑定，本次更新整体不生效（0 行）——同一渠道交易号不得给两笔支付单
    /// 入账；同一 pay_sn 的多行（合单/定金预售）共享交易号不受影响。
    pub async fn mark_paid_by_pay_sn(
        &self,
        pay_sn: &str,
        transaction_id: &str,
        notify_data: &str,
    ) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE paylog
             SET pay_status = $1, transaction_id = $2, notify_data = $3
             WHERE pay_sn = $4 AND pay_status = $5
               AND (COALESCE($2, '') = '' OR NOT EXISTS (
                   SELECT 1 FROM paylog other
                   WHERE other.transaction_id = $2 AND other.pay_sn <> $4
               ))",
        )
        .bind(PAYLOG_STATUS_PAID)
        .bind(transaction_id)
        .bind(notify_data)
        .bind(pay_sn)
        .bind(PAYLOG_STATUS_UNPAID)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected)
    }

    /// 累加退款金额（不超过订单金额由调用方保证）。
    ///
    /// 口径（PR7-2 裁定）：`paylog.refund_amount` 只记「已成功累计」，
    /// 渠道轨由回调成功点调用本方法累加；`record_refund` 在发起时
    /// **不再**调用（旧实现发起即累加与回调成功再累加双写、且与
    /// 成功口径守卫并存漂移，已收敛）。额度守卫见
    /// [`Self::sum_occupied_refunded`]。
    pub async fn add_refund_amount(
        &self,
        paylog_id: i32,
        amount: Decimal,
    ) -> Result<()> {
        sqlx::query("UPDATE paylog SET refund_amount = refund_amount + $1 WHERE paylog_id = $2")
            .bind(amount)
            .bind(paylog_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 取订单最新一笔**已支付**的指定支付方式流水（余额退款定位用）。
    pub async fn find_last_balance_paid(
        &self,
        order_id: i32,
        pay_code: &str,
    ) -> Result<Option<Paylog>> {
        sqlx::query_as::<_, Paylog>(
            paylog_sql!("
             WHERE order_id = $1 AND order_type = $2 AND pay_code = $3 AND pay_status = $4
             ORDER BY paylog_id DESC
             LIMIT 1"),
        )
        .bind(order_id)
        .bind(ORDER_TYPE_PRODUCT)
        .bind(pay_code)
        .bind(PAYLOG_STATUS_PAID)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 删除支付日志（仅用于余额支付等站内渠道的事务补偿回滚；
    /// 第三方渠道流水一律不可删除，须走退款流程）。
    pub async fn delete_paylog(&self, paylog_id: i32) -> Result<()> {
        sqlx::query("DELETE FROM paylog WHERE paylog_id = $1 AND pay_code = 'balance'")
            .bind(paylog_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 支付日志分页（管理端对账）。
    pub async fn paginate(
        &self,
        order_sn: Option<&str>,
        pay_status: Option<i32>,
        order_type: Option<i32>,
        page: &PageQuery,
    ) -> Result<(u64, Vec<Paylog>)> {
        let like = order_sn
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{s}%"));
        let (limit, offset) = page.limit_offset();

        let total: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM paylog
             WHERE ($1 IS NULL OR order_sn ILIKE $2)
               AND ($3 IS NULL OR pay_status = $4)
               AND ($5 IS NULL OR order_type = $6)",
        )
        .bind(&like)
        .bind(&like)
        .bind(pay_status)
        .bind(pay_status)
        .bind(order_type)
        .bind(order_type)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;

        let rows = sqlx::query_as::<_, Paylog>(
            paylog_sql!("
             WHERE ($1 IS NULL OR order_sn ILIKE $2)
               AND ($3 IS NULL OR pay_status = $4)
               AND ($5 IS NULL OR order_type = $6)
             ORDER BY paylog_id DESC
             LIMIT $7 OFFSET $8"),
        )
        .bind(&like)
        .bind(&like)
        .bind(pay_status)
        .bind(pay_status)
        .bind(order_type)
        .bind(order_type)
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)?;

        Ok((total.0.max(0) as u64, rows))
    }

    // ————————————————————— paylog_refund —————————————————————

    /// 新增退款日志，返回 `paylog_refund_id`。
    pub async fn insert_refund(&self, r: &PaylogRefund) -> Result<i32> {
        let res: i32 = sqlx::query_scalar(
            "INSERT INTO paylog_refund
             (paylog_id, refund_sn, paylog_desc, order_id, refund_amount,
              add_time, admin_id, pay_code, status, notify_time)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING paylog_refund_id",
        )
        .bind(r.paylog_id)
        .bind(&r.refund_sn)
        .bind(&r.paylog_desc)
        .bind(r.order_id)
        .bind(r.refund_amount)
        .bind(r.add_time)
        .bind(r.admin_id)
        .bind(&r.pay_code)
        .bind(r.status)
        .bind(r.notify_time)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res)
    }

    /// 按订单查询退款日志（降序）。
    pub async fn find_refunds_by_order(&self, order_id: i32) -> Result<Vec<PaylogRefund>> {
        sqlx::query_as::<_, PaylogRefund>(
            "SELECT * FROM paylog_refund WHERE order_id = $1 ORDER BY paylog_refund_id DESC",
        )
        .bind(order_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 更新退款状态（回调/人工确认）。
    pub async fn update_refund_status(
        &self,
        paylog_refund_id: i32,
        status: i32,
        notify_time: i32,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE paylog_refund SET status = $1, notify_time = $2 WHERE paylog_refund_id = $3",
        )
        .bind(status)
        .bind(notify_time)
        .bind(paylog_refund_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 统计订单已成功退款的总额（报表/展示口径：只计渠道确认成功）。
    ///
    /// **不得再用作退款额度守卫**：Processing 记录不计入此口径，
    /// 并发下两笔在途退款会互相不可见（PR7-2）。额度守卫一律用
    /// [`Self::sum_occupied_refunded`]。
    pub async fn sum_refunded(&self, order_id: i32) -> Result<Decimal> {
        let row: (Option<Decimal>,) = sqlx::query_as(
            "SELECT SUM(refund_amount) FROM paylog_refund WHERE order_id = $1 AND status = 1",
        )
        .bind(order_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0.unwrap_or(Decimal::ZERO))
    }

    /// 统计订单已占用的退款额（额度守卫唯一口径，PR7-2 裁定）：
    /// 未失败即占用——Processing(0) + Success(1) 计入，Failed(2)
    /// 释放。与 `paylog.refund_amount` 的分工：该列只记「已成功
    /// 累计」（渠道轨由回调成功点累加、余额轨同步入账即成功时
    /// 累加），不再承担守卫职责，两口径不得混用。
    pub async fn sum_occupied_refunded(&self, order_id: i32) -> Result<Decimal> {
        let row: (Option<Decimal>,) = sqlx::query_as(
            "SELECT SUM(refund_amount) FROM paylog_refund WHERE order_id = $1 AND status IN (0, 1)",
        )
        .bind(order_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0.unwrap_or(Decimal::ZERO))
    }

    /// 按退款单号查退款流水（幂等取回：同 refund_sn 重复提交
    /// record_refund 时返回既有记录，不建新行，PR7-2/PR7-5）。
    pub async fn find_refund_by_sn(
        &self,
        refund_sn: &str,
    ) -> Result<Option<PaylogRefund>> {
        sqlx::query_as::<_, PaylogRefund>(
            "SELECT * FROM paylog_refund WHERE refund_sn = $1 LIMIT 1",
        )
        .bind(refund_sn)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按支付号标记支付成功 + 同事务落 `pay_settle` outbox 事件
    /// （PR6 PAY-001：验签结果持久化为可追踪事件，支付状态与待
    /// 结算事件事务提交，结算由快路径/worker 幂等推进）。
    ///
    /// 与 [`Self::mark_paid_by_pay_sn`] 同一条 CAS 更新（只更新
    /// 待支付行 + 交易号唯一性守卫，SQL 原样），影响行数 > 0 时
    /// 在同一事务内 INSERT 结算事件（幂等键冲突不重复写）。
    ///
    /// 降级：outbox 表不存在（迁移未执行，SQLSTATE 42P01）时整
    /// 事务回滚并回落 [`Self::mark_paid_by_pay_sn`] 单语句口径，
    /// 支付链路不中断；迁移执行后自动生效。
    pub async fn mark_paid_by_pay_sn_with_settle_event(
        &self,
        pay_sn: &str,
        transaction_id: &str,
        notify_data: &str,
    ) -> Result<u64> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        let affected = sqlx::query(
            "UPDATE paylog
             SET pay_status = $1, transaction_id = $2, notify_data = $3
             WHERE pay_sn = $4 AND pay_status = $5
               AND (COALESCE($2, '') = '' OR NOT EXISTS (
                   SELECT 1 FROM paylog other
                   WHERE other.transaction_id = $2 AND other.pay_sn <> $4
               ))",
        )
        .bind(PAYLOG_STATUS_PAID)
        .bind(transaction_id)
        .bind(notify_data)
        .bind(pay_sn)
        .bind(PAYLOG_STATUS_UNPAID)
        .execute(&mut *tx)
        .await
        .map_err(map_err)?
        .rows_affected();
        if affected > 0 {
            let now = chrono::Utc::now().timestamp();
            let payload = serde_json::json!({
                "pay_sn": pay_sn,
                "transaction_id": transaction_id,
            });
            let ins = sqlx::query(
                "INSERT INTO pay_outbox_event
                 (event_type, event_key, payload, status, attempts,
                  next_attempt_at, created_at, updated_at)
                 VALUES ($1, $2, $3, 0, 0, $4, $4, $4)
                 ON CONFLICT (event_key) DO NOTHING",
            )
            .bind(super::outbox::EVENT_PAY_SETTLE)
            .bind(super::outbox::pay_settle_key(pay_sn, transaction_id))
            .bind(payload)
            .bind(now)
            .execute(&mut *tx)
            .await;
            if let Err(e) = ins {
                if is_undefined_table(&e) {
                    drop(tx);
                    tracing::warn!(
                        "outbox 表未就绪（迁移未执行？），mark_paid 回落单语句口径: pay_sn={pay_sn}"
                    );
                    return self
                        .mark_paid_by_pay_sn(pay_sn, transaction_id, notify_data)
                        .await;
                }
                return Err(map_err(e));
            }
        }
        tx.commit().await.map_err(map_err)?;
        Ok(affected)
    }

    /// 退款状态流转（CAS）+ 成功时同事务落 `refund_settle` 事件
    /// （PR7 §5：回调结果先持久化，后置累加由事件恰好一次执行）。
    ///
    /// 仅处理中（status = 0）的行可流转到目标终态——终态不再被
    /// 后到回调覆盖（原 [`Self::update_refund_status`] 无条件
    /// 覆盖）。流转到成功时在同一事务内写结算事件，载荷含
    /// paylog_id 与金额（字符串承载 Decimal）。
    ///
    /// 返回 `(是否流转, refund_settle 事件 ID, 是否降级回落)`：
    /// 事件 ID 仅在本次流转到成功且事件新插入时为 Some（供
    /// 调用方快路径立即执行累加）。降级：outbox 表不存在时
    /// 回落 [`Self::update_refund_status`] 并返回
    /// `(true, None, true)`，调用方按迁移前口径自行累加。
    pub async fn transition_refund_status_with_event(
        &self,
        paylog_refund_id: i32,
        status: i32,
        notify_time: i32,
    ) -> Result<(bool, Option<i64>, bool)> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        let row: Option<(i32, Decimal, i32)> = sqlx::query_as(
            "SELECT paylog_id, refund_amount, status FROM paylog_refund
             WHERE paylog_refund_id = $1 FOR UPDATE",
        )
        .bind(paylog_refund_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(map_err)?;
        let Some((paylog_id, amount, cur_status)) = row else {
            return Ok((false, None, false));
        };
        if cur_status != 0 {
            return Ok((false, None, false));
        }
        sqlx::query(
            "UPDATE paylog_refund SET status = $1, notify_time = $2 WHERE paylog_refund_id = $3",
        )
        .bind(status)
        .bind(notify_time)
        .bind(paylog_refund_id)
        .execute(&mut *tx)
        .await
        .map_err(map_err)?;
        let mut event_id = None;
        if status == 1 {
            let now = chrono::Utc::now().timestamp();
            let payload = serde_json::json!({
                "paylog_refund_id": paylog_refund_id,
                "paylog_id": paylog_id,
                "amount": amount.to_string(),
            });
            let ins = sqlx::query_scalar::<_, i64>(
                "INSERT INTO pay_outbox_event
                 (event_type, event_key, payload, status, attempts,
                  next_attempt_at, created_at, updated_at)
                 VALUES ($1, $2, $3, 0, 0, $4, $4, $4)
                 ON CONFLICT (event_key) DO NOTHING
                 RETURNING event_id",
            )
            .bind(super::outbox::EVENT_REFUND_SETTLE)
            .bind(super::outbox::refund_settle_key(paylog_refund_id))
            .bind(payload)
            .bind(now)
            .fetch_optional(&mut *tx)
            .await;
            match ins {
                Ok(id) => event_id = id,
                Err(e) if is_undefined_table(&e) => {
                    drop(tx);
                    tracing::warn!(
                        "outbox 表未就绪（迁移未执行？），退款状态流转回落单语句口径: paylog_refund_id={paylog_refund_id}"
                    );
                    self.update_refund_status(paylog_refund_id, status, notify_time)
                        .await?;
                    return Ok((true, None, true));
                }
                Err(e) => return Err(map_err(e)),
            }
        }
        tx.commit().await.map_err(map_err)?;
        Ok((true, event_id, false))
    }
}

/// SQLSTATE 42P01（undefined_table）：outbox 迁移未执行时的降级判定。
fn is_undefined_table(e: &sqlx::Error) -> bool {
    match e {
        sqlx::Error::Database(db) => db.code().as_deref() == Some("42P01"),
        _ => false,
    }
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => Error::NotFound("支付日志不存在".into()),
        other => Error::Database(other.to_string()),
    }
}