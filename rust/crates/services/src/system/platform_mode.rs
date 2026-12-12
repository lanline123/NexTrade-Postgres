//! 平台经营模式（治理 govern / 经营 operate）+ O2O 门店资金模式
//! （门店入账 store_balance / 总部统收 headquarters）。
//!
//! 来源标注：**原版有·v6.0.1**（`PlatformModeServiceImpl` /
//! `GovernModeRegistry` / `StoreFundModeService`），我方改口径处：
//! v6 治理仅在 is-merchant=1 且 is-o2o=0 时可用、资金模式
//! `currentMode()` 在所读包内硬编码 STORE_BALANCE（开关未接线）；
//! 本实现把两开关接线到 config 表单行 JSON，默认
//! operate + store_balance = 现行行为，存量部署零变化。
//!
//! 资金口径（不可变快照，照 v6）：
//! - 订单支付成功时把当时资金模式写入 `"order".fund_mode`
//!   （1=门店入账 / 2=总部统收，迁移 048），之后切换模式
//!   **不回溯**存量订单：结算、退款扣回一律按订单快照走。
//! - 快照=总部统收且店铺为门店（shop_type=2；自提点 3 经
//!   store_parent_id 归属门店，见 [`is_storefront_type`]）时，
//!   结算只出经营账单、不入店铺余额（平台代收池留存，
//!   与现行服务费同落点）；退款不从店铺余额扣回。
//! - 当前模式=总部统收时，门店账户提现申请被拒绝
//!   （照 v6 `WITHDRAWAL_BLOCKED`）；已提交的存量提现单
//!   审核不受影响（只拦新建，资金守卫不放松也不追溯）。
//! - 非门店商户 / 供应商 / 平台自营不受资金模式影响。
//!
//! 治理口径：govern 下平台端经营类菜单隐藏、商品/订单/营销
//! 等面只读（清单照 v6 `GovernModeRegistry` 映射到我方菜单
//! key）；后端写路径拦截由 R3 `govern_guard` 承担（判定序在
//! 权限层内侧），菜单显隐由 admin 前端消费同表；治理专属的
//! 商品审核队列见 [`GOVERN_ONLY_MENUS`]（经营下隐藏）。
//! 与 federation 的关系：联邦是跨站互联开关（hub 域），
//! 本模式是单站经营形态，两者正交、不共享状态。

use serde_json::{json, Value};

/// config 表中的业务编码。
pub const PLATFORM_MODE_CODE: &str = "platformModeSettings";

/// 经营模式（默认）：平台自营经营面全开。
pub const MODE_OPERATE: &str = "operate";
/// 治理模式：平台只治理（审核/监管），经营面隐藏或只读。
pub const MODE_GOVERN: &str = "govern";

/// 门店入账（默认）：门店订单结算入店铺余额，可提现。
pub const FUND_STORE_BALANCE: &str = "store_balance";
/// 总部统收：门店订单资金归平台代收池，门店只看经营账单。
pub const FUND_HEADQUARTERS: &str = "headquarters";

/// `"order".fund_mode` 快照值（照 v6 StoreFundModeService 常量）。
pub const FUND_MODE_STORE_BALANCE: i32 = 1;
pub const FUND_MODE_HEADQUARTERS: i32 = 2;

/// 店铺类型（Java `ShopTypeEnum`）：2=门店 / 3=自提点。
pub const SHOP_TYPE_STORE: i32 = 2;
pub const SHOP_TYPE_PICKUP: i32 = 3;

/// 总部统收下门店提现拒绝文案（照 v6）。
pub const WITHDRAWAL_BLOCKED: &str = "门店资金模式已切换为总部统收，不能处理提现";

/// 归一化经营模式：仅 `govern` 生效，其余回落 `operate`。
#[must_use]
pub fn normalize_mode(raw: Option<&str>) -> &'static str {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("govern") => MODE_GOVERN,
        _ => MODE_OPERATE,
    }
}

