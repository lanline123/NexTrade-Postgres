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
            let limit = if cap > Decimal::ZERO {
                format!("，最高减{}", cap.normalize())
            } else {
                String::new()
            };
            Some(format!(
                "{prefix}享{}折{limit}",
                c.coupon_discount.normalize()
            ))
        }
        _ => None,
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
    for p in products {
        let mut card = CardPromotion::default();
        // 同等条件下沿用查询的新券优先顺序，优先显示单件达到门槛的券。
        card.coupon = offers
            .iter()
            .filter(|(c, ids, _)| covers(p, c.shop_id.unwrap_or(0), c.send_range, ids))
            .min_by_key(|(c, _, _)| {
                c.min_order_amount
                    > if c.coupon_unit == 2 {
                        Decimal::ONE
                    } else {
                        p.product_price
                    }
            })
            .map(|(_, _, label)| label.clone());
        for (pr, ids) in &events {
            if pr.shop_id != p.shop_id || !covers(p, pr.shop_id, pr.range.unwrap_or(0), ids) {
                continue;
            }
            card.gift |= pr.r#type == 5;
            card.discount |= matches!(pr.r#type, 4 | 6);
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
