//! 消息队列常数（对齐 Java `RabbitMQConfig`）与**未接线**的队列抽象。
//!
//! v6 优化3 尾巴处置：原 `QueueService` 是内存 mpsc 假 MQ——消费者只打
//! 日志、不分发处理、无重试/死信，且进程从未装配。按「已有 MQ」预期往里
//! 发消息会静默丢失。现明确标注未接线：`publish*` 一律返回错误（显式
//! 失败，绝不假成功），可靠延迟投递改走通用延迟任务落库+补偿扫描
//! （`services::system::delayed_task`，迁移 047）；支付/退款走 outbox。
//! 交换机/路由键常数保留作原版对照。

use serde::Serialize;
use nextrade_core::{Error, Result};

/// 交换机常数定义（对齐 Java `RabbitMQConfig`）
pub mod exchanges {
    /// 普通直连交换机
    pub const DIRECT_EXCHANGE: &str = "direct_exchange";
    /// 延迟交换机（x-delayed-message）
    pub const DELAY_EXCHANGE: &str = "delay_exchange";
    /// 商品 ES 同步失败重试交换机
    pub const PRODUCT_ES_SYNC_FAILED_EXCHANGE: &str = "product.es.sync.failed.exchange";
}

/// 路由键定义（对齐 Java `RabbitMQConfig`）
pub mod routing_keys {
    pub const SEND_SMS_ROUTING_KEY: &str = "send.sms.routing.key";
    pub const ORDER_CANCEL_ROUTING_KEY: &str = "order.cancel.routing.key";
    pub const AUTO_MESSAGE_ROUTING_KEY: &str = "auto.message.routing.key";
    pub const ORDER_CONFIRM_RECEIPT_ROUTING_KEY: &str = "order.confirm.receipt.routing.key";
    pub const AUTO_RETURN_GOODS_QUEUE_ROUTING_KEY: &str = "auto.return.goods.routing.key";
    pub const AFTERSALES_AUTO_RECEIPT_ROUTING_KEY: &str = "aftersales.auto.receipt.routing.key";
    pub const STORE_SETTLEMENT_ROUTING_KEY: &str = "store.settlement.routing.key";
    pub const TRANSLATION_NAME_ROUTING_KEY: &str = "translation.name.routing.key";
    pub const SALESMAN_SETTLEMENT_ROUTING_KEY: &str = "salesman.settlement.routing.key";
    pub const SALESMAN_UPDATE_ROUTING_KEY: &str = "salesman.update.routing.key";
    pub const VIP_UPDATE_ROUTING_KEY: &str = "vip.update.routing.key";
    pub const VENDOR_DISCONTINUE_ROUTING_KEY: &str = "vendor.discontinue.routing.key";
    pub const VENDOR_SETTLEMENT_ROUTING_KEY: &str = "vendor.settlement.routing.key";
    pub const PRINT_ORDER_ROUTING_KEY: &str = "print.order.routing.key";
    pub const GENERATE_STATEMENT_ROUTING_KEY: &str = "generate.statement.routing.key";
    pub const REFUND_SETTLEMENT_ROUTING_KEY: &str = "refund.settlement.routing.key";
    pub const GROUPON_RECORD_ROUTING_KEY: &str = "groupon.record.routing.key";
    pub const ORDER_COMPLETE_SEND_POINT_ROUTING_KEY: &str = "order.complete.send.point.routing.key";
    pub const PICKUP_AUTO_STOCK_ROUTING_KEY: &str = "pickup.auto.stock.routing.key";
    pub const BATCH_SYNC_ROUTING_KEY: &str = "batch.sync.routing.key";
    pub const SINGLE_SYNC_ROUTING_KEY: &str = "single.sync.routing.key";
    pub const PRODUCT_ES_SYNC_FAILED_ROUTING_KEY: &str = "product.es.sync.failed.routing.key";
}

/// 消息包体。
#[derive(Clone, Debug)]
pub struct MqMessage {
    pub exchange: String,
    pub routing_key: String,
    pub payload: Vec<u8>,
    pub delay_millis: Option<u64>,
}

/// 队列服务句柄（**未接线**，见模块头说明）。
#[derive(Clone)]
#[deprecated(
    note = "假 MQ 未接线：可靠延迟投递用 services::system::delayed_task，支付/退款用 outbox"
)]
pub struct QueueService {
    url: String,
}

#[allow(deprecated)]
impl QueueService {
    pub fn new(url: String) -> Self {
        Self { url }
    }

    /// 连接可用性检查：未接线恒失败，避免误以为 MQ 可用。
    pub async fn health_check(&self) -> Result<()> {
        Err(Error::Internal(
            "MQ 未接线：请使用通用延迟任务（delayed_task）或支付 outbox".into(),
        ))
    }

    pub fn url(&self) -> &str {
        &self.url
    }

    /// 发送消息：未接线，显式失败（原内存假 MQ 会静默丢失，现禁止假成功）。
    pub async fn publish<T: Serialize>(
        &self,
        exchange: &str,
        routing_key: &str,
        _data: &T,
        _delay_millis: Option<u64>,
    ) -> Result<()> {
        tracing::warn!(
            "MQ 未接线，拒绝发布: exchange={exchange} routing_key={routing_key}（改走 delayed_task/outbox）"
        );
        Err(Error::Internal(format!(
            "MQ 未接线，消息未投递: {exchange}/{routing_key}（请改走 delayed_task 或 outbox）"
        )))
    }

    /// 便捷方法：发布即时消息（未接线，显式失败）。
    pub async fn publish_direct<T: Serialize>(&self, routing_key: &str, data: &T) -> Result<()> {
        self.publish(exchanges::DIRECT_EXCHANGE, routing_key, data, None)
            .await
    }

    /// 便捷方法：发布延迟消息（未接线，显式失败；延迟任务见 delayed_task）。
    pub async fn publish_delayed<T: Serialize>(
        &self,
        routing_key: &str,
        data: &T,
        delay_millis: u64,
    ) -> Result<()> {
        self.publish(
            exchanges::DELAY_EXCHANGE,
            routing_key,
            data,
            Some(delay_millis),
        )
        .await
    }
}

#[cfg(test)]
#[allow(deprecated)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn unwired_queue_fails_explicitly_instead_of_silent_drop() {
        let qs = QueueService::new("amqp://admin:admin@localhost:5672/".into());
        assert!(qs.health_check().await.is_err());

        #[derive(Serialize)]
        struct OrderCancelNotice {
            order_id: i32,
        }

        let sent = qs
            .publish_delayed(
                routing_keys::ORDER_CANCEL_ROUTING_KEY,
                &OrderCancelNotice { order_id: 1001 },
                50,
            )
            .await;
        assert!(sent.is_err(), "未接线 MQ 必须显式失败，不得假成功静默丢失");
    }
}
