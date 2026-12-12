//! 费率快照写入（原版有·v6.0.1，`RecordRateServiceImpl` 对位）。
//!
//! 背景：结算链（[`crate::trade::settlement`]）一直按 v6 口径读
//! `record_rate.shop_service_fee` 扣平台服务费，但全仓无人写该表，
//! 费率恒为 0——分账设置里的 6 个费率字段（店铺/门店/供应商 ×
//! 通用服务费率/提现手续费率）保存落库后零消费。本模块补齐写入侧：
//!
//! - 订单提交成功后写订单费率快照（v6 `OrderCheckServiceImpl`
//!   提交末尾 `saveRecordRate(ORDER)`；拆单子单各写一行，结算按
//!   子单 `record_id` 读取）。店铺费率 = 类目规则加权（行金额
//!   `price × quantity` 按品类聚合，规则优先序：指定对象+品类 >
//!   排除对象+品类 > 全部+品类 > 全局通用费率；门店
//!   `shop_type = 2` 全局档取门店通用费率），供应商费率同构。
//!   无品类金额时回落全局档。加权结果保留 4 位（v6
//!   `divide(total, 4, HALF_UP)`）。
//! - 店铺提现申请创建后写提现费率快照（v6
//!   `ShopWithdrawServiceImpl#create` 线下提现写
//!   `SHOP_WITHDRAWAL`/`STORE_WITHDRAWAL`），提现 VO 的
//!   `handlingFee`/`handlingRate` 按快照重算（v6 `fillRecordRate`），
//!   与审核记账同一费率来源。
//!
//! 与 v6 的已知差异：
//! 1. 费率钳制 `0..=100`（我方改口径）：v6 不钳，负费率/超 100%
//!    配置会反向给商家送钱或扣穿本金；钳制是资金守卫。
//! 2. 快照写入失败不阻断下单/提现主链（记 error 日志）：v6 同事务
//!    失败整单回滚；NexTrade 下单链为多段 best-effort 结构，快照
//!    缺行时结算按 0 费率（现行行为），不因费率配置脏数据丢单。
//! 3. 不写 v6 的 `profit_sharing_rounding_to_platform` 列
//!    （NexTrade `record_rate` 表无此列，线上分账取整口径另有实现）。
//!
//! 存量默认值警告：种子 `storeGeneralServiceFeeRate` /
//! `storeWithdrawalFeeRate` / `supplierGeneralServiceFeeRate` /
//! `supplierWithdrawalFeeRate` 为 `10`（v6 pure/demo 种子同值，
//! 原版即如此）。接消费前该值零消费、无资金影响；接消费后若不
//! 处理，上线即按 10% 扣服务费/提现手续费。配套迁移
//! `0XX_rate_email_consume.sql` 将 6 个费率清零（等值现行资金
//! 行为），平台须在分账设置里按真实费率重新填写后才开始扣费。

use std::collections::HashMap;
use std::sync::Arc;

use rust_decimal::{Decimal, RoundingStrategy};
use nextrade_core::models::payment::statement::statement_type;
use nextrade_core::Result;
use nextrade_infrastructure::db::Repositories;

/// 全局费率配置 code（Java `SettingsEnum`）。
pub const CFG_STORE_GENERAL_SERVICE_FEE_RATE: &str = "storeGeneralServiceFeeRate";
pub const CFG_STORE_WITHDRAWAL_FEE_RATE: &str = "storeWithdrawalFeeRate";
pub const CFG_STOREFRONT_GENERAL_SERVICE_FEE_RATE: &str = "storefrontGeneralServiceFeeRate";
pub const CFG_STOREFRONT_WITHDRAWAL_FEE_RATE: &str = "storefrontWithdrawalFeeRate";
pub const CFG_SUPPLIER_GENERAL_SERVICE_FEE_RATE: &str = "supplierGeneralServiceFeeRate";
pub const CFG_SUPPLIER_WITHDRAWAL_FEE_RATE: &str = "supplierWithdrawalFeeRate";

