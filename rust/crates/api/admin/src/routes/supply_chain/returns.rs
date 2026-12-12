//! TD-003 拆分：supply_chain 子模块 —— 采购退货。

use axum::{
    extract::{Extension, Query, State}, Json,
};
use serde_json::{Value};
use sqlx::{Row};
use std::str::FromStr;
use nextrade_core::models::catalog::product_stock::{
    record_type as stock_record_type, StockInDTO, StockRecordDetailItem,
};
use nextrade_core::Error;
use nextrade_services::catalog::product_stock::StockOperator;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser, TenantContext};

use crate::AdminState;

use super::common::*;

pub(super) async fn return_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    // 供应商端采购退货面：强制本家作用域（FIX2-B 死种子接通）。
    ok(list_table_vendor_scoped(&state, "purchase_return", &q, &tenant).await?)
}
pub(super) async fn return_detail(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    ensure_vendor_owns_doc(&state, "purchase_return", q.id.unwrap_or(0), &tenant).await?;
    let mut detail = detail_table(&state, "purchase_return", q.id.unwrap_or(0)).await?;
    add_camel_aliases(&mut detail);
    ok(detail)
}
/// 退货校验前置的收齐行（return_save 专用，口径同 ReceiptLine）。
pub(super) struct ReturnLine {
    receipt_item_id: i64,
    qty: i64,
    original_price: rust_decimal::Decimal,
    return_price: rust_decimal::Decimal,
    amount: rust_decimal::Decimal,
    product_id: i32,
    sku_id: i32,
    product_name: String,
    sku_name: String,
    product_sn: String,
    sku_sn: String,
    pic_thumb: String,
    product_unit: String,
    /// 入库行总量 / 已退量（落 returnable 快照用）
    received_qty: i32,
    returned_qty: i32,
    reason: String,
}

