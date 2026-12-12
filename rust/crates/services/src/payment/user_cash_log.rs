//! 用户现金日志服务（payment::user_cash_log，C-LOW-3 / C20）。
//!
//! 独立现金流水面：记录线下现金收款的实收/找零并供平台查询对账。
//! 与 `user_balance_log` 分工：余额日志记余额账户增减（资金归属），
//! 现金日志只记柜台现金实收/找零（现金对账），不驱动余额。
//!
//! 写入点：POS 现金充值（pos::cashier，照 v6 校验
//! cash = 充值额 + 找零）、POS 订单现金支付、管理端补录
//! （平台专属，校验净收额与单据应收一致）。
//! 一单一 行：event_key=`user_cash_log:{order_type}:{order_id}`
//! 非空唯一（063），重复记录走 upsert 刷新（v6 先删后插等价），
//! 不产生双行对账噪音。

use std::sync::Arc;

use rust_decimal::Decimal;
use sqlx::FromRow;

use nextrade_core::models::payment::user_cash_log::{
    cash_order_type_text, validate_cash, UserCashLogListQuery, UserCashLogRecordDTO,
    UserCashLogVO, CASH_ORDER_TYPE_ORDER, CASH_ORDER_TYPE_RECHARGE,
};
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

fn db_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

pub struct UserCashLogService {
    repos: Arc<Repositories>,
}

