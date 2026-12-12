//! 购物车数量/优惠券试算域服务（trade::cart_summary）。
//!
//! - `get_count`：完整 DB 实现（`SUM(quantity)`，排除代客下单购物车）。
//! - `get_coupon_discount`：购物车优惠券试算，与结算页 `calc_coupons`
//!   及下单实算同源——活动价基数行 + `coupon_eligible_base` 范围过滤
//!   + `coupon_rule_discount` 折扣（R6 对齐，此前 range=1 按分类、
//!   基数按购物车原价、不看店铺范围、折扣不封顶，与结算不一致）。

use std::sync::Arc;

use rust_decimal::Decimal;
use nextrade_core::models::trade::cart_summary::{
    validate_coupon_id, CartCouponDiscountVO,
};
use nextrade_core::models::trade::check::coupon_rule_discount;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::trade::cart_summary::CartSummaryRepository;
use nextrade_infrastructure::db::Repositories;

/// 试算折扣额：达到门槛（与结算页同一判定 `base >= min_order_amount`
/// 且基数 > 0）时与结算/下单逐分一致，走 `coupon_rule_discount`
/// （折扣券几折、满减券面额、`max_order_amount` 封顶、不超基数）；
/// 未达门槛时返回预期抵扣供前端提示「还需 X 即可立减 Y」——满减券
/// 为面额（受上限封顶），折扣券按当前基数试算。未知适用范围或
/// 已删除券（`base = None`，结算进不可用列、下单拒绝）试算恒 0。
fn trial_discount(
    coupon_type: i32,
    coupon_money: Decimal,
    coupon_discount: Decimal,
    max_order_amount: Decimal,
    min_order_amount: Decimal,
    base: Option<Decimal>,
) -> Decimal {
    let Some(base) = base else {
        return Decimal::ZERO;
    };
    if base > Decimal::ZERO && base >= min_order_amount {
        return coupon_rule_discount(
            coupon_type,
            coupon_money,
            coupon_discount,
            max_order_amount,
            base,
        );
    }
    if coupon_type == 2 {
        coupon_rule_discount(
            coupon_type,
            coupon_money,
            coupon_discount,
            max_order_amount,
            base,
        )
    } else if max_order_amount > Decimal::ZERO {
        coupon_money.min(max_order_amount).max(Decimal::ZERO)
    } else {
        coupon_money.max(Decimal::ZERO)
    }
}

/// 购物车汇总服务。
pub struct CartSummaryService {
    repos: Arc<Repositories>,
}

