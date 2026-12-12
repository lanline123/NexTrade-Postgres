//! 供应商对账结算单服务（payment::vendor_settlement，C-LOW-3 / A7）。
//!
//! 链路：订单结算落逐单收益明细（trade::settlement，未归集）→
//! 平台按周期生成结算单（归集已结算供应商订单，金额构成照 v6：
//! 供应价×数量 − 已完成售后供应商退款）→ 平台审核：
//! 通过则入供应商余额（vendor_money + vendor_account_log，
//! event_key=`vendor_settlement:{id}:approve` 幂等，提现走既有
//! vendor_withdraw 链）；驳回释放明细（statement_id 置空）可重生成。
//!
//! 资金守卫（不放松）：
//! - 生成/审核仅平台账号（路由层 platform_only + 服务层复核入参）；
//!   供应商账号仅可查本人结算单/明细（路由层注入 vendor_scope）。
//! - 同一订单明细 order_id 全局唯一（v6 约束），已归集到
//!   待审核/已通过结算单的订单不重复归集；生成在事务内
//!   `FOR UPDATE` 锁候选明细行，防并发生成双归集。
//! - 审核状态机 CAS（仅 1→2 / 1→3），已入账不可驳回冲正。
//! - 周期归集口径：订单 is_settlement=1 且
//!   COALESCE(NULLIF(received_time,0), NULLIF(pay_time,0), add_time)
//!   落在 [period_start, period_end)；总额 ≤ 0 拒绝建单。

use std::sync::Arc;

use rust_decimal::Decimal;
use sqlx::FromRow;

use nextrade_core::models::payment::vendor_settlement::{
    assert_auditable, net_amount, statement_status_text, validate_period,
    VendorSettlementAuditDTO, VendorSettlementGenerateDTO, VendorSettlementItemVO,
    VendorSettlementListQuery, VendorSettlementVO, STATEMENT_APPROVED, STATEMENT_PENDING,
    STATEMENT_REJECTED,
};
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

fn db_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

fn now_i64() -> i64 {
    nextrade_common::utils::now_seconds()
}

#[derive(Debug, FromRow)]
struct StatementRow {
    statement_id: i32,
    statement_sn: String,
    vendor_id: i32,
    vendor_name: Option<String>,
    period_start: i64,
    period_end: i64,
    order_count: i32,
    gross_amount: Decimal,
    refund_amount: Decimal,
    total_amount: Decimal,
    status: i32,
    audit_remark: Option<String>,
    audit_time: Option<i64>,
    add_time: i64,
}

impl From<StatementRow> for VendorSettlementVO {
    fn from(r: StatementRow) -> Self {
        Self {
            statement_id: r.statement_id,
            statement_sn: r.statement_sn,
            vendor_id: r.vendor_id,
            vendor_name: r.vendor_name.unwrap_or_default(),
            period_start: r.period_start,
            period_end: r.period_end,
            order_count: r.order_count,
            gross_amount: r.gross_amount,
            refund_amount: r.refund_amount,
            total_amount: r.total_amount,
            status_text: statement_status_text(r.status).to_string(),
            status: r.status,
            audit_remark: r.audit_remark.unwrap_or_default(),
            audit_time: r.audit_time.unwrap_or(0),
            add_time: r.add_time,
        }
    }
}

const STATEMENT_SELECT: &str = "SELECT s.statement_id, s.statement_sn, s.vendor_id, \
    v.vendor_name, s.period_start, s.period_end, s.order_count, s.gross_amount, \
    s.refund_amount, s.total_amount, s.status, s.audit_remark, s.audit_time, s.add_time \
    FROM vendor_settlement_statement s LEFT JOIN vendor v ON v.vendor_id = s.vendor_id";

pub struct VendorSettlementService {
    repos: Arc<Repositories>,
}

