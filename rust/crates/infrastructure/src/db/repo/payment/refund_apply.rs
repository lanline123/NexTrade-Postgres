//! 退款申请域仓储：`refund_apply` / `refund_log` /
//! `refund_apply_paylog_refund`（关联表）。
//! 对应原 Java `RefundApplyMapper` / `RefundLogMapper`。
//!
//! 列名严格对齐 `java/database/pure.sql`：
//! - `refund_apply`：`refund_id` / `refund_type` / `order_id` / `user_id` /
//!   `aftersale_id` / `refund_status` / `add_time` / `refund_note` /
//!   `online_balance` / `offline_balance` / `refund_balance` /
//!   `credit_balance`（R2 拆腿迁移 0XX）/
//!   `is_online` / `is_offline` / `is_receive` / `paylog_refund_id` /
//!   `shop_id` / `payment_voucher` / `initiator`（迁移 007，我方新增列）
//! - `refund_log`：`log_id` / `refund_apply_id` / `refund_type` /
//!   `refund_pay_code` / `transaction_id` / `refund_amount` / `add_time` /
//!   `description` / `user_id`
//! - `refund_apply_paylog_refund`：`refund_apply_paylog_refund_id` /
//!   `refund_apply_id` / `paylog_refund_id`

use std::collections::HashMap;

use rust_decimal::Decimal;
use sqlx::PgPool;
use nextrade_core::entities::{RefundApply, RefundLog};
use nextrade_core::types::PageQuery;
use nextrade_core::{Error, Result};

#[derive(Clone)]
pub struct RefundApplyRepository {
    pool: PgPool,
}