/// 归一化资金模式：仅 `headquarters` 生效，其余回落门店入账。
#[must_use]
pub fn normalize_fund_mode(raw: Option<&str>) -> &'static str {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("headquarters") => FUND_HEADQUARTERS,
        _ => FUND_STORE_BALANCE,
    }
}

/// 内置默认配置（未保存过时生效 = 现行行为）。
#[must_use]
pub fn default_platform_mode() -> Value {
    json!({ "mode": MODE_OPERATE, "fundMode": FUND_STORE_BALANCE, "version": 0 })
}

/// 校验/清洗一份平台模式配置（保存与读取共用，未知字段丢弃）。
#[must_use]
pub fn sanitize_platform_mode(input: &Value) -> Value {
    let obj = input.as_object();
    let mode = obj.and_then(|o| o.get("mode")).and_then(Value::as_str);
    let fund = obj.and_then(|o| o.get("fundMode")).and_then(Value::as_str);
    let version = obj
        .and_then(|o| o.get("version"))
        .and_then(Value::as_i64)
        .filter(|v| *v >= 0)
        .unwrap_or(0);
    json!({
        "mode": normalize_mode(mode),
        "fundMode": normalize_fund_mode(fund),
        "version": version,
    })
}

/// 由存储的原始 JSON 文本得到生效配置：解析失败 ⇒ 默认。
#[must_use]
pub fn effective_platform_mode(stored: Option<&str>) -> Value {
    match stored {
        Some(raw) => match serde_json::from_str::<Value>(raw) {
            Ok(v) if v.is_object() => sanitize_platform_mode(&v),
            _ => default_platform_mode(),
        },
        None => default_platform_mode(),
    }
}

/// 当前是否治理模式。
#[must_use]
pub fn is_govern(effective: &Value) -> bool {
    effective.get("mode").and_then(Value::as_str) == Some(MODE_GOVERN)
}

/// 当前是否总部统收。
#[must_use]
pub fn is_headquarters(effective: &Value) -> bool {
    effective.get("fundMode").and_then(Value::as_str) == Some(FUND_HEADQUARTERS)
}

/// 店铺类型是否门店面（门店或自提点；自提点资金归属其父门店）。
#[must_use]
pub fn is_storefront_type(shop_type: Option<i32>) -> bool {
    matches!(shop_type, Some(SHOP_TYPE_STORE) | Some(SHOP_TYPE_PICKUP))
}

/// 新支付应写入的资金快照：当前总部统收且订单落在门店面
/// 才记 2，其余一律 1（照 v6 `resolveNewPayment`）。
#[must_use]
pub fn snapshot_for_new_payment(effective: &Value, shop_type: Option<i32>) -> i32 {
    if is_headquarters(effective) && is_storefront_type(shop_type) {
        FUND_MODE_HEADQUARTERS
    } else {
        FUND_MODE_STORE_BALANCE
    }
}

/// 订单资金处理方式（照 v6 `Treatment`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Treatment {
    /// 入店铺余额（现行）。
    StoreBalance,
    /// 只出经营账单，不入店铺余额（总部统收门店单）。
    OperatingStatements,
    /// 平台自营（无店铺无供应商）。
    PlatformSelfOperated,
}

/// 按订单快照判定处理方式：快照缺失/非法按门店入账
/// （存量订单迁移默认 1，行为不变）。
#[must_use]
pub fn treatment(
    fund_mode_snapshot: Option<i32>,
    shop_id: i32,
    vendor_id: Option<i32>,
    shop_type: Option<i32>,
) -> Treatment {
    if shop_id <= 0 && vendor_id.filter(|v| *v > 0).is_none() {
        return Treatment::PlatformSelfOperated;
    }
    if fund_mode_snapshot == Some(FUND_MODE_HEADQUARTERS) && is_storefront_type(shop_type) {
        Treatment::OperatingStatements
    } else {
        Treatment::StoreBalance
    }
}

/// 当前模式下该店铺提现是否被拦（仅总部统收的门店面）。
#[must_use]
pub fn withdrawal_blocked(effective: &Value, shop_type: Option<i32>) -> bool {
    is_headquarters(effective) && is_storefront_type(shop_type)
}