impl UserCashLogService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    /// 记录一笔现金流水（upsert 一单一 行）。
    /// `net_amount` 为单据应收额，校验实收−找零=应收（v6 口径）。
    pub async fn record(
        &self,
        order_id: i32,
        order_type: i32,
        user_id: i32,
        cash_amount: Decimal,
        cash_change_amount: Decimal,
        net_amount: Decimal,
    ) -> Result<()> {
        if order_id <= 0 {
            return Err(Error::Validation("缺少单据".into()));
        }
        if !matches!(
            order_type,
            CASH_ORDER_TYPE_RECHARGE | CASH_ORDER_TYPE_ORDER
        ) {
            return Err(Error::Validation("现金日志单据类型不正确".into()));
        }
        validate_cash(cash_amount, cash_change_amount, net_amount)
            .map_err(Error::Validation)?;
        let now = nextrade_common::utils::now_seconds();
        sqlx::query(
            "INSERT INTO user_cash_log \
             (order_id, order_type, cash_amount, cash_change_amount, \
              user_id, add_time, event_key) \
             VALUES ($1, $2, $3, $4, $5, $6, $7) \
             ON CONFLICT (event_key) WHERE event_key IS NOT NULL AND event_key <> '' \
             DO UPDATE SET cash_amount = EXCLUDED.cash_amount, \
                           cash_change_amount = EXCLUDED.cash_change_amount, \
                           user_id = EXCLUDED.user_id, \
                           add_time = EXCLUDED.add_time",
        )
        .bind(order_id)
        .bind(order_type)
        .bind(cash_amount.round_dp(2))
        .bind(cash_change_amount.round_dp(2))
        .bind(user_id)
        .bind(now)
        .bind(format!("user_cash_log:{order_type}:{order_id}"))
        .execute(self.pool())
        .await
        .map_err(db_err)?;
        Ok(())
    }

    /// 管理端补录：按单据现查应收额与会员后记录，防手工填错净额。
    pub async fn record_by_dto(&self, dto: &UserCashLogRecordDTO) -> Result<()> {
        let order_id = dto
            .order_id
            .filter(|id| *id > 0)
            .ok_or_else(|| Error::Validation("缺少单据".into()))?;
        let order_type = dto
            .order_type
            .ok_or_else(|| Error::Validation("缺少单据类型".into()))?;
        let cash = dto
            .cash_amount
            .ok_or_else(|| Error::Validation("请填写实收现金".into()))?;
        let change = dto.cash_change_amount.unwrap_or(Decimal::ZERO);
        let (user_id, net) = match order_type {
            CASH_ORDER_TYPE_RECHARGE => {
                let row: Option<(i32, Decimal)> = sqlx::query_as(
                    "SELECT user_id, amount FROM user_recharge_order WHERE order_id = $1",
                )
                .bind(order_id)
                .fetch_optional(self.pool())
                .await
                .map_err(db_err)?;
                row.ok_or_else(|| Error::NotFound("充值订单不存在".into()))?
            }
            CASH_ORDER_TYPE_ORDER => {
                // 订单现金应收 = 现金净额列（cash_amount−cash_change_amount）
                // 已落单时以其为准；未落单（POS 桩支付）以订单应付总额为准。
                let row: Option<(i32, Decimal, Decimal, Decimal)> = sqlx::query_as(
                    "SELECT user_id, total_amount, cash_amount, cash_change_amount \
                     FROM \"order\" WHERE order_id = $1 AND is_del = 0",
                )
                .bind(order_id)
                .fetch_optional(self.pool())
                .await
                .map_err(db_err)?;
                let (user_id, total, oc, och) =
                    row.ok_or_else(|| Error::NotFound("订单不存在".into()))?;
                let net = if oc > Decimal::ZERO { oc - och } else { total };
                (user_id, net)
            }
            _ => return Err(Error::Validation("现金日志单据类型不正确".into())),
        };
        self.record(order_id, order_type, user_id, cash, change, net)
            .await
    }

    /// 平台查询：类型/会员/关键词（单号/用户名）/时间区间。
    /// 存量行 user_id/add_time 为空时 join 单据回填。
    pub async fn list(
        &self,
        q: &UserCashLogListQuery,
    ) -> Result<PageResult<UserCashLogVO>> {
        let (page, size) = q.page_params();
        let keyword = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
        #[derive(FromRow)]
        struct Row {
            cash_log_id: i32,
            order_id: i32,
            order_type: i32,
            order_sn: Option<String>,
            user_id: Option<i32>,
            username: Option<String>,
            cash_amount: Decimal,
            cash_change_amount: Decimal,
            add_time: Option<i64>,
        }
        const FROM_WHERE: &str = "FROM user_cash_log cl \
            LEFT JOIN user_recharge_order ro \
                   ON cl.order_type = 1 AND ro.order_id = cl.order_id \
            LEFT JOIN \"order\" o \
                   ON cl.order_type = 2 AND o.order_id = cl.order_id \
            LEFT JOIN \"user\" u \
                   ON u.user_id = COALESCE(NULLIF(cl.user_id,0), ro.user_id, o.user_id) \
            WHERE ($1::int IS NULL OR cl.order_type = $1) \
              AND ($2::int IS NULL OR COALESCE(NULLIF(cl.user_id,0), ro.user_id, o.user_id) = $2) \
              AND ($3::bigint IS NULL OR COALESCE(NULLIF(cl.add_time,0), ro.add_time, o.add_time) >= $3) \
              AND ($4::bigint IS NULL OR COALESCE(NULLIF(cl.add_time,0), ro.add_time, o.add_time) < $4) \
              AND (COALESCE(o.order_sn,'') ILIKE $5 \
                   OR COALESCE(u.username,'') ILIKE $5 \
                   OR CAST(cl.order_id AS TEXT) ILIKE $5)";
        let (total,): (i64,) = sqlx::query_as(&format!("SELECT COUNT(*) {FROM_WHERE}"))
            .bind(q.order_type)
            .bind(q.user_id.filter(|id| *id > 0))
            .bind(q.start_time)
            .bind(q.end_time)
            .bind(&keyword)
            .fetch_one(self.pool())
            .await
            .map_err(db_err)?;
        let rows: Vec<Row> = sqlx::query_as(&format!(
            "SELECT cl.cash_log_id, cl.order_id, cl.order_type, o.order_sn, \
                    COALESCE(NULLIF(cl.user_id,0), ro.user_id, o.user_id) AS user_id, \
                    u.username, cl.cash_amount, cl.cash_change_amount, \
                    COALESCE(NULLIF(cl.add_time,0), ro.add_time, o.add_time) AS add_time \
             {FROM_WHERE} ORDER BY cl.cash_log_id DESC LIMIT $6 OFFSET $7"
        ))
        .bind(q.order_type)
        .bind(q.user_id.filter(|id| *id > 0))
        .bind(q.start_time)
        .bind(q.end_time)
        .bind(&keyword)
        .bind(size)
        .bind((page - 1) * size)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let list = rows
            .into_iter()
            .map(|r| UserCashLogVO {
                cash_log_id: r.cash_log_id,
                order_id: r.order_id,
                order_type_text: cash_order_type_text(r.order_type).to_string(),
                order_type: r.order_type,
                order_sn: r.order_sn.unwrap_or_default(),
                user_id: r.user_id.unwrap_or(0),
                username: r.username.unwrap_or_default(),
                net_amount: (r.cash_amount - r.cash_change_amount).round_dp(2),
                cash_amount: r.cash_amount,
                cash_change_amount: r.cash_change_amount,
                add_time: r.add_time.unwrap_or(0),
            })
            .collect();
        Ok(PageResult::new(
            u64::try_from(total).unwrap_or(0),
            list,
            &PageQuery {
                page: u64::try_from(page).unwrap_or(1),
                page_size: u64::try_from(size).unwrap_or(15),
            },
        ))
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn event_key_one_row_per_document() {
        assert_eq!(format!("user_cash_log:{}:{}", 1, 9), "user_cash_log:1:9");
        assert_ne!(
            format!("user_cash_log:{}:{}", 1, 9),
            format!("user_cash_log:{}:{}", 2, 9)
        );
    }
}
