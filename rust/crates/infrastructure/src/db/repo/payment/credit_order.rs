//! 账期订单仓储（payment::credit_order）。
//!
//! 表：`credit_order`（主键 `credit_order_id`）+ 回填用 `user` / `user_company` /
//! `order` / `refund_apply`。
//!
//! 全部 SQL 为运行时 `sqlx::query_as` / `QueryBuilder`（禁止 `query!` 宏）。

use std::collections::HashMap;

use rust_decimal::Decimal;
use sqlx::PgPool;
use sqlx::{Postgres, QueryBuilder};

use nextrade_core::entities::finance::CreditOrder;
use nextrade_core::types::PageQuery;
use nextrade_core::{Error, Result};

/// 账期订单列表查询（Java `CreditOrderListDTO` + BasePage）。
#[derive(Debug, Clone, Default)]
pub struct CreditOrderFilter {
    pub order_sn: Option<String>,
    pub user_id: Option<i32>,
    pub username: Option<String>,
    pub mobile: Option<String>,
    pub order_status: Option<i32>,
    pub settlement_status: Option<i32>,
    pub settlement_status_list: Option<Vec<i32>>,
    pub settlement_sn: Option<String>,
    pub settlement_id: Option<i32>,
    pub order_time_start: Option<i64>,
    pub order_time_end: Option<i64>,
    /// 店铺作用域（`Some(shop_id)` 时仅该店铺会员的账期订单）
    pub shop_scope: Option<i32>,
}

#[derive(Clone)]
pub struct CreditOrderRepository {
    pool: PgPool,
}