const RATE_KEYS: [&str; 6] = [
    CFG_STORE_GENERAL_SERVICE_FEE_RATE,
    CFG_STORE_WITHDRAWAL_FEE_RATE,
    CFG_STOREFRONT_GENERAL_SERVICE_FEE_RATE,
    CFG_STOREFRONT_WITHDRAWAL_FEE_RATE,
    CFG_SUPPLIER_GENERAL_SERVICE_FEE_RATE,
    CFG_SUPPLIER_WITHDRAWAL_FEE_RATE,
];

/// 门店店铺类型（Java `ShopTypeEnum.STORE`）。
const SHOP_TYPE_STORE: i32 = 2;
/// 类目费率规则适用对象（Java `RuleTargetTypeEnum`）。
const TARGET_SHOP: i32 = 1;
const TARGET_VENDOR: i32 = 2;
/// 类目费率规则适用范围（Java `RuleScopeTypeEnum`）。
const SCOPE_ALL: i32 = 1;
const SCOPE_SPECIFIED: i32 = 2;
const SCOPE_EXCLUDE: i32 = 3;

/// 6 个全局费率（百分比数值，如 `10` 表示 10%）。
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct GlobalRates {
    pub store_service: Decimal,
    pub store_withdrawal: Decimal,
    pub storefront_service: Decimal,
    pub storefront_withdrawal: Decimal,
    pub supplier_service: Decimal,
    pub supplier_withdrawal: Decimal,
}

impl GlobalRates {
    /// 店铺全局服务费率：门店取门店档，其余取店铺档（v6 同口径）。
    #[must_use]
    pub fn shop_service_default(&self, shop_type: Option<i32>) -> Decimal {
        if shop_type == Some(SHOP_TYPE_STORE) {
            self.storefront_service
        } else {
            self.store_service
        }
    }

    /// 店铺全局提现手续费率：门店取门店档，其余取店铺档。
    #[must_use]
    pub fn shop_withdrawal_default(&self, shop_type: Option<i32>) -> Decimal {
        if shop_type == Some(SHOP_TYPE_STORE) {
            self.storefront_withdrawal
        } else {
            self.store_withdrawal
        }
    }
}

/// 费率钳制 0..=100（资金守卫，见模块头差异 1）。
#[must_use]
pub fn clamp_rate(rate: Decimal) -> Decimal {
    rate.clamp(Decimal::ZERO, Decimal::from(100))
}

/// 配置值解析：缺失/非法回 0（等值现行零消费行为），并钳制。
#[must_use]
pub fn parse_rate(raw: Option<&str>) -> Decimal {
    raw.and_then(|v| v.trim().parse::<Decimal>().ok())
        .map_or(Decimal::ZERO, clamp_rate)
}

/// 提现手续费 = 金额 × 费率%（v6 `handlingFee`，2 位 HALF_UP）。
#[must_use]
pub fn handling_fee(amount: Decimal, rate: Decimal) -> Decimal {
    if amount <= Decimal::ZERO {
        return Decimal::ZERO;
    }
    (amount * clamp_rate(rate) / Decimal::from(100))
        .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero)
}

/// 类目规则行（匹配用最小投影）。
#[derive(Debug, Clone)]
pub struct CategoryRule {
    pub id: i32,
    pub scope_type: i32,
    pub service_fee_rate: Decimal,
    pub category_ids: Vec<i32>,
    pub target_ids: Vec<i32>,
}

/// 单品类费率匹配（v6 `doMatchWithContext` 优先序）：
/// 指定对象+品类 > 排除对象+品类 > 全部+品类；无命中回 `None`
/// （调用方回落全局档）。同层多规则取首条（入参须按 id 升序，
/// 与 v6 列表顺序口径一致）。
#[must_use]
pub fn match_category_rate(
    rules: &[CategoryRule],
    target_id: i32,
    category_id: i32,
) -> Option<(i32, Decimal)> {
    for scope in [SCOPE_SPECIFIED, SCOPE_EXCLUDE, SCOPE_ALL] {
        for rule in rules.iter().filter(|r| r.scope_type == scope) {
            if !rule.category_ids.contains(&category_id) {
                continue;
            }
            let target_hit = rule.target_ids.contains(&target_id);
            let applies = match scope {
                SCOPE_SPECIFIED => target_hit,
                SCOPE_EXCLUDE => !target_hit,
                _ => true,
            };
            if applies {
                return Some((rule.id, clamp_rate(rule.service_fee_rate)));
            }
        }
    }
    None
}

