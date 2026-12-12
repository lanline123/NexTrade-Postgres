//! TD-003 拆分：supply_chain 子模块 —— 采购订单。

use axum::{
    extract::{Extension, Query, State}, Json,
};
use serde_json::{Value};
use sqlx::{Postgres, Row};
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AppError, TenantContext};

use crate::AdminState;

use super::common::*;
use super::dual_mode::{flow_type_for, line_price, product_line_eligible, scope_allows, FLOW_DUAL_PURCHASE, FLOW_LEGACY};

// ————————————————— purchase order —————————————————
pub(super) async fn order_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    // 供应商端采购订单面：强制本家作用域（FIX2-B 死种子接通）。
    ok(list_table_vendor_scoped(&state, "purchase_order", &q, &tenant).await?)
}
pub(super) async fn order_detail(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let id = q.id.unwrap_or(0);
    ensure_vendor_owns_doc(&state, "purchase_order", id, &tenant).await?;
    let mut order = detail_table(&state, "purchase_order", id).await?;
    let rows =
        sqlx::query("SELECT * FROM purchase_order_item WHERE order_id=$1 AND is_del=0 ORDER BY id")
            .bind(id)
            .fetch_all(&state.repos.pool)
            .await
            .map_err(db)?;
    let items: Vec<Value> = rows.iter().map(row_to_json).collect();
    if let Some(obj) = order.as_object_mut() {
        obj.insert("items".into(), Value::Array(items));
    }
    alias_detail_with_items(&mut order, &["items"]);
    ok(order)
}
/// [`parse_decimal_flex`] 双口径，历史为只认字符串、数字恒落 0）。
#[derive(Debug, Clone)]
pub(super) struct OrderItemInput {
    pub(super) sku_id: i64,
    pub(super) qty: i64,
    pub(super) price: rust_decimal::Decimal,
}

pub(super) fn parse_order_items(body: &Value) -> Vec<OrderItemInput> {
    body.get("items")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
        .iter()
        .map(|item| OrderItemInput {
            sku_id: item
                .get("vendorProductSkuId")
                .and_then(Value::as_i64)
                .unwrap_or(0),
            qty: item.get("quantity").and_then(Value::as_i64).unwrap_or(0),
            price: parse_decimal_flex(item.get("purchasePrice")),
        })
        .collect()
}

/// 正式单全量校验（与现 create 同口径）：至少一行、每行规格与数量均合法。
/// 入参为 (vendor_product_sku_id, quantity) 对，create 与 submit（校验已存明细）共用。
pub(super) fn validate_formal_pairs(pairs: &[(i64, i64)]) -> Result<(), &'static str> {
    if pairs.is_empty() {
        return Err("请选择采购商品");
    }
    if pairs.iter().any(|(sku_id, qty)| *sku_id <= 0 || *qty <= 0) {
        return Err("采购商品或数量不合法");
    }
    Ok(())
}

/// 草稿可落库的明细：只保留已选规格的行（未选规格的空行不落库），
/// 数量未填按 0 暂存，待补全后提交时再走全量校验。
pub(super) fn draft_items(items: &[OrderItemInput]) -> Vec<OrderItemInput> {
    items
        .iter()
        .filter(|item| item.sku_id > 0)
        .map(|item| OrderItemInput {
            sku_id: item.sku_id,
            qty: item.qty.max(0),
            price: item.price,
        })
        .collect()
}

/// 供应商快照（采购单落库口径与历史 create 一致：名称/编码/联系方式/所属店铺）。
pub(super) struct VendorSnapshot {
    vendor_name: String,
    vendor_code: String,
    vendor_contact: String,
    shop_id: i32,
    status: i32,
    /// 采购流程：0历史（自建）1双模式进货（入驻且已开启进货）
    flow_type: i32,
    purchase_scope: i32,
}

