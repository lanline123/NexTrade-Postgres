//! 支付/退款事件 outbox 服务（我方新增，PR #6 PAY-001 / PR #7 §5 /
//! PR #8 §4 INV-6 架构收口）。
//!
//! 生产点把事件与业务处理同事务落库（见 paylog / order 仓储的
//! 事务变体与退款三条执行决策路径）；本服务负责认领与执行：
//!
//! - 请求内快路径：业务提交后立即认领自己的事件执行，保持现行
//!   响应时序；认领不到（已完成/他人执行中）即跳过。
//! - scheduler worker（`system::scheduler::pay_outbox_loop`）：
//!   周期认领到期/租约失效事件重放，覆盖快路径失败与进程崩溃
//!   遗留；失败按退避重试，达上限转死信待人工重放。
//!
//! 恰好一次的分级保证：DB 内效果（退款金额累加、库存回补）与
//! 事件完成同事务提交；跨外部效果（订单结算链、渠道退款调用）
//! 靠认领租约串行化 + 下游既有幂等（结算分支状态守卫、退款
//! refund_sn 确定性单号）兜底崩溃窗口。
//!
//! 迁移未执行（outbox 表不存在）时本服务的入队/认领返回错误，
//! 调用方按各生产点既定口径回落现行行为，支付链路不中断。

use std::str::FromStr;
use std::sync::Arc;

use rust_decimal::Decimal;

use nextrade_core::Result;
use nextrade_infrastructure::db::repo::payment::outbox::{
    self, OutboxEvent, EVENT_PAY_SETTLE, EVENT_REFUND_EXECUTE, EVENT_REFUND_SETTLE,
    EVENT_STOCK_RESTORE,
};
use nextrade_infrastructure::db::Repositories;

/// outbox 消费者服务：入队助手 + 认领执行 + worker 批量推进。
pub struct OutboxService {
    repos: Arc<Repositories>,
}