/// 类目金额加权费率（v6：Σ(品类金额×费率)/Σ品类金额，4 位
/// HALF_UP；无品类金额回落 `default_rate`）。
/// `category_amounts` 为 (品类 id, 行金额合计)。
#[must_use]
pub fn weighted_rate(
    category_amounts: &[(i32, Decimal)],
    rules: &[CategoryRule],
    target_id: i32,
    default_rate: Decimal,
) -> Decimal {
    let total: Decimal = category_amounts.iter().map(|(_, amt)| *amt).sum();
    if total <= Decimal::ZERO {
        return clamp_rate(default_rate);
    }
    let mut weighted = Decimal::ZERO;
    for (category_id, amount) in category_amounts {
        let rate = match_category_rate(rules, target_id, *category_id)
            .map_or(default_rate, |(_, rate)| rate);
        weighted += *amount * clamp_rate(rate);
    }
    (weighted / total).round_dp_with_strategy(4, RoundingStrategy::MidpointAwayFromZero)
}

/// 费率快照服务。
pub struct RecordRateService {
    repos: Arc<Repositories>,
}

impl RecordRateService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    /// 读 6 个全局费率配置。
    async fn global_rates(&self) -> Result<GlobalRates> {
        let cfg = self.repos.trade.check.find_config_values(&RATE_KEYS).await?;
        Ok(GlobalRates {
            store_service: parse_rate(cfg.get(CFG_STORE_GENERAL_SERVICE_FEE_RATE).map(String::as_str)),
            store_withdrawal: parse_rate(cfg.get(CFG_STORE_WITHDRAWAL_FEE_RATE).map(String::as_str)),
            storefront_service: parse_rate(
                cfg.get(CFG_STOREFRONT_GENERAL_SERVICE_FEE_RATE).map(String::as_str),
            ),
            storefront_withdrawal: parse_rate(
                cfg.get(CFG_STOREFRONT_WITHDRAWAL_FEE_RATE).map(String::as_str),
            ),
            supplier_service: parse_rate(
                cfg.get(CFG_SUPPLIER_GENERAL_SERVICE_FEE_RATE).map(String::as_str),
            ),
            supplier_withdrawal: parse_rate(
                cfg.get(CFG_SUPPLIER_WITHDRAWAL_FEE_RATE).map(String::as_str),
            ),
        })
    }

    /// 启用中的类目费率规则（按适用对象类型，id 升序）。
    async fn category_rules(&self, target_type: i32) -> Result<Vec<CategoryRule>> {
        let rows: Vec<(i32, i32, Decimal)> = sqlx::query_as(
            "SELECT id, scope_type, service_fee_rate FROM category_service_fee_rule \
             WHERE target_type = $1 AND status = 1 AND deleted = 0 ORDER BY id ASC",
        )
        .bind(target_type)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        if rows.is_empty() {
            return Ok(Vec::new());
        }
        let rule_ids: Vec<i32> = rows.iter().map(|(id, _, _)| *id).collect();
        let cats: Vec<(i32, i32)> = sqlx::query_as(
            "SELECT rule_id, category_id FROM category_service_fee_rule_category \
             WHERE rule_id = ANY($1) AND deleted = 0",
        )
        .bind(&rule_ids)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let targets: Vec<(i32, i32)> = sqlx::query_as(
            "SELECT rule_id, target_id FROM category_service_fee_rule_target \
             WHERE rule_id = ANY($1) AND deleted = 0",
        )
        .bind(&rule_ids)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        let mut cat_map: HashMap<i32, Vec<i32>> = HashMap::new();
        for (rule_id, category_id) in cats {
            cat_map.entry(rule_id).or_default().push(category_id);
        }
        let mut target_map: HashMap<i32, Vec<i32>> = HashMap::new();
        for (rule_id, target_id) in targets {
            target_map.entry(rule_id).or_default().push(target_id);
        }
        Ok(rows
            .into_iter()
            .map(|(id, scope_type, service_fee_rate)| CategoryRule {
                id,
                scope_type,
                service_fee_rate,
                category_ids: cat_map.remove(&id).unwrap_or_default(),
                target_ids: target_map.remove(&id).unwrap_or_default(),
            })
            .collect())
    }

    /// 订单品类金额聚合：行金额 `price × quantity` 按商品品类合计
    /// （v6 同口径，不含全单级分摊优惠；无品类行不入聚合）。
    async fn category_amounts(&self, order_id: i32) -> Result<Vec<(i32, Decimal)>> {
        let rows: Vec<(i32, Decimal)> = sqlx::query_as(
            "SELECT p.category_id, COALESCE(SUM(oi.price * oi.quantity), 0) \
             FROM order_item oi JOIN product p ON p.product_id = oi.product_id \
             WHERE oi.order_id = $1 AND p.category_id > 0 \
             GROUP BY p.category_id",
        )
        .bind(order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rows)
    }

    /// 写一行费率快照。
    #[allow(clippy::too_many_arguments)]
    async fn insert_snapshot(
        &self,
        record_id: i32,
        record_type: i32,
        shop_id: i32,
        vendor_id: i32,
        shop_service_fee: Decimal,
        shop_withdrawal_fee: Decimal,
        rates: &GlobalRates,
        supplier_service_fee: Decimal,
        category_rate_details: Option<String>,
    ) -> Result<()> {
        sqlx::query(
            "INSERT INTO record_rate \
             (record_id, record_type, shop_service_fee, shop_withdrawal_fee, \
              storefront_service_fee, storefront_withdrawal_fee, \
              supplier_service_fee, supplier_withdrawal_fee, \
              category_rate_details, gmt_create, shop_id, vendor_id) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, \
                     to_char(now(), 'YYYY-MM-DD HH24:MI:SS'), $10, $11)",
        )
        .bind(record_id)
        .bind(record_type)
        .bind(shop_service_fee)
        .bind(shop_withdrawal_fee)
        .bind(rates.storefront_service)
        .bind(rates.storefront_withdrawal)
        .bind(supplier_service_fee)
        .bind(rates.supplier_withdrawal)
        .bind(category_rate_details)
        .bind(shop_id)
        .bind(vendor_id)
        .execute(self.pool())
        .await
        .map_err(db_err)?;
        Ok(())
    }

    /// 订单费率快照（父单 + 拆单子单逐单写；已存在快照的单跳过，
    /// 支付回调/重试不重复写——结算取最新一行，重复写同值无害但
    /// 费率配置中途变更会改写已下单口径，故以首次快照为准）。
    ///
    /// # Errors
    /// 数据库错误。调用方 best-effort：失败记日志不阻断下单。
    pub async fn save_order_record_rates(&self, order_id: i32) -> Result<()> {
        let orders: Vec<(i32, i32, Option<i32>)> = sqlx::query_as(
            "SELECT order_id, shop_id, vendor_id FROM \"order\" \
             WHERE order_id = $1 OR parent_order_id = $1 ORDER BY order_id ASC",
        )
        .bind(order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        if orders.is_empty() {
            return Ok(());
        }
        let rates = self.global_rates().await?;
        let shop_rules = self.category_rules(TARGET_SHOP).await?;
        let vendor_rules = self.category_rules(TARGET_VENDOR).await?;
        for (oid, shop_id, vendor_id) in orders {
            let vendor_id = vendor_id.unwrap_or(0);
            let exists: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM record_rate \
                 WHERE record_id = $1 AND record_type = $2)",
            )
            .bind(oid)
            .bind(statement_type::ORDER)
            .fetch_one(self.pool())
            .await
            .map_err(db_err)?;
            if exists {
                continue;
            }
            let shop_type: Option<i32> = if shop_id > 0 {
                sqlx::query_scalar("SELECT shop_type FROM shop WHERE shop_id = $1")
                    .bind(shop_id)
                    .fetch_optional(self.pool())
                    .await
                    .map_err(db_err)?
                    .flatten()
            } else {
                None
            };
            let amounts = self.category_amounts(oid).await?;
            let shop_fee = weighted_rate(
                &amounts,
                &shop_rules,
                shop_id,
                rates.shop_service_default(shop_type),
            );
            let supplier_fee = weighted_rate(
                &amounts,
                &vendor_rules,
                vendor_id,
                rates.supplier_service,
            );
            let details = if amounts.is_empty() {
                None
            } else {
                let rows: Vec<serde_json::Value> = amounts
                    .iter()
                    .map(|(category_id, amount)| {
                        let shop_match = match_category_rate(&shop_rules, shop_id, *category_id);
                        let vendor_match =
                            match_category_rate(&vendor_rules, vendor_id, *category_id);
                        serde_json::json!({
                            "categoryId": category_id,
                            "amount": amount.to_string(),
                            "shopServiceFeeRate": shop_match
                                .map_or(rates.shop_service_default(shop_type), |(_, r)| r)
                                .to_string(),
                            "supplierServiceFeeRate": vendor_match
                                .map_or(rates.supplier_service, |(_, r)| r)
                                .to_string(),
                            "matchedShopRuleId": shop_match.map(|(id, _)| id),
                            "matchedSupplierRuleId": vendor_match.map(|(id, _)| id),
                        })
                    })
                    .collect();
                Some(serde_json::Value::Array(rows).to_string())
            };
            self.insert_snapshot(
                oid,
                statement_type::ORDER,
                shop_id,
                vendor_id,
                shop_fee,
                rates.shop_withdrawal_default(shop_type),
                &rates,
                supplier_fee,
                details,
            )
            .await?;
        }
        Ok(())
    }

    /// 店铺提现费率快照（线下提现申请创建后调用；门店写
    /// `STORE_WITHDRAWAL`、店铺写 `SHOP_WITHDRAWAL`，读取侧两种
    /// 都认，见 [`Self::shop_withdrawal_fee_rate`]）。
    ///
    /// # Errors
    /// 数据库错误。调用方 best-effort。
    pub async fn save_withdraw_record_rate(&self, withdraw_id: i32, shop_id: i32) -> Result<()> {
        let rates = self.global_rates().await?;
        let shop_type: Option<i32> = sqlx::query_scalar(
            "SELECT shop_type FROM shop WHERE shop_id = $1",
        )
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?
        .flatten();
        let record_type = if shop_type == Some(SHOP_TYPE_STORE) {
            statement_type::STORE_WITHDRAWAL
        } else {
            statement_type::SHOP_WITHDRAWAL
        };
        self.insert_snapshot(
            withdraw_id,
            record_type,
            shop_id,
            0,
            rates.shop_service_default(shop_type),
            rates.shop_withdrawal_default(shop_type),
            &rates,
            rates.supplier_service,
            None,
        )
        .await
    }

    /// 提现手续费率（快照读取；无快照回 0，等值现行行为）。
    /// v6 `getShopWithdrawalFeeRate`：两种提现类型都认、取最新一行。
    ///
    /// # Errors
    /// 数据库错误。
    pub async fn shop_withdrawal_fee_rate(
        &self,
        withdraw_id: i32,
        shop_id: i32,
    ) -> Result<Decimal> {
        let rate: Option<Decimal> = sqlx::query_scalar(
            "SELECT shop_withdrawal_fee FROM record_rate \
             WHERE record_id = $1 AND record_type IN ($2, $3) AND shop_id = $4 \
             ORDER BY record_rate_id DESC LIMIT 1",
        )
        .bind(withdraw_id)
        .bind(statement_type::SHOP_WITHDRAWAL)
        .bind(statement_type::STORE_WITHDRAWAL)
        .bind(shop_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rate.map_or(Decimal::ZERO, clamp_rate))
    }
}