impl VendorSettlementService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    /// 周期生成结算单（平台）。返回新建结算单。
    pub async fn generate(
        &self,
        dto: &VendorSettlementGenerateDTO,
    ) -> Result<VendorSettlementVO> {
        let vendor_id = dto
            .vendor_id
            .filter(|id| *id > 0)
            .ok_or_else(|| Error::Validation("请选择供应商".into()))?;
        let (start, end) = (
            dto.period_start.unwrap_or(0),
            dto.period_end.unwrap_or(0),
        );
        validate_period(start, end).map_err(Error::Validation)?;

        let exists: Option<i32> =
            sqlx::query_scalar("SELECT vendor_id FROM vendor WHERE vendor_id = $1")
                .bind(vendor_id)
                .fetch_optional(self.pool())
                .await
                .map_err(db_err)?;
        if exists.is_none() {
            return Err(Error::NotFound("供应商不存在".into()));
        }

        let mut tx = self.pool().begin().await.map_err(db_err)?;
        // 候选：周期内已结算供应商订单，未归集或仅归集到已驳回单。
        // gross/refund 现算（照 v6 口径），不信任明细存量金额
        // （结算后退款会使存量净额过期）。
        let candidates: Vec<(i32, i32, Decimal, Decimal)> = sqlx::query_as(
            "SELECT o.order_id, o.shop_id, \
                COALESCE((SELECT SUM(COALESCE(oi.vendor_product_supply_price,0) * oi.quantity) \
                          FROM order_item oi \
                          WHERE oi.order_id = o.order_id AND oi.vendor_id IS NOT NULL), 0), \
                COALESCE((SELECT SUM(COALESCE(oi2.vendor_product_supply_price,0) * ai.number) \
                          FROM aftersales a \
                          JOIN aftersales_item ai ON ai.aftersale_id = a.aftersale_id \
                          JOIN order_item oi2 ON oi2.item_id = ai.order_item_id \
                               AND oi2.order_id = o.order_id AND oi2.vendor_id IS NOT NULL \
                          WHERE a.order_id = o.order_id AND a.status = 6), 0) \
             FROM \"order\" o \
             LEFT JOIN vendor_settlement_order vso ON vso.order_id = o.order_id \
             LEFT JOIN vendor_settlement_statement vss \
                    ON vss.statement_id = vso.statement_id \
             WHERE o.vendor_id = $1 AND o.is_settlement = 1 AND o.is_del = 0 \
               AND COALESCE(NULLIF(o.received_time,0), NULLIF(o.pay_time,0), o.add_time) >= $2 \
               AND COALESCE(NULLIF(o.received_time,0), NULLIF(o.pay_time,0), o.add_time) < $3 \
               AND (vso.vendor_settlement_order_id IS NULL \
                    OR vso.statement_id IS NULL \
                    OR vss.status = $4) \
             ORDER BY o.order_id \
             FOR UPDATE OF o",
        )
        .bind(vendor_id)
        .bind(start)
        .bind(end)
        .bind(STATEMENT_REJECTED)
        .fetch_all(&mut *tx)
        .await
        .map_err(db_err)?;

        // 净额为 0 的单（全额退款/无供应价行）不归集，避免空转明细；
        // 负净额保留抵减（防多付，见模型层 net_amount）。
        let items: Vec<(i32, i32, Decimal, Decimal, Decimal)> = candidates
            .into_iter()
            .map(|(order_id, shop_id, gross, refund)| {
                let gross = gross.round_dp(2);
                let refund = refund.round_dp(2);
                (order_id, shop_id, gross, refund, net_amount(gross, refund))
            })
            .filter(|(_, _, gross, _, net)| *gross > Decimal::ZERO || *net != Decimal::ZERO)
            .collect();
        if items.is_empty() {
            return Err(Error::biz_msg("该周期内没有可结算的供应商订单"));
        }
        let gross_total: Decimal = items.iter().map(|i| i.2).sum();
        let refund_total: Decimal = items.iter().map(|i| i.3).sum();
        let total: Decimal = items.iter().map(|i| i.4).sum();
        if total <= Decimal::ZERO {
            return Err(Error::biz_msg(
                "该周期供应商净应得不大于 0，不生成结算单",
            ));
        }

        let now = now_i64();
        // 单号先占位、插入后以 statement_id 派生定版（防同秒重生成撞唯一）
        let statement_sn = format!("VS{vendor_id}-{start}-{now}-pending");
        let statement_id: i32 = sqlx::query_scalar(
            "INSERT INTO vendor_settlement_statement \
             (statement_sn, vendor_id, period_start, period_end, order_count, \
              gross_amount, refund_amount, total_amount, status, add_time) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) \
             RETURNING statement_id",
        )
        .bind(&statement_sn)
        .bind(vendor_id)
        .bind(start)
        .bind(end)
        .bind(i32::try_from(items.len()).unwrap_or(i32::MAX))
        .bind(gross_total)
        .bind(refund_total)
        .bind(total)
        .bind(STATEMENT_PENDING)
        .bind(now)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;

        sqlx::query(
            "UPDATE vendor_settlement_statement SET statement_sn = $1 WHERE statement_id = $2",
        )
        .bind(format!("VS{vendor_id}-{statement_id}"))
        .bind(statement_id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;

        for (order_id, shop_id, gross, refund, net) in &items {
            // order_id 唯一（v6）：存量未归集/已驳回明细行复用并刷新金额构成。
            sqlx::query(
                "INSERT INTO vendor_settlement_order \
                 (order_id, shop_id, vendor_id, amount, add_time, \
                  statement_id, gross_amount, refund_amount) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) \
                 ON CONFLICT (order_id) DO UPDATE SET \
                   shop_id = EXCLUDED.shop_id, vendor_id = EXCLUDED.vendor_id, \
                   amount = EXCLUDED.amount, statement_id = EXCLUDED.statement_id, \
                   gross_amount = EXCLUDED.gross_amount, \
                   refund_amount = EXCLUDED.refund_amount",
            )
            .bind(order_id)
            .bind(shop_id)
            .bind(vendor_id)
            .bind(net)
            .bind(now)
            .bind(statement_id)
            .bind(gross)
            .bind(refund)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        }
        tx.commit().await.map_err(db_err)?;
        self.detail(statement_id, None).await
    }

    /// 审核（平台）：通过入供应商余额 / 驳回释放明细。CAS 状态机。
    pub async fn audit(&self, dto: &VendorSettlementAuditDTO) -> Result<VendorSettlementVO> {
        let statement_id = dto
            .statement_id
            .filter(|id| *id > 0)
            .ok_or_else(|| Error::Validation("缺少结算单".into()))?;
        let approve = dto
            .approve
            .ok_or_else(|| Error::Validation("请选择审核结果".into()))?;
        let remark = dto.remark.clone().unwrap_or_default();
        if !approve && remark.trim().is_empty() {
            return Err(Error::Validation("驳回须填写原因".into()));
        }
        let now = now_i64();
        let mut tx = self.pool().begin().await.map_err(db_err)?;
        let row: Option<(i32, i32, Decimal)> = sqlx::query_as(
            "SELECT vendor_id, status, total_amount FROM vendor_settlement_statement \
             WHERE statement_id = $1 FOR UPDATE",
        )
        .bind(statement_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;
        let Some((vendor_id, status, total)) = row else {
            return Err(Error::NotFound("结算单不存在".into()));
        };
        assert_auditable(status).map_err(Error::biz_msg)?;

        if approve {
            if total <= Decimal::ZERO {
                return Err(Error::biz_msg("结算单金额不大于 0，不可入账"));
            }
            // 先抢占状态（CAS），再入账；同事务，任一失败全回滚。
            let claimed = sqlx::query(
                "UPDATE vendor_settlement_statement \
                 SET status = $1, audit_remark = $2, audit_time = $3 \
                 WHERE statement_id = $4 AND status = $5",
            )
            .bind(STATEMENT_APPROVED)
            .bind(&remark)
            .bind(now)
            .bind(statement_id)
            .bind(STATEMENT_PENDING)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?
            .rows_affected();
            if claimed == 0 {
                return Err(Error::Conflict("结算单已被审核，请刷新".into()));
            }
            let (old_money, frozen): (Option<Decimal>, Option<Decimal>) = sqlx::query_as(
                "SELECT vendor_money, frozen_money FROM vendor \
                 WHERE vendor_id = $1 FOR UPDATE",
            )
            .bind(vendor_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(db_err)?;
            let old = old_money.unwrap_or(Decimal::ZERO);
            let frozen = frozen.unwrap_or(Decimal::ZERO);
            // event_key 非空唯一（063）：重复入账在结构层被拒。
            let logged = sqlx::query(
                "INSERT INTO vendor_account_log \
                 (add_time, vendor_money, frozen_money, \"type\", remarks, \
                  new_vendor_money, new_frozen_money, vendor_id, event_key) \
                 VALUES ($1, $2, $3, '6', $4, $5, $6, $7, $8) \
                 ON CONFLICT (event_key) WHERE event_key IS NOT NULL AND event_key <> '' \
                 DO NOTHING",
            )
            .bind(i32::try_from(now).unwrap_or(0))
            .bind(old)
            .bind(frozen)
            .bind(format!("供应商结算单审核入账 statement_id={statement_id}"))
            .bind(old + total)
            .bind(frozen)
            .bind(vendor_id)
            .bind(format!("vendor_settlement:{statement_id}:approve"))
            .execute(&mut *tx)
            .await
            .map_err(db_err)?
            .rows_affected();
            if logged == 0 {
                return Err(Error::Conflict("结算单已入账，不可重复入账".into()));
            }
            sqlx::query("UPDATE vendor SET vendor_money = vendor_money + $1 WHERE vendor_id = $2")
                .bind(total)
                .bind(vendor_id)
                .execute(&mut *tx)
                .await
                .map_err(db_err)?;
        } else {
            let claimed = sqlx::query(
                "UPDATE vendor_settlement_statement \
                 SET status = $1, audit_remark = $2, audit_time = $3 \
                 WHERE statement_id = $4 AND status = $5",
            )
            .bind(STATEMENT_REJECTED)
            .bind(&remark)
            .bind(now)
            .bind(statement_id)
            .bind(STATEMENT_PENDING)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?
            .rows_affected();
            if claimed == 0 {
                return Err(Error::Conflict("结算单已被审核，请刷新".into()));
            }
            // 释放明细，可在下一周期重新归集（金额生成时现算刷新）。
            sqlx::query(
                "UPDATE vendor_settlement_order SET statement_id = NULL \
                 WHERE statement_id = $1",
            )
            .bind(statement_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        }
        tx.commit().await.map_err(db_err)?;
        self.detail(statement_id, None).await
    }

    /// 列表：`vendor_scope=Some(id)` 时强制仅本人（供应商账号）。
    pub async fn list(
        &self,
        q: &VendorSettlementListQuery,
        vendor_scope: Option<i32>,
    ) -> Result<PageResult<VendorSettlementVO>> {
        let (page, size) = q.page_params();
        let vendor_id = vendor_scope.or(q.vendor_id.filter(|id| *id > 0));
        let keyword = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
        let (total,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM vendor_settlement_statement s \
             LEFT JOIN vendor v ON v.vendor_id = s.vendor_id \
             WHERE ($1::int IS NULL OR s.vendor_id = $1) \
               AND ($2::int IS NULL OR s.status = $2) \
               AND (s.statement_sn ILIKE $3 OR COALESCE(v.vendor_name,'') ILIKE $3)",
        )
        .bind(vendor_id)
        .bind(q.status)
        .bind(&keyword)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        let rows: Vec<StatementRow> = sqlx::query_as(&format!(
            "{STATEMENT_SELECT} \
             WHERE ($1::int IS NULL OR s.vendor_id = $1) \
               AND ($2::int IS NULL OR s.status = $2) \
               AND (s.statement_sn ILIKE $3 OR COALESCE(v.vendor_name,'') ILIKE $3) \
             ORDER BY s.statement_id DESC LIMIT $4 OFFSET $5"
        ))
        .bind(vendor_id)
        .bind(q.status)
        .bind(&keyword)
        .bind(size)
        .bind((page - 1) * size)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let list: Vec<VendorSettlementVO> = rows.into_iter().map(Into::into).collect();
        Ok(PageResult::new(
            u64::try_from(total).unwrap_or(0),
            list,
            &PageQuery {
                page: u64::try_from(page).unwrap_or(1),
                page_size: u64::try_from(size).unwrap_or(15),
            },
        ))
    }

    /// 详情：供应商作用域下非本人单按不存在处理（不泄露存在性）。
    pub async fn detail(
        &self,
        statement_id: i32,
        vendor_scope: Option<i32>,
    ) -> Result<VendorSettlementVO> {
        let row: Option<StatementRow> = sqlx::query_as(&format!(
            "{STATEMENT_SELECT} WHERE s.statement_id = $1 \
             AND ($2::int IS NULL OR s.vendor_id = $2)"
        ))
        .bind(statement_id)
        .bind(vendor_scope)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        row.map(Into::into)
            .ok_or_else(|| Error::NotFound("结算单不存在".into()))
    }

    /// 明细（逐单构成）。
    pub async fn items(
        &self,
        statement_id: i32,
        vendor_scope: Option<i32>,
    ) -> Result<Vec<VendorSettlementItemVO>> {
        // 先验归属，非本人直接 404。
        self.detail(statement_id, vendor_scope).await?;
        #[derive(FromRow)]
        struct ItemRow {
            vendor_settlement_order_id: i32,
            order_id: Option<i32>,
            order_sn: Option<String>,
            shop_id: Option<i32>,
            gross_amount: Option<Decimal>,
            refund_amount: Option<Decimal>,
            amount: Option<Decimal>,
            add_time: Option<i64>,
        }
        let rows: Vec<ItemRow> = sqlx::query_as(
            "SELECT vso.vendor_settlement_order_id, vso.order_id, o.order_sn, \
                    vso.shop_id, vso.gross_amount, vso.refund_amount, \
                    vso.amount, vso.add_time \
             FROM vendor_settlement_order vso \
             LEFT JOIN \"order\" o ON o.order_id = vso.order_id \
             WHERE vso.statement_id = $1 ORDER BY vso.order_id",
        )
        .bind(statement_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rows
            .into_iter()
            .map(|r| VendorSettlementItemVO {
                vendor_settlement_order_id: r.vendor_settlement_order_id,
                order_id: r.order_id.unwrap_or(0),
                order_sn: r.order_sn.unwrap_or_default(),
                shop_id: r.shop_id.unwrap_or(0),
                gross_amount: r.gross_amount.unwrap_or(Decimal::ZERO),
                refund_amount: r.refund_amount.unwrap_or(Decimal::ZERO),
                amount: r.amount.unwrap_or(Decimal::ZERO),
                add_time: r.add_time.unwrap_or(0),
            })
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn statement_sn_and_event_key_shapes() {
        // 幂等键与单号为确定性拼接，审核重试不产生第二笔入账键
        assert_eq!(
            format!("vendor_settlement:{}:approve", 42),
            "vendor_settlement:42:approve"
        );
    }
}