pub(super) async fn load_vendor_snapshot(
    state: &AdminState,
    vendor_id: i32,
) -> Result<VendorSnapshot, AppError> {
    let vendor = sqlx::query("SELECT vendor_name, vendor_code, contact_mobile, shop_id, status, source_type, purchase_enabled, purchase_scope FROM vendor WHERE vendor_id=$1 LIMIT 1")
        .bind(vendor_id)
        .fetch_optional(&state.repos.pool).await.map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "供应商不存在")))?;
    let flow_type = flow_type_for(
        vendor.try_get("source_type").unwrap_or(0),
        vendor.try_get("purchase_enabled").unwrap_or(0),
    )
    .ok_or_else(|| AppError(Error::biz(400, "该供应商未开启门店进货")))?;
    Ok(VendorSnapshot {
        vendor_name: vendor.try_get("vendor_name").unwrap_or_default(),
        vendor_code: vendor.try_get("vendor_code").unwrap_or_default(),
        vendor_contact: vendor.try_get("contact_mobile").unwrap_or_default(),
        shop_id: vendor.try_get("shop_id").unwrap_or(0),
        status: vendor.try_get("status").unwrap_or(0),
        flow_type,
        purchase_scope: vendor.try_get("purchase_scope").unwrap_or(0),
    })
}

/// 建单启用校验：历史实现只校验供应商存在，停用供应商经 API/旧页面
/// 数据仍可建单（save_supplier_product 有 status=1 校验、建单侧漏了）。
/// 正式建单/草稿转正/草稿提交三处共用；草稿暂存不拦（放宽校验口径）。
/// 采购单所属组织与流程落点：历史流程沿用供应商所属组织（存量口径）；
/// 双模式进货以进货门店（入参 shopId）为所属组织并校验进货范围。
pub(super) fn resolve_order_shop(
    snapshot: &VendorSnapshot,
    buyer_shop_id: i32,
    formal: bool,
) -> Result<i32, AppError> {
    if snapshot.flow_type != FLOW_DUAL_PURCHASE {
        return Ok(snapshot.shop_id);
    }
    if formal && buyer_shop_id <= 0 {
        return Err(AppError(Error::biz(400, "请选择采购店铺")));
    }
    if buyer_shop_id > 0
        && !scope_allows(snapshot.purchase_scope, snapshot.shop_id, buyer_shop_id)
    {
        return Err(AppError(Error::biz(
            400,
            "该供应商仅允许所属组织进货",
        )));
    }
    Ok(buyer_shop_id)
}

pub(super) fn ensure_vendor_enabled(snapshot: &VendorSnapshot) -> Result<(), AppError> {
    if snapshot.status != 1 {
        return Err(AppError(Error::biz(400, "供应商不存在或已停用")));
    }
    Ok(())
}

