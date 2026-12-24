//! 商品列表公开优惠标识。只展示活动条件，不代替用户领券或结算校验。
use crate::trade::order::{coupon_eligible_base, parse_send_range_data};
use nextrade_core::entities::{Coupon, Product, Promotion};
use nextrade_core::models::catalog::product::CardPromotion;
use nextrade_infrastructure::db::Repositories;
use rust_decimal::Decimal;
use std::collections::HashMap;

fn coupon_label(c: &Coupon) -> Option<String> {
    let min = c.min_order_amount.normalize();
    let cap = c.max_order_amount;
    let threshold = if min > Decimal::ZERO {
        format!("满{min}{}", if c.coupon_unit == 2 { "件" } else { "" })
    } else {
        String::new()
    };
    match c.coupon_type {
        1 if c.coupon_money > Decimal::ZERO => {
            let money = if cap > Decimal::ZERO {
                c.coupon_money.min(cap)
            } else {
                c.coupon_money
            }
            .normalize();
            Some(if threshold.is_empty() {
                format!("{money}元立减券")
            } else {
                format!("{threshold}减{money}")
            })
        }
        2 if c.coupon_discount > Decimal::ZERO && c.coupon_discount < Decimal::TEN => {
            let prefix = if threshold.is_empty() {
                "下单"
            } else {
                &threshold
            };
            Some(format!("{prefix}享{}折", c.coupon_discount.normalize()))
        }
        _ => None,
    }
}

fn best_coupon(p: &Product, offers: &[(&Coupon, Vec<i32>, String)]) -> Option<String> {
    let price = p.product_price;
    let mut best = Decimal::ZERO;
    let mut count = 0;
    let mut single = None;
    for (c, ids, label) in offers {
        let base = if c.coupon_unit == 2 {
            Decimal::ONE
        } else {
            price
        };
        if price <= Decimal::ZERO
            || base < c.min_order_amount
            || !covers(p, c.shop_id.unwrap_or(0), c.send_range, ids)
        {
            continue;
        }
        let amount = nextrade_core::models::trade::check::coupon_rule_discount(
            c.coupon_type,
            c.coupon_money,
            c.coupon_discount,
            c.max_order_amount,
            price,
        )
        .round_dp_with_strategy(2, rust_decimal::RoundingStrategy::MidpointAwayFromZero);
        if amount <= Decimal::ZERO {
            continue;
        }
        best = best.max(amount);
        count += 1;
        // 折扣券的整单上限不是单件优惠。只有触发封顶才改为显示实际减免。
        let capped = c.coupon_type == 2
            && c.max_order_amount > Decimal::ZERO
            && price * (Decimal::TEN - c.coupon_discount) / Decimal::TEN > c.max_order_amount;
        single = Some(
            if capped || (c.coupon_type == 1 && c.coupon_money > price) {
                format!("最高减{}", amount.normalize())
            } else {
                label.clone()
            },
        );
    }
    if count > 1 {
        Some(format!("最高减{}", best.normalize()))
    } else {
        single
    }
}

fn covers(p: &Product, shop: i32, range: i32, ids: &[i32]) -> bool {
    if range == 4 && ids.is_empty() {
        return false;
    }
    coupon_eligible_base(
        range,
        ids,
        shop,
        &[(p.product_id, p.brand_id, p.shop_id, Decimal::ONE)],
    ) == Some(Decimal::ONE)
}

