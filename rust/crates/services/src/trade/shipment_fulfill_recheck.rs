//! 发货履约复核（C-LOW-1，原版有·口径适配）。
//!
//! 对应 v6 `ShipmentFulfillRecheckTask`（每 10 分钟）+
//! `OrderShipmentServiceImpl.refreshFulfillState` +
//! `ShipmentQuantityCalculator.fulfilled()`：
//! - 扫描 `order_status=CONFIRMED(1) AND shipping_status=PARTIAL(6)`
//!   且存在已完成退款（`refund_apply.refund_status=2`）的订单，
//!   按 order_id 游标分页 200；
//! - 逐单重算：任一行有已发数量，且每行
//!   `delivery_quantity + waived >= quantity` 即履约完成，其中
//!   waived = 仅退款（aftersale_type=2）已完成（status=6）且最新
//!   退款单 refund_status=2 的未发免发数量；
//! - 完成则置 `shipping_status=SENT(1)`、`order_status=PROCESSING(2)`
//!   （条件更新防并发改单，v6 用 fulfill_version 乐观锁，我方无此列，
//!   以状态条件更新等价收口）。
//!
//! 口径差异（明示）：
//! 1. 我方部分发货走拆单（C14/E5 口径不同），不产生 PARTIAL(6)；
//!    本任务承接存量/导入/未来多包裹（E6）产生的 PARTIAL 单，
//!    无此类单时为空转，不改拆单口径。
//! 2. 我方 `aftersales_item` 无 v6 `unshipped_number` 列，waived
//!    以申请数量 `number` 计并按行封顶 `quantity - delivery_quantity`
//!    （不超免）；已发后仅退款的情形封顶后等价。
//! 3. v6 任务后半段微信发货上报复检（15 天窗口/人工核对）依赖
//!    `order_wechat_shipping_report` 表，我方该表在 R4 staging
//!    未落 main，本线不臆造，待 R4 合并后另行接线（见 REPORT）。
//! 4. v6 Redis 锁+游标；我方单实例 scheduler 内存游标，任务幂等，
//!    重启从头扫不重复改状态（条件更新）。

use std::sync::Arc;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 每轮扫描页大小（v6 PAGE_SIZE=200）。
pub const PAGE_SIZE: i64 = 200;
/// 订单状态：已确认待发货（v6 CONFIRMED）。
pub const ORDER_CONFIRMED: i32 = 1;
/// 订单状态：处理中已发货（v6 PROCESSING）。
pub const ORDER_PROCESSING: i32 = 2;
/// 发货状态：部分发货（v6 PARTIAL）。
pub const SHIPPING_PARTIAL: i32 = 6;
/// 发货状态：已发货（v6 SENT）。
pub const SHIPPING_SENT: i32 = 1;

/// 一行履约量（纯计算输入）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FulfillLine {
    pub quantity: i32,
    pub delivered: i32,
    /// 仅退款已完成免发数量（原始值，计算时按行封顶）。
    pub waived: i32,
}