/// 明细逐行落库（create / update 共用；行规格必须可解析，口径与历史 create 一致）。
/// 返回 (商品金额合计, 订购数量合计)。
pub(super) async fn insert_order_items(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    order_id: i64,
    items: &[OrderItemInput],
    now: i64,
    flow_type: i32,
) -> Result<(rust_decimal::Decimal, i64), AppError> {
    let mut total_amount = rust_decimal::Decimal::ZERO;
    let mut total_qty = 0i64;
    for item in items {
        // 双模式商品可未绑定门店商品（source_product_id 为空）：LEFT JOIN，
        // 名称回落供应商商品名，product_id=0 待入库时走对应关系解析。
        let row = sqlx::query(
            "SELECT s.id AS sku_id, s.vendor_product_id, s.source_sku_id, p.product_id, COALESCE(p.product_name, vp.product_name) AS product_name, COALESCE(p.product_sn, vp.product_sn) AS product_sn, COALESCE(p.pic_thumb, vp.pic_thumb) AS pic_thumb, p.product_unit, s.sku_attr_val, s.sku_sn, s.sku_tsn, s.purchase_price, s.purchase_enabled AS sku_purchase_enabled, vp.purchase_enabled AS product_purchase_enabled FROM vendor_product_sku s JOIN vendor_product vp ON vp.id=s.vendor_product_id LEFT JOIN product p ON p.product_id=vp.source_product_id WHERE s.id=$1 AND s.is_del=0 AND vp.is_del=0 LIMIT 1",
        )
        .bind(item.sku_id)
        .fetch_optional(&mut **tx).await.map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "供应商商品规格不存在")))?;
        if !product_line_eligible(
            flow_type,
            row.try_get("product_purchase_enabled").unwrap_or(0),
            row.try_get("sku_purchase_enabled").unwrap_or(0),
        ) {
            return Err(AppError(Error::biz(400, "该商品不支持门店进货")));
        }
        let product_id: i32 = row.try_get::<Option<i32>, _>("product_id").ok().flatten().unwrap_or(0);
        let source_sku_id: Option<i32> = row.try_get("source_sku_id").ok().flatten();
        let price = line_price(
            flow_type,
            item.price,
            row.try_get("purchase_price").unwrap_or_default(),
        );
        let amount = price * rust_decimal::Decimal::from(item.qty);
        sqlx::query(
            "INSERT INTO purchase_order_item(order_id,vendor_product_id,vendor_product_sku_id,product_id,sku_id,product_name,sku_name,product_sn,sku_sn,pic_thumb,product_unit,quantity,received_quantity,purchase_price,amount,create_time,update_time,sku_barcode) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,$13,$14,$15,$16,$17)",
        )
        .bind(order_id)
        .bind(row.try_get::<i64, _>("vendor_product_id").unwrap_or(0))
        .bind(item.sku_id)
        .bind(product_id)
        .bind(source_sku_id.unwrap_or(0))
        .bind(row.try_get::<String, _>("product_name").unwrap_or_default())
        .bind(row.try_get::<String, _>("sku_attr_val").unwrap_or_default())
        .bind(row.try_get::<String, _>("product_sn").unwrap_or_default())
        .bind(row.try_get::<String, _>("sku_sn").unwrap_or_default())
        .bind(row.try_get::<String, _>("pic_thumb").unwrap_or_default())
        .bind(row.try_get::<String, _>("product_unit").unwrap_or_default())
        .bind(item.qty)
        .bind(price)
        .bind(amount)
        .bind(now).bind(now)
        .bind(row.try_get::<Option<String>, _>("sku_tsn").unwrap_or_default())
        .execute(&mut **tx).await.map_err(db)?;
        total_amount += amount;
        total_qty += item.qty;
    }
    Ok((total_amount, total_qty))
}

pub(super) async fn order_create(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    forbid_vendor(&tenant, "新建采购单")?;
    order_create_inner(state, body).await
}

