//! TD-003 拆分：supply_chain 子模块 —— 采购收货（入库）。

use axum::{
    extract::{Extension, Query, State}, Json,
};
use serde_json::{json, Value};
use sqlx::{Row};
use nextrade_core::models::catalog::product_stock::{
    record_type as stock_record_type, StockInDTO, StockRecordDetailItem,
};
use nextrade_core::Error;
use nextrade_services::catalog::product_stock::StockOperator;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser, TenantContext};

use crate::AdminState;

use super::common::*;
use super::dual_mode::resolve_mapping;
use super::purchase_orders::order_create_inner;

// ————————————————— receipt / reconciliation / return —————————————————
pub(super) async fn receipt_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    ok(list_table_vendor_scoped(&state, "purchase_receipt", &q, &tenant).await?)
}
pub(super) async fn receipt_detail(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let id = q.id.unwrap_or(0);
    ensure_vendor_owns_doc(&state, "purchase_receipt", id, &tenant).await?;
    let mut receipt = detail_table(&state, "purchase_receipt", id).await?;
    let rows = sqlx::query(
        "SELECT * FROM purchase_receipt_item WHERE receipt_id=$1 AND is_del=0 ORDER BY id",
    )
    .bind(id)
    .fetch_all(&state.repos.pool)
    .await
    .map_err(db)?;
    if let Some(obj) = receipt.as_object_mut() {
        obj.insert(
            "items".into(),
            Value::Array(rows.iter().map(row_to_json).collect()),
        );
    }
    alias_detail_with_items(&mut receipt, &["items"]);
    ok(receipt)
}
/// 采购设置 `allow_over_receive` 的生效值（组织行优先、平台行兜底、
/// 空 = 继承）：该设置原版有（purchase_setting），此前全仓无消费方 ——
/// 设置页可配但入库恒拒超收。本批起由 receipt_save 消费。
pub(super) async fn load_allow_over_receive(state: &AdminState, shop_id: i32) -> Result<bool, AppError> {
    for sid in [shop_id, 0] {
        let row = sqlx::query(
            "SELECT allow_over_receive FROM purchase_setting WHERE shop_id=$1 AND is_del=0 ORDER BY id DESC LIMIT 1",
        )
        .bind(sid)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(db)?;
        if let Some(row) = row {
            if let Some(v) = row
                .try_get::<Option<i32>, _>("allow_over_receive")
                .ok()
                .flatten()
            {
                return Ok(v == 1);
            }
        }
    }
    Ok(false)
}

/// 入库校验前置的收齐行（receipt_save 专用）：归属/数量/超收口径全部
/// 校验通过后才进入库存落点与落库事务，避免半程失败留下脏单。
pub(super) struct ReceiptLine {
    order_item_id: i64,
    qty: i64,
    price: rust_decimal::Decimal,
    amount: rust_decimal::Decimal,
    product_id: i32,
    sku_id: i32,
    product_name: String,
    sku_name: String,
    product_sn: String,
    sku_sn: String,
    pic_thumb: String,
    product_unit: String,
}

