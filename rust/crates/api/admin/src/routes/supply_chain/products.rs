//! TD-003 拆分：supply_chain 子模块 —— 供应商商品。

use axum::{
    extract::{Extension, Query, State}, Json,
};
use serde_json::{json, Value};
use sqlx::{Postgres, QueryBuilder, Row};
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AppError, TenantContext};

use crate::AdminState;

use super::common::*;

// ————————————————— supplier product —————————————————
pub(super) async fn product_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    // 供应商账号只看本家商品（自助维护进货开关/价的列表面）。
    ok(list_table_vendor_scoped(&state, "vendor_product", &q, &tenant).await?)
}
/// 建单选品专用查询（采购单「添加商品」弹窗契约）：按 vendor 过滤、
/// SKU 级行、驼峰字段。历史实现复用通用列表（vendor_product 关系行
/// 原始蛇形列、无 vendor 过滤、无 SKU 展开），前端勾选后建单必被拒。
/// status 按 vendor_product.product_state 过滤；shopId 给定时再按
/// 供应商所属组织收口；keyword 按商品名模糊。
pub(super) async fn product_selection(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let (page, size, offset) = page_of(&q);
    let vendor_id = q.vendor_id.unwrap_or(0);
    if vendor_id <= 0 {
        return ok(json!({"records": [], "total": 0, "page": page, "size": size}));
    }
    let mut cq: QueryBuilder<'_, Postgres> = QueryBuilder::new(
        "SELECT COUNT(*) FROM vendor_product_sku s JOIN vendor_product vp ON vp.id = s.vendor_product_id WHERE s.is_del = 0 AND vp.is_del = 0 AND vp.vendor_id = ",
    );
    cq.push_bind(vendor_id);
    let mut rq: QueryBuilder<'_, Postgres> = QueryBuilder::new(
        "SELECT s.id AS sku_row_id, s.source_sku_id, vp.source_product_id, vp.product_name, vp.pic_thumb, s.sku_attr_val, s.sku_stock, s.min_purchase_qty, s.supply_price, s.purchase_price, vp.purchase_enabled AS product_purchase_enabled, s.purchase_enabled AS sku_purchase_enabled, v.source_type AS vendor_source_type, v.purchase_enabled AS vendor_purchase_enabled, c.category_name FROM vendor_product_sku s JOIN vendor_product vp ON vp.id = s.vendor_product_id JOIN vendor v ON v.vendor_id = vp.vendor_id LEFT JOIN category c ON c.category_id = vp.product_category_id WHERE s.is_del = 0 AND vp.is_del = 0 AND vp.vendor_id = ",
    );
    rq.push_bind(vendor_id);
    if let Some(status) = q.status {
        cq.push(" AND vp.product_state = ").push_bind(status);
        rq.push(" AND vp.product_state = ").push_bind(status);
    }
    if let Some(shop_id) = q.shop_id.filter(|v| *v > 0) {
        // 自建供应商按所属组织；双模式入驻供应商按进货范围（全部/所属）。
        cq.push(" AND vp.vendor_id IN (SELECT vendor_id FROM vendor WHERE (source_type = 2 AND shop_id = ")
            .push_bind(shop_id)
            .push(") OR (source_type = 1 AND purchase_enabled = 1 AND (purchase_scope = 0 OR shop_id = ")
            .push_bind(shop_id)
            .push(")))");
        rq.push(" AND vp.vendor_id IN (SELECT vendor_id FROM vendor WHERE (source_type = 2 AND shop_id = ")
            .push_bind(shop_id)
            .push(") OR (source_type = 1 AND purchase_enabled = 1 AND (purchase_scope = 0 OR shop_id = ")
            .push_bind(shop_id)
            .push(")))");
    }
    if let Some(kw) = q
        .keyword
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let like = format!("%{kw}%");
        cq.push(" AND vp.product_name ILIKE ").push_bind(like.clone());
        rq.push(" AND vp.product_name ILIKE ").push_bind(like);
    }
    rq.push(" ORDER BY s.id DESC LIMIT ")
        .push_bind(size as i64)
        .push(" OFFSET ")
        .push_bind(offset);
    let (total,): (i64,) = cq
        .build_query_as()
        .fetch_one(&state.repos.pool)
        .await
        .map_err(db)?;
    let rows = rq.build().fetch_all(&state.repos.pool).await.map_err(db)?;
    let records: Vec<Value> = rows
        .iter()
        .map(|row| {
            json!({
                "vendorProductSkuId": row.try_get::<i64, _>("sku_row_id").unwrap_or(0),
                "skuId": row.try_get::<Option<i32>, _>("source_sku_id").ok().flatten().unwrap_or(0),
                "productId": row.try_get::<i32, _>("source_product_id").unwrap_or(0),
                "productName": row.try_get::<String, _>("product_name").unwrap_or_default(),
                "skuName": row.try_get::<String, _>("sku_attr_val").unwrap_or_default(),
                "categoryName": row.try_get::<Option<String>, _>("category_name").ok().flatten().unwrap_or_default(),
                "picThumb": row.try_get::<Option<String>, _>("pic_thumb").ok().flatten().unwrap_or_default(),
                "supplierStock": row.try_get::<Option<i32>, _>("sku_stock").ok().flatten().unwrap_or(0),
                "minPurchaseQty": row.try_get::<i64, _>("min_purchase_qty").unwrap_or(1),
                "supplyPrice": row.try_get::<rust_decimal::Decimal, _>("supply_price").map(|d| d.to_string()).unwrap_or_else(|_| "0".to_string()),
                "purchasePrice": row.try_get::<rust_decimal::Decimal, _>("purchase_price").map(|d| d.to_string()).unwrap_or_else(|_| "0".to_string()),
                "purchaseEnabled": row.try_get::<i32, _>("product_purchase_enabled").unwrap_or(0),
                "skuPurchaseEnabled": row.try_get::<i32, _>("sku_purchase_enabled").unwrap_or(1),
                // FIX2-B：选品面据此判定双模式资格（入驻+已开进货时
                // 商品/规格双开关缺一即置灰标识，不再选完建单才被拒）。
                "vendorSourceType": row.try_get::<i32, _>("vendor_source_type").unwrap_or(2),
                "vendorPurchaseEnabled": row.try_get::<i32, _>("vendor_purchase_enabled").unwrap_or(0),
            })
        })
        .collect();
    ok(json!({"records": records, "total": total, "page": page, "size": size}))
}
pub(super) async fn product_detail(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let id = q.id.unwrap_or(0);
    ensure_vendor_owns_doc(&state, "vendor_product", id, &tenant).await?;
    let mut detail = detail_table(&state, "vendor_product", id).await?;
    // FIX2-B：附规格行（进货价/规格进货开关维护面数据源；原详情
    // 只有商品行，前端无从维护规格级进货价）。
    let skus = sqlx::query(
        "SELECT id, source_sku_id, sku_attr_val, sku_sn, sku_stock, min_purchase_qty, \
         supply_price, purchase_price, purchase_enabled, supplier_sku_code \
         FROM vendor_product_sku WHERE vendor_product_id = $1 AND is_del = 0 ORDER BY id",
    )
    .bind(id)
    .fetch_all(&state.repos.pool)
    .await
    .map_err(db)?;
    if let Some(obj) = detail.as_object_mut() {
        obj.insert(
            "skus".into(),
            Value::Array(skus.iter().map(row_to_json).collect()),
        );
    }
    alias_detail_with_items(&mut detail, &["skus"]);
    ok(detail)
}
pub(super) async fn product_status(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    ensure_vendor_owns_doc(&state, "vendor_product", id, &tenant).await?;
    // R9：状态专用端点 status 必填，省略不得默认启用
    let status = body
        .get("status")
        .and_then(Value::as_i64)
        .ok_or_else(|| AppError(Error::biz(400, "status不能为空")))? as i32;
    sqlx::query("UPDATE vendor_product SET product_state=$1 WHERE id=$2")
        .bind(status)
        .bind(id)
        .execute(&state.repos.pool)
        .await
        .map_err(db)?;
    ok(())
}
pub(super) async fn product_delete(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    ensure_vendor_owns_doc(
        &state,
        "vendor_product",
        body.get("id").and_then(Value::as_i64).unwrap_or(0),
        &tenant,
    )
    .await?;
    sqlx::query("UPDATE vendor_product SET is_del=1 WHERE id=$1")
        .bind(body.get("id").and_then(Value::as_i64).unwrap_or(0))
        .execute(&state.repos.pool)
        .await
        .map_err(db)?;
    ok(())
}
pub(super) async fn product_batch_delete(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    if tenant.is_vendor_account() {
        let ids = body
            .get("ids")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for id in &ids {
            ensure_vendor_owns_doc(
                &state,
                "vendor_product",
                id.as_i64().unwrap_or(0),
                &tenant,
            )
            .await?;
        }
    }
    let ids = body
        .get("ids")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for id in ids {
        let _ = sqlx::query("UPDATE vendor_product SET is_del=1 WHERE id=$1")
            .bind(id.as_i64().unwrap_or(0))
            .execute(&state.repos.pool)
            .await;
    }
    ok(())
}
pub(super) async fn product_save(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    guard_vendor_product_save(&tenant, &body)?;
    save_supplier_product(&state, &body).await
}

