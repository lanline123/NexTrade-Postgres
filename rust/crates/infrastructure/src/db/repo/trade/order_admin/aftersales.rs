//! TD-003 拆分：order_admin 仓储子模块 —— 售后占用查询与售后单（整单）写入。

use std::collections::HashMap;
use nextrade_core::entities::{
    Aftersales, AftersalesItem, AftersalesLog,
};
use nextrade_core::Result;
use super::{map_err, AFTERSALES_INSERT, OrderAdminRepository};

impl OrderAdminRepository {
    /// 订单「售后中/已完成」占用数量合计（对应 Java
    /// `AftersalesServiceImpl#isOrderItemsFullyCovered` 的求和部分）。
    pub async fn aftersales_covered_quantity(&self, order_id: i32, statuses: &[i32]) -> Result<i64> {
        if statuses.is_empty() {
            return Ok(0);
        }
        let placeholders = vec!["?"; statuses.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT CAST(COALESCE(SUM(ai.number), 0) AS BIGINT)
               FROM aftersales_item ai
               JOIN aftersales a ON a.aftersale_id = ai.aftersale_id
              WHERE a.order_id = ?
                AND a.status IN ({placeholders})
                AND ai.order_item_id IN (SELECT item_id FROM order_item WHERE order_id = ?)"
        ));
        let mut q = sqlx::query_as::<_, (i64,)>(&sql).bind(order_id);
        for s in statuses {
            q = q.bind(*s);
        }
        let row = q
            .bind(order_id)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(row.0)
    }

    /// 订单内所有明细数量合计（`isOrderItemsFullyCovered` 的对比基准）。
    pub async fn order_items_total_quantity(&self, order_id: i32) -> Result<i64> {
        let row: (i64,) = sqlx::query_as(
            "SELECT CAST(COALESCE(SUM(quantity), 0) AS BIGINT) FROM order_item WHERE order_id = $1",
        )
        .bind(order_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    /// 批量判定「整单售后进行中」的订单（对应 Java
    /// `AftersalesServiceImpl#isOrderItemsFullyCovered` 的按订单一次查询版本）。
    ///
    /// 语义：订单内售后明细数量合计 ≥ 订单内全部明细数量合计。
    pub async fn fully_covered_order_ids(
        &self,
        order_ids: &[i32],
        statuses: &[i32],
    ) -> Result<Vec<i32>> {
        if order_ids.is_empty() || statuses.is_empty() {
            return Ok(Vec::new());
        }
        let order_ph = vec!["?"; order_ids.len()].join(", ");
        let status_ph = vec!["?"; statuses.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT a.order_id
               FROM aftersales_item ai
               JOIN aftersales a ON a.aftersale_id = ai.aftersale_id
              WHERE a.order_id IN ({order_ph})
                AND a.status IN ({status_ph})
                AND ai.order_item_id IN (
                    SELECT item_id FROM order_item WHERE order_id = a.order_id
                )
              GROUP BY a.order_id
             HAVING CAST(COALESCE(SUM(ai.number), 0) AS BIGINT) >= (
                    SELECT CAST(COALESCE(SUM(quantity), 0) AS BIGINT)
                      FROM order_item WHERE order_id = a.order_id
                )"
        ));
        let mut q = sqlx::query_as::<_, (i32,)>(&sql);
        for id in order_ids {
            q = q.bind(*id);
        }
        for s in statuses {
            q = q.bind(*s);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 批量判定「有进行中售后」的订单（`OrderVO.afterSalesIng` 下发用，
    /// 2026-11-21 补齐，论坛帖 547763106330314531）。
    ///
    /// 语义：订单在 `aftersales` 表中存在至少一条状态 ∈ 传入集合的售后单。
    /// 只看售后主表（不联明细）：部分售后同样要亮标记，与整单口径的
    /// `fully_covered_order_ids` 区分。
    pub async fn order_ids_with_aftersales_in_statuses(
        &self,
        order_ids: &[i32],
        statuses: &[i32],
    ) -> Result<Vec<i32>> {
        if order_ids.is_empty() || statuses.is_empty() {
            return Ok(Vec::new());
        }
        let order_ph = vec!["?"; order_ids.len()].join(", ");
        let status_ph = vec!["?"; statuses.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT DISTINCT a.order_id
               FROM aftersales a
              WHERE a.order_id IN ({order_ph})
                AND a.status IN ({status_ph})"
        ));
        let mut q = sqlx::query_as::<_, (i32,)>(&sql);
        for id in order_ids {
            q = q.bind(*id);
        }
        for s in statuses {
            q = q.bind(*s);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 按订单项统计有效售后占用数量（`order_item_id -> sum(number)`），
    /// 用于发货数量校验（对应 Java `getAftersalesQuantityMap`）。
    pub async fn aftersales_quantity_by_item(
        &self,
        order_id: i32,
        statuses: &[i32],
    ) -> Result<HashMap<i32, i32>> {
        if statuses.is_empty() {
            return Ok(HashMap::new());
        }
        let placeholders = vec!["?"; statuses.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT ai.order_item_id, CAST(COALESCE(SUM(ai.number), 0) AS BIGINT) AS n
               FROM aftersales_item ai
               JOIN aftersales a ON a.aftersale_id = ai.aftersale_id
              WHERE a.order_id = $1
                AND a.status IN ({placeholders})
                AND ai.order_item_id IS NOT NULL
              GROUP BY ai.order_item_id"
        ));
        let mut q = sqlx::query_as::<_, (i32, i64)>(&sql).bind(order_id);
        for s in statuses {
            q = q.bind(*s);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        Ok(rows
            .into_iter()
            .map(|(item_id, n)| (item_id, i32::try_from(n).unwrap_or(i32::MAX)))
            .collect())
    }

    /// 该订单项是否已有「售后处理中」的申请（对应 Java `getApplyAftersalesCount > 0`）。
    pub async fn has_applied_aftersales(
        &self,
        order_id: i32,
        order_item_id: i32,
        statuses: &[i32],
    ) -> Result<bool> {
        if statuses.is_empty() {
            return Ok(false);
        }
        let placeholders = vec!["?"; statuses.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT COUNT(*)
               FROM aftersales_item ai
               JOIN aftersales a ON a.aftersale_id = ai.aftersale_id
              WHERE a.order_id = ?
                AND a.status IN ({placeholders})
                AND ai.order_item_id = ?"
        ));
        let mut q = sqlx::query_as::<_, (i64,)>(&sql).bind(order_id);
        for s in statuses {
            q = q.bind(*s);
        }
        let row = q
            .bind(order_item_id)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(row.0 > 0)
    }

    /// 写入售后申请单，返回 `aftersale_id`。
    pub async fn insert_aftersales(&self, a: &Aftersales) -> Result<i32> {
        let r: i32 = sqlx::query_scalar(AFTERSALES_INSERT)
            .bind(a.aftersale_type)
            .bind(a.status)
            .bind(&a.pics)
            .bind(&a.description)
            .bind(&a.reply)
            .bind(a.add_time)
            .bind(&a.tracking_no)
            .bind(&a.logistics_name)
            .bind(&a.return_address)
            .bind(&a.aftersale_reason)
            .bind(&a.aftersales_sn)
            .bind(a.order_id)
            .bind(a.user_id)
            .bind(a.refund_amount)
            .bind(a.shop_id)
            .bind(a.audit_time)
            .bind(a.deal_time)
            .bind(a.final_time)
            .bind(&a.return_goods_tip)
            .bind(a.vendor_id)
            .bind(a.close_type)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(r)
    }

    /// 在同一事务内写入「售后申请单 + 申请明细 + 售后日志」，返回 `aftersale_id`。
    ///
    /// 对应 Java `AftersalesServiceImpl#afterSalesApply` 的
    /// `this.save(aftersales)` + `aftersalesItemService.saveBatch(...)` +
    /// `aftersalesLogMapper.insert(...)`（整体 `@Transactional`）。
    /// 明细与日志的 `aftersale_id` 由本方法写入实际自增值，入参中的该字段被忽略。
    pub async fn insert_aftersales_bundle(
        &self,
        a: &Aftersales,
        items: &[AftersalesItem],
        log: &AftersalesLog,
    ) -> Result<i32> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;

        let r: i32 = sqlx::query_scalar(AFTERSALES_INSERT)
            .bind(a.aftersale_type)
            .bind(a.status)
            .bind(&a.pics)
            .bind(&a.description)
            .bind(&a.reply)
            .bind(a.add_time)
            .bind(&a.tracking_no)
            .bind(&a.logistics_name)
            .bind(&a.return_address)
            .bind(&a.aftersale_reason)
            .bind(&a.aftersales_sn)
            .bind(a.order_id)
            .bind(a.user_id)
            .bind(a.refund_amount)
            .bind(a.shop_id)
            .bind(a.audit_time)
            .bind(a.deal_time)
            .bind(a.final_time)
            .bind(&a.return_goods_tip)
            .bind(a.vendor_id)
            .bind(a.close_type)
            .fetch_one(&mut *tx)
            .await
            .map_err(map_err)?;
        let aftersale_id = r;

        for it in items {
            sqlx::query(
                "INSERT INTO aftersales_item (order_item_id, number, aftersale_id)
                 VALUES ($1, $2, $3)",
            )
            .bind(it.order_item_id)
            .bind(it.number)
            .bind(aftersale_id)
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
        }

        sqlx::query(
            "INSERT INTO aftersales_log
             (aftersale_id, log_info, add_time, admin_name, refund_money, refund_type,
              refund_desc, user_name, return_pic, shop_id, vendor_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
        )
        .bind(aftersale_id)
        .bind(&log.log_info)
        .bind(log.add_time)
        .bind(&log.admin_name)
        .bind(log.refund_money)
        .bind(log.refund_type)
        .bind(&log.refund_desc)
        .bind(&log.user_name)
        .bind(&log.return_pic)
        .bind(log.shop_id)
        .bind(log.vendor_id)
        .execute(&mut *tx)
        .await
        .map_err(map_err)?;

        tx.commit().await.map_err(map_err)?;
        Ok(aftersale_id)
    }

    // ————————————————————— 关联数据 —————————————————————

}