impl CartSummaryService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 本域仓储（NESTED：`self.repos.trade.cart_summary`）。
    #[must_use]
    pub fn repo(&self) -> &CartSummaryRepository {
        &self.repos.trade.cart_summary
    }

    /// 购物车数量（Java `getCount`）。
    pub async fn get_count(&self, user_id: i32, shop_id: Option<i32>) -> Result<i32> {
        let total = self.repo().sum_quantity(user_id, shop_id).await?;
        Ok(i32::try_from(total).unwrap_or(i32::MAX))
    }

    /// 优惠券试算（Java `CartServiceImpl#getCouponDiscount`）。
    ///
    /// 【我方修复·R6】与结算页 `calc_coupons`/下单实算同口径：
    /// 勾选行按活动价 + 附加价 × 数量构成范围基数行（结算
    /// `build_check` 同构），基数走 `coupon_eligible_base`
    /// （店铺范围 × 商品范围：send_range 0 全部 / 1·3 指定商品 /
    /// 2 指定品牌 / 4 排除商品，未知取值或已删除券基数 0 折扣 0），
    /// 折扣走 `coupon_rule_discount`。`product_price` 返回范围内
    /// 基数（前端与门槛比较），`quantity_count` 为范围内件数。
    pub async fn get_coupon_discount(
        &self,
        user_id: i32,
        coupon_id: Option<i32>,
    ) -> Result<CartCouponDiscountVO> {
        let coupon_id = validate_coupon_id(coupon_id).map_err(Error::Validation)?;
        let coupon = self
            .repos
            .marketing
            .coupon
            .find_by_id(coupon_id)
            .await?
            .ok_or_else(|| Error::NotFound("优惠券不存在".into()))?;

        let carts: Vec<_> = self
            .repos
            .trade
            .cart
            .find_by_user(user_id, None)
            .await?
            .into_iter()
            .filter(|c| c.is_checked())
            .collect();

        // 范围基数行与结算页 build_check 同构同价：活动价
        // （秒杀/拼团/限时/满减）+ 附加价 × 数量。
        let mut product_ids: Vec<i32> = Vec::new();
        for cart in &carts {
            if !product_ids.contains(&cart.product_id) {
                product_ids.push(cart.product_id);
            }
        }
        let products = super::check::load_products(&self.repos, &product_ids).await?;
        let skus = super::cart::load_cart_skus(&self.repos, &carts).await?;
        let now = nextrade_common::utils::now_seconds() as i32;
        let pricing = super::check::price_cart_activities(
            &self.repos,
            user_id,
            &carts,
            &products,
            &skus,
            now,
            None,
        )
        .await?;
        let scope_lines: Vec<(i32, i32, i32, Decimal)> = carts
            .iter()
            .map(|cart| {
                let price = pricing
                    .prices
                    .get(&cart.cart_id)
                    .copied()
                    .unwrap_or_default()
                    + super::cart::cart_extra_price(cart);
                (
                    cart.product_id,
                    products.get(&cart.product_id).map(|p| p.brand_id).unwrap_or(0),
                    cart.shop_id,
                    price * Decimal::from(cart.quantity.max(1)),
                )
            })
            .collect();

        let shop_id = coupon.shop_id.unwrap_or(0);
        let range_data = super::order::parse_send_range_data(&coupon.send_range_data);
        let base = super::order::coupon_eligible_base(
            coupon.send_range,
            &range_data,
            shop_id,
            &scope_lines,
        );
        // 已删除券结算进不可用列、下单拒绝，试算同恒 0。
        let base = if coupon.is_delete == Some(1) { None } else { base };

        // 范围内件数：逐行以哨兵小计 1 过同一基数函数判定是否
        // 在范围内（零价行小计为 0 无法区分不在范围与范围内零价），
        // 不另写一份范围判定与结算分叉。未知范围/已删除券恒 0。
        let quantity_count: i32 = if base.is_none() {
            0
        } else {
            carts
                .iter()
                .zip(scope_lines.iter())
                .filter(|(_, line)| {
                    super::order::coupon_eligible_base(
                        coupon.send_range,
                        &range_data,
                        shop_id,
                        &[(line.0, line.1, line.2, Decimal::ONE)],
                    ) == Some(Decimal::ONE)
                })
                .map(|(cart, _)| cart.quantity.max(1))
                .sum()
        };

        let discount_money = trial_discount(
            coupon.coupon_type,
            coupon.coupon_money,
            coupon.coupon_discount,
            coupon.max_order_amount,
            coupon.min_order_amount,
            base,
        );

        let min_order_amount = if coupon.reduce_type == 2 {
            Decimal::ZERO
        } else {
            coupon.min_order_amount
        };

        Ok(CartCouponDiscountVO {
            min_order_amount: Some(min_order_amount),
            coupon_money: Some(coupon.coupon_money),
            coupon_unit: Some(coupon.coupon_unit),
            product_price: Some(base.unwrap_or_default()),
            quantity_count: Some(quantity_count),
            discount_money: Some(discount_money),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dec(v: i64) -> Decimal {
        Decimal::from(v)
    }

    #[test]
    fn coupon_id_validation_check() {
        assert!(validate_coupon_id(None).is_err());
        assert_eq!(validate_coupon_id(Some(5)).unwrap(), 5);
    }

    /// 【我方修复·R6】试算必须与结算同源：源码钉死基数行走活动价
    /// 定价、范围走 coupon_eligible_base + parse_send_range_data、
    /// 折扣走 coupon_rule_discount，不得回退原价/分类口径。
    #[test]
    fn cart_trial_uses_settlement_eligible_base() {
        let src = include_str!("cart_summary.rs");
        let start = src
            .find("pub async fn get_coupon_discount")
            .expect("get_coupon_discount 必须存在");
        let end = src[start..]
            .find("#[cfg(test)]")
            .map(|i| start + i)
            .unwrap_or(src.len());
        let body = &src[start..end];
        for needle in [
            "price_cart_activities",
            "cart_extra_price",
            "parse_send_range_data",
            "coupon_eligible_base",
            "trial_discount",
        ] {
            assert!(body.contains(needle), "试算必须走 {needle}");
        }
        for banned in ["original_price", "market_price", "category_id"] {
            assert!(!body.contains(banned), "试算不得再用旧口径 {banned}");
        }
    }

    /// 两面一致：同一基数下试算折扣 = 结算 coupon_rule_discount；
    /// send_range 1 按指定商品（非分类）、店铺范围过滤、未知范围
    /// 恒 0，与 calc_coupons/下单同一判定。
    #[test]
    fn cart_trial_matches_settlement_discount() {
        // 范围基数：指定商品券（range=1）只计商品 10 行、店铺券
        // 只计本店行——与结算 scope_lines 同构输入。
        let lines = [
            (10, 1, 7, dec(50)),
            (11, 1, 7, dec(50)),
            (10, 1, 8, dec(30)),
        ];
        let base = super::super::order::coupon_eligible_base(1, &[10], 7, &lines);
        assert_eq!(base, Some(dec(50)));
        // 9 折券、门槛 60：基数 50 未达门槛，预期抵扣按基数试算 5。
        assert_eq!(
            trial_discount(2, Decimal::ZERO, dec(9), Decimal::ZERO, dec(60), base),
            dec(5)
        );
        // 基数达门槛：与结算 coupon_rule_discount 逐分一致（含封顶）。
        let base = Some(dec(200));
        assert_eq!(
            trial_discount(2, Decimal::ZERO, dec(9), dec(15), dec(60), base),
            coupon_rule_discount(2, Decimal::ZERO, dec(9), dec(15), dec(200))
        );
        assert_eq!(
            trial_discount(2, Decimal::ZERO, dec(9), dec(15), dec(60), base),
            dec(15)
        );
        // 满减券达门槛不超基数；未达门槛预期抵扣为面额（受上限封顶）。
        assert_eq!(
            trial_discount(1, dec(30), Decimal::ZERO, Decimal::ZERO, dec(20), Some(dec(25))),
            dec(25)
        );
        assert_eq!(
            trial_discount(1, dec(30), Decimal::ZERO, dec(10), dec(100), Some(dec(25))),
            dec(10)
        );
        // 未知适用范围：结算不可用/下单拒绝，试算恒 0。
        let unknown = super::super::order::coupon_eligible_base(9, &[], 0, &lines);
        assert_eq!(unknown, None);
        assert_eq!(
            trial_discount(1, dec(30), Decimal::ZERO, Decimal::ZERO, Decimal::ZERO, unknown),
            Decimal::ZERO
        );
    }
}