/// 治理模式下平台端隐藏的菜单 key（照 v6 HIDDEN_MENUS
/// 映射我方 adminMenu key；无对应面的 v6 项不列）。
pub const GOVERN_HIDDEN_MENUS: &[&str] = &[
    "productGroupManage",
    "stockWarningManage",
    "enquiryManage",
    "deliverManage",
    "proxyShoppingManage",
    "cycleBuyManage",
    "wholesaleProductManage",
    "kefuSetting",
    "kefuAccessSetting",
    "shippingTplManage",
    "logisticsCompanyConfigManage",
    "baseReceiptManage",
];

/// 治理模式下平台端只读的菜单 key（照 v6 READ_ONLY_MENUS 映射）。
pub const GOVERN_READ_ONLY_MENUS: &[&str] = &[
    "products",
    "couponManage",
    "seckillManage",
    "grouponPromotionManage",
    "productGiftManage",
    "vendorProductManage",
    "salesmanProductManage",
];

/// 治理专属菜单（经营模式下隐藏，照 v6 GOVERN_ONLY_MENUS）：
/// 商品审核队列。v6 另一项 productOverviewManage 我方无对应面，
/// 不列（有面时再补，勿先占空键）。
pub const GOVERN_ONLY_MENUS: &[&str] = &["productAuditManage"];

/// 菜单在当前模式下是否隐藏（平台端）。
#[must_use]
pub fn menu_hidden(effective: &Value, key: &str) -> bool {
    if is_govern(effective) {
        GOVERN_HIDDEN_MENUS.contains(&key)
    } else {
        GOVERN_ONLY_MENUS.contains(&key)
    }
}

/// 菜单在当前模式下是否只读（平台端）。
#[must_use]
pub fn menu_read_only(effective: &Value, key: &str) -> bool {
    is_govern(effective) && GOVERN_READ_ONLY_MENUS.contains(&key)
}

/// 读生效配置（config 表一行；表/行缺失回落默认，不报错）。
pub async fn load_effective(pool: &sqlx::PgPool) -> Value {
    let stored: Option<Option<String>> = sqlx::query_scalar(
        "SELECT biz_val FROM config WHERE biz_code = $1 AND (is_del IS NULL OR is_del = 0) LIMIT 1",
    )
    .bind(PLATFORM_MODE_CODE)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten()
    .map(Some);
    effective_platform_mode(stored.flatten().as_deref())
}

/// 支付成功时写入订单资金快照（仅当快照仍为默认 1 且
/// 本单应记总部统收时改写 2；已记 2 不回退，幂等）。
/// 迁移 048 未执行时静默跳过并记 warn（部署须先迁移）。
pub async fn stamp_order_snapshot(pool: &sqlx::PgPool, order_id: i32) {
    let effective = load_effective(pool).await;
    if !is_headquarters(&effective) {
        return;
    }
    // 本单 + 拆单子单逐单按各自店铺类型判定（跨店单子单分店落点）。
    match sqlx::query(
        "UPDATE \"order\" o SET fund_mode = $1 FROM shop s \
         WHERE s.shop_id = o.shop_id AND s.shop_type IN (2, 3) \
           AND (o.order_id = $2 OR o.parent_order_id = $2) AND o.fund_mode <> $1",
    )
    .bind(FUND_MODE_HEADQUARTERS)
    .bind(order_id)
    .execute(pool)
    .await
    {
        Ok(_) => {}
        Err(e) => tracing::warn!(
            "平台模式：订单 {order_id} 资金快照写入失败（迁移 048 未执行？）err={e}"
        ),
    }
}

