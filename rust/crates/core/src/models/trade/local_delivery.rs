//! 门店同城配送配置的计费口径（纯逻辑，我方新增接线）。
//!
//! 配置面（`shop_local_delivery_config` 的 `base_delivery_fee` /
//! `min_order_amount` / `distance_pricing_enabled` 与距离溢价行
//! `shop_local_delivery_distance_pricing`）为原版有，后台配置页文案
//! 早已宣称「未开启叠加溢价时统一基础运费」「最终费用 = 基础运费
//! + 叠加溢价」「订单商品优惠前金额低于起送价不能下单」，但结算/
//! 下单链此前从未消费这两个字段（同城运费全部来自运费模板）。本
//! 模块把文案口径落成纯函数，服务层（`services::trade::check`）在
//! 同城配送（delivery_type / shipping_method = 3）时消费：
//!
//! - 基础运费：`base_delivery_fee > 0` 才接管该店同城运费（替换
//!   运费模板结果）；为 0/未配时逐字沿用运费模板，存量行为不变。
//! - 叠加溢价：仅 `distance_pricing_enabled = 1` 时在基础运费上
//!   按买家地址→门店距离加收；距离未知（地址/门店无坐标）时溢价
//!   记 0，只收基础运费，不阻断下单。
//! - 起送价：`min_order_amount > 0` 且该店商品金额低于起送价时
//!   给出差额；结算页据此下发 `isNotReachMinOrderAmount` /
//!   `minOrderAmountDiff`（H5 已有「还差 ¥X 就能起送」提示与提交
//!   禁用），下单时硬拦截。比对基数由平台配置
//!   `intraCityMinOrderAmountBasis` 决定（原版 v5.8.63 起有此
//!   设置，我方补齐并增第三档保现行默认，见
//!   [`min_order_basis_amount`]）：1=券后金额、2=商品原价、
//!   3=活动价且优惠券/积分抵扣前（现行口径，默认）。起送价金额
//!   本身仍来自门店 `shop_local_delivery_config.min_order_amount`，
//!   本设置只变计算基数，不变金额来源。
//! - 半径硬拦截（我方新增，用户 2026-12-13 裁定；v6 不拦截）：
//!   同城下单时距离可证超过门店半径则拒绝，商家可开「超距也
//!   接」豁免，见 [`radius_guard_rejects`]。

use rust_decimal::Decimal;

/// 距离溢价规则行：（起算门槛 km，计价单位 km，每单位加价 元），
/// 与 `shop_local_delivery_distance_pricing` 三列一一对应。
pub type DistancePricingRule = (Decimal, Decimal, Decimal);

/// 距离溢价：取「门槛被距离超过」的最高一档计价——超出门槛的
/// 距离按计价单位向上取整累加。无命中档位、单位或加价非正时
/// 溢价为 0（不猜测、不报错，与运费模板规则不完整时的处理同级）。
#[must_use]
pub fn distance_surcharge(rules: &[DistancePricingRule], distance_km: Decimal) -> Decimal {
    let mut best: Option<&DistancePricingRule> = None;
    for rule in rules {
        if distance_km > rule.0 && best.map_or(true, |b| rule.0 >= b.0) {
            best = Some(rule);
        }
    }
    let Some((threshold, unit, fee)) = best else {
        return Decimal::ZERO;
    };
    if *unit <= Decimal::ZERO || *fee <= Decimal::ZERO {
        return Decimal::ZERO;
    }
    let units = ((distance_km - *threshold) / *unit).ceil();
    (units * *fee).max(Decimal::ZERO)
}

/// 同城单店配送费 = 基础运费 +（开启叠加溢价时）距离溢价。
/// `distance_km` 为 None（坐标缺失）时溢价记 0。
#[must_use]
pub fn local_delivery_fee(
    base_fee: Decimal,
    distance_pricing_enabled: bool,
    rules: &[DistancePricingRule],
    distance_km: Option<Decimal>,
) -> Decimal {
    let mut fee = base_fee.max(Decimal::ZERO);
    if distance_pricing_enabled {
        if let Some(km) = distance_km {
            fee += distance_surcharge(rules, km);
        }
    }
    fee
}

/// 起送价计算口径配置键（`config.biz_code`，与原版
/// `SettingsEnum.INTRA_CITY_MIN_ORDER_AMOUNT_BASIS` 同名，v5.8.63）。
pub const CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS: &str = "intraCityMinOrderAmountBasis";