pub(super) async fn return_save(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    forbid_vendor(&tenant, "新建采购退货单")?;
    let receipt_id = body.get("receiptId").and_then(Value::as_i64).unwrap_or(0);
    if receipt_id <= 0 {
        return Err(AppError(Error::biz(400, "采购入库单不能为空")));
    }
    let inputs = body
        .get("items")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if inputs.is_empty() {
        return Err(AppError(Error::biz(400, "请选择退货商品")));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    let return_sn = unique_doc_sn(&state, "purchase_return", "return_sn", "PT", now).await?;

    // —— 单据事务（库存与单据同事务）：先锁入库单行，再校验与落库 ——
    // 与 receipt_save 同口径：历史结构下可退量预检在事务外无锁、库存
    // 扣减先于单据落库自动提交，并发双发可双扣库存/超量退货，部分
    // 失败留无单据的库存扣减。现入库单行 FOR UPDATE 串行化同单退货，
    // 校验在锁内复核，库存走 stock_out_tx 与单据同事务。
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    let receipt = sqlx::query(
        "SELECT * FROM purchase_receipt WHERE id=$1 AND is_del=0 LIMIT 1 FOR UPDATE",
    )
    .bind(receipt_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?
    .ok_or_else(|| AppError(Error::biz(400, "采购入库单不存在或未确认")))?;
    if receipt.try_get::<i32, _>("status").unwrap_or(0) != 2 {
        return Err(AppError(Error::biz(400, "采购入库单不存在或未确认")));
    }
    let shop_id: i32 = receipt.try_get("shop_id").unwrap_or(0);
    // 租户隔离（PR #9）：入库单归属店铺须与登录身份一致；店铺账号不得
    // 以他人入库单退货（库存落点与退货单均按单据组织落库）。
    auth.ensure_shop_access(shop_id)?;
    let vendor_id: i32 = receipt.try_get("vendor_id").unwrap_or(0);
    let order_id: i64 = receipt.try_get("order_id").unwrap_or(0);

    // —— 校验（锁内、无写入）——
    let mut lines: Vec<ReturnLine> = Vec::new();
    let mut total_qty = 0i64;
    let mut total_amount = rust_decimal::Decimal::ZERO;
    for input in &inputs {
        let item_id = input
            .get("receiptItemId")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let qty = input.get("quantity").and_then(Value::as_i64).unwrap_or(0);
        if item_id <= 0 || qty <= 0 {
            return Err(AppError(Error::biz(400, "退货商品或数量不合法")));
        }
        let item = sqlx::query(
            "SELECT * FROM purchase_receipt_item WHERE id=$1 AND receipt_id=$2 AND is_del=0 LIMIT 1",
        )
        .bind(item_id)
        .bind(receipt_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "退货明细不属于入库单")))?;
        let q: i32 = item.try_get("quantity").unwrap_or(0);
        let returned: i32 = item.try_get("returned_quantity").unwrap_or(0);
        if returned + qty as i32 > q {
            return Err(AppError(Error::biz(400, "退货数量超过可退数量")));
        }
        let original_price = item
            .try_get::<rust_decimal::Decimal, _>("purchase_price")
            .unwrap_or_default();
        // 退货价双口径解析（我方修复，同 purchasePrice）：线上前端传 JSON
        // 数字，历史只认字符串且缺失/非法回退不一致 —— 数字恒被解析成 0，
        // 退货金额全线失真。现：字符串/数字均可，非法回退原采购价，缺失
        // 亦按原采购价（与「按原价退」的业务直觉一致）。
        let return_price = match input.get("returnPrice") {
            Some(Value::String(s)) => rust_decimal::Decimal::from_str(s.trim())
                .unwrap_or(original_price),
            Some(Value::Number(n)) => rust_decimal::Decimal::from_str(&n.to_string())
                .unwrap_or(original_price),
            _ => original_price,
        };
        let amount = return_price * rust_decimal::Decimal::from(qty);
        lines.push(ReturnLine {
            receipt_item_id: item_id,
            qty,
            original_price,
            return_price,
            amount,
            product_id: item.try_get("product_id").unwrap_or(0),
            sku_id: item.try_get("sku_id").unwrap_or(0),
            product_name: item.try_get::<String, _>("product_name").unwrap_or_default(),
            sku_name: item.try_get::<String, _>("sku_name").unwrap_or_default(),
            product_sn: item.try_get::<String, _>("product_sn").unwrap_or_default(),
            sku_sn: item.try_get::<String, _>("sku_sn").unwrap_or_default(),
            pic_thumb: item.try_get::<String, _>("pic_thumb").unwrap_or_default(),
            product_unit: item.try_get::<String, _>("product_unit").unwrap_or_default(),
            received_qty: q,
            returned_qty: returned,
            reason: input
                .get("reason")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
        });
        total_qty += qty;
        total_amount += amount;
    }

    // —— 库存落点：委托库存体系出库服务（原版 record_type 25 = 采购退货出库）——
    // 此前本链直接扣 product 平台库存（SKU 侧 GREATEST 静默钳 0）：门店库存
    // 不动、库存不足被掩盖、无出入库记录。现与入库同口径由库存服务按组织
    // 落点裁决（不足明确报错），记录 id 回填 purchase_return.stock_record_id。
    // 事务口径：走 stock_out_tx 落在本函数已开启的单据事务内（入库单行
    // 锁已持有），与退货单、入库行已退量同提交同回滚。
    let stock_record_id = state
        .catalog
        .product_stock
        .stock_out_tx(
            &mut *tx,
            &StockInDTO {
                r#type: Some(stock_record_type::PURCHASE_RETURN_OUT),
                comment: Some(format!("采购退货 {return_sn}")),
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

    // —— 单据落库（同事务）：退货单 + 明细 + 入库行已退量 ——
    let return_id: i64 = sqlx::query_scalar(
        "INSERT INTO purchase_return(return_sn,order_id,receipt_id,shop_id,vendor_id,business_date,status,total_quantity,total_amount,stock_record_id,reason,remark,confirm_time,version,create_time,update_time) VALUES($1,$2,$3,$4,$5,$6,2,$7,$8,$9,$10,$11,$12,0,$13,$14) RETURNING id",
    )
    .bind(&return_sn).bind(order_id).bind(receipt_id).bind(shop_id).bind(vendor_id)
    .bind(body.get("businessDate").and_then(Value::as_i64).unwrap_or(now))
    .bind(total_qty).bind(total_amount).bind(stock_record_id)
    .bind(body.get("reason").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
    .bind(now).bind(now).bind(now)
    .fetch_one(&mut *tx).await.map_err(db)?;
    for line in &lines {
        sqlx::query(
            "INSERT INTO purchase_return_item(return_id,receipt_item_id,product_id,sku_id,product_name,sku_name,product_sn,sku_sn,pic_thumb,product_unit,quantity,returnable_quantity,available_quantity,returnable_quantity_after,original_price,return_price,amount,reason,create_time,update_time) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)",
        )
        .bind(return_id).bind(line.receipt_item_id).bind(line.product_id).bind(line.sku_id)
        .bind(&line.product_name)
        .bind(&line.sku_name)
        .bind(&line.product_sn)
        .bind(&line.sku_sn)
        .bind(&line.pic_thumb)
        .bind(&line.product_unit)
        .bind(line.qty as i32)
        .bind(line.received_qty)
        .bind(line.received_qty - line.returned_qty)
        .bind(line.received_qty - line.returned_qty - line.qty as i32)
        .bind(line.original_price).bind(line.return_price).bind(line.amount)
        .bind(&line.reason)
        .bind(now).bind(now)
        .execute(&mut *tx).await.map_err(db)?;
        sqlx::query(
            "UPDATE purchase_receipt_item SET returned_quantity=returned_quantity+$1 WHERE id=$2",
        )
        .bind(line.qty as i32)
        .bind(line.receipt_item_id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    }
    tx.commit().await.map_err(db)?;
    ok(return_id)
}

pub(super) async fn return_confirm(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    // 供应商确认收货仅本家退货单（vendorPurchaseReturnModifyManage）。
    ensure_vendor_owns_doc(
        &state,
        "purchase_return",
        body.get("id").and_then(Value::as_i64).unwrap_or(0),
        &tenant,
    )
    .await?;
    // 我方修复（方向性缺陷）：历史实现把退货单状态置为 1（待确认）——
    // 「确认」动作反而把已确认（2）的退货打回待确认，使其脱离对账候选
    // 且与已扣库存的事实不一致。现口径：仅 待确认(1) → 已确认(2) 的条件
    // 更新；本系统退货由 return_save 保存即确认（status=2），对已确认单
    // 调用本端点为无操作成功（幂等），不存在的单据明确报错。
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let row = sqlx::query(
        "SELECT status FROM purchase_return WHERE id=$1 AND is_del=0 LIMIT 1",
    )
    .bind(id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?
    .ok_or_else(|| AppError(Error::biz(400, "采购退货单不存在")))?;
    let status: i32 = row.try_get("status").unwrap_or(0);
    if status == 1 {
        let now = nextrade_common::utils::now_seconds() as i64;
        sqlx::query(
            "UPDATE purchase_return SET status=2, confirm_time=COALESCE(confirm_time,$1), update_time=$1 WHERE id=$2 AND status=1",
        )
        .bind(now)
        .bind(id)
        .execute(&state.repos.pool)
        .await
        .map_err(db)?;
    }
    ok(())
}
pub(super) async fn return_delete(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "删除采购退货单")?;
    // 我方修复：历史实现对任意状态直接软删 —— 已确认退货（status=2）已扣
    // 库存、已增入库行 returned_quantity，删除后两处均不回滚，库存与可退
    // 量永久失真。现仅待确认（status=1，未产生库存事实）可删；已确认退货
    // 如需冲销应走新的退货/对账口径，不在此开洞。前端未调用本端点。
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let row = sqlx::query(
        "SELECT status FROM purchase_return WHERE id=$1 AND is_del=0 LIMIT 1",
    )
    .bind(id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?
    .ok_or_else(|| AppError(Error::biz(400, "采购退货单不存在")))?;
    let status: i32 = row.try_get("status").unwrap_or(0);
    if status != 1 {
        return Err(AppError(Error::biz(400, "已确认的采购退货单不可删除")));
    }
    soft_delete(&state, "purchase_return", id).await?;
    ok(())
}
