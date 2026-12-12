//! TD-003 拆分：supply_chain 子模块 —— 供应商双模式供货（原版有·v6.0.1）。
//!
//! 模式定义：入驻供应商（source_type=1）默认只按供货价供货（既有
//! vendor_product 绑定链）；开启 vendor.purchase_enabled 后，门店可按
//! 进货价（vendor_product_sku.purchase_price，与供货价分离）向其进货，
//! 采购单 flow_type=1。自建供应商（source_type=2）采购恒 flow_type=0，
//! 存量口径不变。结算不另造台账：双模式单据走既有对账→应付链
//! （v6 的 purchase_order_payment 订单级付款表不移植，见迁移头注）。

use axum::{
    extract::{Extension, Query, State},
    Json,
};
use serde_json::{json, Value};
use sqlx::Row;
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AppError, TenantContext};

use crate::AdminState;

use super::common::*;

/// 历史流程（自建供应商采购）。
pub(super) const FLOW_LEGACY: i32 = 0;
/// 双模式进货。
pub(super) const FLOW_DUAL_PURCHASE: i32 = 1;

/// 供应商行 → 采购流程类型：自建恒历史流程；入驻须开启进货才可进货，
/// 未开启返回 None（建单侧报错，默认关不影响存量）。
pub(super) fn flow_type_for(source_type: i32, purchase_enabled: i32) -> Option<i32> {
    match source_type {
        2 => Some(FLOW_LEGACY),
        1 if purchase_enabled == 1 => Some(FLOW_DUAL_PURCHASE),
        _ => None,
    }
}

/// 进货范围校验：scope=0 全部组织；scope=1 仅所属组织
/// （buyer_shop_id 须等于供应商所属 shop_id 且非 0）。
pub(super) fn scope_allows(purchase_scope: i32, vendor_shop_id: i32, buyer_shop_id: i32) -> bool {
    match purchase_scope {
        0 => true,
        1 => vendor_shop_id > 0 && buyer_shop_id == vendor_shop_id,
        _ => false,
    }
}

/// 明细落价：双模式恒取服务端进货价（不信前端传价）；历史流程沿用
/// 前端采购价（存量口径）。
pub(super) fn line_price(
    flow_type: i32,
    client_price: rust_decimal::Decimal,
    sku_purchase_price: rust_decimal::Decimal,
) -> rust_decimal::Decimal {
    if flow_type == FLOW_DUAL_PURCHASE {
        sku_purchase_price
    } else {
        client_price
    }
}

/// 双模式商品行资格：商品与规格行都须支持进货。
pub(super) fn product_line_eligible(
    flow_type: i32,
    product_purchase_enabled: i32,
    sku_purchase_enabled: i32,
) -> bool {
    flow_type != FLOW_DUAL_PURCHASE
        || (product_purchase_enabled == 1 && sku_purchase_enabled == 1)
}

/// 商品进货开关（v6 `vendor/product/purchaseEnabled` 对位）：
/// 入参 {id, purchaseEnabled}，与在供状态独立。
pub(super) async fn product_purchase_enabled(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let enabled = body
        .get("purchaseEnabled")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    if id <= 0 || !matches!(enabled, 0 | 1) {
        return Err(AppError(Error::biz(400, "参数不合法")));
    }
    // 供应商账号只能开关本家商品；店铺账号不维护供应商商品进货开关。
    if tenant.is_shop_account() {
        return Err(AppError(Error::Forbidden(
            "店铺账号不能维护供应商商品进货开关".to_string(),
        )));
    }
    ensure_vendor_owns_doc(&state, "vendor_product", id, &tenant).await?;
    let out = sqlx::query(
        "UPDATE vendor_product SET purchase_enabled=$1 WHERE id=$2 AND is_del=0",
    )
    .bind(enabled as i32)
    .bind(id)
    .execute(&state.repos.pool)
    .await
    .map_err(db)?;
    if out.rows_affected() == 0 {
        return Err(AppError(Error::biz(400, "供应商商品不存在")));
    }
    ok(())
}