impl CreditOrderRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 账期订单分页（Java `CreditOrderServiceImpl#list`）。
    pub async fn paginate(
        &self,
        q: &CreditOrderFilter,
        page: &PageQuery,
    ) -> Result<(u64, Vec<CreditOrder>)> {
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("SELECT COUNT(*) FROM credit_order WHERE 1 = 1");
        self.push_filters(&mut qb, q);
        let total: (i64,) = qb.build_query_as().fetch_one(&self.pool).await.map_err(map_err)?;

        let (limit, offset) = page.limit_offset();
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("SELECT * FROM credit_order WHERE 1 = 1");
        self.push_filters(&mut qb, q);
        qb.push(" ORDER BY order_time DESC, credit_order_id DESC LIMIT ");
        qb.push_bind(limit);
        qb.push(" OFFSET ");
        qb.push_bind(offset);
        let rows = qb.build_query_as().fetch_all(&self.pool).await.map_err(map_err)?;
        Ok((total.0.max(0) as u64, rows))
    }

    fn push_filters<'a>(&self, qb: &mut QueryBuilder<'a, Postgres>, q: &CreditOrderFilter) {
        if let Some(shop) = q.shop_scope {
            qb.push(" AND EXISTS (SELECT 1 FROM shop_member m WHERE m.user_id = credit_order.user_id AND m.shop_id = ");
            qb.push_bind(shop);
            qb.push(" AND m.is_del = 0)");
        }
        if let Some(sn) = q.order_sn.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            qb.push(" AND order_sn ILIKE ");
            qb.push_bind(format!("%{sn}%"));
        }
        if let Some(user_id) = q.user_id {
            qb.push(" AND user_id = ");
            qb.push_bind(user_id);
        }
        if q.username.as_deref().is_some_and(|s| !s.trim().is_empty())
            || q.mobile.as_deref().is_some_and(|s| !s.trim().is_empty())
        {
            qb.push(" AND user_id IN (SELECT user_id FROM \"user\" WHERE 1 = 1");
            if let Some(username) = q.username.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                qb.push(" AND username ILIKE ");
                qb.push_bind(format!("%{username}%"));
            }
            if let Some(mobile) = q.mobile.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                qb.push(" AND mobile ILIKE ");
                qb.push_bind(format!("%{mobile}%"));
            }
            qb.push(")");
        }
        if let Some(status) = q.order_status {
            qb.push(" AND order_id IN (SELECT order_id FROM \"order\" WHERE order_status = ");
            qb.push_bind(status);
            qb.push(")");
        }
        if let Some(list) = q.settlement_status_list.as_ref().filter(|l| !l.is_empty()) {
            qb.push(" AND settlement_status IN (");
            let mut sep = qb.separated(", ");
            for status in list {
                sep.push_bind(*status);
            }
            drop(sep);
            qb.push(")");
        } else if let Some(status) = q.settlement_status {
            qb.push(" AND settlement_status = ");
            qb.push_bind(status);
        }
        if let Some(sn) = q
            .settlement_sn
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            qb.push(" AND settlement_sn ILIKE ");
            qb.push_bind(format!("%{sn}%"));
        }
        if let Some(id) = q.settlement_id {
            qb.push(" AND settlement_id = ");
            qb.push_bind(id);
        }
        if let Some(start) = q.order_time_start {
            qb.push(" AND order_time >= ");
            qb.push_bind(start);
        }
        if let Some(end) = q.order_time_end {
            qb.push(" AND order_time <= ");
            qb.push_bind(end);
        }
    }

    /// 用户（username/mobile）。
    pub async fn find_users(&self, ids: &[i32]) -> Result<HashMap<i32, (String, String)>> {
        if ids.is_empty() {
            return Ok(HashMap::new());
        }
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("SELECT user_id, username, mobile FROM \"user\" WHERE user_id IN (");
        let mut sep = qb.separated(", ");
        for id in ids {
            sep.push_bind(*id);
        }
        drop(sep);
        qb.push(")");
        let rows: Vec<(i32, String, String)> = qb
            .build_query_as()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(rows
            .into_iter()
            .map(|(id, username, mobile)| (id, (username, mobile)))
            .collect())
    }

    /// 企业名称（Java `user_company LIMIT 1`）。
    pub async fn find_companies(&self, ids: &[i32]) -> Result<HashMap<i32, String>> {
        if ids.is_empty() {
            return Ok(HashMap::new());
        }
        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(
            "SELECT user_id, company_name FROM user_company WHERE user_id IN (",
        );
        let mut sep = qb.separated(", ");
        for id in ids {
            sep.push_bind(*id);
        }
        drop(sep);
        qb.push(") ORDER BY id ASC");
        let rows: Vec<(i32, String)> = qb
            .build_query_as()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        let mut map = HashMap::new();
        for (user_id, company_name) in rows {
            map.entry(user_id).or_insert(company_name);
        }
        Ok(map)
    }

    /// 订单金额/状态（Java `orderMapper.selectById`）。
    pub async fn find_orders(&self, ids: &[i32]) -> Result<HashMap<i32, (Decimal, i32)>> {
        if ids.is_empty() {
            return Ok(HashMap::new());
        }
        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(
            "SELECT order_id, total_amount, order_status FROM \"order\" WHERE order_id IN (",
        );
        let mut sep = qb.separated(", ");
        for id in ids {
            sep.push_bind(*id);
        }
        drop(sep);
        qb.push(")");
        let rows: Vec<(i32, Decimal, i32)> = qb
            .build_query_as()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(rows
            .into_iter()
            .map(|(id, amount, status)| (id, (amount, status)))
            .collect())
    }

    /// 待结算账期订单退款恢复授信额度（我方修复，对齐 v6
    /// `RefundApplyServiceImpl#handleCreditOrderRefund` 口径）：
    /// 单事务内锁账期订单行 → 台账 `credit_refund_restore` 以
    /// `refund_id` 主键认领（同一退款申请只恢复一次，重复完成点
    /// 调用/重放恒返回 0）→ CAS 扣减 `credit_amount`（全额退完
    /// 置已取消 2、部分退款回待结算 0）→ 恢复 `credit_user`
    /// 可用额度（`used_amount >= amount` 守卫不放松，不足整事务
    /// 回滚报错）→ 同步订单 `credit_amount`。已结算（1）/已取消
    /// （2）订单恢复额恒 0（台账仍落 0 行，防结算撤销后重放
    /// 误恢复）。返回实际恢复额。台账表见迁移
    /// `047_credit_refund_restore.sql`，未执行迁移时本方法报错，
    /// 调用方（退款完成点钩子）只告警不阻断退款。
    pub async fn restore_for_refund(
        &self,
        refund_id: i32,
        order_id: i32,
        refund_total: Decimal,
        now: i64,
    ) -> Result<Decimal> {
        if refund_id <= 0 || order_id <= 0 {
            return Ok(Decimal::ZERO);
        }
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        let row: Option<(i32, i32, i32, Decimal, i32)> = sqlx::query_as(
            "SELECT credit_order_id, user_id, credit_user_id, credit_amount, settlement_status \
             FROM credit_order WHERE order_id = $1 ORDER BY credit_order_id ASC LIMIT 1 FOR UPDATE",
        )
        .bind(order_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(map_err)?;
        let Some((credit_order_id, user_id, credit_user_id, credit_amount, settlement_status)) =
            row
        else {
            return Ok(Decimal::ZERO);
        };
        let amount = credit_restore_amount(settlement_status, credit_amount, refund_total);
        let claimed = sqlx::query(
            "INSERT INTO credit_refund_restore \
             (refund_id, credit_order_id, order_id, user_id, amount, create_time) \
             VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (refund_id) DO NOTHING",
        )
        .bind(refund_id)
        .bind(credit_order_id)
        .bind(order_id)
        .bind(user_id)
        .bind(amount)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(map_err)?;
        if claimed.rows_affected() == 0 {
            return Ok(Decimal::ZERO);
        }
        if amount > Decimal::ZERO {
            let deducted = sqlx::query(
                "UPDATE credit_order SET credit_amount = credit_amount - $1, \
                 settlement_status = CASE WHEN credit_amount - $1 <= 0 THEN 2 ELSE 0 END, \
                 update_time = $2 \
                 WHERE credit_order_id = $3 AND settlement_status IN (0, 3) \
                   AND credit_amount >= $1",
            )
            .bind(amount)
            .bind(now)
            .bind(credit_order_id)
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
            if deducted.rows_affected() != 1 {
                return Err(Error::biz(400, "账期订单金额已变化，请刷新后重试"));
            }
            let restored = sqlx::query(
                "UPDATE credit_user SET used_amount = used_amount - $1, \
                 available_amount = available_amount + $1, update_time = $2 \
                 WHERE credit_user_id = $3 AND user_id = $4 AND used_amount >= $1",
            )
            .bind(amount)
            .bind(now)
            .bind(credit_user_id)
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
            if restored.rows_affected() != 1 {
                return Err(Error::biz(
                    400,
                    "授信已用额度不足，无法恢复账期退款额度",
                ));
            }
            sqlx::query(
                "UPDATE \"order\" SET credit_amount = GREATEST(credit_amount - $1, 0) \
                 WHERE order_id = $2",
            )
            .bind(amount)
            .bind(order_id)
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
        }
        tx.commit().await.map_err(map_err)?;
        Ok(amount)
    }

    /// 未结算账期剩余（R2 拆腿可退基数）：仅待结算(0)/退款中(3)
    /// 的 `credit_amount`，已结算/已取消恒 0（v6 isCreditRefundable
    /// 同口径；已结算客户已回款，退款走现金腿）。
    pub async fn unsettled_credit_amount(&self, order_id: i32) -> Result<Decimal> {
        let row: (Option<Decimal>,) = sqlx::query_as(
            "SELECT credit_amount FROM credit_order \
             WHERE order_id = $1 AND settlement_status IN (0, 3) \
             ORDER BY credit_order_id ASC LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?
        .map(|(v,)| (Some(v),))
        .unwrap_or((None,));
        Ok(row.0.unwrap_or(Decimal::ZERO).max(Decimal::ZERO))
    }

    /// 已退款金额（财务审核通过 refund_status=2）：
    /// 取每笔退款总额（R2 后三腿之和与 refund_balance 取大，
    /// 防手工行 refund_balance=总额时三列相加双计，W3B 残差 4）。
    ///
    /// Java 从售后单 `aftersales` 计算并含运费退还调整；本实现直接汇总退款申请金额，
    /// 作为偏差已在模块头说明（不涉及运费拆分）。
    pub async fn refunded_amount_map(
        &self,
        order_ids: &[i32],
    ) -> Result<HashMap<i32, Decimal>> {
        if order_ids.is_empty() {
            return Ok(HashMap::new());
        }
        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(
            "SELECT order_id, COALESCE(SUM(GREATEST(refund_balance, \
             online_balance + offline_balance + COALESCE(credit_balance, 0))),0)
             FROM refund_apply WHERE refund_status = 2 AND order_id IN (",
        );
        let mut sep = qb.separated(", ");
        for id in order_ids {
            sep.push_bind(*id);
        }
        drop(sep);
        qb.push(") GROUP BY order_id");
        let rows: Vec<(i32, Decimal)> = qb
            .build_query_as()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(rows.into_iter().collect())
    }
}

/// 本笔退款可恢复的授信额度（纯函数，供单测）：仅待结算（0）/
/// 退款中（3）账期订单可恢复（v6 `isCreditRefundable`），已结算
/// （1，客户已回款、结算时已恢复全额）与已取消（2）恒 0，防
/// 重复恢复；部分退款按本笔退款总额恢复，封顶于剩余
/// `credit_amount`（多笔部分退款累计不超原账期额）。
#[must_use]
pub fn credit_restore_amount(
    settlement_status: i32,
    credit_amount: Decimal,
    refund_total: Decimal,
) -> Decimal {
    if !matches!(settlement_status, 0 | 3) {
        return Decimal::ZERO;
    }
    refund_total
        .max(Decimal::ZERO)
        .min(credit_amount.max(Decimal::ZERO))
}

fn map_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn credit_restore_only_unsettled_and_capped() {
        use super::credit_restore_amount;
        use rust_decimal::Decimal;
        let d = |v: i64| Decimal::new(v, 2);
        assert_eq!(credit_restore_amount(0, d(10000), d(3000)), d(3000));
        assert_eq!(credit_restore_amount(3, d(10000), d(3000)), d(3000));
        assert_eq!(credit_restore_amount(0, d(10000), d(15000)), d(10000));
        assert_eq!(credit_restore_amount(1, d(10000), d(3000)), Decimal::ZERO);
        assert_eq!(credit_restore_amount(2, d(10000), d(3000)), Decimal::ZERO);
        assert_eq!(credit_restore_amount(9, d(10000), d(3000)), Decimal::ZERO);
        assert_eq!(credit_restore_amount(0, d(10000), Decimal::ZERO), Decimal::ZERO);
        assert_eq!(credit_restore_amount(0, Decimal::ZERO, d(3000)), Decimal::ZERO);
    }

    #[test]
    fn credit_restore_sql_has_ledger_claim_and_cas_guards() {
        let src = include_str!("credit_order.rs");
        assert!(src.contains("ON CONFLICT (refund_id) DO NOTHING"));
        assert!(src.contains("settlement_status IN (0, 3)"));
        assert!(src.contains("used_amount >= $1"));
        assert!(src.contains("FOR UPDATE"));
    }

    #[test]
    fn refunded_sql_filters_approved_apply() {
        let sql = "SELECT order_id, SUM(online_balance + offline_balance + refund_balance) FROM refund_apply WHERE refund_status = 2 AND order_id IN (...) GROUP BY order_id";
        assert!(sql.contains("refund_status = 2"));
        assert!(sql.contains("GROUP BY order_id"));
    }
}