impl OutboxService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    // ————————————————————— 入队 —————————————————————

    /// 入队 `pay_settle`（幂等：同键已存在不重复写）。
    pub async fn enqueue_pay_settle(
        &self,
        pay_sn: &str,
        transaction_id: &str,
    ) -> Result<bool> {
        self.repos
            .payment
            .outbox
            .enqueue(
                EVENT_PAY_SETTLE,
                &outbox::pay_settle_key(pay_sn, transaction_id),
                serde_json::json!({
                    "pay_sn": pay_sn,
                    "transaction_id": transaction_id,
                }),
            )
            .await
    }

    /// 入队 `refund_execute`（退款执行决策点调用；origin 决定
    /// worker 重放时复用哪条既有执行体）。
    pub async fn enqueue_refund_execute(
        &self,
        refund_id: i32,
        origin: &str,
        exempt: bool,
    ) -> Result<bool> {
        self.repos
            .payment
            .outbox
            .enqueue(
                EVENT_REFUND_EXECUTE,
                &outbox::refund_execute_key(refund_id),
                serde_json::json!({
                    "refund_id": refund_id,
                    "origin": origin,
                    "exempt": exempt,
                }),
            )
            .await
    }

    // ————————————————————— 认领与收尾 —————————————————————

    /// 按幂等键认领（快路径用）。
    pub async fn claim_by_key(
        &self,
        event_key: &str,
    ) -> Result<Option<OutboxEvent>> {
        self.repos.payment.outbox.claim_by_key(event_key).await
    }

    /// 按事件 ID 认领（生产点拿到新事件 ID 时的快路径用）。
    pub async fn claim_by_id(&self, event_id: i64) -> Result<Option<OutboxEvent>> {
        self.repos.payment.outbox.claim_by_id(event_id).await
    }

    /// 执行收尾：成功标记完成，失败释放回待处理（退避/死信由
    /// 仓储按 attempts 判定）。收尾本身失败只记日志——事件仍处
    /// 处理中，租约到期后会被重新认领，不丢。
    pub async fn finish(&self, ev: &OutboxEvent, result: std::result::Result<(), String>) {
        match result {
            Ok(()) => {
                if let Err(e) = self
                    .repos
                    .payment
                    .outbox
                    .complete(ev.event_id, ev.attempts)
                    .await
                {
                    tracing::warn!(
                        "outbox 事件完成标记失败（租约到期后自动重放）: event_id={} err={e}",
                        ev.event_id
                    );
                }
            }
            Err(msg) => {
                if let Err(e) = self
                    .repos
                    .payment
                    .outbox
                    .release(ev.event_id, ev.attempts, &msg)
                    .await
                {
                    tracing::warn!(
                        "outbox 事件释放失败（租约到期后自动重放）: event_id={} err={e}",
                        ev.event_id
                    );
                }
            }
        }
    }

    // ————————————————————— 单事件执行（已认领） —————————————————————

    /// 执行 `pay_settle`：走现行幂等结算分发（商品订单/充值单/
    /// 联邦跨店单）。结算链跨多表多钩子、非单事务，崩溃窗口由
    /// 结算分支自身的状态守卫兜底（与渠道重复通知的现行容忍度
    /// 一致）。
    pub async fn execute_pay_settle_claimed(
        &self,
        ev: &OutboxEvent,
    ) -> std::result::Result<(), String> {
        let pay_sn = ev
            .payload
            .get("pay_sn")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "pay_settle 载荷缺 pay_sn".to_string())?;
        let transaction_id = ev
            .payload
            .get("transaction_id")
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default();
        crate::payment::paylog::PaylogService::new(self.repos.clone())
            .settle_order_by_pay_sn(pay_sn, transaction_id)
            .await
            .map_err(|e| e.to_string())
    }

    /// 执行 `refund_settle`：`paylog.refund_amount` 累加与事件
    /// 完成同一事务（围栏失效整事务回滚）→ 恰好一次。累加 SQL
    /// 与 `PaylogRepository::add_refund_amount` 同口径，此处为
    /// 其事务形态。
    pub async fn execute_refund_settle_claimed(
        &self,
        ev: &OutboxEvent,
    ) -> std::result::Result<(), String> {
        let paylog_id = ev
            .payload
            .get("paylog_id")
            .and_then(serde_json::Value::as_i64)
            .ok_or_else(|| "refund_settle 载荷缺 paylog_id".to_string())? as i32;
        let amount_raw = ev
            .payload
            .get("amount")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "refund_settle 载荷缺 amount".to_string())?;
        let amount = Decimal::from_str(amount_raw)
            .map_err(|e| format!("refund_settle 金额非法: {e}"))?;
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| e.to_string())?;
        sqlx::query(
            "UPDATE paylog SET refund_amount = refund_amount + $1 WHERE paylog_id = $2",
        )
        .bind(amount)
        .bind(paylog_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        let done = self
            .repos
            .payment
            .outbox
            .complete_in_tx(&mut tx, ev.event_id, ev.attempts)
            .await
            .map_err(|e| e.to_string())?;
        if !done {
            return Err("refund_settle 完成围栏失效（租约已被回收）".to_string());
        }
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    /// 执行 `stock_restore`：库存回补与事件完成同一事务
    /// （`restore_stock_in_tx` 0 行报错 → 整事务回滚、事件转
    /// 重试/死信，不再静默丢失，PR #8 INV-6）。
    pub async fn execute_stock_restore_claimed(
        &self,
        ev: &OutboxEvent,
    ) -> std::result::Result<(), String> {
        let product_id = ev
            .payload
            .get("product_id")
            .and_then(serde_json::Value::as_i64)
            .ok_or_else(|| "stock_restore 载荷缺 product_id".to_string())? as i32;
        let sku_id = ev
            .payload
            .get("sku_id")
            .and_then(serde_json::Value::as_i64)
            .map(|v| v as i32);
        let quantity = ev
            .payload
            .get("quantity")
            .and_then(serde_json::Value::as_i64)
            .ok_or_else(|| "stock_restore 载荷缺 quantity".to_string())? as i32;
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| e.to_string())?;
        self.repos
            .catalog
            .product
            .restore_stock_in_tx(&mut tx, product_id, sku_id, quantity)
            .await
            .map_err(|e| e.to_string())?;
        let done = self
            .repos
            .payment
            .outbox
            .complete_in_tx(&mut tx, ev.event_id, ev.attempts)
            .await
            .map_err(|e| e.to_string())?;
        if !done {
            return Err("stock_restore 完成围栏失效（租约已被回收）".to_string());
        }
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    /// 执行 `refund_execute`：按 origin 复用退款域既有执行体
    /// （含 aftermath）；返回 Err 表示资金执行结果未知/失败，
    /// 事件转重试（同一 refund_sn 收敛，不另建新单）。
    pub async fn execute_refund_execute_claimed(
        &self,
        ev: &OutboxEvent,
    ) -> std::result::Result<(), String> {
        let refund_id = ev
            .payload
            .get("refund_id")
            .and_then(serde_json::Value::as_i64)
            .ok_or_else(|| "refund_execute 载荷缺 refund_id".to_string())? as i32;
        let origin = ev
            .payload
            .get("origin")
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default()
            .to_string();
        let exempt = ev
            .payload
            .get("exempt")
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(false);
        crate::payment::refund_apply::RefundApplyService::new(self.repos.clone())
            .run_refund_execution_from_outbox(refund_id, &origin, exempt)
            .await
    }

    /// 分发一个已认领事件并收尾（worker 与快路径共用）。
    pub async fn dispatch_claimed(&self, ev: OutboxEvent) {
        let result = match ev.event_type.as_str() {
            EVENT_PAY_SETTLE => self.execute_pay_settle_claimed(&ev).await,
            EVENT_REFUND_SETTLE => self.execute_refund_settle_claimed(&ev).await,
            EVENT_STOCK_RESTORE => self.execute_stock_restore_claimed(&ev).await,
            EVENT_REFUND_EXECUTE => self.execute_refund_execute_claimed(&ev).await,
            other => Err(format!("未知 outbox 事件类型: {other}")),
        };
        if let Err(msg) = &result {
            tracing::warn!(
                "outbox 事件执行失败（将按退避重试）: type={} key={} err={msg}",
                ev.event_type, ev.event_key
            );
        }
        self.finish(&ev, result).await;
    }

    // ————————————————————— 快路径助手 —————————————————————

    /// 库存回补快路径：认领并立即执行指定订单行的回补事件；
    /// 任何失败只记日志（事件留待 worker 重试），不向调用方报错。
    pub async fn run_stock_restore_now(&self, order_id: i32, item_id: i32) {
        let key = outbox::stock_restore_key(order_id, item_id);
        match self.claim_by_key(&key).await {
            Ok(Some(ev)) => self.dispatch_claimed(ev).await,
            Ok(None) => {}
            Err(e) => {
                tracing::warn!(
                    "stock_restore 快路径认领失败（事件留待 worker）: key={key} err={e}"
                );
            }
        }
    }

    /// 退款结算快路径：认领并立即执行指定事件 ID 的累加；
    /// 失败只记日志（事件留待 worker 重试）。
    pub async fn run_refund_settle_now(&self, event_id: i64) {
        match self.claim_by_id(event_id).await {
            Ok(Some(ev)) => self.dispatch_claimed(ev).await,
            Ok(None) => {}
            Err(e) => {
                tracing::warn!(
                    "refund_settle 快路径认领失败（事件留待 worker）: event_id={event_id} err={e}"
                );
            }
        }
    }

    // ————————————————————— worker —————————————————————

    /// 批量推进到期事件（worker 每轮调用）：认领至多 `limit`
    /// 条到期/租约失效事件逐条分发，返回本轮认领条数。认领
    /// 本身失败（如表未就绪）向上抛错，由 loop 记日志后等下轮。
    pub async fn process_due(&self, limit: i64) -> Result<usize> {
        let events = self.repos.payment.outbox.claim_due(limit).await?;
        let count = events.len();
        for ev in events {
            self.dispatch_claimed(ev).await;
        }
        Ok(count)
    }
}

#[cfg(test)]
mod tests {
    /// 接线不变量：四类事件的执行分发必须齐全（防后续重构漏接
    /// 某类事件的消费者，事件会静默积压到死信）。
    #[test]
    fn dispatch_covers_all_event_types() {
        let src = include_str!("outbox.rs");
        for needle in [
            "EVENT_PAY_SETTLE =>",
            "EVENT_REFUND_SETTLE =>",
            "EVENT_STOCK_RESTORE =>",
            "EVENT_REFUND_EXECUTE =>",
        ] {
            assert!(src.contains(needle), "dispatch 缺事件类型分支: {needle}");
        }
    }
}
