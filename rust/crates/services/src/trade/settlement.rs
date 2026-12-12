//! 订单完成 / 退款结算级联（trade::settlement）。
//!
//! 对应原 Java：
//! - `OrderServiceImpl#confirmReceipt` 中的结算段（`autoSettlement` /
//!   分销佣金出账 / `storeSettlement` / 平台消息副本 / 分销员升级消息）
//! - `RabbitMqConsumer` 的 `storeSettlementMessage`（店铺结算）、
//!   `salesmanSettlementMessage` + `OrderServiceImpl#settlement`（分销结算）、
//!   `salesmanUpdateMessage`（分销员等级升级）、`refundSettlementMessage`（退款结算）
//!
//! ## 架构差异（Rust 无 MQ）
//!
//! Java 靠 RabbitMQ 延迟队列逐条触发；Rust 侧在订单完成（确认收货 / 自动收货 /
//! 门店核销）后**同步执行**级联。幂等性等价保证：
//! - 店铺结算：`UPDATE order SET is_settlement=1 WHERE is_settlement=0` 原子抢占；
//! - 分销结算：`UPDATE salesman_order SET status=1 WHERE status=0` 条件更新；
//! - 重复调用不会重复入账（与 Java MQ 重投的防护一致）。
//!
//! 已声明的口径差异（`uncertain_points`）：
//! 1. Java `autoSettlement` 的 `dateType=0`（延时结算）用 5 分钟延迟队列
//!    （源码注释「临时测试」，原始为 15 天）；Rust 立即结算。
//! 2. `hasInProgressFullOrderAftersales`（整单售后进行中跳过自动收货）以
//!    「存在审核处理中售后」近似（自动收货扫描处的防护，见 scheduler）。

use std::collections::HashMap;
use std::sync::Arc;

use rust_decimal::{Decimal, RoundingStrategy};
use serde_json::Value;
use nextrade_common::utils;
use nextrade_core::entities::order::Order;
use nextrade_core::models::payment::statement::statement_type;
use nextrade_core::Result;
use nextrade_infrastructure::db::Repositories;

fn now_i32() -> i32 {
    nextrade_core::time::now_seconds_i32()
}

/// 售后状态（Java `AftersalesStatusEnum`）：1 审核处理中 / 6 已完成。
const AFTERSALES_IN_REVIEW: i32 = 1;
const AFTERSALES_COMPLETE: i32 = 6;
/// 分销记录状态：0 待结算 / 1 已结算 / 2 已失效（Java `SalesmanOrderStatusEnum.INVALID`）。
const SALESMAN_ORDER_INVALID: i32 = 2;
/// 分销配置 code（Java `SalesmanConfigTypeEnum`）。
const CFG_SALESMAN_SETTLEMENT: &str = "salesmanSettlement";
const CFG_SALESMAN_CONFIG: &str = "salesmanConfig";
/// 分账配置 code（Java `SettingsEnum`）。
const CFG_PROFIT_SHARING_ENABLED: &str = "profitSharingEnabled";
const CFG_SPLIT_PAYMENT_METHOD: &str = "splitPaymentMethod";
/// 分销员升级防死循环上限（Java 同款）。
const SALESMAN_MAX_UPGRADES: usize = 20;

/// 代客跨店分成记录行（`proxy_order_ext`，我方新增）。
#[derive(Debug, Clone, sqlx::FromRow)]
struct ProxyOrderExt {
    proxy_shop_id: i32,
    fulfill_shop_id: i32,
    platform_rate: Decimal,
    proxy_rate: Decimal,
    #[allow(dead_code)]
    fulfill_rate: Decimal,
    proxy_amount: Option<Decimal>,
    fulfill_amount: Option<Decimal>,
    split_status: i32,
}

/// 结算级联服务。
pub struct SettlementService {
    repos: Arc<Repositories>,
}