/// 供应商账号保存商品时 vendorId 必须为本家（防挂到别家名下）。
fn guard_vendor_product_save(tenant: &TenantContext, body: &Value) -> Result<(), AppError> {
    if let Some(scope) = vendor_scope_of(tenant)? {
        let vendor_id = body.get("vendorId").and_then(Value::as_i64).unwrap_or(0) as i32;
        if vendor_id != scope {
            return Err(AppError(Error::Forbidden(
                "供应商账号只能维护本家商品".to_string(),
            )));
        }
    }
    Ok(())
}

pub(super) async fn product_batch_save(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    guard_vendor_product_save(&tenant, &body)?;
    let products = body
        .get("products")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for item in products {
        let mut single = item.clone();
        if let Some(obj) = single.as_object_mut() {
            obj.insert(
                "vendorId".into(),
                body.get("vendorId").cloned().unwrap_or(Value::Null),
            );
            obj.insert(
                "shopId".into(),
                body.get("shopId").cloned().unwrap_or(Value::Null),
            );
        }
        save_supplier_product(&state, &single).await?;
    }
    ok(())
}

pub(super) async fn save_supplier_product(state: &AdminState, body: &Value) -> ApiResult<i64> {
    let vendor_id = body.get("vendorId").and_then(Value::as_i64).unwrap_or(0) as i32;
    let product_id = body.get("productId").and_then(Value::as_i64).unwrap_or(0) as i32;
    if vendor_id <= 0 || product_id <= 0 {
        return Err(AppError(Error::biz(400, "请选择供应商和商品")));
    }
    let vendor = sqlx::query(
        "SELECT vendor_id FROM vendor WHERE vendor_id=$1 AND status=1 AND (source_type=2 OR (source_type=1 AND purchase_enabled=1)) LIMIT 1",
    )
    .bind(vendor_id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?
    .ok_or_else(|| AppError(Error::biz(400, "供应商不存在或已停用")))?;
    let _ = vendor;
    let product = sqlx::query("SELECT product_id, product_name, product_sn, category_id, pic_url, pic_thumb, pic_original, pic_large, product_brief FROM product WHERE product_id=$1 AND is_delete=0 LIMIT 1")
        .bind(product_id).fetch_optional(&state.repos.pool).await.map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "商品不存在")))?;
    let skus = body
        .get("skus")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if skus.is_empty() {
        return Err(AppError(Error::biz(400, "请选择采购规格")));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    let existing_id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    let relation_id = if existing_id > 0 {
        let row = sqlx::query("SELECT vendor_id, source_product_id FROM vendor_product WHERE id=$1 AND is_del=0 LIMIT 1")
            .bind(existing_id).fetch_optional(&mut *tx).await.map_err(db)?
            .ok_or_else(|| AppError(Error::biz(400, "供应商商品不存在")))?;
        if row.try_get::<i32, _>("vendor_id").unwrap_or(0) != vendor_id
            || row.try_get::<i32, _>("source_product_id").unwrap_or(0) != product_id
        {
            return Err(AppError(Error::biz(400, "供应商和来源商品不可变更")));
        }
        // R9：status 省略 COALESCE 保旧值，不默认重新上架
        sqlx::query("UPDATE vendor_product SET product_name=$1, product_state=COALESCE($2,product_state), sku_type=$3, update_time=$4, purchase_enabled=COALESCE($6,purchase_enabled) WHERE id=$5")
            .bind(product.try_get::<String, _>("product_name").unwrap_or_default())
            .bind(body.get("status").and_then(Value::as_i64).map(|v| v as i32))
            .bind(if skus.len() > 1 { 2 } else { 1 })
            .bind(now).bind(existing_id)
            .bind(body.get("purchaseEnabled").and_then(Value::as_i64).map(|v| v as i32))
            .execute(&mut *tx).await.map_err(db)?;
        sqlx::query("DELETE FROM vendor_product_sku WHERE vendor_product_id=$1")
            .bind(existing_id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        existing_id
    } else {
        let duplicate: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM vendor_product WHERE vendor_id=$1 AND source_product_id=$2 AND is_del=0")
            .bind(vendor_id).bind(product_id).fetch_one(&mut *tx).await.map_err(db)?;
        if duplicate.0 > 0 {
            return Err(AppError(Error::biz(400, "该供应商已绑定此商品")));
        }
        sqlx::query_scalar("INSERT INTO vendor_product(product_name,product_sn,product_category_id,product_sn_generate_type,product_brief,product_state,sku_type,audit_state,pic_url,pic_thumb,pic_original,pic_large,is_recycle,vendor_id,source_product_id,create_time,create_by_id,update_time,update_by_id,update_by_name,is_del,purchase_enabled) VALUES($1,$2,$3,0,$4,$5,$6,1,$7,$8,$9,$10,0,$11,$12,$13,0,$14,0,'',0,$15) RETURNING id")
            .bind(product.try_get::<String, _>("product_name").unwrap_or_default())
            .bind(product.try_get::<Option<String>, _>("product_sn").unwrap_or_default())
            .bind(product.try_get::<i32, _>("category_id").unwrap_or(0))
            .bind(product.try_get::<String, _>("product_brief").unwrap_or_default())
            .bind(body.get("status").and_then(Value::as_i64).unwrap_or(1) as i32)
            .bind(if skus.len() > 1 { 2 } else { 1 })
            .bind(product.try_get::<String, _>("pic_url").unwrap_or_default())
            .bind(product.try_get::<String, _>("pic_thumb").unwrap_or_default())
            .bind(product.try_get::<String, _>("pic_original").unwrap_or_default())
            .bind(product.try_get::<String, _>("pic_large").unwrap_or_default())
            .bind(vendor_id).bind(product_id)
            .bind(now).bind(now)
            .bind(body.get("purchaseEnabled").and_then(Value::as_i64).unwrap_or(0) as i32)
            .fetch_one(&mut *tx).await.map_err(db)?
    };
    for sku in skus {
        let source_sku_id = sku.get("skuId").and_then(Value::as_i64).filter(|v| *v > 0);
        // 供应价走双口径解析：前端传 JSON 数字，历史实现只认字符串、
        // 取不到便恒落 0——与采购价（parse_decimal_flex）同类根因的漏网点。
        let price = parse_decimal_flex(sku.get("supplyPrice"));
        // 进货价与供货价分离：未传进货价时按供货价初始化（v6 迁移口径）。
        let purchase_price = sku
            .get("purchasePrice")
            .map(|v| parse_decimal_flex(Some(v)))
            .unwrap_or(price);
        let sku_purchase_enabled = sku
            .get("purchaseEnabled")
            .and_then(Value::as_i64)
            .unwrap_or(1) as i32;
        let min_qty = sku
            .get("minPurchaseQty")
            .and_then(Value::as_i64)
            .unwrap_or(1);
        let mut attr = "默认".to_string();
        let mut sn = product
            .try_get::<Option<String>, _>("product_sn")
            .unwrap_or_default();
        if let Some(source_sku_id) = source_sku_id {
            if let Some(row) = sqlx::query("SELECT sku_value, sku_sn, sku_tsn, sku_weight, sku_stock FROM product_sku WHERE sku_id=$1 LIMIT 1")
                .bind(source_sku_id).fetch_optional(&mut *tx).await.map_err(db)?
            {
                attr = row.try_get::<String, _>("sku_value").unwrap_or(attr);
                sn = row.try_get::<Option<String>, _>("sku_sn").unwrap_or(sn);
                // 供应商规格重量 numeric(10,3) 规整【原版有·v6修复移植 C5】：
                // 源规格重量负数/超限拦截整单绑定，不静默落库。
                let sku_weight = nextrade_core::models::vendor::vendor_product::normalize_vendor_sku_weight(
                    row.try_get::<Option<rust_decimal::Decimal>, _>("sku_weight")
                        .ok()
                        .flatten(),
                )
                .map_err(|e| AppError(Error::biz(400, e)))?;
                sqlx::query("INSERT INTO vendor_product_sku(vendor_product_id,source_sku_id,min_purchase_qty,sku_attr_val,sku_sn,sku_tsn,sku_weight,sku_stock,supply_price,supply_price_limit_type,supply_price_limit_val,sales_volume,vendor_id,create_time,create_by_id,update_time,update_by_id,update_by_name,is_del,purchase_price,purchase_enabled,supplier_sku_code) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,0,0,0,$10,$11,0,$12,0,'',0,$13,$14,$15)")
                    .bind(relation_id).bind(source_sku_id).bind(min_qty).bind(&attr).bind(&sn)
                    .bind(row.try_get::<Option<String>, _>("sku_tsn").unwrap_or_default())
                    .bind(sku_weight)
                    .bind(row.try_get::<Option<i32>, _>("sku_stock").ok().flatten())
                    .bind(price).bind(vendor_id).bind(now).bind(now)
                    .bind(purchase_price).bind(sku_purchase_enabled)
                    .bind(sku.get("supplierSkuCode").and_then(Value::as_str))
                    .execute(&mut *tx).await.map_err(db)?;
                continue;
            }
        }
        sqlx::query("INSERT INTO vendor_product_sku(vendor_product_id,source_sku_id,min_purchase_qty,sku_attr_val,sku_sn,supply_price,supply_price_limit_type,supply_price_limit_val,sales_volume,vendor_id,create_time,create_by_id,update_time,update_by_id,update_by_name,is_del,purchase_price,purchase_enabled,supplier_sku_code) VALUES($1,NULL,$2,$3,$4,$5,0,0,0,$6,$7,0,$8,0,'',0,$9,$10,$11)")
            .bind(relation_id).bind(min_qty).bind(attr).bind(sn).bind(price).bind(vendor_id).bind(now).bind(now)
            .bind(purchase_price).bind(sku_purchase_enabled)
            .bind(sku.get("supplierSkuCode").and_then(Value::as_str))
            .execute(&mut *tx).await.map_err(db)?;
    }
    tx.commit().await.map_err(db)?;
    ok(relation_id)
}