/// v6 `ShipmentQuantityCalculator.fulfilled()` 等价判定：
/// 任一行已发 >0，且每行 delivered + min(waived, quantity-delivered)
/// >= quantity。空行集不算完成（v6 anyDelivered=false）。
#[must_use]
pub fn is_fulfilled(lines: &[FulfillLine]) -> bool {
    if !lines.iter().any(|l| l.delivered > 0) {
        return false;
    }
    lines.iter().all(|l| {
        let waived = l.waived.clamp(0, (l.quantity - l.delivered).max(0));
        l.delivered + waived >= l.quantity
    })
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

/// 一轮复核结果（供 scheduler 日志/单测断言形态）。
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RecheckOutcome {
    pub scanned: usize,
    pub fulfilled: usize,
    /// 下一轮游标（本页满页时为末单 id，否则 0 回绕）。
    pub next_cursor: i32,
}

/// 发货履约复核服务。
pub struct ShipmentFulfillRecheckService {
    repos: Arc<Repositories>,
}

impl ShipmentFulfillRecheckService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 跑一页复核（v6 recheckPartial）：游标后 200 单逐单刷新，
    /// 单单失败只记 warn 不中断整页（v6 同口径）。
    pub async fn run_page(&self, cursor: i32) -> Result<RecheckOutcome> {
        let order_ids: Vec<i32> = sqlx::query_scalar(
            "SELECT order_id FROM \"order\" \
             WHERE order_status = $1 AND shipping_status = $2 AND order_id > $3 \
               AND EXISTS (SELECT 1 FROM refund_apply r \
                           WHERE r.order_id = \"order\".order_id AND r.refund_status = 2) \
             ORDER BY order_id ASC LIMIT $4",
        )
        .bind(ORDER_CONFIRMED)
        .bind(SHIPPING_PARTIAL)
        .bind(cursor.max(0))
        .bind(PAGE_SIZE)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let mut fulfilled = 0usize;
        for order_id in &order_ids {
            match self.refresh_fulfill_state(*order_id).await {
                Ok(true) => fulfilled += 1,
                Ok(false) => {}
                Err(e) => tracing::warn!("定时复核履约失败，orderId={order_id}: {e}"),
            }
        }
        let next_cursor = if order_ids.len() as i64 >= PAGE_SIZE {
            order_ids.last().copied().unwrap_or(0)
        } else {
            0
        };
        Ok(RecheckOutcome {
            scanned: order_ids.len(),
            fulfilled,
            next_cursor,
        })
    }

    /// 单单刷新（v6 refreshFulfillState）：状态不符或未履约返回
    /// false；履约完成条件更新置已发货返回 true。
    pub async fn refresh_fulfill_state(&self, order_id: i32) -> Result<bool> {
        let lines: Vec<(i32, i32, i32)> = sqlx::query_as(
            "SELECT oi.quantity, COALESCE(oi.delivery_quantity, 0), \
                    COALESCE(SUM(CASE WHEN a.aftersale_type = 2 AND a.status = 6 \
                                       AND r.refund_status = 2 \
                                  THEN ai.number ELSE 0 END), 0)::int \
             FROM order_item oi \
             LEFT JOIN aftersales_item ai ON ai.order_item_id = oi.item_id \
             LEFT JOIN aftersales a ON a.aftersale_id = ai.aftersale_id \
                AND a.order_id = oi.order_id \
                AND a.status IN (1, 2, 4, 5, 6, 21, 22) \
             LEFT JOIN refund_apply r ON r.refund_id = ( \
                    SELECT MAX(latest.refund_id) FROM refund_apply latest \
                    WHERE latest.aftersale_id = a.aftersale_id) \
             WHERE oi.order_id = $1 \
             GROUP BY oi.item_id, oi.quantity, oi.delivery_quantity \
             ORDER BY oi.item_id",
        )
        .bind(order_id)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let lines: Vec<FulfillLine> = lines
            .into_iter()
            .map(|(quantity, delivered, waived)| FulfillLine {
                quantity,
                delivered,
                waived,
            })
            .collect();
        if !is_fulfilled(&lines) {
            return Ok(false);
        }
        let affected = sqlx::query(
            "UPDATE \"order\" SET shipping_status = $1, order_status = $2 \
             WHERE order_id = $3 AND order_status = $4 AND shipping_status = $5",
        )
        .bind(SHIPPING_SENT)
        .bind(ORDER_PROCESSING)
        .bind(order_id)
        .bind(ORDER_CONFIRMED)
        .bind(SHIPPING_PARTIAL)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?
        .rows_affected();
        Ok(affected > 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(quantity: i32, delivered: i32, waived: i32) -> FulfillLine {
        FulfillLine {
            quantity,
            delivered,
            waived,
        }
    }

    #[test]
    fn fulfilled_requires_any_delivered_and_all_lines_covered() {
        assert!(!is_fulfilled(&[]));
        assert!(!is_fulfilled(&[line(2, 0, 2)])); // 全免发未发货不算
        assert!(is_fulfilled(&[line(2, 2, 0), line(1, 0, 1)]));
        assert!(!is_fulfilled(&[line(2, 1, 0)]));
        assert!(is_fulfilled(&[line(3, 1, 2)]));
    }

    #[test]
    fn waived_is_capped_per_line() {
        // waived 超量不溢出到其它行
        assert!(!is_fulfilled(&[line(1, 1, 99), line(2, 0, 0)]));
        assert!(is_fulfilled(&[line(2, 1, 99)]));
    }
}