fn public_activity(pr: &Promotion) -> bool {
    let empty =
        |s: &Option<String>| matches!(s.as_deref().unwrap_or("").trim(), "" | "null" | "[]" | "{}");
    matches!(pr.r#type, 4..=6)
        && pr.is_delete.unwrap_or(0) == 0
        && pr.is_available == Some(1)
        && pr.member_range == 0
        && empty(&pr.member_scope)
        && empty(&pr.sku_ids)
}

pub(super) async fn load(
    repos: &Repositories,
    products: &[Product],
) -> HashMap<i32, CardPromotion> {
    let mut result = HashMap::new();
    if products.is_empty() {
        return result;
    }
    let now = nextrade_common::utils::now_seconds();
    let mut shops: Vec<_> = products.iter().map(|p| p.shop_id).collect();
    shops.push(0);
    shops.sort_unstable();
    shops.dedup();
    let coupons = repos
        .marketing
        .coupon
        .card_coupons(&shops, now)
        .await
        .unwrap_or_else(|e| {
            tracing::warn!("商品卡优惠券查询失败: {e}");
            Vec::new()
        });
    let activities = repos
        .marketing
        .promotion
        .find_available(Some(&shops), now)
        .await
        .unwrap_or_else(|e| {
            tracing::warn!("商品卡活动查询失败: {e}");
            Vec::new()
        });
    let offers: Vec<_> = coupons
        .iter()
        .filter_map(|c| {
            Some((
                c,
                parse_send_range_data(&c.send_range_data),
                coupon_label(c)?,
            ))
        })
        .collect();
    let events: Vec<_> = activities
        .iter()
        .filter(|pr| public_activity(pr))
        .map(|pr| {
            (
                pr,
                parse_send_range_data(pr.range_data.as_deref().unwrap_or("")),
            )
        })
        .collect();
    let ids: Vec<_> = events
        .iter()
        .filter(|(pr, _)| pr.r#type != 6)
        .filter_map(|(pr, _)| pr.relation_id)
        .collect();
    let rules = if ids.is_empty() {
        vec![]
    } else {
        repos
            .marketing
            .product_promotion
            .card_rules(&ids)
            .await
            .unwrap_or_default()
    };
    let timed = if events.iter().any(|(pr, _)| pr.r#type == 6) {
        let product_ids: Vec<_> = products.iter().map(|p| p.product_id).collect();
        repos
            .marketing
            .time_discount
            .card_items(&product_ids, now)
            .await
            .unwrap_or_default()
    } else {
        vec![]
    };
    for p in products {
        let mut card = CardPromotion {
            coupon: best_coupon(p, &offers),
            ..Default::default()
        };
        for (pr, ids) in &events {
            if pr.shop_id != p.shop_id || !covers(p, pr.shop_id, pr.range.unwrap_or(0), ids) {
                continue;
            }
            if pr.r#type == 6 {
                if let Some(item) = timed.iter().find(|it| {
                    it.product_id == p.product_id
                        && Some(it.discount_id) == pr.relation_id
                        && matches!(
                            it.sku_ids.as_deref().unwrap_or("").trim(),
                            "" | "null" | "[]"
                        )
                }) {
                    let price =
                        crate::marketing::time_discount::TimeDiscountService::calc_discount_price(
                            p.product_price,
                            item.discount_type,
                            item.value,
                        );
                    if price < p.product_price {
                        card.discount = true;
                        if item.discount_type == 1 && item.value > Decimal::ZERO {
                            card.discount_label =
                                Some(format!("下单享{}折", item.value.normalize()));
                        }
                    }
                }
                continue;
            }
            let Some(rule) = rules
                .iter()
                .find(|r| Some(r.promotion_id) == pr.relation_id && r.shop_id == p.shop_id)
            else {
                continue;
            };
            let base = if rule.unit == 2 {
                Decimal::ONE
            } else {
                p.product_price
            };
            if base < rule.min_order_amount
                || !matches!(rule.limit_user_rank.trim(), "" | "[]" | "null")
            {
                continue;
            }
            let tiers: Vec<nextrade_core::models::marketing::product_promotion::PromotionTypeData> =
                serde_json::from_str(&rule.promotion_type_data).unwrap_or_default();
            let tier = tiers
                .iter()
                .filter(|t| t.min_amount.unwrap_or_default() <= base)
                .max_by_key(|t| t.min_amount);
            if !tiers.is_empty() && tier.is_none() {
                continue;
            }
            card.gift |= pr.r#type == 5;
            if pr.r#type == 4 {
                card.discount = true;
                if let Some(mut rate) = tier
                    .and_then(|t| t.reduce.as_deref())
                    .and_then(|v| v.parse::<Decimal>().ok())
                {
                    if rate < Decimal::ONE {
                        rate *= Decimal::TEN;
                    }
                    if rate > Decimal::ZERO && rate < Decimal::TEN {
                        card.discount_label = Some(format!("下单享{}折", rate.normalize()));
                    }
                }
            }
        }
        if card.coupon.is_some() || card.gift || card.discount {
            result.insert(p.product_id, card);
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn card_coupon_terms() {
        let mut c = Coupon {
            coupon_type: 2,
            coupon_discount: Decimal::from(9),
            ..Default::default()
        };
        assert_eq!(coupon_label(&c).as_deref(), Some("下单享9折"));
        c.coupon_type = 1;
        c.min_order_amount = Decimal::from(2000);
        c.coupon_money = Decimal::from(200);
        assert_eq!(coupon_label(&c).as_deref(), Some("满2000减200"));
        c.min_order_amount = Decimal::ZERO;
        assert_eq!(coupon_label(&c).as_deref(), Some("200元立减券"));
    }
    #[test]
    fn single_item_threshold_and_best_savings() {
        let mut p = Product {
            product_price: Decimal::new(99, 1),
            ..Default::default()
        };
        let high = Coupon {
            coupon_type: 1,
            min_order_amount: 2000.into(),
            coupon_money: 200.into(),
            ..Default::default()
        };
        let rate = Coupon {
            coupon_type: 2,
            coupon_discount: 9.into(),
            max_order_amount: 50.into(),
            ..Default::default()
        };
        let offers = [
            (&high, vec![], coupon_label(&high).unwrap()),
            (&rate, vec![], coupon_label(&rate).unwrap()),
        ];
        assert_eq!(best_coupon(&p, &offers[..1]), None);
        assert_eq!(best_coupon(&p, &offers).as_deref(), Some("下单享9折"));
        p.product_price = 600.into();
        assert_eq!(best_coupon(&p, &offers).as_deref(), Some("最高减50"));
        p.product_price = 2000.into();
        assert_eq!(best_coupon(&p, &offers).as_deref(), Some("最高减200"));
    }
    #[test]
    fn low_price_does_not_advertise_order_cap() {
        let p = Product {
            product_price: Decimal::new(298, 2),
            ..Default::default()
        };
        let c = Coupon {
            coupon_type: 2,
            coupon_discount: Decimal::new(95, 1),
            max_order_amount: 2000.into(),
            ..Default::default()
        };
        let offers = [(&c, vec![], coupon_label(&c).unwrap())];
        assert_eq!(best_coupon(&p, &offers).as_deref(), Some("下单享9.5折"));
    }

    #[test]
    fn card_scope() {
        let p = Product {
            product_id: 7,
            brand_id: 8,
            shop_id: 9,
            ..Default::default()
        };
        assert!(covers(&p, 0, 2, &[8]));
        assert!(covers(&p, 9, 3, &[7]));
        assert!(!covers(&p, 10, 0, &[]));
        assert!(!covers(&p, 9, 4, &[7]));
        assert!(!covers(&p, 9, 1, &[6]));
        let mut pr = Promotion {
            r#type: 5,
            is_available: Some(1),
            ..Default::default()
        };
        assert!(public_activity(&pr));
        pr.member_range = 1;
        assert!(!public_activity(&pr));
    }
}