fn db_err(e: sqlx::Error) -> nextrade_core::Error {
    nextrade_core::Error::Internal(format!("费率快照数据库错误: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dec(v: &str) -> Decimal { v.parse().unwrap() }

    fn rule(id: i32, scope: i32, rate: Decimal, cats: &[i32], targets: &[i32]) -> CategoryRule {
        CategoryRule {
            id,
            scope_type: scope,
            service_fee_rate: rate,
            category_ids: cats.to_vec(),
            target_ids: targets.to_vec(),
        }
    }

    #[test]
    fn parse_rate_defaults_zero_and_clamps() {
        assert_eq!(parse_rate(None), Decimal::ZERO);
        assert_eq!(parse_rate(Some("")), Decimal::ZERO);
        assert_eq!(parse_rate(Some("abc")), Decimal::ZERO);
        assert_eq!(parse_rate(Some(" 5.5 ")), dec("5.5"));
        assert_eq!(parse_rate(Some("-3")), Decimal::ZERO);
        assert_eq!(parse_rate(Some("150")), dec("100"));
    }

    #[test]
    fn global_defaults_split_storefront() {
        let rates = GlobalRates {
            store_service: dec("10"),
            store_withdrawal: dec("1"),
            storefront_service: dec("5"),
            storefront_withdrawal: dec("0.5"),
            supplier_service: dec("8"),
            supplier_withdrawal: dec("2"),
        };
        assert_eq!(rates.shop_service_default(Some(1)), dec("10"));
        assert_eq!(rates.shop_service_default(Some(2)), dec("5"));
        assert_eq!(rates.shop_service_default(None), dec("10"));
        assert_eq!(rates.shop_withdrawal_default(Some(2)), dec("0.5"));
        assert_eq!(rates.shop_withdrawal_default(Some(3)), dec("1"));
    }

    #[test]
    fn category_match_priority_specified_exclude_all() {
        let rules = vec![
            rule(1, SCOPE_ALL, dec("3"), &[7], &[]),
            rule(2, SCOPE_EXCLUDE, dec("4"), &[7], &[99]),
            rule(3, SCOPE_SPECIFIED, dec("6"), &[7], &[42]),
        ];
        // 指定对象命中最高优先
        assert_eq!(match_category_rate(&rules, 42, 7), Some((3, dec("6"))));
        // 非指定对象走排除层（未被排除）
        assert_eq!(match_category_rate(&rules, 43, 7), Some((2, dec("4"))));
        // 被排除对象回落全部层
        assert_eq!(match_category_rate(&rules, 99, 7), Some((1, dec("3"))));
        // 品类不命中无规则
        assert_eq!(match_category_rate(&rules, 42, 8), None);
    }

    #[test]
    fn weighted_rate_amount_weighted_four_dp() {
        let rules = vec![rule(1, SCOPE_SPECIFIED, dec("10"), &[1], &[42])];
        // 品类1 金额300 费率10，品类2 金额100 回落全局5
        // (300*10 + 100*5) / 400 = 8.75
        let amounts = vec![(1, dec("300")), (2, dec("100"))];
        assert_eq!(weighted_rate(&amounts, &rules, 42, dec("5")), dec("8.75"));
        // 无品类金额回落全局
        assert_eq!(weighted_rate(&[], &rules, 42, dec("5")), dec("5"));
        // 全零费率恒 0（迁移清零后的等值现行行为）
        assert_eq!(weighted_rate(&amounts, &[], 42, Decimal::ZERO), Decimal::ZERO);
    }

    #[test]
    fn handling_fee_half_up_two_dp() {
        assert_eq!(handling_fee(dec("1000"), dec("10")), dec("100"));
        assert_eq!(handling_fee(dec("33.33"), dec("10")), dec("3.33"));
        assert_eq!(handling_fee(dec("0"), dec("10")), Decimal::ZERO);
        assert_eq!(handling_fee(dec("100"), Decimal::ZERO), Decimal::ZERO);
    }
}