/// 口径 1（原版）：券后金额——活动价计价的店铺商品金额扣除分摊到
/// 该店的优惠券抵扣后判断（积分/礼品卡/余额/运费/税不扣，原版
/// 文案只言优惠券）。
pub const MIN_ORDER_BASIS_AFTER_COUPON: i32 = 1;
/// 口径 2（原版）：商品原价——按商品/SKU 原价（+附加属性价）合计
/// 判断，会员价、促销活动、优惠券均不参与起送门槛。
pub const MIN_ORDER_BASIS_ORIGINAL_PRICE: i32 = 2;
/// 口径 3（我方新增档）：活动价计价、优惠券/积分抵扣前——即本
/// 设置补齐前的现行固定口径，设为默认使存量行为不变。原版只有
/// 1/2 两档且默认 1，两档均不等价现行，故增此档（改口径明示）。
pub const MIN_ORDER_BASIS_ACTIVITY_BEFORE_COUPON: i32 = 3;
/// 缺省口径 = 现行口径（配置缺失/非法时回落，绝不静默切到原版
/// 默认 1 而改变存量下单门槛）。
pub const MIN_ORDER_BASIS_DEFAULT: i32 = MIN_ORDER_BASIS_ACTIVITY_BEFORE_COUPON;

/// 解析配置值：仅 1/2/3 为合法档位，其余（缺失/空/非法/越界）
/// 一律回落默认档 3。
#[must_use]
pub fn parse_min_order_amount_basis(raw: Option<&str>) -> i32 {
    match raw.map(str::trim).and_then(|v| v.parse::<i32>().ok()) {
        Some(
            v @ (MIN_ORDER_BASIS_AFTER_COUPON
            | MIN_ORDER_BASIS_ORIGINAL_PRICE
            | MIN_ORDER_BASIS_ACTIVITY_BEFORE_COUPON),
        ) => v,
        _ => MIN_ORDER_BASIS_DEFAULT,
    }
}

/// 后台保存时的严格校验：仅 1/2/3 放行，其余返回 None 由调用方
/// 报错（不静默纠正管理员输入）。
#[must_use]
pub fn normalize_min_order_amount_basis(value: i64) -> Option<i32> {
    match value {
        1 => Some(MIN_ORDER_BASIS_AFTER_COUPON),
        2 => Some(MIN_ORDER_BASIS_ORIGINAL_PRICE),
        3 => Some(MIN_ORDER_BASIS_ACTIVITY_BEFORE_COUPON),
        _ => None,
    }
}

/// 按口径取单店起送价比对基数。入参均为同一店铺口径：
/// - `activity_amount`：活动价计价店铺商品金额（结算页
///   `store_amounts`，含附加属性价，优惠券/积分抵扣前）；
/// - `original_amount`：商品/SKU 原价（+附加属性价）合计；
/// - `coupon_amount`：已选优惠券分摊到该店的抵扣额（店铺券归
///   店、平台券按店铺商品金额比例分摊，与结算试算同分摊）。
/// 券后基数下限为 0（券额不超商品额时本就不为负，防御性封底）。
#[must_use]
pub fn min_order_basis_amount(
    basis: i32,
    activity_amount: Decimal,
    original_amount: Decimal,
    coupon_amount: Decimal,
) -> Decimal {
    match basis {
        MIN_ORDER_BASIS_AFTER_COUPON => (activity_amount - coupon_amount).max(Decimal::ZERO),
        MIN_ORDER_BASIS_ORIGINAL_PRICE => original_amount,
        // 3 与一切未知值同现行口径（parse 已收敛，此处再兜底）
        _ => activity_amount,
    }
}

/// 起送价差额：配置起送价为正且店铺商品金额未达时返回还差金额，
/// 其余情况（未配/已达，含恰好等于起送价）返回 None。
#[must_use]
pub fn min_order_shortfall(shop_amount: Decimal, min_order_amount: Decimal) -> Option<Decimal> {
    if min_order_amount > Decimal::ZERO && shop_amount < min_order_amount {
        Some(min_order_amount - shop_amount)
    } else {
        None
    }
}

/// 同城配送半径下单硬拦截是否适用（我方新增，用户 2026-12-13
/// 裁定收紧；v6 下单不拦截半径、仅展示/溢价）：仅同城配送
/// （delivery_type / shipping_method = 3）且非 POS、非送礼物时
/// 适用；自提（2）/快递物流（1）不拦，POS 恒自提、送礼物单
/// 由领取环节定址，均不拦。
#[must_use]
pub fn radius_guard_applies(shipping_method: i32, pos_mode: bool, gift_mode: bool) -> bool {
    shipping_method == 3 && !pos_mode && !gift_mode
}