pub(super) async fn receipt_save(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    forbid_vendor(&tenant, "办理采购入库")?;
    let mut order_id = body.get("orderId").and_then(Value::as_i64).unwrap_or(0);
    let mut inputs = body
        .get("items")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if inputs.is_empty() {
        return Err(AppError(Error::biz(400, "请选择入库商品")));
    }
    if order_id <= 0 {
        // 直采入库：先按采购单创建逻辑生成采购单，再把供应商规格映射到采购明细。
        let order_body = serde_json::json!({
            "vendorId": body.get("vendorId"),
            "expectedDeliveryDate": body.get("expectedDeliveryDate"),
            "shippingMethod": body.get("shippingMethod"),
            "logisticsId": body.get("logisticsId"),
            "logisticsName": body.get("logisticsName"),
            "trackingNo": body.get("trackingNo"),
            "remark": body.get("remark"),
            "items": inputs.clone()
        });
        let created = order_create_inner(state.clone(), order_body).await?;
        order_id = created
            .0
            .data
            .ok_or_else(|| AppError(Error::biz(400, "采购单创建失败")))?;
        let mut mapped = Vec::new();
        for input in inputs {
            let sku_id = input
                .get("vendorProductSkuId")
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let qty = input.get("quantity").and_then(Value::as_i64).unwrap_or(0);
            let row = sqlx::query("SELECT id FROM purchase_order_item WHERE order_id=$1 AND vendor_product_sku_id=$2 AND is_del=0 ORDER BY id DESC LIMIT 1")
                .bind(order_id).bind(sku_id)
                .fetch_optional(&state.repos.pool).await.map_err(db)?
                .ok_or_else(|| AppError(Error::biz(400, "采购明细生成失败")))?;
            mapped.push(serde_json::json!({
                "orderItemId": row.try_get::<i64, _>("id").unwrap_or(0),
                "quantity": qty
            }));
        }
        inputs = mapped;
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    let receipt_sn = unique_doc_sn(&state, "purchase_receipt", "receipt_sn", "PR", now).await?;

    // —— 单据事务（库存与单据同事务）：先锁采购单行，再校验与落库 ——
    // 历史结构：库存委托服务在单据事务之前逐行落库（自动提交），可收量
    // 预检在事务外走连接池无锁 —— ① 多行入库第 N 行落点报错时前 N-1 行
    // 库存已增、无入库单、无出入库记录，重试再入则前行重复计入；
    // ② 并发双发同一订单时双双通过预检，received_quantity 可超
    // ordered（超收关闭时亦然）、库存双记。现：订单行 FOR UPDATE 把
    // 同单收货串行化，校验在锁内按已提交状态复核；库存动作走
    // stock_in_tx 落在同一事务，任一步失败整体回滚、不留半成品。
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    let order = sqlx::query(
        "SELECT * FROM purchase_order WHERE id=$1 AND is_del=0 LIMIT 1 FOR UPDATE",
    )
    .bind(order_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?
    .ok_or_else(|| AppError(Error::biz(400, "采购订单不存在")))?;
    let status: i32 = order.try_get("status").unwrap_or(0);
    // 隔离守卫（草稿功能红线）：草稿（status=0）不是正式采购单，绝不可被入库引用。
    if status == 0 {
        return Err(AppError(Error::biz(400, "草稿采购单不能入库，请先提交")));
    }
    // status=5（已发货，我方新增）与 1/2 同为可收货状态：发货环不改变收货口径。
    if status != 1 && status != 2 && status != 5 {
        return Err(AppError(Error::biz(400, "采购订单已结束或状态不允许入库")));
    }
    let shop_id: i32 = order.try_get("shop_id").unwrap_or(0);
    // 租户隔离（PR #9）：采购单归属店铺须与登录身份一致；店铺账号不得
    // 以他人采购单收货（库存落点与入库单均按单据组织落库）。
    auth.ensure_shop_access(shop_id)?;
    let vendor_id: i32 = order.try_get("vendor_id").unwrap_or(0);
    let allow_over = load_allow_over_receive(&state, shop_id).await?;

    // —— 校验（锁内、无写入）：逐行核对明细归属与可收数量，收齐落库快照 ——
    let mut lines: Vec<ReceiptLine> = Vec::new();
    let mut total_qty = 0i64;
    let mut total_amount = rust_decimal::Decimal::ZERO;
    for input in &inputs {
        let order_item_id = input
            .get("orderItemId")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let qty = input.get("quantity").and_then(Value::as_i64).unwrap_or(0);
        if order_item_id <= 0 || qty <= 0 {
            return Err(AppError(Error::biz(400, "入库商品或数量不合法")));
        }
        let item = sqlx::query(
            "SELECT * FROM purchase_order_item WHERE id=$1 AND order_id=$2 AND is_del=0 LIMIT 1",
        )
        .bind(order_item_id)
        .bind(order_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "入库商品不属于采购订单")))?;
        let ordered: i32 = item.try_get("quantity").unwrap_or(0);
        let received: i32 = item.try_get("received_quantity").unwrap_or(0);
        // 超收口径：采购设置 allow_over_receive 生效（组织行→平台行）时放行，
        // 否则与历史一致拒绝超收（完成判定 received>=quantity 天然兼容超收）。
        if !allow_over && received + qty as i32 > ordered {
            return Err(AppError(Error::biz(400, "入库数量超过剩余采购数量")));
        }
        let price = item
            .try_get::<rust_decimal::Decimal, _>("purchase_price")
            .unwrap_or_default();
        let amount = price * rust_decimal::Decimal::from(qty);
        // 双模式未绑定商品：入库前须有对应关系，否则明确报错不落库存。
        let mut line_product_id: i32 = item.try_get("product_id").unwrap_or(0);
        let mut line_sku_id: i32 = item.try_get("sku_id").unwrap_or(0);
        if line_product_id <= 0 {
            let vendor_sku_id: i64 = item.try_get("vendor_product_sku_id").unwrap_or(0);
            match resolve_mapping(&state.repos.pool, shop_id, vendor_sku_id).await? {
                Some((mapped_product, mapped_sku)) => {
                    line_product_id = mapped_product;
                    if line_sku_id <= 0 {
                        line_sku_id = mapped_sku;
                    }
                }
                None => {
                    return Err(AppError(Error::biz(
                        400,
                        "该商品尚未建立采购入库对应关系，请先对应门店商品",
                    )));
                }
            }
        }
        lines.push(ReceiptLine {
            order_item_id,
            qty,
            price,
            amount,
            product_id: line_product_id,
            sku_id: line_sku_id,
            product_name: item.try_get::<String, _>("product_name").unwrap_or_default(),
            sku_name: item.try_get::<String, _>("sku_name").unwrap_or_default(),
            product_sn: item.try_get::<String, _>("product_sn").unwrap_or_default(),
            sku_sn: item.try_get::<String, _>("sku_sn").unwrap_or_default(),
            pic_thumb: item.try_get::<String, _>("pic_thumb").unwrap_or_default(),
            product_unit: item.try_get::<String, _>("product_unit").unwrap_or_default(),
        });
        total_qty += qty;
        total_amount += amount;
    }

    // —— 库存落点：委托库存体系出入库服务（原版 record_type 11 = 采购入库）——
    // 此前本链直接 UPDATE product/product_sku 的平台库存：门店采购（组织
    // shop_id>0）落不到门店分配库存、不生成出入库记录与库存流水、
    // purchase_receipt.stock_record_id 恒写 0。现按订单组织由库存服务统一
    // 裁决落点（组织自有商品直落商品库存；平台商品落门店分配库存、未分配
    // 明确报错），生成的出入库记录 id 回填 stock_record_id。
    // 事务口径：走 stock_in_tx 落在本函数已开启的单据事务内（订单行锁
    // 已持有），库存增减/出入库记录/库存日志与入库单、订单进度同提交
    // 同回滚；落点在中途报错时整个收货回滚，不再留无单据的库存增量。
    let stock_record_id = state
        .catalog
        .product_stock
        .stock_in_tx(
            &mut *tx,
            &StockInDTO {
                r#type: Some(stock_record_type::PURCHASE_IN),
                comment: Some(format!("采购入库 {receipt_sn}")),
                product_stock_record_detail_list: lines
                    .iter()
                    .map(|l| StockRecordDetailItem {
                        record_detail_id: None,
                        stock_record_id: None,
                        product_id: Some(l.product_id),
                        sku_id: if l.sku_id > 0 { Some(l.sku_id) } else { None },
                        quantity: Some(l.qty as i32),
                    })
                    .collect(),
                product_total: Some(total_qty as i32),
            },
            &StockOperator::new(shop_id, Some(auth.username.clone()), shop_id == 0),
        )
        .await?;

    // —— 单据落库（同事务）：入库单 + 明细 + 订单已收量/状态推进 ——
    let receipt_id: i64 = sqlx::query_scalar(
        "INSERT INTO purchase_receipt(receipt_sn,order_id,shop_id,vendor_id,business_date,status,total_quantity,total_amount,stock_record_id,remark,confirm_time,version,create_time,update_time) VALUES($1,$2,$3,$4,$5,2,$6,$7,$8,$9,$10,0,$11,$12) RETURNING id",
    )
    .bind(&receipt_sn)
    .bind(order_id)
    .bind(shop_id)
    .bind(vendor_id)
    .bind(body.get("businessDate").and_then(Value::as_i64).unwrap_or(now))
    .bind(total_qty)
    .bind(total_amount)
    .bind(stock_record_id)
    .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
    .bind(now).bind(now).bind(now)
    .fetch_one(&mut *tx).await.map_err(db)?;
    for line in &lines {
        sqlx::query(
            "UPDATE purchase_order_item SET received_quantity=received_quantity+$1 WHERE id=$2",
        )
        .bind(line.qty as i32)
        .bind(line.order_item_id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
        sqlx::query(
            "INSERT INTO purchase_receipt_item(receipt_id,order_item_id,product_id,sku_id,product_name,sku_name,product_sn,sku_sn,pic_thumb,product_unit,quantity,returned_quantity,purchase_price,amount,create_time,update_time) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,$12,$13,$14,$15)",
        )
        .bind(receipt_id).bind(line.order_item_id).bind(line.product_id).bind(line.sku_id)
        .bind(&line.product_name)
        .bind(&line.sku_name)
        .bind(&line.product_sn)
        .bind(&line.sku_sn)
        .bind(&line.pic_thumb)
        .bind(&line.product_unit)
        .bind(line.qty as i32).bind(line.price).bind(line.amount).bind(now).bind(now)
        .execute(&mut *tx).await.map_err(db)?;
    }
    let (pending,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM purchase_order_item WHERE order_id=$1 AND is_del=0 AND received_quantity < quantity",
    ).bind(order_id).fetch_one(&mut *tx).await.map_err(db)?;
    let next_status = if pending == 0 { 3 } else { 2 };
    sqlx::query("UPDATE purchase_order SET status=$1, received_quantity=received_quantity+$2, update_time=$3 WHERE id=$4")
        .bind(next_status).bind(total_qty).bind(now).bind(order_id)
        .execute(&mut *tx).await.map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(receipt_id)
}