/// 规格进货价/进货开关原地维护（FIX2-B 我方新增）：
/// 入参 {id: vendorProductSkuId, purchasePrice?, purchaseEnabled?}。
/// 不走 supplierProduct/save 的删规格重建链——规格行 ID 必须稳定，
/// 否则入库映射（vendor_product_sku_id 锚点）与历史单据引用断裂。
/// 供应商账号仅本家规格；店铺账号不可维护。
pub(super) async fn sku_purchase_save(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    if id <= 0 {
        return Err(AppError(Error::biz(400, "参数不合法")));
    }
    if tenant.is_shop_account() {
        return Err(AppError(Error::Forbidden(
            "店铺账号不能维护供应商规格进货价".to_string(),
        )));
    }
    let owner: Option<i32> = sqlx::query_scalar(
        "SELECT vendor_id FROM vendor_product_sku WHERE id = $1 AND is_del = 0 LIMIT 1",
    )
    .bind(id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?;
    let owner = owner.ok_or_else(|| AppError(Error::biz(400, "供应商规格不存在")))?;
    if let Some(scope) = vendor_scope_of(&tenant)? {
        if owner != scope {
            return Err(AppError(Error::Forbidden(
                "该规格不属于本供应商，无权维护进货价".to_string(),
            )));
        }
    }
    let price = body.get("purchasePrice").map(|v| parse_decimal_flex(Some(v)));
    if let Some(p) = price {
        if p < rust_decimal::Decimal::ZERO {
            return Err(AppError(Error::biz(400, "进货价不能为负数")));
        }
    }
    let enabled = body
        .get("purchaseEnabled")
        .and_then(Value::as_i64)
        .map(|v| v as i32);
    if let Some(e) = enabled {
        if !matches!(e, 0 | 1) {
            return Err(AppError(Error::biz(400, "参数不合法")));
        }
    }
    if price.is_none() && enabled.is_none() {
        return Err(AppError(Error::biz(400, "请填写进货价或进货开关")));
    }
    let out = sqlx::query(
        "UPDATE vendor_product_sku SET purchase_price = COALESCE($1, purchase_price), \
         purchase_enabled = COALESCE($2, purchase_enabled), update_time = $3 \
         WHERE id = $4 AND is_del = 0",
    )
    .bind(price)
    .bind(enabled)
    .bind(nextrade_common::utils::now_seconds() as i64)
    .bind(id)
    .execute(&state.repos.pool)
    .await
    .map_err(db)?;
    if out.rows_affected() == 0 {
        return Err(AppError(Error::biz(400, "供应商规格不存在")));
    }
    ok(())
}

/// 采购入库商品对应关系列表（按 shopId 过滤）。
pub(super) async fn mapping_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    // 入库映射是门店侧配置：供应商账号不可见；店铺账号强制本店。
    forbid_vendor(&tenant, "查看入库商品对应关系")?;
    let (page, size, offset) = page_of(&q);
    let shop_id = if tenant.is_shop_account() {
        tenant.require_shop().map_err(AppError)?
    } else {
        q.shop_id.unwrap_or(0)
    };
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM purchase_product_mapping WHERE is_del=0 AND ($1=0 OR shop_id=$1)",
    )
    .bind(shop_id)
    .fetch_one(&state.repos.pool)
    .await
    .map_err(db)?;
    let rows = sqlx::query(
        "SELECT * FROM purchase_product_mapping WHERE is_del=0 AND ($1=0 OR shop_id=$1) ORDER BY id DESC LIMIT $2 OFFSET $3",
    )
    .bind(shop_id)
    .bind(size as i64)
    .bind(offset)
    .fetch_all(&state.repos.pool)
    .await
    .map_err(db)?;
    let records: Vec<Value> = rows.iter().map(row_to_json).collect();
    ok(json!({"records": records, "total": total, "page": page, "size": size}))
}