/// 单店半径守卫判定（我方新增）：返回 true 表示拒绝下单。
///
/// 拦截条件须同时满足：同城配送已开启、商家未开启「超距也接」
/// （`allow_over_range_delivery != 1`，默认 0 = 拦截）、半径
/// 已配置且 > 0、距离可判且严格大于半径（恰在半径上放行，
/// 与 `inLocalDeliveryRange` 的 `distance <= radius` 同界）。
/// 无定位/无门店坐标（`distance_m = None`）、无半径配置
/// （半径 <= 0）、同城未开启一律放行不误拦——与结算展示面
/// 「距离不可判按超出范围标识」的展示口径不同：展示从严提示、
/// 下单拦截只对可证超距者生效，避免坐标缺失的存量地址/门店
/// 被整体误杀。距离与距离溢价计价共用同一 Haversine 计算
/// （服务层 `local_delivery_distance_meters`），不另算一套。
#[must_use]
pub fn radius_guard_rejects(
    enabled: i32,
    allow_over_range_delivery: i32,
    delivery_radius_m: Decimal,
    distance_m: Option<Decimal>,
) -> bool {
    if enabled != 1 || allow_over_range_delivery == 1 {
        return false;
    }
    if delivery_radius_m <= Decimal::ZERO {
        return false;
    }
    matches!(distance_m, Some(d) if d > delivery_radius_m)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::str::FromStr;

    fn d(s: &str) -> Decimal {
        Decimal::from_str(s).unwrap()
    }

    #[test]
    fn surcharge_below_threshold_is_zero() {
        let rules = vec![(d("3"), d("1"), d("2"))];
        assert_eq!(distance_surcharge(&rules, d("2.9")), Decimal::ZERO);
        assert_eq!(distance_surcharge(&rules, d("3")), Decimal::ZERO);
        assert_eq!(distance_surcharge(&[], d("10")), Decimal::ZERO);
    }

    #[test]
    fn surcharge_rounds_up_partial_units() {
        let rules = vec![(d("3"), d("1"), d("2"))];
        // 超出 0.1km 按 1 个单位计
        assert_eq!(distance_surcharge(&rules, d("3.1")), d("2"));
        // 超出恰好 2km 按 2 个单位计
        assert_eq!(distance_surcharge(&rules, d("5")), d("4"));
        // 超出 2.01km 按 3 个单位计
        assert_eq!(distance_surcharge(&rules, d("5.01")), d("6"));
    }

    #[test]
    fn surcharge_picks_highest_matching_tier() {
        let rules = vec![(d("3"), d("1"), d("2")), (d("10"), d("2"), d("3"))];
        // 12km 命中 10km 档：超出 2km / 单位 2km = 1 单位 × 3 元
        assert_eq!(distance_surcharge(&rules, d("12")), d("3"));
        // 5km 只命中 3km 档
        assert_eq!(distance_surcharge(&rules, d("5")), d("4"));
    }

    #[test]
    fn surcharge_incomplete_rule_is_zero() {
        let rules = vec![(d("3"), d("0"), d("2"))];
        assert_eq!(distance_surcharge(&rules, d("9")), Decimal::ZERO);
        let rules = vec![(d("3"), d("1"), d("0"))];
        assert_eq!(distance_surcharge(&rules, d("9")), Decimal::ZERO);
    }

    #[test]
    fn fee_is_base_plus_surcharge_only_when_pricing_enabled() {
        let rules = vec![(d("3"), d("1"), d("2"))];
        assert_eq!(
            local_delivery_fee(d("5"), false, &rules, Some(d("9"))),
            d("5")
        );
        assert_eq!(
            local_delivery_fee(d("5"), true, &rules, Some(d("5"))),
            d("9")
        );
        // 距离未知：只收基础运费
        assert_eq!(local_delivery_fee(d("5"), true, &rules, None), d("5"));
        // 基础运费为 0 且未开溢价：0（服务层据此不接管，沿用模板）
        assert_eq!(
            local_delivery_fee(Decimal::ZERO, false, &rules, Some(d("9"))),
            Decimal::ZERO
        );
    }

    #[test]
    fn basis_parse_defaults_to_current_activity_basis() {
        assert_eq!(parse_min_order_amount_basis(Some("1")), 1);
        assert_eq!(parse_min_order_amount_basis(Some(" 2 ")), 2);
        assert_eq!(parse_min_order_amount_basis(Some("3")), 3);
        // 缺失/非法/越界回落现行口径 3，不切原版默认 1
        assert_eq!(parse_min_order_amount_basis(None), 3);
        assert_eq!(parse_min_order_amount_basis(Some("")), 3);
        assert_eq!(parse_min_order_amount_basis(Some("0")), 3);
        assert_eq!(parse_min_order_amount_basis(Some("4")), 3);
        assert_eq!(parse_min_order_amount_basis(Some("abc")), 3);
        assert_eq!(normalize_min_order_amount_basis(1), Some(1));
        assert_eq!(normalize_min_order_amount_basis(2), Some(2));
        assert_eq!(normalize_min_order_amount_basis(3), Some(3));
        assert_eq!(normalize_min_order_amount_basis(0), None);
        assert_eq!(normalize_min_order_amount_basis(4), None);
    }

    #[test]
    fn basis_amount_three_bases() {
        // 原价 100、活动价 80、券分摊 30、起送价 60
        let (activity, original, coupon) = (d("80"), d("100"), d("30"));
        // 1 券后：80-30=50 < 60 差 10
        assert_eq!(min_order_basis_amount(1, activity, original, coupon), d("50"));
        assert_eq!(
            min_order_shortfall(min_order_basis_amount(1, activity, original, coupon), d("60")),
            Some(d("10"))
        );
        // 2 原价：100 >= 60 放行（会员价/促销/券不参与）
        assert_eq!(min_order_basis_amount(2, activity, original, coupon), d("100"));
        assert_eq!(
            min_order_shortfall(min_order_basis_amount(2, activity, original, coupon), d("60")),
            None
        );
        // 3 现行：活动价券前 80 >= 60 放行
        assert_eq!(min_order_basis_amount(3, activity, original, coupon), d("80"));
        assert_eq!(
            min_order_shortfall(min_order_basis_amount(3, activity, original, coupon), d("60")),
            None
        );
        // 未知档同现行口径；券额超活动价时券后基数封底 0
        assert_eq!(min_order_basis_amount(9, activity, original, coupon), d("80"));
        assert_eq!(min_order_basis_amount(1, d("20"), original, d("30")), Decimal::ZERO);
    }

    #[test]
    fn basis_boundary_equal_to_minimum_passes_all_bases() {
        // 三口径基数恰好等于起送价 60 均放行（差额 None）
        assert_eq!(
            min_order_shortfall(min_order_basis_amount(1, d("90"), d("100"), d("30")), d("60")),
            None
        );
        assert_eq!(
            min_order_shortfall(min_order_basis_amount(2, d("40"), d("60"), d("10")), d("60")),
            None
        );
        assert_eq!(
            min_order_shortfall(min_order_basis_amount(3, d("60"), d("100"), d("30")), d("60")),
            None
        );
        // 差一分仍拦截
        assert_eq!(
            min_order_shortfall(min_order_basis_amount(1, d("89.99"), d("100"), d("30")), d("60")),
            Some(d("0.01"))
        );
    }

    #[test]
    fn radius_guard_applies_only_to_local_delivery() {
        // 同城（3）适用；自提（2）/快递物流（1）不拦
        assert!(radius_guard_applies(3, false, false));
        assert!(!radius_guard_applies(2, false, false));
        assert!(!radius_guard_applies(1, false, false));
        // POS / 送礼物不拦
        assert!(!radius_guard_applies(3, true, false));
        assert!(!radius_guard_applies(3, false, true));
    }

    #[test]
    fn radius_guard_rejects_only_proven_over_range() {
        // 超距 + 开关关（默认）→ 拒
        assert!(radius_guard_rejects(1, 0, d("3000"), Some(d("3000.01"))));
        // 商家开「超距也接」→ 放行
        assert!(!radius_guard_rejects(1, 1, d("3000"), Some(d("9000"))));
        // 无定位（距离不可判）→ 放行不误拦
        assert!(!radius_guard_rejects(1, 0, d("3000"), None));
        // 无半径配置（0/负）→ 放行
        assert!(!radius_guard_rejects(1, 0, Decimal::ZERO, Some(d("9000"))));
        assert!(!radius_guard_rejects(1, 0, d("-1"), Some(d("9000"))));
        // 同城未开启 → 放行
        assert!(!radius_guard_rejects(0, 0, d("3000"), Some(d("9000"))));
        // 恰在半径上 / 范围内 → 放行
        assert!(!radius_guard_rejects(1, 0, d("3000"), Some(d("3000"))));
        assert!(!radius_guard_rejects(1, 0, d("3000"), Some(d("2999"))));
    }

    #[test]
    fn shortfall_only_when_below_positive_minimum() {
        assert_eq!(min_order_shortfall(d("30"), d("50")), Some(d("20")));
        assert_eq!(min_order_shortfall(d("50"), d("50")), None);
        assert_eq!(min_order_shortfall(d("60"), d("50")), None);
        assert_eq!(min_order_shortfall(d("0"), Decimal::ZERO), None);
    }
}