impl SettlementService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    /// 订单完成结算级联总入口（确认收货 / 自动收货 / 核销完成后调用）。
    ///
    /// 各步骤尽力而为：单步失败记 `warn` 不阻断订单完成主流程
    /// （幂等条件更新保证补跑 / 重放不会重复入账）。
    pub async fn on_order_completed(&self, order: &Order) {
        if let Err(e) = self.salesman_auto_settlement(order.order_id).await {
            tracing::warn!("结算级联：分销自动结算失败 order={} err={e}", order.order_id);
        }
        if let Err(e) = self.save_commission_output(order).await {
            tracing::warn!("结算级联：分销佣金出账失败 order={} err={e}", order.order_id);
        }
        if let Err(e) = self.store_settlement(order.order_id).await {
            tracing::warn!("结算级联：店铺结算失败 order={} err={e}", order.order_id);
        }
        if let Err(e) = self.notify_platform_copy(order).await {
            tracing::warn!("结算级联：平台消息副本失败 order={} err={e}", order.order_id);
        }
        if let Err(e) = self.salesman_upgrade_fanout(order).await {
            tracing::warn!("结算级联：分销员升级失败 order={} err={e}", order.order_id);
        }
    }

    /// 订单完成后的统一收尾（前台 / 管理端两条 `confirmReceipt` 路径、
    /// 自动收货与门店核销共用）：
    /// 积分（节点 3）→ 会员成长值 → 次卡主单推进 → 出账单置已结算 → 结算级联。
    ///
    /// 已声明的口径差异：成长值直接取订单总额整数部分
    /// （Java `getRankGrowth` 走 `grow_config` 配置规则，见 `uncertain_points`）。
    pub async fn after_order_completed(&self, order: &Order) {
        // 1. 积分赠送（已完成节点 Node 3）
        let order_service = crate::trade::order::OrderService::from_repos(self.repos.clone());
        let _ = order_service.order_success_point(order, 3).await;

        // 2. 会员成长值累加 + 升级日志
        // 大额订单成长值超 i32 时钳制并告警【原版有·v6修复移植 C4】；
        // 旧实现经 f64 中转 `as i32` 虽饱和但丢精度且无留痕。
        let (growth, growth_clamped) =
            nextrade_core::models::member::user_points_log::clamp_points_to_i32(
                order.total_amount.trunc(),
            );
        if growth_clamped {
            tracing::warn!(
                "订单成长值超 i32 上限已钳制: order_id={}, user_id={}, total_amount={}, clamped_growth={}",
                order.order_id,
                order.user_id,
                order.total_amount,
                growth
            );
        }
        if growth > 0 {
            let log = nextrade_core::entities::RankGrowthLog {
                id: 0,
                user_id: order.user_id,
                r#type: 1, // 完成下单
                growth_points: growth,
                change_type: 1, // 增加
                create_time: Some(now_i32()),
            };
            let _ = self
                .repos
                .member
                .user_center
                .insert_rank_growth_log(&log)
                .await;
            let _ = sqlx::query(
                "UPDATE \"user\" SET \"growth_points\" = \"growth_points\" + $1 WHERE \"user_id\" = $2",
            )
            .bind(growth)
            .bind(order.user_id)
            .execute(self.pool())
            .await;
        }

        // 3. 次卡子单完成时推进次卡主订单
        if let Some(parent_id) = order.parent_order_id.filter(|p| *p > 0) {
            let _ = sqlx::query(
                "UPDATE \"order\" SET \"order_status\" = 5, \"received_time\" = $1 \
                 WHERE \"order_id\" = $2 AND \"is_card_order\" = 1",
            )
            .bind(now_i32())
            .bind(parent_id)
            .execute(self.pool())
            .await;
        }

        // 4. 出账单结算状态更新（real_settlement = 1）
        let _ = self
            .repos
            .payment
            .statement
            .complete_statement_output_by_order(order.order_id, now_i32())
            .await;

        // 5. 结算级联（分销 / 佣金出账 / 店铺资金 / 平台消息 / 分销员升级）
        self.on_order_completed(order).await;
    }

    // ————————————————— 分销结算 —————————————————

    /// Java `OrderServiceImpl#autoSettlement`：按 `salesmanSettlement` 配置自动结算。
    ///
    /// `settlementType=1`（自动）时结算；`dateType` 的延时分支见模块头差异 1。
    async fn salesman_auto_settlement(&self, order_id: i32) -> Result<()> {
        let Some(data) = self.salesman_config_data(CFG_SALESMAN_SETTLEMENT).await? else {
            return Ok(());
        };
        let settlement_type = data.get("settlementType").and_then(Value::as_i64);
        if settlement_type == Some(1) {
            self.salesman_settlement(order_id, 1).await?;
        }
        // settlementType=2（人工结算）：保持待结算，由后台 manualSettle 处理
        Ok(())
    }

    /// Java `OrderServiceImpl#settlement(orderId, settlementType)`。
    pub async fn salesman_settlement(&self, order_id: i32, settlement_type: i32) -> Result<()> {
        let rows: Vec<(i32, Option<i32>, Option<Decimal>, Option<Decimal>)> = sqlx::query_as(
            "SELECT salesman_order_id, salesman_id, amount, order_amount \
             FROM salesman_order WHERE order_id = $1",
        )
        .bind(order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        // 佣金发放限制判定的订单店铺兜底上下文（方案 §4.2）。
        let order_shop_id: Option<i32> =
            sqlx::query_scalar("SELECT shop_id FROM \"order\" WHERE order_id = $1")
                .bind(order_id)
                .fetch_optional(self.pool())
                .await
                .map_err(db_err)?;
        let now = now_i32();
        for (sid, salesman_id, amount, order_amount) in rows {
            let Some(salesman_id) = salesman_id else { continue };
            // 客户黑名单（佣金发放限制，方案 §4.5 定死）：以收佣人 user_id
            // 判定，命中 → 整条跳过：**不置已结算**（status 保持 0 待结算）、
            // 不入账、不累计推广金额、不触发升级；移除限制后下一次结算
            // 触发即可补发，不丢钱、不重复发。跳过必须留痕：warn 日志带
            // salesman_order_id / 收佣人 / 命中条目 id（本文件结算级联的
            // 既有惯例即 tracing::warn），客服可凭此反查解释。
            let payee: Option<(Option<i32>, Option<i32>)> = sqlx::query_as(
                "SELECT user_id, shop_id FROM salesman WHERE salesman_id = $1",
            )
            .bind(salesman_id)
            .fetch_optional(self.pool())
            .await
            .map_err(db_err)?;
            if let Some((Some(payee_user_id), payee_shop_id)) = payee {
                let blacklist = crate::member::user_blacklist::UserBlacklistService::new(
                    self.repos.clone(),
                );
                match blacklist
                    .find_commission_restriction(payee_user_id, payee_shop_id, order_shop_id)
                    .await
                {
                    Ok(Some(hit)) => {
                        tracing::warn!(
                            "结算级联：佣金发放受限，跳过入账且保持待结算 salesman_order={sid} salesman={salesman_id} user={payee_user_id} blacklist={}",
                            hit.blacklist_id
                        );
                        continue;
                    }
                    Ok(None) => {}
                    Err(e) => {
                        tracing::warn!(
                            "结算级联：佣金发放限制校验失败，按未受限继续 salesman_order={sid} err={e}"
                        );
                    }
                }
            }
            // 已结算（!=0）跳过；条件更新保证并发 / 重放安全
            let claimed = sqlx::query(
                "UPDATE salesman_order SET status = 1, settlement_time = $1 \
                 WHERE salesman_order_id = $2 AND status = 0",
            )
            .bind(now)
            .bind(sid)
            .execute(self.pool())
            .await
            .map_err(db_err)?
            .rows_affected()
                > 0;
            if !claimed {
                continue;
            }
            // 累计推广金额
            let _ = sqlx::query(
                "UPDATE salesman SET sale_amount = COALESCE(sale_amount, 0) + $1 \
                 WHERE salesman_id = $2",
            )
            .bind(order_amount.unwrap_or(Decimal::ZERO))
            .bind(salesman_id)
            .execute(self.pool())
            .await;
            if settlement_type == 1 {
                if let Err(e) =
                    self.inc_commission_balance(salesman_id, order_id, amount.unwrap_or(Decimal::ZERO))
                        .await
                {
                    tracing::warn!("结算级联：佣金入账失败 salesman={salesman_id} err={e}");
                }
            }
            if let Err(e) = self.salesman_update(salesman_id).await {
                tracing::warn!("结算级联：分销员升级失败 salesman={salesman_id} err={e}");
            }
        }
        Ok(())
    }

    /// Java `UserBalanceServiceImpl#incCommissionBalance`：佣金账户入账 + 流水
    /// （`user_balance_log.wallet_type=1`，与余额钱包隔离，可单独提现）。
    async fn inc_commission_balance(
        &self,
        salesman_id: i32,
        order_id: i32,
        amount: Decimal,
    ) -> Result<()> {
        let user_id: Option<i32> = sqlx::query_scalar(
            "SELECT user_id FROM salesman WHERE salesman_id = $1",
        )
        .bind(salesman_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let Some(user_id) = user_id.filter(|v| *v > 0) else {
            return Ok(());
        };
        if amount <= Decimal::ZERO {
            return Ok(());
        }
        let order_sn: String = sqlx::query_scalar("SELECT order_sn FROM \"order\" WHERE order_id = $1")
            .bind(order_id)
            .fetch_optional(self.pool())
            .await
            .map_err(db_err)?
            .unwrap_or_default();
        let desc = format!("订单{order_sn}结算佣金");

        let before: Option<Decimal> = sqlx::query_scalar(
            "SELECT commission_balance FROM \"user\" WHERE user_id = $1",
        )
        .bind(user_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let Some(before) = before else { return Ok(()) };
        let frozen: Decimal = sqlx::query_scalar(
            "SELECT frozen_commission_balance FROM \"user\" WHERE user_id = $1",
        )
        .bind(user_id)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        let after = before + amount;

        // DB2：流水先行认领——同订单同分销员佣金重放时冲突跳过入账。
        let event_key = nextrade_core::models::payment::funds_event::funds_event_key(
            "settlement",
            &format!("order{order_id}salesman{salesman_id}"),
            "commission",
        );
        let claimed = sqlx::query(
            "INSERT INTO user_balance_log \
             (user_id, before_balance, balance, after_balance, frozen_balance, \
              before_frozen_balance, after_frozen_balance, change_time, change_desc, \
              change_type, wallet_type, new_balance, new_frozen_balance, event_key) \
             VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8, 1, 1, $9, $10, $11) \
             ON CONFLICT (event_key) WHERE event_key IS NOT NULL AND event_key <> '' DO NOTHING",
        )
        .bind(user_id)
        .bind(before)
        .bind(amount)
        .bind(after)
        .bind(frozen)
        .bind(frozen)
        .bind(now_i32())
        .bind(desc)
        .bind(after)
        .bind(frozen)
        .bind(&event_key)
        .execute(self.pool())
        .await
        .map(|r| r.rows_affected())
        .unwrap_or(0);
        if claimed == 0 {
            return Ok(());
        }
        let _ = sqlx::query(
            "UPDATE \"user\" SET commission_balance = commission_balance + $1 WHERE user_id = $2",
        )
        .bind(amount)
        .bind(user_id)
        .execute(self.pool())
        .await;
        Ok(())
    }

    /// Java `confirmReceipt` 的分销佣金出账：非自营店铺订单写
    /// `DISTRIBUTION_COMMISSION`（type=8）出账记录（店铺承担佣金）。
    async fn save_commission_output(&self, order: &Order) -> Result<()> {
        if order.shop_id <= 0 {
            return Ok(());
        }
        let total: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(amount), 0) FROM salesman_order \
             WHERE order_id = $1 AND status <> $2",
        )
        .bind(order.order_id)
        .bind(SALESMAN_ORDER_INVALID)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        if total <= Decimal::ZERO {
            return Ok(());
        }
        let _ = sqlx::query(
            "INSERT INTO statement_output \
             (shop_id, vendor_id, income, expenditure, gmt_create, record_sn, \
              record_type, record_id, settlement_status, real_settlement) \
             VALUES ($1, $2, 0, $3, $4, $5, $6, $7, 0, 0)",
        )
        .bind(order.shop_id)
        .bind(order.vendor_id)
        .bind(total)
        .bind(now_i32() as i64)
        .bind(&order.order_sn)
        .bind(statement_type::DISTRIBUTION_COMMISSION)
        .bind(order.order_id)
        .execute(self.pool())
        .await;
        Ok(())
    }

    // ————————————————— 店铺结算 —————————————————

    /// Java `RabbitMqConsumer#storeSettlementMessage`：店铺资金结算。
    /// 总部统收快照单判定（原版有·v6.0.1）：按订单支付时
    /// fund_mode 快照 + 店铺类型，模式切换不回溯。
    async fn is_operating_statements(&self, order: &Order) -> bool {
        let fund_snapshot =
            crate::system::platform_mode::order_snapshot(self.pool(), order.order_id).await;
        let shop_type: Option<i32> =
            sqlx::query_scalar("SELECT shop_type FROM shop WHERE shop_id = $1")
                .bind(order.shop_id)
                .fetch_optional(self.pool())
                .await
                .ok()
                .flatten();
        crate::system::platform_mode::treatment(
            fund_snapshot,
            order.shop_id,
            order.vendor_id,
            shop_type,
        ) == crate::system::platform_mode::Treatment::OperatingStatements
    }

    pub async fn store_settlement(&self, order_id: i32) -> Result<()> {
        let Some(order) = self.repos.trade.order.find_by_id(order_id).await? else {
            tracing::error!("结算级联：订单不存在 order={order_id}");
            return Ok(());
        };
        // 未结算（is_settlement=0）才处理
        if order.is_settlement.unwrap_or(1) != 0 {
            return Ok(());
        }
        let Some((shop_money, frozen_money)) =
            sqlx::query_as::<_, (Option<Decimal>, Option<Decimal>)>(
                "SELECT shop_money, frozen_money FROM shop WHERE shop_id = $1",
            )
            .bind(order.shop_id)
            .fetch_optional(self.pool())
            .await
            .map_err(db_err)?
        else {
            tracing::error!("结算级联：店铺不存在 shop={}", order.shop_id);
            return Ok(());
        };
        // 原子抢占结算权（MQ 重投 / 多实例并发防护）
        let claimed = sqlx::query(
            "UPDATE \"order\" SET is_settlement = 1 WHERE order_id = $1 AND is_settlement = 0",
        )
        .bind(order_id)
        .execute(self.pool())
        .await
        .map_err(db_err)?
        .rows_affected()
            > 0;
        if !claimed {
            return Ok(());
        }

        // 总部统收快照单（原版有·v6.0.1）：只出经营账单、
        // 不入店铺余额；按订单支付时快照判定，模式切换不回溯。
        let operating_statements = self.is_operating_statements(&order).await;

        // 已完成售后的退款额
        let aftersales: Vec<(i32, Option<Decimal>)> = sqlx::query_as(
            "SELECT aftersale_id, refund_amount FROM aftersales \
             WHERE order_id = $1 AND status = $2",
        )
        .bind(order_id)
        .bind(AFTERSALES_COMPLETE)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let mut refund_amount = Decimal::ZERO;
        let is_vendor_order = order.vendor_id.filter(|v| *v > 0).is_some();
        for (_, refund) in &aftersales {
            refund_amount += refund.unwrap_or(Decimal::ZERO);
            if is_vendor_order {
                refund_amount += self.vendor_refund_amount(order_id, None).await?;
            }
        }
        // 已完成的主动退款（我方新增：initiator > 0 且 refund_status
        // = 2 已处理）与售后退款同口径计入退款额——否则「先主动
        // 退款、后订单结算」时已退给买家的钱会再结算给商家一遍。
        // 已结算订单的主动退款则在完成点由
        // on_proactive_refund_completed 扣回，两条路径互斥不重扣。
        let proactive_refunded: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(refund_balance), 0) FROM refund_apply \
             WHERE order_id = $1 AND initiator > 0 AND refund_status = 2",
        )
        .bind(order_id)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        refund_amount += proactive_refunded;
        // 供应商应得（供应价 × 数量）
        let vendor_amount = if is_vendor_order {
            self.vendor_order_amount(order_id).await?
        } else {
            Decimal::ZERO
        };
        // 分销佣金由店铺承担
        let commission: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(amount), 0) FROM salesman_order \
             WHERE order_id = $1 AND status <> $2",
        )
        .bind(order_id)
        .bind(SALESMAN_ORDER_INVALID)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;

        let mut paid_amount = order.paid_amount - refund_amount - vendor_amount - commission;

        // 供应商逐单收益明细（原版有·v6 VendorSettlementOrder）：
        // 结算时落未归集行，供周期结算单生成归集（C-LOW-3）。
        // amount 为净应得（供应价收益 − 已完成售后供应商退款）；
        // order_id 唯一，重复结算不双落；生成时金额现算刷新，
        // 故此处尽力而为、失败不阻断店铺结算。
        if is_vendor_order && vendor_amount > Decimal::ZERO {
            let vendor_refund = if aftersales.is_empty() {
                Decimal::ZERO
            } else {
                self.vendor_refund_amount(order_id, None)
                    .await
                    .unwrap_or(Decimal::ZERO)
            };
            let _ = sqlx::query(
                "INSERT INTO vendor_settlement_order \
                 (order_id, shop_id, vendor_id, amount, add_time, \
                  gross_amount, refund_amount) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7) \
                 ON CONFLICT (order_id) DO NOTHING",
            )
            .bind(order_id)
            .bind(order.shop_id)
            .bind(order.vendor_id)
            .bind((vendor_amount - vendor_refund).round_dp(2))
            .bind(i64::from(now_i32()))
            .bind(vendor_amount.round_dp(2))
            .bind(vendor_refund.round_dp(2))
            .execute(self.pool())
            .await;
        }

        // 代客跨店单（我方新增）：有 proxy_order_ext 记录才走三方分成。
        let proxy_ext = self.load_proxy_order_ext(order_id).await?;

        // 线上分账判定（渠道无关：该单自身支付渠道 + 二级户激活）
        let split = self.resolve_online_split(&order).await?;
        if operating_statements {
            // 总部统收：跳过全部店铺入账分支，仅下方出账单置已结算。
            tracing::info!(
                "结算级联：order={order_id} 总部统收快照单，只出经营账单不入店铺余额"
            );
        } else if let Some(online_amount) = split {
            let shop_net =
                shop_money_net_on_settle(order.paid_amount, online_amount, refund_amount);
            if shop_net > Decimal::ZERO {
                self.credit_shop(&order, shop_money, frozen_money, shop_net)
                    .await?;
            } else {
                tracing::info!("结算级联：order={order_id} 线上分账余额份额为 0，跳过 shopMoney");
            }
            // 跨店单走线上分账渠道：支付侧已分账，三方分成跳过（置 2）。
            if proxy_ext.is_some() {
                let _ = sqlx::query(
                    "UPDATE proxy_order_ext SET split_status = 2 WHERE order_id = $1 AND split_status = 0",
                )
                .bind(order_id)
                .execute(self.pool())
                .await;
            }
        } else if let Some(ext) = proxy_ext.as_ref().filter(|e| {
            // 接单大厅单（二期，我方新增）：履约店未产生（fulfill_shop_id
            // = 0，订单在接单前即完成）或超时兜底改派回下单店
            // （fulfill = proxy）时退化同店口径——走下方现行服务费分支，
            // 不给 0 号店入账、不重复给下单店分成。
            e.fulfill_shop_id > 0 && e.fulfill_shop_id != e.proxy_shop_id
        }) {
            // —— 代客跨店三方分成（我方新增）——
            // 基数 = paid_amount（已扣退款/供应商/分销佣金，与现行口径同点）；
            // 平台快照比例取代通用服务费（不双扣）。平台份不入任何店铺
            // 账户（代收池留存，与现行服务费同落点）；下单店/履约店分别
            // 入账并各记一笔 shop_account_log。
            let (platform_amt, proxy_amt, fulfill_amt) =
                compute_proxy_split(paid_amount, ext.platform_rate, ext.proxy_rate);
            self.credit_shop_by_id(ext.fulfill_shop_id, fulfill_amt).await?;
            self.credit_shop_by_id(ext.proxy_shop_id, proxy_amt).await?;
            let _ = sqlx::query(
                "UPDATE proxy_order_ext SET split_base = $1, platform_amount = $2, proxy_amount = $3, fulfill_amount = $4, split_status = 1, settle_time = $5 WHERE order_id = $6",
            )
            .bind(paid_amount)
            .bind(platform_amt)
            .bind(proxy_amt)
            .bind(fulfill_amt)
            .bind(now_i32())
            .bind(order_id)
            .execute(self.pool())
            .await;
        } else {
            let mut fee = Decimal::ZERO;
            if paid_amount > Decimal::ZERO {
                let rate = self.shop_service_fee(order_id).await?;
                fee = (paid_amount * rate / Decimal::from(100)).round_dp(2);
            }
            paid_amount -= fee;
            self.credit_shop(&order, shop_money, frozen_money, paid_amount)
                .await?;
        }

        // 出账单 → 已结算（Java updateStatement2Settlement 逐类型）
        for record_type in [
            statement_type::ORDER,
            statement_type::SERVICE_FEE,
            statement_type::DISTRIBUTION_COMMISSION,
        ] {
            let _ = self.mark_output_settled(order_id, record_type).await;
        }
        for (aftersale_id, _) in &aftersales {
            let _ = self
                .mark_output_settled(*aftersale_id, statement_type::ORDER_REFUND)
                .await;
            let _ = self
                .mark_output_settled(*aftersale_id, statement_type::SERVICE_FEE)
                .await;
        }
        Ok(())
    }

    /// 读代客跨店分成记录（我方新增）；无记录返回 None（同店单常态）。
    async fn load_proxy_order_ext(&self, order_id: i32) -> Result<Option<ProxyOrderExt>> {
        let row = sqlx::query_as::<_, ProxyOrderExt>(
            "SELECT proxy_shop_id, fulfill_shop_id, platform_rate, proxy_rate, fulfill_rate, proxy_amount, fulfill_amount, split_status FROM proxy_order_ext WHERE order_id = $1 LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        Ok(row)
    }

    /// 跨店退款冲正（我方新增）：订单已三方分成（split_status=1）时，
    /// 冲正额 = 净退款额 x (1 - 平台快照比例)（平台按快照返还其份），
    /// 按两店入账比例分摊扣回。返回 true 表示已按跨店口径处理。
    async fn proxy_split_clawback(&self, order_id: i32, net_refund: Decimal) -> Result<bool> {
        if net_refund <= Decimal::ZERO {
            return Ok(false);
        }
        let Some(ext) = self.load_proxy_order_ext(order_id).await? else {
            return Ok(false);
        };
        if ext.split_status != 1 {
            return Ok(false);
        }
        let clawback = (net_refund * (Decimal::from(100) - ext.platform_rate)
            / Decimal::from(100))
        .round_dp(2);
        let (proxy_part, fulfill_part) = allocate_proxy_clawback(
            clawback,
            ext.proxy_amount.unwrap_or(Decimal::ZERO),
            ext.fulfill_amount.unwrap_or(Decimal::ZERO),
        );
        self.debit_shop_by_id(ext.fulfill_shop_id, fulfill_part).await?;
        self.debit_shop_by_id(ext.proxy_shop_id, proxy_part).await?;
        Ok(true)
    }

    /// 店铺资金入账 + \"shop_account_log\" 流水（Java \"saveAccount\"，type='4'）。
    async fn credit_shop(
        &self,
        order: &Order,
        shop_money: Option<Decimal>,
        frozen_money: Option<Decimal>,
        delta: Decimal,
    ) -> Result<()> {
        if delta == Decimal::ZERO {
            return Ok(());
        }
        let old_shop = shop_money.unwrap_or(Decimal::ZERO);
        let frozen = frozen_money.unwrap_or(Decimal::ZERO);
        let _ = sqlx::query("UPDATE shop SET shop_money = shop_money + $1 WHERE shop_id = $2")
            .bind(delta)
            .bind(order.shop_id)
            .execute(self.pool())
            .await;
        let _ = sqlx::query(
            "INSERT INTO shop_account_log \
             (add_time, shop_money, frozen_money, \"type\", new_shop_money, \
              new_frozen_money, shop_id, is_new) \
             VALUES ($1, $2, $3, '4', $4, $5, $6, 1)",
        )
        .bind(now_i32())
        .bind(old_shop)
        .bind(frozen)
        .bind(old_shop + delta)
        .bind(frozen)
        .bind(order.shop_id)
        .execute(self.pool())
        .await;
        Ok(())
    }

    /// 店铺资金扣减 + 流水（Java `saveDescAccount`，退款结算用）。
    async fn debit_shop(
        &self,
        order: &Order,
        shop_money: Option<Decimal>,
        frozen_money: Option<Decimal>,
        delta: Decimal,
    ) -> Result<()> {
        if delta == Decimal::ZERO {
            return Ok(());
        }
        let old_shop = shop_money.unwrap_or(Decimal::ZERO);
        let frozen = frozen_money.unwrap_or(Decimal::ZERO);
        let _ = sqlx::query("UPDATE shop SET shop_money = shop_money - $1 WHERE shop_id = $2")
            .bind(delta)
            .bind(order.shop_id)
            .execute(self.pool())
            .await;
        let _ = sqlx::query(
            "INSERT INTO shop_account_log \
             (add_time, shop_money, frozen_money, \"type\", new_shop_money, \
              new_frozen_money, shop_id, is_new) \
             VALUES ($1, $2, $3, '4', $4, $5, $6, 1)",
        )
        .bind(now_i32())
        .bind(old_shop)
        .bind(frozen)
        .bind(old_shop - delta)
        .bind(frozen)
        .bind(order.shop_id)
        .execute(self.pool())
        .await;
        Ok(())
    }

    /// 按店铺 id 入账 + 流水（跨店分成用：履约店/下单店不是订单店铺）。
    /// 与 credit_shop 同口径（type='4'），余额现读现写；店铺不存在只记日志。
    async fn credit_shop_by_id(&self, shop_id: i32, delta: Decimal) -> Result<()> {
        if delta == Decimal::ZERO {
            return Ok(());
        }
        let row = sqlx::query_as::<_, (Option<Decimal>, Option<Decimal>)>(
            "SELECT shop_money, frozen_money FROM shop WHERE shop_id = $1",
        )
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let Some((shop_money, frozen_money)) = row else {
            tracing::error!("跨店分成入账：店铺不存在 shop={shop_id}");
            return Ok(());
        };
        let old_shop = shop_money.unwrap_or(Decimal::ZERO);
        let frozen = frozen_money.unwrap_or(Decimal::ZERO);
        let _ = sqlx::query("UPDATE shop SET shop_money = shop_money + $1 WHERE shop_id = $2")
            .bind(delta)
            .bind(shop_id)
            .execute(self.pool())
            .await;
        let _ = sqlx::query(
            "INSERT INTO shop_account_log \
             (add_time, shop_money, frozen_money, \"type\", new_shop_money, \
              new_frozen_money, shop_id, is_new) \
             VALUES ($1, $2, $3, '4', $4, $5, $6, 1)",
        )
        .bind(now_i32())
        .bind(old_shop)
        .bind(frozen)
        .bind(old_shop + delta)
        .bind(frozen)
        .bind(shop_id)
        .execute(self.pool())
        .await;
        Ok(())
    }

    /// 按店铺 id 扣回 + 流水（跨店分成退款冲正用），与 debit_shop 同口径。
    async fn debit_shop_by_id(&self, shop_id: i32, delta: Decimal) -> Result<()> {
        if delta == Decimal::ZERO {
            return Ok(());
        }
        let row = sqlx::query_as::<_, (Option<Decimal>, Option<Decimal>)>(
            "SELECT shop_money, frozen_money FROM shop WHERE shop_id = $1",
        )
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let Some((shop_money, frozen_money)) = row else {
            tracing::error!("跨店分成扣回：店铺不存在 shop={shop_id}");
            return Ok(());
        };
        let old_shop = shop_money.unwrap_or(Decimal::ZERO);
        let frozen = frozen_money.unwrap_or(Decimal::ZERO);
        let _ = sqlx::query("UPDATE shop SET shop_money = shop_money - $1 WHERE shop_id = $2")
            .bind(delta)
            .bind(shop_id)
            .execute(self.pool())
            .await;
        let _ = sqlx::query(
            "INSERT INTO shop_account_log \
             (add_time, shop_money, frozen_money, \"type\", new_shop_money, \
              new_frozen_money, shop_id, is_new) \
             VALUES ($1, $2, $3, '4', $4, $5, $6, 1)",
        )
        .bind(now_i32())
        .bind(old_shop)
        .bind(frozen)
        .bind(old_shop - delta)
        .bind(frozen)
        .bind(shop_id)
        .execute(self.pool())
        .await;
        Ok(())
    }

    /// Java `getVendorOrderAmount`：供应商应得（供应价 × 数量，vendor_id 非空行）。
    async fn vendor_order_amount(&self, order_id: i32) -> Result<Decimal> {
        let rows: Vec<(Option<Decimal>, i32)> = sqlx::query_as(
            "SELECT vendor_product_supply_price, quantity FROM order_item \
             WHERE order_id = $1 AND vendor_id IS NOT NULL",
        )
        .bind(order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rows
            .into_iter()
            .map(|(price, qty)| price.unwrap_or(Decimal::ZERO) * Decimal::from(qty))
            .sum())
    }

    /// Java \"getVendorRefundAmount\"：供应商已退（售后行数量 × 供应价）。
    async fn vendor_refund_amount(&self, order_id: i32, aftersale_id: Option<i32>) -> Result<Decimal> {
        let ids: Vec<i32> = match aftersale_id {
            Some(id) => vec![id],
            None => sqlx::query_scalar(
                "SELECT aftersale_id FROM aftersales WHERE order_id = $1 AND status = $2",
            )
            .bind(order_id)
            .bind(AFTERSALES_COMPLETE)
            .fetch_all(self.pool())
            .await
            .map_err(db_err)?,
        };
        if ids.is_empty() {
            return Ok(Decimal::ZERO);
        }
        let ph = vec!["?"; ids.len()].join(", ");
        let sql = nextrade_infrastructure::db::to_pg_placeholders(&format!(
            "SELECT ai.order_item_id, SUM(ai.number) \
             FROM aftersales_item ai WHERE ai.aftersale_id IN ({ph}) GROUP BY ai.order_item_id"
        ));
        let mut q = sqlx::query_as::<_, (i32, i64)>(&sql);
        for id in &ids {
            q = q.bind(id);
        }
        let refunded: HashMap<i32, i64> = q
            .fetch_all(self.pool())
            .await
            .map_err(db_err)?
            .into_iter()
            .collect();
        if refunded.is_empty() {
            return Ok(Decimal::ZERO);
        }
        let item_ids: Vec<i32> = refunded.keys().copied().collect();
        let ph2 = vec!["?"; item_ids.len()].join(", ");
        let sql2 = nextrade_infrastructure::db::to_pg_placeholders(&format!(
            "SELECT item_id, vendor_product_supply_price FROM order_item \
             WHERE order_id = ? AND vendor_id IS NOT NULL AND item_id IN ({ph2})"
        ));
        let mut q2 = sqlx::query_as::<_, (i32, Option<Decimal>)>(&sql2);
        q2 = q2.bind(order_id);
        for id in &item_ids {
            q2 = q2.bind(id);
        }
        let items = q2.fetch_all(self.pool()).await.map_err(db_err)?;
        Ok(items
            .into_iter()
            .map(|(item_id, price)| {
                price.unwrap_or(Decimal::ZERO)
                    * Decimal::from(refunded.get(&item_id).copied().unwrap_or(0))
            })
            .sum())
    }

    /// 线上分账判定（Java \"resolveOnlineSplit\"）：返回 `Some(二级户实收)` 表示走线上分账。
    ///
    /// 门：分账总开关开 + 分账方式=线上 + 该单成功网关支付渠道的二级户已激活。
    /// 任一异常降级为平台代收（\"None\"）。
    async fn resolve_online_split(&self, order: &Order) -> Result<Option<Decimal>> {
        let cfgs = self
            .repos
            .system
            .config_basic
            .find_by_codes(&[
                CFG_PROFIT_SHARING_ENABLED,
                CFG_SPLIT_PAYMENT_METHOD,
                "alipayProfitSharingEnabled",
                "huifuProfitSharingEnabled",
            ])
            .await?;
        let map: HashMap<String, String> = cfgs.into_iter().collect();
        if map.get(CFG_PROFIT_SHARING_ENABLED).map(String::as_str) == Some("0") {
            return Ok(None);
        }
        if map.get(CFG_SPLIT_PAYMENT_METHOD).map(String::as_str) != Some("2") {
            return Ok(None);
        }
        if order.shop_id <= 0 {
            return Ok(None);
        }
        let paylogs: Vec<(String, Decimal)> = sqlx::query_as(
            "SELECT pay_code, pay_amount FROM paylog \
             WHERE order_id = $1 AND order_type = 0 AND pay_status = 1 AND pay_amount > 0 \
             ORDER BY paylog_id DESC",
        )
        .bind(order.order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        for (pay_code, pay_amount) in paylogs {
            let Some(channel) = resolve_pay_channel(&pay_code) else {
                continue;
            };
            // 渠道分账子开关（FIX3-B）：支付宝/汇付子开关显式 0 时该
            // 渠道不走线上分账（回落平台代收）；缺行保持现行行为。
            // 种子值均为 0，启用对应渠道线上分账须先开子开关。
            let channel_switch = match channel {
                "alipay" => map.get("alipayProfitSharingEnabled"),
                "huifu" => map.get("huifuProfitSharingEnabled"),
                _ => None,
            };
            if nextrade_core::models::system::switch_gate::switch_explicitly_off(
                channel_switch.map(String::as_str),
            ) {
                continue;
            }
            let active: Option<i64> = sqlx::query_scalar(
                "SELECT id FROM sub_merchant \
                 WHERE shop_id = $1 AND pay_channel = $2 AND status = 1 AND is_del = 0 \
                 LIMIT 1",
            )
            .bind(order.shop_id)
            .bind(channel)
            .fetch_optional(self.pool())
            .await
            .map_err(db_err)?;
            if active.is_some() {
                return Ok(Some(pay_amount));
            }
        }
        Ok(None)
    }

    /// Java `StatementServiceImpl#getRecordRate` → `shopServiceFee`（缺行回 0）。
    async fn shop_service_fee(&self, order_id: i32) -> Result<Decimal> {
        let rate: Option<Decimal> = sqlx::query_scalar(
            "SELECT shop_service_fee FROM record_rate \
             WHERE record_id = $1 AND record_type = $2 ORDER BY record_rate_id DESC LIMIT 1",
        )
        .bind(order_id)
        .bind(statement_type::ORDER)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rate.unwrap_or(Decimal::ZERO))
    }

    /// Java \"updateStatement2Settlement\"：出账单标记已结算。
    async fn mark_output_settled(&self, record_id: i32, record_type: i32) -> Result<()> {
        let n = sqlx::query(
            "UPDATE statement_output SET real_settlement = 1, real_settlement_time = $1 \
             WHERE record_id = $2 AND record_type = $3",
        )
        .bind(now_i32())
        .bind(record_id)
        .bind(record_type)
        .execute(self.pool())
        .await
        .map_err(db_err)?
        .rows_affected();
        if n > 0 {
            tracing::info!("结算级联：出账单 {record_id}/{record_type} 置已结算 {n} 行");
        }
        Ok(())
    }

    // ————————————————— 消息 / 分销员升级 —————————————————

    /// Java `confirmReceipt`：店铺订单再给平台（shopId=0）发一条完成通知。
    async fn notify_platform_copy(&self, order: &Order) -> Result<()> {
        if order.shop_id <= 0 {
            return Ok(());
        }
        let title = format!("订单已完成通知：{},金额：{}", order.order_sn, order.total_amount);
        let content = format!("您有订单【{}】已完成，请注意查看。", order.order_sn);
        let related = serde_json::json!({ "orderId": order.order_id }).to_string();
        let _ = self
            .repos
            .system
            .admin_msg
            .create_message(13, 0, order.order_id, &title, &content, &related)
            .await;
        Ok(())
    }

    /// Java `confirmReceipt` 末段：本单各分销记录 + 自购分销员的等级升级。
    async fn salesman_upgrade_fanout(&self, order: &Order) -> Result<()> {
        let salesman_ids: Vec<i32> = sqlx::query_scalar(
            "SELECT DISTINCT salesman_id FROM salesman_order WHERE order_id = $1",
        )
        .bind(order.order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        for salesman_id in salesman_ids {
            let _ = self.salesman_update(salesman_id).await;
        }
        let self_buyer: Option<i32> =
            sqlx::query_scalar("SELECT salesman_id FROM salesman WHERE user_id = $1")
                .bind(order.user_id)
                .fetch_optional(self.pool())
                .await
                .map_err(db_err)?;
        if let Some(salesman_id) = self_buyer {
            let _ = self.salesman_update(salesman_id).await;
        }
        Ok(())
    }

    /// Java `RabbitMqConsumer#salesmanUpdateMessage`：按 `salesmanConfig.level`
    /// 条件逐级升级（最多 20 次防死循环）。
    pub async fn salesman_update(&self, salesman_id: i32) -> Result<()> {
        let Some(cfg) = self.salesman_config_data(CFG_SALESMAN_CONFIG).await? else {
            return Ok(());
        };
        let Some(levels) = cfg.get("level").and_then(Value::as_array) else {
            return Ok(());
        };
        for _ in 0..=SALESMAN_MAX_UPGRADES {
            let Ok(Some((level, user_id))) = sqlx::query_as::<_, (Option<i32>, Option<i32>)>(
                "SELECT level, user_id FROM salesman WHERE salesman_id = $1",
            )
            .bind(salesman_id)
            .fetch_optional(self.pool())
            .await
            else {
                return Ok(());
            };
            let next_level = level.unwrap_or(0) + 1;
            let Some(next) = levels
                .iter()
                .find(|l| l.get("id").and_then(Value::as_i64) == Some(i64::from(next_level)))
            else {
                return Ok(());
            };
            let Some(condition) = next.get("condition") else {
                return Ok(());
            };
            // 三个可选门槛：发展客户数 / 自购金额 / 推广金额（已结算口径）
            if let Some(required) = condition_threshold(condition, "salesInviteUsers") {
                let invitees: i64 = sqlx::query_scalar(
                    "SELECT COUNT(*) FROM salesman_customer WHERE salesman_id = $1",
                )
                .bind(salesman_id)
                .fetch_one(self.pool())
                .await
                .map_err(db_err)?;
                if Decimal::from(invitees) < required {
                    return Ok(());
                }
            }
            if let Some(required) = condition_threshold(condition, "selfBuyAmount") {
                let Some(uid) = user_id else { return Ok(()) };
                let self_buy: Decimal = sqlx::query_scalar(
                    "SELECT COALESCE(SUM(total_amount), 0) FROM \"order\" \
                     WHERE user_id = $1 AND order_status = 5",
                )
                .bind(uid)
                .fetch_one(self.pool())
                .await
                .map_err(db_err)?;
                if self_buy < required {
                    return Ok(());
                }
            }
            if let Some(required) = condition_threshold(condition, "salesAmount") {
                let sales: Decimal = sqlx::query_scalar(
                    "SELECT COALESCE(SUM(order_amount), 0) FROM salesman_order \
                     WHERE salesman_id = $1 AND status = 1",
                )
                .bind(salesman_id)
                .fetch_one(self.pool())
                .await
                .map_err(db_err)?;
                if sales < required {
                    return Ok(());
                }
            }
            let _ = sqlx::query("UPDATE salesman SET level = $1 WHERE salesman_id = $2")
                .bind(next_level)
                .bind(salesman_id)
                .execute(self.pool())
                .await;
        }
        tracing::error!("结算级联：分销员升级超过 {SALESMAN_MAX_UPGRADES} 次，疑似死循环 salesman={salesman_id}");
        Ok(())
    }

    /// 读取 `salesman_config.data` JSON（code 命中且可解析时）。
    async fn salesman_config_data(&self, code: &str) -> Result<Option<Value>> {
        let raw: Option<String> = sqlx::query_scalar(
            "SELECT data FROM salesman_config WHERE code = $1 LIMIT 1",
        )
        .bind(code)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        Ok(raw
            .as_deref()
            .and_then(|data| serde_json::from_str::<Value>(data).ok()))
    }

    // ————————————————— 退款结算 —————————————————

    /// 售后退款完成后的收尾（Java `AftersalesServiceImpl#update` 审核通过段 +
    /// \"completeReturnAftersales\"）：退款出账单 + 店铺退款结算 + 拼团整团解散。
    ///
    /// 账期支付订单（\"credit_order\" 存在）跳过店铺退款结算（Java 同款门）。
    pub async fn on_refund_completed(&self, aftersale_id: i32) {
        let row: Option<(i32, Option<i32>, Option<Decimal>)> = sqlx::query_as(
            "SELECT order_id, vendor_id, refund_amount FROM aftersales WHERE aftersale_id = $1",
        )
        .bind(aftersale_id)
        .fetch_optional(self.pool())
        .await
        .ok()
        .flatten();
        let Some((order_id, _vendor_id, refund_amount)) = row else {
            return;
        };
        let credit: Option<i32> = sqlx::query_scalar(
            "SELECT credit_order_id FROM credit_order WHERE order_id = $1 LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(self.pool())
        .await
        .ok()
        .flatten();
        let is_credit = credit.is_some();

        if !is_credit {
            if let Ok(Some(order)) = self.repos.trade.order.find_by_id(order_id).await {
                if order.is_settlement.unwrap_or(0) != 0 {
                    // Java generateStatement(aftersales)：退款出账单（type 7，record=售后）
                    let exists: i64 = sqlx::query_scalar(
                        "SELECT COUNT(*) FROM statement_output \
                         WHERE record_id = $1 AND record_type = $2",
                    )
                    .bind(aftersale_id)
                    .bind(statement_type::ORDER_REFUND)
                    .fetch_one(self.pool())
                    .await
                    .unwrap_or(0);
                    if exists == 0 {
                        let _ = sqlx::query(
                            "INSERT INTO statement_output \
                             (shop_id, vendor_id, income, expenditure, gmt_create, record_sn, \
                              record_type, record_id, settlement_status, real_settlement) \
                             VALUES ($1, $2, 0, $3, $4, '', $5, $6, 0, 0)",
                        )
                        .bind(order.shop_id)
                        .bind(order.vendor_id)
                        .bind(refund_amount.unwrap_or(Decimal::ZERO))
                        .bind(now_i32() as i64)
                        .bind(statement_type::ORDER_REFUND)
                        .bind(aftersale_id)
                        .execute(self.pool())
                        .await;
                    }
                    // Java：非账期 + 已结算订单 → REFUND_SETTLEMENT 队列
                    if let Err(e) = self.refund_settlement(aftersale_id).await {
                        tracing::warn!("结算级联：退款结算失败 aftersale={aftersale_id} err={e}");
                    }
                }
            }
        }

        // 拼团订单：团长仅退款审核通过 → 整团解散（Java dissolveGroupByCaptainRefund）
        if let Err(e) = self.dissolve_group_by_captain_refund(order_id).await {
            tracing::warn!("结算级联：拼团整团解散失败 order={order_id} err={e}");
        }
    }

    /// 主动退款（我方新增，无售后单）完成后的结算收尾，与
    /// [`Self::on_refund_completed`] 同口径镜像：
    /// - 账期支付订单跳过店铺扣回（Java 同款门）；
    /// - 已结算订单：落退款出账单（type 7，record = refund_apply
    ///   id，record_sn = `PR{id}`，与售后行以 sn 区分、幂等防重）
    ///   并从店铺余额扣回；
    /// - 未结算订单不在此处扣回：金额已由 [`Self::store_settlement`]
    ///   在结算公式中扣除，两条路径互斥。
    ///
    /// 与售后路径的差异：主动退款无退货商品行，故无供应商退款
    /// 份额扣减；待结算佣金返还、线上分账/服务费分摊两分支与
    /// [`Self::refund_settlement`] 保持一致。
    pub async fn on_proactive_refund_completed(
        &self,
        refund_id: i32,
        order_id: i32,
        amount: Decimal,
    ) -> Result<()> {
        if amount <= Decimal::ZERO {
            return Ok(());
        }
        let credit: Option<i32> = sqlx::query_scalar(
            "SELECT credit_order_id FROM credit_order WHERE order_id = $1 LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        if credit.is_some() {
            return Ok(());
        }
        let Some(order) = self.repos.trade.order.find_by_id(order_id).await? else {
            return Ok(());
        };
        // 未结算订单由 store_settlement 净额扣除，此处不扣回
        if order.is_settlement.unwrap_or(0) == 0 {
            return Ok(());
        }
        // 退款出账单（幂等：record_id + record_type + record_sn）
        let record_sn = format!("PR{refund_id}");
        let exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM statement_output \
             WHERE record_id = $1 AND record_type = $2 AND record_sn = $3",
        )
        .bind(refund_id)
        .bind(statement_type::ORDER_REFUND)
        .bind(&record_sn)
        .fetch_one(self.pool())
        .await
        .unwrap_or(0);
        if exists == 0 {
            let _ = sqlx::query(
                "INSERT INTO statement_output \
                 (shop_id, vendor_id, income, expenditure, gmt_create, record_sn, \
                  record_type, record_id, settlement_status, real_settlement) \
                 VALUES ($1, $2, 0, $3, $4, $5, $6, $7, 0, 0)",
            )
            .bind(order.shop_id)
            .bind(order.vendor_id)
            .bind(amount)
            .bind(now_i32() as i64)
            .bind(&record_sn)
            .bind(statement_type::ORDER_REFUND)
            .bind(refund_id)
            .execute(self.pool())
            .await;
        }
        // 总部统收快照单：退款只出账单，不从店铺余额扣回
        // （结算时未入账，扣回会倒扣门店存量余额）。
        if self.is_operating_statements(&order).await {
            return Ok(());
        }
        // 店铺扣回（refund_settlement 的主动退款镜像：无供应商份额）
        let shop_row = sqlx::query_as::<_, (Option<Decimal>, Option<Decimal>)>(
            "SELECT shop_money, frozen_money FROM shop WHERE shop_id = $1",
        )
        .bind(order.shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let Some((shop_money, frozen_money)) = shop_row else {
            return Ok(());
        };
        let mut shop_refund = amount;
        // 待结算佣金返还店铺（减少店铺扣减额，与售后路径一致）
        let pending: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(expenditure), 0) FROM statement_output \
             WHERE record_id = $1 AND record_type = $2 AND real_settlement = 0",
        )
        .bind(order_id)
        .bind(statement_type::DISTRIBUTION_COMMISSION)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        if pending > Decimal::ZERO {
            shop_refund -= pending;
        }
        if shop_refund == Decimal::ZERO {
            return Ok(());
        }
        // 代客跨店单（我方新增）：已三方分成的订单走跨店冲正口径
        // （平台按快照比例返还、两店按入账比例扣回），不再走单店扣回。
        if self.proxy_split_clawback(order_id, shop_refund).await? {
            return Ok(());
        }
        if let Some(online_amount) = self.resolve_online_split(&order).await? {
            let decr = shop_money_decr_on_refund(shop_refund, order.paid_amount, online_amount);
            if decr != Decimal::ZERO {
                self.debit_shop(&order, shop_money, frozen_money, decr).await?;
            }
        } else {
            let fee = if shop_refund > Decimal::ZERO {
                let rate = self.shop_service_fee(order_id).await?;
                (shop_refund * rate / Decimal::from(100)).round_dp_with_strategy(
                    2,
                    RoundingStrategy::MidpointAwayFromZero,
                )
            } else {
                Decimal::ZERO
            };
            self.debit_shop(&order, shop_money, frozen_money, shop_refund - fee)
                .await?;
        }
        Ok(())
    }

    /// Java `GrouponPromotionRecordServiceImpl#dissolveGroupByCaptainRefund`：
    /// 团长（开团 + 待成团）退款 → 整团置失败并为其他真实团员自动创建退款售后。
    ///
    /// 门槛：2 人团（minGroupNum<3）不解散；无其他参团者不解散。
    pub async fn dissolve_group_by_captain_refund(&self, captain_order_id: i32) -> Result<()> {
        let captain: Option<(i32, i64, i32, i32)> = sqlx::query_as(
            "SELECT join_type, open_group_record_id, join_status, min_group_num \
             FROM groupon_promotion_record WHERE order_id = $1 LIMIT 1",
        )
        .bind(captain_order_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let Some((join_type, open_group_id, join_status, min_group_num)) = captain else {
            return Ok(());
        };
        // 仅团长（开团）+ 待成团才触发；2 人团不解散
        const JOIN_TYPE_OPEN: i32 = 1;
        const JOIN_STATUS_WAIT: i32 = 1;
        if join_type != JOIN_TYPE_OPEN || join_status != JOIN_STATUS_WAIT || min_group_num < 3 {
            return Ok(());
        }
        let members: Vec<(i64, i64, Decimal)> = sqlx::query_as(
            "SELECT order_id, user_id, paid_amount FROM groupon_promotion_record \
             WHERE open_group_record_id = $1 AND join_status = $2 AND order_id <> $3 AND user_id <> 0",
        )
        .bind(open_group_id)
        .bind(JOIN_STATUS_WAIT)
        .bind(captain_order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        if members.is_empty() {
            return Ok(());
        }
        // 整团待成团记录置拼团失败
        let n = self
            .repos
            .marketing
            .groupon_promotion_record
            .mark_failed_by_open(open_group_id)
            .await?;
        tracing::info!("结算级联：团长退款整团解散 open_group={open_group_id} 置失败 {n} 行");
        // 为其他真实团员自动创建退款售后（复用 aftersales::create_groupon_refund，幂等）
        let aftersales = crate::trade::aftersales::AftersalesService::new(self.repos.clone());
        for (order_id, user_id, paid_amount) in members {
            if let Err(e) = aftersales
                .create_groupon_refund(
                    i32::try_from(order_id).unwrap_or(i32::MAX),
                    i32::try_from(user_id).unwrap_or(0),
                    paid_amount,
                )
                .await
            {
                tracing::warn!("结算级联：团员退款售后创建失败 order={order_id} err={e}");
            }
        }
        Ok(())
    }

    /// Java `RabbitMqConsumer#refundSettlementMessage`：售后完成后的店铺退款结算。
    pub async fn refund_settlement(&self, aftersale_id: i32) -> Result<()> {
        let Some((order_id, refund_amount)) = sqlx::query_as::<_, (i32, Option<Decimal>)>(
            "SELECT order_id, refund_amount FROM aftersales WHERE aftersale_id = $1",
        )
        .bind(aftersale_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?
        else {
            tracing::error!("结算级联：售后不存在 aftersale={aftersale_id}");
            return Ok(());
        };
        let Some(order) = self.repos.trade.order.find_by_id(order_id).await? else {
            tracing::error!("结算级联：退款结算订单不存在 order={order_id}");
            return Ok(());
        };
        // 订单尚未结算时不做退款结算（Java 同款：结算后退款才扣回）
        if order.is_settlement.unwrap_or(0) == 0 {
            return Ok(());
        }
        // 总部统收快照单：结算未入店铺余额，退款不扣回（只出账单，
        // 账单在 on_refund_completed 已生成）。
        if self.is_operating_statements(&order).await {
            return Ok(());
        }
        let shop_row = sqlx::query_as::<_, (Option<Decimal>, Option<Decimal>)>(
            "SELECT shop_money, frozen_money FROM shop WHERE shop_id = $1",
        )
        .bind(order.shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        let Some((shop_money, frozen_money)) = shop_row else {
            return Ok(());
        };

        let vendor_refund = self.vendor_refund_amount(order_id, Some(aftersale_id)).await?;
        let mut shop_refund = Decimal::ZERO;
        let rows: Vec<Option<Decimal>> = sqlx::query_scalar(
            "SELECT refund_amount FROM aftersales \
             WHERE order_id = $1 AND aftersale_id = $2 AND status = $3",
        )
        .bind(order_id)
        .bind(aftersale_id)
        .bind(AFTERSALES_COMPLETE)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        for refund in rows {
            shop_refund += refund.unwrap_or(Decimal::ZERO);
            if vendor_refund > Decimal::ZERO {
                shop_refund -= vendor_refund;
            }
        }
        // 待结算佣金返还店铺（减少店铺扣减额）
        let pending: Decimal = sqlx::query_scalar(
            "SELECT COALESCE(SUM(expenditure), 0) FROM statement_output \
             WHERE record_id = $1 AND record_type = $2 AND real_settlement = 0",
        )
        .bind(order_id)
        .bind(statement_type::DISTRIBUTION_COMMISSION)
        .fetch_one(self.pool())
        .await
        .map_err(db_err)?;
        if pending > Decimal::ZERO {
            shop_refund -= pending;
        }

        if shop_refund == Decimal::ZERO {
            return Ok(());
        }
        // 代客跨店单（我方新增）：已三方分成的订单走跨店冲正口径
        // （平台按快照比例返还、两店按入账比例扣回），不再走单店扣回。
        if self.proxy_split_clawback(order_id, shop_refund).await? {
            return Ok(());
        }
        if let Some(online_amount) = self.resolve_online_split(&order).await? {
            let decr = shop_money_decr_on_refund(shop_refund, order.paid_amount, online_amount);
            if decr != Decimal::ZERO {
                self.debit_shop(&order, shop_money, frozen_money, decr).await?;
            }
        } else {
            let fee = if shop_refund > Decimal::ZERO {
                let rate = self.shop_service_fee(order_id).await?;
                (shop_refund * rate / Decimal::from(100)).round_dp_with_strategy(
                    2,
                    RoundingStrategy::MidpointAwayFromZero,
                )
            } else {
                Decimal::ZERO
            };
            self.debit_shop(&order, shop_money, frozen_money, shop_refund - fee)
                .await?;
        }
        Ok(())
    }
}

// ————————————————————— 纯函数（Java 对照移植，可单测） —————————————————————

/// Java `ProfitSharingChannelResolver#resolvePayChannel`：payCode → 分账渠道。
/// 非二级户分账渠道（拉卡拉 / 未知）返回 \"None\"。
#[must_use]
pub fn resolve_pay_channel(pay_code: &str) -> Option<&'static str> {
    let code = pay_code.trim().to_ascii_lowercase();
    if code.starts_with("huifu") {
        Some("huifu")
    } else if code.starts_with("alipay") {
        Some("alipay")
    } else if code.starts_with("wechat") {
        Some("wechat")
    } else {
        None
    }
}

/// Java \"OnlineSplitSettlementMath\" 的 \"balancePortion\"：余额 portion =
/// max(0, paidAmount − 二级户实收)。
fn balance_portion(paid: Decimal, online: Decimal) -> Decimal {
    (paid - online).max(Decimal::ZERO)
}

/// Java \"shopMoneyNetOnSettle\"：结算时余额份额净入账，退款优先冲二级户实收。
#[must_use]
pub fn shop_money_net_on_settle(paid: Decimal, online: Decimal, total_refund: Decimal) -> Decimal {
    let balance = balance_portion(paid, online);
    if balance <= Decimal::ZERO {
        return Decimal::ZERO;
    }
    let balance_refund = (total_refund - online).max(Decimal::ZERO);
    (balance - balance_refund).max(Decimal::ZERO)
}

/// 代客跨店三方分成（我方新增，论坛帖 547750）：基数 B、平台率 p%、
/// 代下单店率 o% → (平台份, 下单店份, 履约店份)。
///
/// 平台/下单店按比例四舍五入到分；履约店 = 余数。合计 ≤100 的保存校验
/// 保证余数 ≥ B×履约率（履约率是保底），未分配残值与舍入差都归履约店，
/// 三方金额恒守恒。B ≤ 0 时全 0。履约率不入参：它由残值语义实现
/// （配置的履约率只作保底口径）。
#[must_use]
pub fn compute_proxy_split(
    base: Decimal,
    platform_rate: Decimal,
    proxy_rate: Decimal,
) -> (Decimal, Decimal, Decimal) {
    if base <= Decimal::ZERO {
        return (Decimal::ZERO, Decimal::ZERO, Decimal::ZERO);
    }
    let platform = (base * platform_rate / Decimal::from(100)).round_dp(2);
    let proxy = (base * proxy_rate / Decimal::from(100)).round_dp(2);
    let fulfill = base - platform - proxy;
    (platform, proxy, fulfill)
}

/// 代客跨店退款冲正分摊（我方新增）：冲正额 C 按两店已入账金额比例
/// 分摊（下单店份四舍五入到分，余数归履约店）。两店入账均为 0 时
/// 全部归履约店（守恒兜底）。返回 (下单店扣回, 履约店扣回)。
#[must_use]
pub fn allocate_proxy_clawback(
    clawback: Decimal,
    proxy_amount: Decimal,
    fulfill_amount: Decimal,
) -> (Decimal, Decimal) {
    if clawback <= Decimal::ZERO {
        return (Decimal::ZERO, Decimal::ZERO);
    }
    let total = proxy_amount + fulfill_amount;
    if total <= Decimal::ZERO {
        return (Decimal::ZERO, clawback);
    }
    let proxy_part = (clawback * proxy_amount / total).round_dp(2);
    (proxy_part, clawback - proxy_part)
}

/// Java \"shopMoneyDecrOnRefund\"：退款中按余额占比分摊的 shopMoney 扣减额。
#[must_use]
pub fn shop_money_decr_on_refund(
    shop_refund: Decimal,
    paid: Decimal,
    online: Decimal,
) -> Decimal {
    if shop_refund == Decimal::ZERO {
        return Decimal::ZERO;
    }
    let balance = balance_portion(paid, online);
    if balance <= Decimal::ZERO || paid <= Decimal::ZERO {
        return Decimal::ZERO;
    }
    (shop_refund * balance / paid).round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero)
}

/// Java 升级条件解析：`condition.<key>.checked == true` 时取 \"value\" 数值门槛。
fn condition_threshold(condition: &Value, key: &str) -> Option<Decimal> {
    let node = condition.get(key)?;
    if node.get("checked").and_then(Value::as_bool) != Some(true) {
        return None;
    }
    node.get("value")
        .and_then(Value::as_f64)
        .and_then(|v| Decimal::try_from(v).ok())
}

fn db_err(e: sqlx::Error) -> nextrade_core::Error {
    nextrade_core::Error::Database(e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rust_decimal::prelude::FromPrimitive;

    fn d(v: impl Into<f64>) -> Decimal {
        Decimal::from_f64(v.into()).unwrap()
    }

    #[test]
    fn proxy_split_default_rates_match_post_example() {
        // 帖内设想 5/5/90：B=1000 → 平台 50 / 下单店 50 / 履约店 900
        let (p, o, f) = compute_proxy_split(d(1000.0), d(5.0), d(5.0));
        assert_eq!((p, o, f), (d(50.0), d(50.0), d(900.0)));
    }

    #[test]
    fn proxy_split_residue_and_rounding_go_to_fulfill() {
        // 合计 <100：未分配残值归履约店（10/10 配置 → 履约实得 80%）
        let (p, o, f) = compute_proxy_split(d(100.0), d(10.0), d(10.0));
        assert_eq!((p, o, f), (d(10.0), d(10.0), d(80.0)));
        // 舍入：B=99.99, 5%/5% → 5.00/5.00（4.9995 四舍五入），履约 89.99，守恒
        let (p, o, f) = compute_proxy_split(d(99.99), d(5.0), d(5.0));
        assert_eq!(p + o + f, d(99.99));
        assert_eq!(f, d(89.99));
        // 履约保底：合计恰 100 时履约实得 = 配置履约率
        let (_, _, f) = compute_proxy_split(d(200.0), d(30.0), d(20.0));
        assert_eq!(f, d(100.0));
    }

    #[test]
    fn proxy_split_non_positive_base_is_zero() {
        assert_eq!(
            compute_proxy_split(d(0.0), d(5.0), d(5.0)),
            (Decimal::ZERO, Decimal::ZERO, Decimal::ZERO)
        );
        assert_eq!(
            compute_proxy_split(d(-10.0), d(5.0), d(5.0)),
            (Decimal::ZERO, Decimal::ZERO, Decimal::ZERO)
        );
    }

    #[test]
    fn proxy_clawback_allocates_pro_rata_with_residue_to_fulfill() {
        // 入账 下单店 50 / 履约店 900，冲正 95 → 按比例 5/90 分摊
        let (o, f) = allocate_proxy_clawback(d(95.0), d(50.0), d(900.0));
        assert_eq!(o + f, d(95.0));
        assert_eq!(o, d(5.0));
        assert_eq!(f, d(90.0));
        // 两店入账为 0 → 全部归履约店（守恒兜底）
        assert_eq!(
            allocate_proxy_clawback(d(10.0), d(0.0), d(0.0)),
            (Decimal::ZERO, d(10.0))
        );
        // 冲正为 0 → 全 0
        assert_eq!(
            allocate_proxy_clawback(d(0.0), d(50.0), d(900.0)),
            (Decimal::ZERO, Decimal::ZERO)
        );
    }

    #[test]
    fn pay_channel_matches_java_resolver() {
        assert_eq!(resolve_pay_channel("wechatJsApi"), Some("wechat"));
        assert_eq!(resolve_pay_channel("WECHAT_H5"), Some("wechat"));
        assert_eq!(resolve_pay_channel("alipayApp"), Some("alipay"));
        assert_eq!(resolve_pay_channel("huifuPc"), Some("huifu"));
        // 拉卡拉一期平台统一收款、不分账
        assert_eq!(resolve_pay_channel("lakalaQr"), None);
        assert_eq!(resolve_pay_channel("balance"), None);
        assert_eq!(resolve_pay_channel(""), None);
    }

    #[test]
    fn net_on_settle_refund_offsets_online_first() {
        // 全额线上：余额份额 0 → 不动 shopMoney
        assert_eq!(shop_money_net_on_settle(d(100.0), d(100.0), d(0.0)), d(0));
        // 半线上：余额 50，退款 20 优先冲线上（online=50 ≥ 20）→ 余额净入 50
        assert_eq!(shop_money_net_on_settle(d(100.0), d(50.0), d(20.0)), d(50));
        // 退款 60 超出线上 50 → 余额再扣 10 → 净入 40
        assert_eq!(shop_money_net_on_settle(d(100.0), d(50.0), d(60.0)), d(40));
    }

    #[test]
    fn decr_on_refund_pro_rata_by_balance_share() {
        // 退款 30，线上 50/支付 100 → 余额分摊 15
        assert_eq!(shop_money_decr_on_refund(d(30.0), d(100.0), d(50.0)), d(15));
        assert_eq!(shop_money_decr_on_refund(d(0.0), d(100.0), d(50.0)), d(0));
        // 全线上 → 余额份额 0 不扣
        assert_eq!(shop_money_decr_on_refund(d(30.0), d(100.0), d(100.0)), d(0));
    }

    #[test]
    fn threshold_only_when_checked() {
        let cond: Value = serde_json::json!({
            "salesAmount": { "checked": true, "value": 1000 },
            "salesInviteUsers": { "checked": false, "value": 50 },
            "selfBuyAmount": { "checked": true, "value": 200.5 }
        });
        assert_eq!(condition_threshold(&cond, "salesAmount"), Some(d(1000.0)));
        assert_eq!(condition_threshold(&cond, "salesInviteUsers"), None);
        assert_eq!(
            condition_threshold(&cond, "selfBuyAmount"),
            Some(d(200.5))
        );
        assert_eq!(condition_threshold(&cond, "missing"), None);
    }
}