/// 建立/更新对应关系：(shop_id, vendor_product_sku_id) 唯一，重复保存更新。
pub(super) async fn mapping_save(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    forbid_vendor(&tenant, "维护入库商品对应关系")?;
    let shop_id = if tenant.is_shop_account() {
        tenant.require_shop().map_err(AppError)?
    } else {
        body.get("shopId").and_then(Value::as_i64).unwrap_or(0) as i32
    };
    let vendor_id = body.get("vendorId").and_then(Value::as_i64).unwrap_or(0) as i32;
    let vendor_product_id = body
        .get("vendorProductId")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let vendor_product_sku_id = body
        .get("vendorProductSkuId")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let product_id = body.get("productId").and_then(Value::as_i64).unwrap_or(0) as i32;
    let sku_id = body.get("skuId").and_then(Value::as_i64).unwrap_or(0) as i32;
    if shop_id <= 0 || vendor_product_sku_id <= 0 || product_id <= 0 {
        return Err(AppError(Error::biz(
            400,
            "请选择门店、供应商规格与对应商品",
        )));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO purchase_product_mapping(shop_id,vendor_id,vendor_product_id,vendor_product_sku_id,product_id,sku_id,create_time,update_time,is_del) VALUES($1,$2,$3,$4,$5,$6,$7,$7,0) \
         ON CONFLICT (shop_id, vendor_product_sku_id) WHERE is_del=0 \
         DO UPDATE SET vendor_id=EXCLUDED.vendor_id, vendor_product_id=EXCLUDED.vendor_product_id, product_id=EXCLUDED.product_id, sku_id=EXCLUDED.sku_id, update_time=EXCLUDED.update_time \
         RETURNING id",
    )
    .bind(shop_id)
    .bind(vendor_id)
    .bind(vendor_product_id)
    .bind(vendor_product_sku_id)
    .bind(product_id)
    .bind(sku_id)
    .bind(now)
    .fetch_one(&state.repos.pool)
    .await
    .map_err(db)?;
    ok(id)
}

/// 入库时解析对应关系：订单行无门店商品（product_id=0）时按
/// (shop_id, vendor_product_sku_id) 查映射，返回 (product_id, sku_id)。
pub(super) async fn resolve_mapping(
    pool: &sqlx::PgPool,
    shop_id: i32,
    vendor_product_sku_id: i64,
) -> Result<Option<(i32, i32)>, AppError> {
    let row = sqlx::query(
        "SELECT product_id, sku_id FROM purchase_product_mapping WHERE shop_id=$1 AND vendor_product_sku_id=$2 AND is_del=0 LIMIT 1",
    )
    .bind(shop_id)
    .bind(vendor_product_sku_id)
    .fetch_optional(pool)
    .await
    .map_err(db)?;
    Ok(row.and_then(|r| {
        let product_id: Option<i32> = r.try_get("product_id").ok().flatten();
        let sku_id: Option<i32> = r.try_get("sku_id").ok().flatten();
        product_id.filter(|v| *v > 0).map(|p| (p, sku_id.unwrap_or(0)))
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rust_decimal::Decimal;
    use std::str::FromStr;

    #[test]
    fn flow_type_defaults_keep_legacy() {
        assert_eq!(flow_type_for(2, 0), Some(FLOW_LEGACY));
        assert_eq!(flow_type_for(2, 1), Some(FLOW_LEGACY));
        assert_eq!(flow_type_for(1, 0), None);
        assert_eq!(flow_type_for(1, 1), Some(FLOW_DUAL_PURCHASE));
        assert_eq!(flow_type_for(9, 1), None);
    }

    #[test]
    fn scope_rules() {
        assert!(scope_allows(0, 0, 7));
        assert!(scope_allows(1, 7, 7));
        assert!(!scope_allows(1, 7, 8));
        assert!(!scope_allows(1, 0, 0));
        assert!(!scope_allows(2, 7, 7));
    }

    #[test]
    fn dual_price_comes_from_server() {
        let client = Decimal::from_str("1.00").unwrap();
        let server = Decimal::from_str("9.50").unwrap();
        assert_eq!(line_price(FLOW_DUAL_PURCHASE, client, server), server);
        assert_eq!(line_price(FLOW_LEGACY, client, server), client);
    }

    #[test]
    fn dual_line_needs_both_switches() {
        assert!(product_line_eligible(FLOW_LEGACY, 0, 0));
        assert!(product_line_eligible(FLOW_DUAL_PURCHASE, 1, 1));
        assert!(!product_line_eligible(FLOW_DUAL_PURCHASE, 0, 1));
        assert!(!product_line_eligible(FLOW_DUAL_PURCHASE, 1, 0));
    }
}