impl RefundApplyRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 暴露连接池。
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    // ————————————————————— 退款申请 —————————————————————

    /// 按主键查询。
    /// 退款申请归属店铺（`refund_apply.shop_id`）。
    pub async fn find_shop_id(&self, refund_id: i32) -> Result<Option<i32>> {
        let row: Option<(i32,)> =
            sqlx::query_as("SELECT shop_id FROM refund_apply WHERE refund_id = $1 LIMIT 1")
                .bind(refund_id)
                .fetch_optional(&self.pool)
                .await
                .map_err(map_err)?;
        Ok(row.map(|(v,)| v))
    }

    pub async fn find_by_id(&self, refund_id: i32) -> Result<Option<RefundApply>> {
        sqlx::query_as::<_, RefundApply>("SELECT * FROM refund_apply WHERE refund_id = $1 LIMIT 1")
            .bind(refund_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 按关联的退款流水 ID 反查申请（`getByPaylogRefundId`）。
    pub async fn find_by_paylog_refund_id(
        &self,
        paylog_refund_id: i32,
    ) -> Result<Option<RefundApply>> {
        sqlx::query_as::<_, RefundApply>(
            "SELECT * FROM refund_apply WHERE paylog_refund_id = $1 LIMIT 1",
        )
        .bind(paylog_refund_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按订单 + 发起方查最新一笔申请（买家取消直退 initiator=3 的
    /// 进度展示与防重复提交用）。
    pub async fn find_latest_by_order_initiator(
        &self,
        order_id: i32,
        initiator: i32,
    ) -> Result<Option<RefundApply>> {
        sqlx::query_as::<_, RefundApply>(
            "SELECT * FROM refund_apply WHERE order_id = $1 AND initiator = $2 \
             ORDER BY refund_id DESC LIMIT 1",
        )
        .bind(order_id)
        .bind(initiator)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 批量查多个订单各自最新一笔指定发起方申请（买家订单列表 /
    /// 管理端订单列表的买家取消标记批量预取，避免 N+1）。
    pub async fn latest_map_by_orders_initiator(
        &self,
        order_ids: &[i32],
        initiator: i32,
    ) -> Result<HashMap<i32, RefundApply>> {
        if order_ids.is_empty() {
            return Ok(HashMap::new());
        }
        let rows = sqlx::query_as::<_, RefundApply>(
            "SELECT * FROM refund_apply WHERE initiator = $1 \
             AND order_id = ANY($2) ORDER BY refund_id DESC",
        )
        .bind(initiator)
        .bind(order_ids)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)?;
        let mut map: HashMap<i32, RefundApply> = HashMap::new();
        // 已按 refund_id 倒序：每单首见即最新一笔
        for r in rows {
            map.entry(r.order_id).or_insert(r);
        }
        Ok(map)
    }

    /// 订单是否存在进行中的指定发起方申请（待处理/处理中；
    /// 发货拦截与防重复提交用）。
    pub async fn exists_active_by_order_initiator(
        &self,
        order_id: i32,
        initiator: i32,
    ) -> Result<bool> {
        let row: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM refund_apply WHERE order_id = $1 \
             AND initiator = $2 AND refund_status IN (0, 1)",
        )
        .bind(order_id)
        .bind(initiator)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0 > 0)
    }

    /// 按售后单查询申请。
    pub async fn find_by_aftersale(&self, aftersale_id: i32) -> Result<Option<RefundApply>> {
        sqlx::query_as::<_, RefundApply>(
            "SELECT * FROM refund_apply WHERE aftersale_id = $1 LIMIT 1",
        )
        .bind(aftersale_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 退款申请分页（管理端）。
    pub async fn paginate(
        &self,
        order_sn: Option<&str>,
        refund_status: Option<i32>,
        shop_id: Option<i32>,
        page: &PageQuery,
    ) -> Result<(u64, Vec<RefundApply>)> {
        self.paginate_tab(order_sn, refund_status, shop_id, None, page)
            .await
    }

    /// 退款申请分页（退款审核页签版【原版有】）：keyword 匹配售后编号 /
    /// 订单编号；refund_tab 口径与原版 RefundApplyMapper.xml 一致——
    /// pending 待审核（status=0 且非线上在途）、refunding 退款中
    /// （status=1，或 status=0 且 is_online=1 线上渠道未到账）、
    /// refunded 已退款（2）、rejected 已拒绝（4），其余为全部。
    pub async fn paginate_tab(
        &self,
        keyword: Option<&str>,
        refund_status: Option<i32>,
        shop_id: Option<i32>,
        refund_tab: Option<&str>,
        page: &PageQuery,
    ) -> Result<(u64, Vec<RefundApply>)> {
        let like = keyword
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{s}%"));
        let tab = refund_tab
            .map(str::trim)
            .filter(|s| matches!(*s, "pending" | "refunding" | "refunded" | "rejected"))
            .map(str::to_owned);
        let (limit, offset) = page.limit_offset();
        // $1 like / $2 refund_status / $3 shop_id / $4 refund_tab
        const WHERE_CLAUSE: &str = "WHERE ($1::text IS NULL
                   OR order_id IN (SELECT order_id FROM \"order\" WHERE order_sn ILIKE $1)
                   OR aftersale_id IN (SELECT aftersale_id FROM aftersales WHERE aftersales_sn ILIKE $1))
               AND ($2::int IS NULL OR refund_status = $2)
               AND ($3::int IS NULL OR shop_id = $3)
               AND ($4::text IS NULL
                    OR ($4 = 'pending' AND refund_status = 0 AND (is_online IS NULL OR is_online <> 1))
                    OR ($4 = 'refunding' AND (refund_status = 1 OR (refund_status = 0 AND is_online = 1)))
                    OR ($4 = 'refunded' AND refund_status = 2)
                    OR ($4 = 'rejected' AND refund_status = 4))";

        let total: (i64,) = sqlx::query_as(&format!(
            "SELECT COUNT(*) FROM refund_apply {WHERE_CLAUSE}"
        ))
        .bind(&like)
        .bind(refund_status)
        .bind(shop_id)
        .bind(&tab)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;

        let rows = sqlx::query_as::<_, RefundApply>(&format!(
            "SELECT * FROM refund_apply {WHERE_CLAUSE}
             ORDER BY refund_id DESC
             LIMIT $5 OFFSET $6"
        ))
        .bind(&like)
        .bind(refund_status)
        .bind(shop_id)
        .bind(&tab)
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)?;

        Ok((total.0.max(0) as u64, rows))
    }

    /// 退款审核页签角标【原版有】：待审核 / 退款中计数，跟随 keyword、
    /// 店铺筛选（不含状态与页签本身），口径同 paginate_tab。
    pub async fn tab_count(
        &self,
        keyword: Option<&str>,
        shop_id: Option<i32>,
    ) -> Result<(i64, i64)> {
        let like = keyword
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{s}%"));
        let row: (i64, i64) = sqlx::query_as(
            "SELECT
               COALESCE(SUM(CASE WHEN refund_status = 0 AND (is_online IS NULL OR is_online <> 1) THEN 1 ELSE 0 END), 0),
               COALESCE(SUM(CASE WHEN refund_status = 1 OR (refund_status = 0 AND is_online = 1) THEN 1 ELSE 0 END), 0)
             FROM refund_apply
             WHERE ($1::text IS NULL
                    OR order_id IN (SELECT order_id FROM \"order\" WHERE order_sn ILIKE $1)
                    OR aftersale_id IN (SELECT aftersale_id FROM aftersales WHERE aftersales_sn ILIKE $1))
               AND ($2::int IS NULL OR shop_id = $2)",
        )
        .bind(&like)
        .bind(shop_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row)
    }

    /// 新增退款申请，返回 `refund_id`。
    pub async fn insert(&self, r: &RefundApply) -> Result<i32> {
        let res: i32 = sqlx::query_scalar(
            "INSERT INTO refund_apply
             (refund_type, order_id, user_id, aftersale_id, refund_status,
              add_time, refund_note, online_balance, offline_balance,
              refund_balance, is_online, is_offline, is_receive,
              paylog_refund_id, shop_id, payment_voucher, initiator,
              credit_balance)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING refund_id",
        )
        .bind(r.refund_type)
        .bind(r.order_id)
        .bind(r.user_id)
        .bind(r.aftersale_id)
        .bind(r.refund_status)
        .bind(r.add_time)
        .bind(&r.refund_note)
        .bind(r.online_balance)
        .bind(r.offline_balance)
        .bind(r.refund_balance)
        .bind(r.is_online)
        .bind(r.is_offline)
        .bind(r.is_receive)
        .bind(r.paylog_refund_id)
        .bind(r.shop_id)
        .bind(&r.payment_voucher)
        .bind(r.initiator)
        .bind(r.credit_balance)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res)
    }

    /// 原子状态流转：仅当当前状态在允许集合内时更新为目标状态。
    ///
    /// 对应 Java `audit` 里 `.eq("refund_status", REFUND_STATUS_WAIT).set(...)` 的
    /// 条件更新语义，防止并发重复处理。
    pub async fn transition_status(
        &self,
        refund_id: i32,
        from_statuses: &[i32],
        to_status: i32,
        note: Option<&str>,
    ) -> Result<bool> {
        if from_statuses.is_empty() {
            return Err(Error::Validation("缺少源状态".into()));
        }
        let placeholders = vec!["?"; from_statuses.len()].join(", ");
        // 仅在显式传入 note 时覆盖，避免误清空原备注
        let note_clause = if note.is_some() {
            ", refund_note = ?"
        } else {
            ""
        };
        let sql = crate::db::to_pg_placeholders(&format!(
            "UPDATE refund_apply SET refund_status = ?{note_clause}
             WHERE refund_id = ? AND refund_status IN ({placeholders})"
        ));
        let mut q = sqlx::query(&sql).bind(to_status);
        if let Some(n) = note {
            q = q.bind(n.to_string());
        }
        q = q.bind(refund_id);
        for s in from_statuses {
            q = q.bind(*s);
        }
        let affected = q.execute(&self.pool).await.map_err(map_err)?.rows_affected();
        Ok(affected > 0)
    }

    /// 更新退款金额与线上/线下标记（管理端修正待处理申请）。
    pub async fn update_amounts(&self, r: &RefundApply) -> Result<()> {
        let affected = sqlx::query(
            "UPDATE refund_apply SET
               online_balance = $1, offline_balance = $2, refund_balance = $3,
               is_online = $4, is_offline = $5, refund_note = $6,
               credit_balance = $8
             WHERE refund_id = $7",
        )
        .bind(r.online_balance)
        .bind(r.offline_balance)
        .bind(r.refund_balance)
        .bind(r.is_online)
        .bind(r.is_offline)
        .bind(&r.refund_note)
        .bind(r.refund_id)
        .bind(r.credit_balance)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        if affected == 0 {
            return Err(Error::NotFound("退款申请不存在".into()));
        }
        Ok(())
    }

    /// 确认收货（线下退款流程）。
    pub async fn confirm_receive(&self, refund_id: i32) -> Result<bool> {        let affected =
            sqlx::query("UPDATE refund_apply SET is_receive = 1 WHERE refund_id = $1 AND is_receive = 0")
                .bind(refund_id)
                .execute(&self.pool)
                .await
                .map_err(map_err)?
                .rows_affected();
        Ok(affected > 0)
    }

    /// 更新支付凭证（线下转账凭据）。
    pub async fn update_voucher(&self, refund_id: i32, voucher: &str) -> Result<()> {
        sqlx::query("UPDATE refund_apply SET payment_voucher = $1 WHERE refund_id = $2")
            .bind(voucher)
            .bind(refund_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    // ————————————————————— 退款日志 —————————————————————

    /// 新增退款操作日志，返回 `log_id`。
    pub async fn insert_log(&self, l: &RefundLog) -> Result<i32> {
        let res: i32 = sqlx::query_scalar(
            "INSERT INTO refund_log
             (refund_apply_id, refund_type, refund_pay_code, transaction_id,
              refund_amount, add_time, description, user_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING log_id",
        )
        .bind(l.refund_apply_id)
        .bind(l.refund_type)
        .bind(&l.refund_pay_code)
        .bind(&l.transaction_id)
        .bind(l.refund_amount)
        .bind(l.add_time)
        .bind(&l.description)
        .bind(l.user_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res)
    }

    /// 查询某申请的操作日志（按时间降序）。
    pub async fn find_logs(&self, refund_apply_id: i32) -> Result<Vec<RefundLog>> {
        sqlx::query_as::<_, RefundLog>(
            "SELECT * FROM refund_log WHERE refund_apply_id = $1 ORDER BY log_id DESC",
        )
        .bind(refund_apply_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    // ————————————————————— 关联表 —————————————————————

    /// 绑定退款申请与退款流水的关联关系（一申请可对应多笔流水）。
    pub async fn link_paylog_refund(
        &self,
        refund_apply_id: i32,
        paylog_refund_id: i32,
    ) -> Result<i32> {
        let res: i32 = sqlx::query_scalar(
            "INSERT INTO refund_apply_paylog_refund (refund_apply_id, paylog_refund_id)
             VALUES ($1, $2) RETURNING refund_apply_paylog_refund_id",
        )
        .bind(refund_apply_id)
        .bind(paylog_refund_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res)
    }

    /// 查询某申请关联的全部退款流水 ID。
    pub async fn linked_paylog_refund_ids(
        &self,
        refund_apply_id: i32,
    ) -> Result<Vec<i32>> {
        let rows: Vec<(i32,)> = sqlx::query_as(
            "SELECT paylog_refund_id FROM refund_apply_paylog_refund
             WHERE refund_apply_id = $1",
        )
        .bind(refund_apply_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 统计某订单已「占用」的退款申请金额（不含已取消/已拒绝）。
    ///
    /// 对应 Java `sumOccupiedRefundAmount` 的口径：
    /// 只有待处理/处理中/已处理状态的申请会计入已占用额度，
    /// 否则一条被拒绝的申请会永久占用可退额度。
    ///
    /// `exclude_refund_id`：排除指定申请自身（与
    /// `sum_completed_refund_total_by_order` 的排除写法同款口径）。
    /// 财务审核复核时传被审申请的 refund_id——否则申请自身（待处理）
    /// 会被算进占用，全额退款恒被误判「已全额退款」；创建/预览等
    /// 尚无申请自身的场景传 0（refund_id 为自增主键，0 不排除任何行）。
    pub async fn sum_occupied_by_order(
        &self,
        order_id: i32,
        exclude_refund_id: i32,
    ) -> Result<Decimal> {
        let row: (Option<Decimal>,) = sqlx::query_as(
            "SELECT SUM(refund_balance) FROM refund_apply
             WHERE order_id = $1
               AND refund_status IN (0, 1, 2)
               AND refund_id <> $2",
        )
        .bind(order_id)
        .bind(exclude_refund_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0.unwrap_or(Decimal::ZERO))
    }

    /// 已完成的「总额口径」退款累计（礼品卡分次返还的比例基数）：
    /// 只计已处理（refund_status = 2）且来源为售后 / 主动退款的
    /// 申请（其 `online_balance` 为退款总额），排除指定申请自身；
    /// 手工申请的 online_balance 本就是线上部分，不入此累计。
    pub async fn sum_completed_refund_total_by_order(
        &self,
        order_id: i32,
        exclude_refund_id: i32,
    ) -> Result<Decimal> {
        let row: (Option<Decimal>,) = sqlx::query_as(
            "SELECT COALESCE(SUM(online_balance), 0) FROM refund_apply
             WHERE order_id = $1
               AND refund_status = 2
               AND (aftersale_id > 0 OR initiator > 0)
               AND refund_id <> $2",
        )
        .bind(order_id)
        .bind(exclude_refund_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0.unwrap_or(Decimal::ZERO).max(Decimal::ZERO))
    }

    /// 已完成退款的总额累计（全来源，积分返还的按额比例基数）
    /// 【原版有·v6修复移植】：总额口径来源（售后 / 主动 / 系统 /
    /// 买家取消）取 `online_balance`（建单写入的退款总额），手工
    /// 申请取 `refund_balance`（线上 + 线下总额）；只计已处理
    /// （refund_status = 2），排除指定申请自身。线下确认到账
    /// （`offline_audit`）不置已处理，其金额不入此累计，由完成点
    /// 以本笔金额计入累计比例。
    pub async fn sum_completed_refund_amount_by_order(
        &self,
        order_id: i32,
        exclude_refund_id: i32,
    ) -> Result<Decimal> {
        let row: (Option<Decimal>,) = sqlx::query_as(
            "SELECT COALESCE(SUM(CASE WHEN aftersale_id > 0 OR initiator > 0 \
                    THEN online_balance ELSE refund_balance END), 0) \
             FROM refund_apply \
             WHERE order_id = $1 \
               AND refund_status = 2 \
               AND refund_id <> $2",
        )
        .bind(order_id)
        .bind(exclude_refund_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0.unwrap_or(Decimal::ZERO).max(Decimal::ZERO))
    }
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => Error::NotFound("退款申请不存在".into()),
        other => Error::Database(other.to_string()),
    }
}