/// 建单本体（直采入库 receiving 复用；入口守卫在 order_create/receipt_save）。
pub(super) async fn order_create_inner(state: AdminState, body: Value) -> ApiResult<i64> {
    // 我方新增：draft=true 保存草稿（status=0），放宽必填校验——供应商/明细可暂缺，
    // 已填内容原样落库；正式提交（draft 缺省/false）沿用历史全量校验，status=1 待入库。
    let draft = body.get("draft").and_then(Value::as_bool).unwrap_or(false);
    let vendor_id = body.get("vendorId").and_then(Value::as_i64).unwrap_or(0) as i32;
    let inputs = parse_order_items(&body);
    let snapshot = if vendor_id > 0 {
        Some(load_vendor_snapshot(&state, vendor_id).await?)
    } else if draft {
        None
    } else {
        return Err(AppError(Error::biz(400, "请选择供应商")));
    };
    if !draft {
        if let Some(s) = &snapshot {
            ensure_vendor_enabled(s)?;
        }
    }
    let items = if draft {
        draft_items(&inputs)
    } else {
        let pairs: Vec<(i64, i64)> = inputs.iter().map(|i| (i.sku_id, i.qty)).collect();
        validate_formal_pairs(&pairs).map_err(|msg| AppError(Error::biz(400, msg)))?;
        inputs
    };
    let buyer_shop_id = body.get("shopId").and_then(Value::as_i64).unwrap_or(0) as i32;
    let (vendor_name, vendor_code, vendor_contact, shop_id, flow_type) = match &snapshot {
        Some(s) => (
            s.vendor_name.clone(),
            s.vendor_code.clone(),
            s.vendor_contact.clone(),
            resolve_order_shop(s, buyer_shop_id, !draft)?,
            s.flow_type,
        ),
        None => (
            String::new(),
            String::new(),
            String::new(),
            buyer_shop_id,
            FLOW_LEGACY,
        ),
    };
    let now = nextrade_common::utils::now_seconds() as i64;
    let order_sn = unique_doc_sn(&state, "purchase_order", "order_sn", "PO", now).await?;
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    let order_id: i64 = sqlx::query_scalar(
        "INSERT INTO purchase_order(order_sn,type,shop_id,vendor_id,vendor_name,vendor_code,vendor_contact,status,expected_delivery_date,shipping_method,logistics_id,logistics_name,tracking_no,remark,product_amount,ordered_quantity,received_quantity,version,create_time,update_time,flow_type,consignee,mobile,region_ids,address) VALUES($1,1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,0,0,0,0,$14,$15,$16,$17,$18,$19,$20) RETURNING id",
    )
    .bind(&order_sn)
    .bind(shop_id)
    .bind(vendor_id)
    .bind(&vendor_name)
    .bind(&vendor_code)
    .bind(&vendor_contact)
    .bind(if draft { 0 } else { 1 })
    .bind(body.get("expectedDeliveryDate").and_then(Value::as_i64).unwrap_or(0))
    .bind(body.get("shippingMethod").and_then(Value::as_i64).unwrap_or(1) as i32)
    .bind(body.get("logisticsId").and_then(Value::as_i64).unwrap_or(0) as i32)
    .bind(body.get("logisticsName").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("trackingNo").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
    .bind(now).bind(now)
    .bind(flow_type)
    .bind(body.get("consignee").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("mobile").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("regionIds").map(|v| v.to_string()).unwrap_or_default())
    .bind(body.get("address").and_then(Value::as_str).unwrap_or(""))
    .fetch_one(&mut *tx).await.map_err(db)?;

    let (total_amount, total_qty) = insert_order_items(&mut tx, order_id, &items, now, flow_type).await?;
    sqlx::query("UPDATE purchase_order SET product_amount=$1, ordered_quantity=$2 WHERE id=$3")
        .bind(total_amount)
        .bind(total_qty)
        .bind(order_id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(order_id)
}
pub(super) async fn order_update(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "编辑采购单")?;
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let now = nextrade_common::utils::now_seconds() as i64;
    let row = sqlx::query("SELECT status, vendor_id, vendor_name, vendor_code, vendor_contact, shop_id, flow_type FROM purchase_order WHERE id=$1 AND is_del=0 LIMIT 1")
        .bind(id)
        .fetch_optional(&state.repos.pool).await.map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "采购订单不存在")))?;
    let status: i32 = row.try_get("status").unwrap_or(0);
    if status == 3 || status == 4 {
        return Err(AppError(Error::biz(400, "已完成或已关闭的采购单不可编辑")));
    }
    if status == 1 || status == 2 || status == 5 {
        // 正式单沿用历史口径：仅更新期望送达/发货方式/物流/备注等头部字段，
        // 不动供应商、明细与状态（历史 SQL 的 status NOT IN (3,4) 已由上方校验等价覆盖）。
        // status=5（已发货，我方新增）同属正式单头部可编辑范围；若落入下方草稿分支，
        // 其收尾 UPDATE 带 status=0 条件会静默 no-op 而明细却被替换，故必须在此收口。
        sqlx::query(
            "UPDATE purchase_order SET expected_delivery_date=COALESCE($1,expected_delivery_date), shipping_method=COALESCE($2,shipping_method), logistics_id=$3, logistics_name=$4, tracking_no=$5, remark=$6, update_time=$7 WHERE id=$8",
        )
        .bind(body.get("expectedDeliveryDate").and_then(Value::as_i64))
        .bind(body.get("shippingMethod").and_then(Value::as_i64).map(|v| v as i32))
        .bind(body.get("logisticsId").and_then(Value::as_i64).unwrap_or(0) as i32)
        .bind(body.get("logisticsName").and_then(Value::as_str).unwrap_or(""))
        .bind(body.get("trackingNo").and_then(Value::as_str).unwrap_or(""))
        .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
        .bind(now).bind(id)
        .execute(&state.repos.pool).await.map_err(db)?;
        return ok(());
    }
    // 草稿（status=0，我方新增）：可改供应商/头部/明细。
    // draft=true 继续存草稿（放宽校验）；否则对最终内容执行全量校验后转正式单（status=1）。
    let target_draft = body.get("draft").and_then(Value::as_bool).unwrap_or(false);
    let cur_vendor_id: i32 = row.try_get("vendor_id").unwrap_or(0);
    let vendor_touched = body.get("vendorId").is_some();
    let vendor_id = if vendor_touched {
        body.get("vendorId").and_then(Value::as_i64).unwrap_or(0) as i32
    } else {
        cur_vendor_id
    };
    // 供应商快照：入参改供应商或转正式单时按当前供应商行刷新（兼校验存在），
    // 草稿未改供应商时沿用已存快照；清空供应商时快照置空、店铺取入参 shopId。
    let snapshot = if vendor_id > 0 && (vendor_touched || !target_draft) {
        Some(load_vendor_snapshot(&state, vendor_id).await?)
    } else {
        None
    };
    if !target_draft {
        if let Some(s) = &snapshot {
            ensure_vendor_enabled(s)?;
        }
    }
    let buyer_shop_id = body
        .get("shopId")
        .and_then(Value::as_i64)
        .map(|v| v as i32)
        .unwrap_or_else(|| row.try_get("shop_id").unwrap_or(0));
    let (vendor_name, vendor_code, vendor_contact, shop_id, flow_type) = if vendor_id <= 0 {
        (
            String::new(),
            String::new(),
            String::new(),
            buyer_shop_id,
            FLOW_LEGACY,
        )
    } else if let Some(s) = &snapshot {
        (
            s.vendor_name.clone(),
            s.vendor_code.clone(),
            s.vendor_contact.clone(),
            resolve_order_shop(s, buyer_shop_id, !target_draft)?,
            s.flow_type,
        )
    } else {
        (
            row.try_get("vendor_name").unwrap_or_default(),
            row.try_get("vendor_code").unwrap_or_default(),
            row.try_get("vendor_contact").unwrap_or_default(),
            row.try_get("shop_id").unwrap_or(0),
            row.try_get("flow_type").unwrap_or(FLOW_LEGACY),
        )
    };
    // 最终明细口径：入参带 items 时整体替换，否则沿用已存明细。
    let inputs = parse_order_items(&body);
    let has_items = body.get("items").and_then(Value::as_array).is_some();
    let final_items = if has_items {
        if target_draft {
            draft_items(&inputs)
        } else {
            inputs
        }
    } else {
        Vec::new()
    };
    let final_pairs: Vec<(i64, i64)> = if has_items {
        final_items.iter().map(|i| (i.sku_id, i.qty)).collect()
    } else {
        let stored = sqlx::query(
            "SELECT vendor_product_sku_id, quantity FROM purchase_order_item WHERE order_id=$1 AND is_del=0",
        )
        .bind(id)
        .fetch_all(&state.repos.pool)
        .await
        .map_err(db)?;
        stored
            .iter()
            .map(|r| {
                (
                    r.try_get("vendor_product_sku_id").unwrap_or(0),
                    i64::from(r.try_get::<i32, _>("quantity").unwrap_or(0)),
                )
            })
            .collect()
    };
    if !target_draft {
        if vendor_id <= 0 {
            return Err(AppError(Error::biz(400, "请选择供应商")));
        }
        validate_formal_pairs(&final_pairs).map_err(|msg| AppError(Error::biz(400, msg)))?;
    }
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    if has_items {
        sqlx::query("UPDATE purchase_order_item SET is_del=1 WHERE order_id=$1 AND is_del=0")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        let (total_amount, total_qty) =
            insert_order_items(&mut tx, id, &final_items, now, flow_type).await?;
        sqlx::query("UPDATE purchase_order SET product_amount=$1, ordered_quantity=$2 WHERE id=$3")
            .bind(total_amount)
            .bind(total_qty)
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
    }
    sqlx::query(
        "UPDATE purchase_order SET vendor_id=$1, vendor_name=$2, vendor_code=$3, vendor_contact=$4, shop_id=$5, expected_delivery_date=COALESCE($6,expected_delivery_date), shipping_method=COALESCE($7,shipping_method), logistics_id=$8, logistics_name=$9, tracking_no=$10, remark=$11, status=$12, update_time=$13, flow_type=$15, consignee=COALESCE($16,consignee), mobile=COALESCE($17,mobile), address=COALESCE($18,address) WHERE id=$14 AND status=0",
    )
    .bind(vendor_id)
    .bind(&vendor_name)
    .bind(&vendor_code)
    .bind(&vendor_contact)
    .bind(shop_id)
    .bind(body.get("expectedDeliveryDate").and_then(Value::as_i64))
    .bind(body.get("shippingMethod").and_then(Value::as_i64).map(|v| v as i32))
    .bind(body.get("logisticsId").and_then(Value::as_i64).unwrap_or(0) as i32)
    .bind(body.get("logisticsName").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("trackingNo").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
    .bind(if target_draft { 0 } else { 1 })
    .bind(now).bind(id)
    .bind(flow_type)
    .bind(body.get("consignee").and_then(Value::as_str))
    .bind(body.get("mobile").and_then(Value::as_str))
    .bind(body.get("address").and_then(Value::as_str))
    .execute(&mut *tx).await.map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(())
}
/// 提交草稿（我方新增）：对已存内容执行与 create 相同的全量校验，
/// 通过后 status 0→1（待入库）并按当前供应商行刷新快照；校验不过不改状态。
pub(super) async fn order_submit(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "提交采购单")?;
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let row = sqlx::query("SELECT status, vendor_id, shop_id FROM purchase_order WHERE id=$1 AND is_del=0 LIMIT 1")
        .bind(id)
        .fetch_optional(&state.repos.pool).await.map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "采购订单不存在")))?;
    let status: i32 = row.try_get("status").unwrap_or(-1);
    if status != 0 {
        return Err(AppError(Error::biz(400, "只有草稿采购单可以提交")));
    }
    let vendor_id: i32 = row.try_get("vendor_id").unwrap_or(0);
    if vendor_id <= 0 {
        return Err(AppError(Error::biz(400, "请选择供应商")));
    }
    let snapshot = load_vendor_snapshot(&state, vendor_id).await?;
    ensure_vendor_enabled(&snapshot)?;
    let stored_shop_id: i32 = row.try_get("shop_id").unwrap_or(0);
    let shop_id = resolve_order_shop(&snapshot, stored_shop_id, true)?;
    let stored = sqlx::query(
        "SELECT vendor_product_sku_id, quantity FROM purchase_order_item WHERE order_id=$1 AND is_del=0",
    )
    .bind(id)
    .fetch_all(&state.repos.pool)
    .await
    .map_err(db)?;
    let pairs: Vec<(i64, i64)> = stored
        .iter()
        .map(|r| {
            (
                r.try_get("vendor_product_sku_id").unwrap_or(0),
                i64::from(r.try_get::<i32, _>("quantity").unwrap_or(0)),
            )
        })
        .collect();
    validate_formal_pairs(&pairs).map_err(|msg| AppError(Error::biz(400, msg)))?;
    let now = nextrade_common::utils::now_seconds() as i64;
    sqlx::query("UPDATE purchase_order SET status=1, vendor_name=$1, vendor_code=$2, vendor_contact=$3, shop_id=$4, update_time=$5, flow_type=$7 WHERE id=$6 AND status=0")
        .bind(&snapshot.vendor_name)
        .bind(&snapshot.vendor_code)
        .bind(&snapshot.vendor_contact)
        .bind(shop_id)
        .bind(now).bind(id)
        .bind(snapshot.flow_type)
        .execute(&state.repos.pool).await.map_err(db)?;
    ok(())
}
/// 删除草稿（我方新增）：仅草稿（status=0）可删，订单与明细一并软删；
/// 正式单沿用既有口径（本模块原本无采购单删除端点，正式单仍不可删）。
pub(super) async fn order_delete(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "删除采购单")?;
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let row = sqlx::query("SELECT status FROM purchase_order WHERE id=$1 AND is_del=0 LIMIT 1")
        .bind(id)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "采购订单不存在")))?;
    let status: i32 = row.try_get("status").unwrap_or(-1);
    if status != 0 {
        return Err(AppError(Error::biz(400, "只有草稿采购单可以删除")));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    sqlx::query("UPDATE purchase_order SET is_del=1, update_time=$1 WHERE id=$2 AND status=0")
        .bind(now)
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    sqlx::query("UPDATE purchase_order_item SET is_del=1 WHERE order_id=$1 AND is_del=0")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(())
}
pub(super) async fn order_finish(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "完结采购单")?;
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    // 未命中不再静默成功（与 return_confirm 同口径）：单据不存在或状态
    // 不在可结束集合时明确报错，避免 UI 显示成功但状态未流转。
    let row = sqlx::query("SELECT status FROM purchase_order WHERE id=$1 AND is_del=0 LIMIT 1")
        .bind(id)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "采购订单不存在")))?;
    let status: i32 = row.try_get("status").unwrap_or(-1);
    if !matches!(status, 1 | 2 | 5) {
        return Err(AppError(Error::biz(
            400,
            "只有待入库、部分入库或已发货的采购单可以结束",
        )));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    // status=5（已发货）同样可完结：语义与从待入库完结一致（放弃剩余收货），
    // 否则已发货未收货的单除收货外无任何出口（自动结束循环亦覆盖 5，见 scheduler）。
    sqlx::query("UPDATE purchase_order SET status=3, finish_reason=$1, finish_time=$2, update_time=$3 WHERE id=$4 AND status IN (1,2,5)")
        .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
        .bind(now).bind(now).bind(id)
        .execute(&state.repos.pool).await.map_err(db)?;
    ok(())
}