/// 读订单资金快照（列缺失/订单不存在 ⇒ None，按门店入账）。
pub async fn order_snapshot(pool: &sqlx::PgPool, order_id: i32) -> Option<i32> {
    sqlx::query_scalar("SELECT fund_mode FROM \"order\" WHERE order_id = $1")
        .bind(order_id)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_is_operate_store_balance() {
        let v = effective_platform_mode(None);
        assert_eq!(v, default_platform_mode());
        assert!(!is_govern(&v));
        assert!(!is_headquarters(&v));
        assert_eq!(effective_platform_mode(Some("bad")), default_platform_mode());
    }

    #[test]
    fn normalize_only_accepts_known_modes() {
        assert_eq!(normalize_mode(Some(" Govern ")), MODE_GOVERN);
        assert_eq!(normalize_mode(Some("operate")), MODE_OPERATE);
        assert_eq!(normalize_mode(Some("x")), MODE_OPERATE);
        assert_eq!(normalize_fund_mode(Some("HEADQUARTERS")), FUND_HEADQUARTERS);
        assert_eq!(normalize_fund_mode(Some("store")), FUND_STORE_BALANCE);
        assert_eq!(normalize_fund_mode(None), FUND_STORE_BALANCE);
    }

    #[test]
    fn sanitize_drops_unknown_and_bad_version() {
        let v = sanitize_platform_mode(&json!({
            "mode": "govern", "fundMode": "headquarters", "version": -1, "evil": 1
        }));
        assert_eq!(v, json!({"mode": "govern", "fundMode": "headquarters", "version": 0}));
    }

    #[test]
    fn snapshot_only_headquarters_storefront() {
        let hq = sanitize_platform_mode(&json!({"fundMode": "headquarters"}));
        assert_eq!(snapshot_for_new_payment(&hq, Some(2)), FUND_MODE_HEADQUARTERS);
        assert_eq!(snapshot_for_new_payment(&hq, Some(3)), FUND_MODE_HEADQUARTERS);
        assert_eq!(snapshot_for_new_payment(&hq, Some(1)), FUND_MODE_STORE_BALANCE);
        assert_eq!(snapshot_for_new_payment(&hq, None), FUND_MODE_STORE_BALANCE);
        let sb = default_platform_mode();
        assert_eq!(snapshot_for_new_payment(&sb, Some(2)), FUND_MODE_STORE_BALANCE);
    }

    #[test]
    fn treatment_follows_snapshot_not_current_mode() {
        // 快照=总部统收的门店单：只出账单（模式切回也不回溯）。
        assert_eq!(
            treatment(Some(2), 10, None, Some(2)),
            Treatment::OperatingStatements
        );
        // 存量单快照=1：照常入账。
        assert_eq!(treatment(Some(1), 10, None, Some(2)), Treatment::StoreBalance);
        assert_eq!(treatment(None, 10, None, Some(2)), Treatment::StoreBalance);
        // 非门店商户快照误记 2 也不改处理。
        assert_eq!(treatment(Some(2), 10, None, Some(1)), Treatment::StoreBalance);
        // 平台自营。
        assert_eq!(
            treatment(Some(2), 0, None, None),
            Treatment::PlatformSelfOperated
        );
        assert_eq!(
            treatment(Some(2), 0, Some(5), None),
            Treatment::StoreBalance
        );
    }

    #[test]
    fn withdrawal_blocked_only_hq_storefront() {
        let hq = sanitize_platform_mode(&json!({"fundMode": "headquarters"}));
        assert!(withdrawal_blocked(&hq, Some(2)));
        assert!(withdrawal_blocked(&hq, Some(3)));
        assert!(!withdrawal_blocked(&hq, Some(1)));
        assert!(!withdrawal_blocked(&default_platform_mode(), Some(2)));
    }

    #[test]
    fn govern_menu_visibility() {
        let gov = sanitize_platform_mode(&json!({"mode": "govern"}));
        assert!(menu_hidden(&gov, "wholesaleProductManage"));
        assert!(menu_read_only(&gov, "products"));
        assert!(!menu_hidden(&gov, "products"));
        let op = default_platform_mode();
        assert!(!menu_hidden(&op, "wholesaleProductManage"));
        assert!(!menu_read_only(&op, "products"));
        // 治理专属：经营隐藏、治理显形。
        assert!(menu_hidden(&op, "productAuditManage"));
        assert!(!menu_hidden(&gov, "productAuditManage"));
    }
}