/// 供应商发货（我方新增，论坛帖 777863 门店采购流程的「发货」环）：
/// 采购单此前只有 待入库→(部分)入库 的状态流，供应商发货无落点 —— 物流
/// 字段只能在建单时由买方填写、且无任何状态表达。本端点把发货显式化：
/// 仅 status=1（待入库）可发货，入参物流公司/单号覆盖落库，状态 1→5
/// （已发货·待收货）；动作写入 purchase_operation_log（该表原版有、我方
/// 此前全仓零写入，本批起激活）。发货后仍走既有入库（收货）链确认收货。
pub(super) async fn order_ship(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    // 供应商接单/发货仅本家单（child_auth vendorPurchaseOrderModifyManage）。
    ensure_vendor_owns_doc(&state, "purchase_order", id, &tenant).await?;
    let row = sqlx::query(
        "SELECT status FROM purchase_order WHERE id=$1 AND is_del=0 LIMIT 1",
    )
    .bind(id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?
    .ok_or_else(|| AppError(Error::biz(400, "采购订单不存在")))?;
    let status: i32 = row.try_get("status").unwrap_or(-1);
    if status != 1 {
        return Err(AppError(Error::biz(400, "只有待入库的采购单可以发货")));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    let logistics_name = body
        .get("logisticsName")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let tracking_no = body
        .get("trackingNo")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    sqlx::query(
        "UPDATE purchase_order SET status=5, logistics_id=COALESCE($1,logistics_id), logistics_name=COALESCE($2,logistics_name), tracking_no=COALESCE($3,tracking_no), update_time=$4 WHERE id=$5 AND status=1",
    )
    .bind(body.get("logisticsId").and_then(Value::as_i64).map(|v| v as i32))
    .bind(logistics_name)
    .bind(tracking_no)
    .bind(now)
    .bind(id)
    .execute(&mut *tx)
    .await
    .map_err(db)?;
    sqlx::query(
        "INSERT INTO purchase_operation_log(business_type,business_id,action,from_status,to_status,remark,create_time,create_by_id,create_by_name,update_time,update_by_id,update_by_name,is_del) VALUES('purchase_order',$1,'ship',1,5,$2,$3,0,'', $3,0,'',0)",
    )
    .bind(id)
    .bind(match (logistics_name, tracking_no) {
        (Some(name), Some(no)) => format!("供应商发货：{name} {no}"),
        (Some(name), None) => format!("供应商发货：{name}"),
        (None, Some(no)) => format!("供应商发货：单号 {no}"),
        (None, None) => "供应商发货".to_string(),
    })
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(())
}
