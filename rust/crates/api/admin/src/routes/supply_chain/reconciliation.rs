//! TD-003 拆分：supply_chain 子模块 —— 采购对账。

use axum::{
    extract::{Extension, Query, State}, Json,
};
use serde_json::{json, Value};
use sqlx::{Postgres, QueryBuilder, Row};
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AppError, TenantContext};

use crate::AdminState;

use super::common::*;
use super::payments::ensure_payable_for;

pub(super) async fn reconciliation_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    // 供应商端采购对账面：强制本家作用域（FIX2-B 死种子接通）。
    ok(list_table_vendor_scoped(&state, "purchase_reconciliation", &q, &tenant).await?)
}
pub(super) async fn reconciliation_detail(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let id = q.id.unwrap_or(0);
    ensure_vendor_owns_doc(&state, "purchase_reconciliation", id, &tenant).await?;
    let mut rec = detail_table(&state, "purchase_reconciliation", id).await?;
    let sources = sqlx::query(
        "SELECT s.*, CASE WHEN s.source_type=1 THEN (SELECT r.confirm_time FROM purchase_receipt r WHERE r.id=s.source_id LIMIT 1) ELSE (SELECT pr.confirm_time FROM purchase_return pr WHERE pr.id=s.source_id LIMIT 1) END AS confirm_time FROM purchase_reconciliation_source s WHERE s.reconciliation_id=$1 AND s.is_del=0 ORDER BY s.id",
    )
    .bind(id)
    .fetch_all(&state.repos.pool).await.map_err(db)?;
    let items = sqlx::query("SELECT * FROM purchase_reconciliation_item WHERE reconciliation_id=$1 AND is_del=0 ORDER BY id")
        .bind(id)
        .fetch_all(&state.repos.pool).await.map_err(db)?;
    if let Some(obj) = rec.as_object_mut() {
        obj.insert(
            "sources".into(),
            Value::Array(sources.iter().map(row_to_json).collect()),
        );
        obj.insert(
            "items".into(),
            Value::Array(items.iter().map(row_to_json).collect()),
        );
    }
    alias_detail_with_items(&mut rec, &["sources", "items"]);
    ok(rec)
}
/// 对账候选来源（我方重写，门店采购全流程批）：历史实现直接把
/// purchase_receipt 原表行当候选返回 —— 与前端选择器契约（sourceType/
/// sourceId/sn/amount/confirmTime/items）完全不符：前端拼出的 sourceId
/// 恒为空、退货单永不出现、vendorId 参数被 Pg 结构忽略（无此字段）。
/// 现口径：入库单（status=2 已确认）与退货单（status=2 已确认）的 UNION
/// 视图，按 vendorId/shopId 过滤，逐行附明细；且排除已被未作废对账单
/// 占用的来源（占用判定见 save_reconciliation 的来源占用校验）。
pub(super) async fn reconciliation_candidates(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    forbid_vendor(&tenant, "新建采购对账单")?;
    let (page, size, offset) = page_of(&q);
    // 两分支共用的占用排除片段（source_type 在各分支内固定）。
    let occupied = |source_type: i32, alias: &str| {
        format!(
            "NOT EXISTS (SELECT 1 FROM purchase_reconciliation_source s \
             JOIN purchase_reconciliation rec ON rec.id = s.reconciliation_id \
             WHERE s.is_del = 0 AND rec.is_del = 0 AND rec.status <> 4 \
             AND s.source_type = {source_type} AND s.source_id = {alias}.id)"
        )
    };
    let branch = |table: &str, sn_col: &str, source_type: i32| {
        format!(
            "SELECT {source_type} AS source_type, d.id AS source_id, d.{sn_col} AS sn, \
             d.business_date AS business_date, d.total_amount AS amount, \
             d.total_quantity AS total_quantity, d.vendor_id AS vendor_id, \
             d.shop_id AS shop_id, d.confirm_time AS confirm_time, v.vendor_name AS vendor_name \
             FROM {table} d LEFT JOIN vendor v ON v.vendor_id = d.vendor_id \
             WHERE d.is_del = 0 AND d.status = 2 AND {occupied}",
            occupied = occupied(source_type, "d")
        )
    };
    let union_sql = format!(
        "{} UNION ALL {}",
        branch("purchase_receipt", "receipt_sn", 1),
        branch("purchase_return", "return_sn", 2)
    );
    let mut cq: QueryBuilder<'_, Postgres> =
        QueryBuilder::new(format!("SELECT COUNT(*) FROM ({union_sql}) c WHERE 1=1"));
    let mut rq: QueryBuilder<'_, Postgres> =
        QueryBuilder::new(format!("SELECT * FROM ({union_sql}) c WHERE 1=1"));
    if let Some(vendor_id) = q.vendor_id {
        cq.push(" AND c.vendor_id = ").push_bind(vendor_id);
        rq.push(" AND c.vendor_id = ").push_bind(vendor_id);
    }
    if let Some(shop_id) = q.shop_id {
        cq.push(" AND c.shop_id = ").push_bind(shop_id);
        rq.push(" AND c.shop_id = ").push_bind(shop_id);
    }
    rq.push(" ORDER BY c.business_date DESC, c.source_id DESC LIMIT ")
        .push_bind(size as i64)
        .push(" OFFSET ")
        .push_bind(offset);
    let (total,): (i64,) = cq
        .build_query_as()
        .fetch_one(&state.repos.pool)
        .await
        .map_err(db)?;
    let rows = rq.build().fetch_all(&state.repos.pool).await.map_err(db)?;

    // 明细批量附挂（入库/退货各一次 ANY 查询，避免逐行往返）。
    let receipt_ids: Vec<i64> = rows
        .iter()
        .filter(|r| r.try_get::<i32, _>("source_type").unwrap_or(0) == 1)
        .map(|r| r.try_get::<i64, _>("source_id").unwrap_or(0))
        .collect();
    let return_ids: Vec<i64> = rows
        .iter()
        .filter(|r| r.try_get::<i32, _>("source_type").unwrap_or(0) == 2)
        .map(|r| r.try_get::<i64, _>("source_id").unwrap_or(0))
        .collect();
    let mut items_by_source: std::collections::HashMap<(i32, i64), Vec<Value>> =
        std::collections::HashMap::new();
    if !receipt_ids.is_empty() {
        let item_rows = sqlx::query(
            "SELECT receipt_id, product_id, sku_id, product_name, sku_name, product_sn, sku_sn, pic_thumb, product_unit, quantity, purchase_price, amount FROM purchase_receipt_item WHERE receipt_id = ANY($1) AND is_del=0 ORDER BY id",
        )
        .bind(&receipt_ids)
        .fetch_all(&state.repos.pool)
        .await
        .map_err(db)?;
        for r in &item_rows {
            let price = r
                .try_get::<rust_decimal::Decimal, _>("purchase_price")
                .unwrap_or_default();
            items_by_source
                .entry((1, r.try_get::<i64, _>("receipt_id").unwrap_or(0)))
                .or_default()
                .push(json!({
                    "productId": r.try_get::<i32, _>("product_id").unwrap_or(0),
                    "skuId": r.try_get::<i32, _>("sku_id").unwrap_or(0),
                    "productName": r.try_get::<String, _>("product_name").unwrap_or_default(),
                    "skuName": r.try_get::<String, _>("sku_name").unwrap_or_default(),
                    "productSn": r.try_get::<String, _>("product_sn").unwrap_or_default(),
                    "skuSn": r.try_get::<String, _>("sku_sn").unwrap_or_default(),
                    "picThumb": r.try_get::<String, _>("pic_thumb").unwrap_or_default(),
                    "productUnit": r.try_get::<String, _>("product_unit").unwrap_or_default(),
                    "quantity": r.try_get::<i32, _>("quantity").unwrap_or(0),
                    "price": price.to_string(),
                    "purchasePrice": price.to_string(),
                    "amount": r.try_get::<rust_decimal::Decimal, _>("amount").unwrap_or_default().to_string(),
                }));
        }
    }
    if !return_ids.is_empty() {
        let item_rows = sqlx::query(
            "SELECT return_id, product_id, sku_id, product_name, sku_name, product_sn, sku_sn, pic_thumb, product_unit, quantity, return_price, amount FROM purchase_return_item WHERE return_id = ANY($1) AND is_del=0 ORDER BY id",
        )
        .bind(&return_ids)
        .fetch_all(&state.repos.pool)
        .await
        .map_err(db)?;
        for r in &item_rows {
            let price = r
                .try_get::<rust_decimal::Decimal, _>("return_price")
                .unwrap_or_default();
            items_by_source
                .entry((2, r.try_get::<i64, _>("return_id").unwrap_or(0)))
                .or_default()
                .push(json!({
                    "productId": r.try_get::<i32, _>("product_id").unwrap_or(0),
                    "skuId": r.try_get::<i32, _>("sku_id").unwrap_or(0),
                    "productName": r.try_get::<String, _>("product_name").unwrap_or_default(),
                    "skuName": r.try_get::<String, _>("sku_name").unwrap_or_default(),
                    "productSn": r.try_get::<String, _>("product_sn").unwrap_or_default(),
                    "skuSn": r.try_get::<String, _>("sku_sn").unwrap_or_default(),
                    "picThumb": r.try_get::<String, _>("pic_thumb").unwrap_or_default(),
                    "productUnit": r.try_get::<String, _>("product_unit").unwrap_or_default(),
                    "quantity": r.try_get::<i32, _>("quantity").unwrap_or(0),
                    "price": price.to_string(),
                    "returnPrice": price.to_string(),
                    "amount": r.try_get::<rust_decimal::Decimal, _>("amount").unwrap_or_default().to_string(),
                }));
        }
    }

    let records: Vec<Value> = rows
        .iter()
        .map(|r| {
            let source_type = r.try_get::<i32, _>("source_type").unwrap_or(1);
            let source_id = r.try_get::<i64, _>("source_id").unwrap_or(0);
            json!({
                "sourceType": source_type,
                "sourceId": source_id,
                "sn": r.try_get::<String, _>("sn").unwrap_or_default(),
                "businessDate": r.try_get::<i64, _>("business_date").unwrap_or(0),
                "amount": r.try_get::<rust_decimal::Decimal, _>("amount").unwrap_or_default().to_string(),
                "totalQuantity": r.try_get::<i32, _>("total_quantity").unwrap_or(0),
                "vendorId": r.try_get::<i32, _>("vendor_id").unwrap_or(0),
                "vendorName": r.try_get::<Option<String>, _>("vendor_name").ok().flatten().unwrap_or_default(),
                "shopId": r.try_get::<i32, _>("shop_id").unwrap_or(0),
                "confirmTime": r.try_get::<Option<i64>, _>("confirm_time").ok().flatten(),
                "items": items_by_source.get(&(source_type, source_id)).cloned().unwrap_or_default(),
            })
        })
        .collect();
    ok(json!({"records": records, "total": total, "page": page, "size": size}))
}

/// 对账导出（C-13 后端侧，site-audit-backend2）：此前返回 JSON 信封，
/// 前端存成无扩展名文件冒充 Excel。现真生成 xlsx 并带
/// Content-Disposition；过滤口径与列表一致（shopId/status/keyword，
/// keyword 与 reconciliationSn 均匹配对账单号）。
pub(super) async fn reconciliation_export(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> std::result::Result<axum::response::Response, AppError> {
    let mut qb: QueryBuilder<'_, Postgres> =
        QueryBuilder::new("SELECT * FROM purchase_reconciliation WHERE is_del=0");
    if let Some(scope) = vendor_scope_of(&tenant)? {
        qb.push(" AND vendor_id=").push_bind(scope);
    }
    if let Some(shop_id) = q.shop_id {
        qb.push(" AND shop_id=").push_bind(shop_id);
    }
    if let Some(status) = q.status {
        qb.push(" AND status=").push_bind(status);
    }
    let kw = q
        .keyword
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| {
            q.reconciliation_sn
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
        });
    if let Some(kw) = kw {
        qb.push(" AND reconciliation_sn ILIKE ")
            .push_bind(format!("%{kw}%"));
    }
    qb.push(" ORDER BY id DESC LIMIT 5000");
    let rows = qb.build().fetch_all(&state.repos.pool).await.map_err(db)?;
    let cell = |row: &Value, key: &str| -> String {
        match row.get(key) {
            Some(Value::String(s)) => s.clone(),
            Some(Value::Number(n)) => n.to_string(),
            _ => String::new(),
        }
    };
    let data: Vec<Vec<String>> = rows
        .iter()
        .map(row_to_json)
        .map(|row| {
            let status_name = match cell(&row, "status").as_str() {
                "1" => "待审核",
                "2" => "已通过",
                "3" => "已驳回",
                "4" => "已作废",
                _ => "",
            };
            let create_time = row
                .get("create_time")
                .and_then(Value::as_i64)
                .filter(|s| *s > 0)
                .map(format_unix_seconds)
                .unwrap_or_default();
            vec![
                cell(&row, "reconciliation_sn"),
                cell(&row, "vendor_id"),
                status_name.to_string(),
                cell(&row, "receipt_amount"),
                cell(&row, "return_amount"),
                cell(&row, "total_amount"),
                cell(&row, "remark"),
                cell(&row, "review_remark"),
                create_time,
            ]
        })
        .collect();
    let bytes = nextrade_services::system::excel::build_xlsx(
        &[
            "对账单号",
            "供应商ID",
            "状态",
            "入库金额",
            "退货金额",
            "对账金额",
            "备注",
            "审核备注",
            "创建时间",
        ],
        &data,
        "采购对账单",
    )
    .map_err(AppError)?;
    Ok(crate::support::excel_response::xlsx_response(
        bytes,
        "purchase_reconciliation.xlsx",
    ))
}
pub(super) async fn reconciliation_create(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    forbid_vendor(&tenant, "新建采购对账单")?;
    save_reconciliation(&state, body, false).await
}
pub(super) async fn reconciliation_update(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "编辑采购对账单")?;
    save_reconciliation(&state, body, true).await?;
    ok(())
}

pub(super) async fn save_reconciliation(state: &AdminState, body: Value, is_update: bool) -> ApiResult<i64> {
    let vendor_id = body.get("vendorId").and_then(Value::as_i64).unwrap_or(0) as i32;
    if vendor_id <= 0 {
        return Err(AppError(Error::biz(400, "请选择供应商")));
    }
    let vendor = sqlx::query("SELECT vendor_id, vendor_name, vendor_code, contact_mobile, shop_id FROM vendor WHERE vendor_id=$1 AND source_type=2 LIMIT 1")
        .bind(vendor_id).fetch_optional(&state.repos.pool).await.map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "供应商不存在")))?;
    let shop_id: i32 = vendor.try_get("shop_id").unwrap_or(0);
    let sources = body
        .get("sources")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if sources.is_empty() {
        return Err(AppError(Error::biz(400, "请选择对账来源单据")));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    let existing_id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    let reconciliation_id = if is_update && existing_id > 0 {
        let row = sqlx::query(
            "SELECT status FROM purchase_reconciliation WHERE id=$1 AND is_del=0 LIMIT 1",
        )
        .bind(existing_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        .ok_or_else(|| AppError(Error::biz(400, "采购对账单不存在")))?;
        let status: i32 = row.try_get("status").unwrap_or(0);
        if status != 3 {
            return Err(AppError(Error::biz(400, "只有已驳回采购对账单可以修改")));
        }
        // 先释放旧来源占用（来源单据 reconciliation_id 回写），再删来源/快照重建。
        sqlx::query("UPDATE purchase_receipt r SET reconciliation_id=NULL FROM purchase_reconciliation_source s WHERE s.reconciliation_id=$1 AND s.source_type=1 AND s.source_id=r.id")
            .bind(existing_id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        sqlx::query("UPDATE purchase_return pr SET reconciliation_id=NULL FROM purchase_reconciliation_source s WHERE s.reconciliation_id=$1 AND s.source_type=2 AND s.source_id=pr.id")
            .bind(existing_id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        sqlx::query("DELETE FROM purchase_reconciliation_source WHERE reconciliation_id=$1")
            .bind(existing_id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        sqlx::query("DELETE FROM purchase_reconciliation_item WHERE reconciliation_id=$1")
            .bind(existing_id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        sqlx::query("UPDATE purchase_reconciliation SET vendor_id=$1, shop_id=$2, remark=$3, status=1, update_time=$4 WHERE id=$5")
            .bind(vendor_id).bind(shop_id).bind(body.get("remark").and_then(Value::as_str).unwrap_or("")).bind(now).bind(existing_id)
            .execute(&mut *tx).await.map_err(db)?;
        existing_id
    } else {
        let sn = unique_doc_sn(state, "purchase_reconciliation", "reconciliation_sn", "PC", now).await?;
        let snapshot = serde_json::json!({
            "vendorId": vendor_id,
            "vendorName": vendor.try_get::<String,_>("vendor_name").unwrap_or_default(),
            "vendorCode": vendor.try_get::<String,_>("vendor_code").unwrap_or_default(),
            "contactMobile": vendor.try_get::<String,_>("contact_mobile").unwrap_or_default()
        })
        .to_string();
        sqlx::query_scalar("INSERT INTO purchase_reconciliation(reconciliation_sn,shop_id,vendor_id,status,receipt_amount,return_amount,total_amount,supplier_snapshot,remark,version,create_time,update_time) VALUES($1,$2,$3,1,0,0,0,$4,$5,0,$6,$7) RETURNING id")
            .bind(&sn).bind(shop_id).bind(vendor_id).bind(snapshot)
            .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
            .bind(now).bind(now)
            .fetch_one(&mut *tx).await.map_err(db)?
    };
    let mut receipt_amount = rust_decimal::Decimal::ZERO;
    let mut return_amount = rust_decimal::Decimal::ZERO;
    let mut seen_sources: std::collections::HashSet<(i32, i64)> =
        std::collections::HashSet::new();
    for source in sources {
        let source_type = source
            .get("sourceType")
            .and_then(Value::as_i64)
            .unwrap_or(0) as i32;
        let source_id = source.get("sourceId").and_then(Value::as_i64).unwrap_or(0);
        // 来源行加 FOR UPDATE 锁：占用校验在锁内执行，并发以同一来源
        // 建两张对账单时后到事务阻塞至先行提交，随后占用校验命中拒绝，
        // 不再双占同一来源（与 receipt/return 的行锁口径一致）。
        let row = if source_type == 1 {
            sqlx::query("SELECT id, receipt_sn, business_date, total_amount FROM purchase_receipt WHERE id=$1 AND vendor_id=$2 AND status=2 AND is_del=0 LIMIT 1 FOR UPDATE")
                .bind(source_id).bind(vendor_id).fetch_optional(&mut *tx).await.map_err(db)?
        } else if source_type == 2 {
            sqlx::query("SELECT id, return_sn AS receipt_sn, business_date, total_amount FROM purchase_return WHERE id=$1 AND vendor_id=$2 AND status=2 AND is_del=0 LIMIT 1 FOR UPDATE")
                .bind(source_id).bind(vendor_id).fetch_optional(&mut *tx).await.map_err(db)?
        } else {
            None
        };
        let Some(row) = row else {
            return Err(AppError(Error::biz(400, "对账来源单据不存在或状态不正确")));
        };
        // 来源占用校验（我方修复）：历史实现对来源占用零校验 —— 同一入库/
        // 退货单可被多张对账单重复纳入，形成重复应付。现口径：同一来源在
        // 未作废对账单中只能出现一次（更新自身时排除自身；同批重复亦拒）。
        if !seen_sources.insert((source_type, source_id)) {
            return Err(AppError(Error::biz(400, "对账来源单据重复")));
        }
        let occupied: Option<(i64,)> = sqlx::query_as(
            "SELECT rec.id FROM purchase_reconciliation_source s JOIN purchase_reconciliation rec ON rec.id = s.reconciliation_id WHERE s.is_del = 0 AND rec.is_del = 0 AND rec.status <> 4 AND s.source_type = $1 AND s.source_id = $2 AND rec.id <> $3 LIMIT 1",
        )
        .bind(source_type)
        .bind(source_id)
        .bind(reconciliation_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?;
        if occupied.is_some() {
            return Err(AppError(Error::biz(400, "对账来源单据已被其他对账单占用")));
        }
        let amount: rust_decimal::Decimal = row.try_get("total_amount").unwrap_or_default();
        sqlx::query("INSERT INTO purchase_reconciliation_source(reconciliation_id,source_type,source_id,source_sn,business_date,source_amount,create_time,update_time) VALUES($1,$2,$3,$4,$5,$6,$7,$8)")
            .bind(reconciliation_id).bind(source_type).bind(source_id)
            .bind(row.try_get::<String,_>("receipt_sn").unwrap_or_default())
            .bind(row.try_get::<i64,_>("business_date").unwrap_or(0))
            .bind(amount).bind(now).bind(now)
            .execute(&mut *tx).await.map_err(db)?;
        // 占用回写 + 商品快照（我方补齐）：来源单据 reconciliation_id 此前
        // 从不回写、purchase_reconciliation_item 快照从不生成（对账详情
        // items 恒空）。快照单价：入库取 purchase_price、退货取 return_price。
        if source_type == 1 {
            sqlx::query("UPDATE purchase_receipt SET reconciliation_id=$1 WHERE id=$2")
                .bind(reconciliation_id).bind(source_id)
                .execute(&mut *tx).await.map_err(db)?;
            sqlx::query("INSERT INTO purchase_reconciliation_item(reconciliation_id,source_type,source_id,source_item_id,product_id,sku_id,product_name,sku_name,product_sn,sku_sn,pic_thumb,product_unit,quantity,price,amount,create_time,update_time) SELECT $1,1,$2,id,product_id,sku_id,product_name,sku_name,product_sn,sku_sn,pic_thumb,product_unit,quantity,purchase_price,amount,$3,$3 FROM purchase_receipt_item WHERE receipt_id=$2 AND is_del=0")
                .bind(reconciliation_id).bind(source_id).bind(now)
                .execute(&mut *tx).await.map_err(db)?;
            receipt_amount += amount;
        } else {
            sqlx::query("UPDATE purchase_return SET reconciliation_id=$1 WHERE id=$2")
                .bind(reconciliation_id).bind(source_id)
                .execute(&mut *tx).await.map_err(db)?;
            sqlx::query("INSERT INTO purchase_reconciliation_item(reconciliation_id,source_type,source_id,source_item_id,product_id,sku_id,product_name,sku_name,product_sn,sku_sn,pic_thumb,product_unit,quantity,price,amount,create_time,update_time) SELECT $1,2,$2,id,product_id,sku_id,product_name,sku_name,product_sn,sku_sn,pic_thumb,product_unit,quantity,return_price,amount,$3,$3 FROM purchase_return_item WHERE return_id=$2 AND is_del=0")
                .bind(reconciliation_id).bind(source_id).bind(now)
                .execute(&mut *tx).await.map_err(db)?;
            return_amount += amount;
        }
    }
    let total = receipt_amount - return_amount;
    sqlx::query("UPDATE purchase_reconciliation SET receipt_amount=$1, return_amount=$2, total_amount=$3 WHERE id=$4")
        .bind(receipt_amount).bind(return_amount).bind(total).bind(reconciliation_id)
        .execute(&mut *tx).await.map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(reconciliation_id)
}
/// 对账状态流转前置校验（与 return_confirm 同口径）：单据必须存在，
/// 否则明确报错。历史实现（approve/reject/resubmit/void、order_finish）
/// 只跑条件 UPDATE、未命中行也返回成功，UI 显示操作成功但状态实际
/// 未流转，验收与审计易误判；现统一先查状态再做条件流转。
pub(super) async fn load_reconciliation_status(state: &AdminState, id: i64) -> Result<i32, AppError> {
    let row = sqlx::query(
        "SELECT status FROM purchase_reconciliation WHERE id=$1 AND is_del=0 LIMIT 1",
    )
    .bind(id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?
    .ok_or_else(|| AppError(Error::biz(400, "采购对账单不存在")))?;
    Ok(row.try_get("status").unwrap_or(-1))
}

pub(super) async fn reconciliation_approve(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    // 供应商确认对账仅本家单（vendorPurchaseReconciliationModifyManage）；
    // 平台/店铺审核口径不变。
    ensure_vendor_owns_doc(&state, "purchase_reconciliation", id, &tenant).await?;
    if load_reconciliation_status(&state, id).await? != 1 {
        return Err(AppError(Error::biz(
            400,
            "只有待审核的采购对账单可以审核通过",
        )));
    }
    sqlx::query("UPDATE purchase_reconciliation SET status=2, review_remark=$1, review_time=$2, update_time=$3 WHERE id=$4 AND status=1")
        .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
        .bind(nextrade_common::utils::now_seconds() as i64)
        .bind(nextrade_common::utils::now_seconds() as i64)
        .bind(id).execute(&state.repos.pool).await.map_err(db)?;
    // 结算环节（我方新增）：对账通过即生成应付单（与对账单 1:1、幂等）。
    // ensure 内部按对账单 status=2 条件生成——本次更新未命中（单据本
    // 非待审核）时，已通过的存量单在此自愈补生成，其余状态不误生成。
    ensure_payable_for(&state, id).await?;
    ok(())
}
pub(super) async fn reconciliation_reject(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    ensure_vendor_owns_doc(&state, "purchase_reconciliation", id, &tenant).await?;
    let remark = body
        .get("remark")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if remark.is_empty() {
        return Err(AppError(Error::biz(400, "请填写驳回原因")));
    }
    if load_reconciliation_status(&state, id).await? != 1 {
        return Err(AppError(Error::biz(
            400,
            "只有待审核的采购对账单可以驳回",
        )));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    sqlx::query("UPDATE purchase_reconciliation SET status=3, review_remark=$1, review_time=$2, update_time=$3 WHERE id=$4 AND status=1")
        .bind(remark).bind(now).bind(now).bind(id).execute(&state.repos.pool).await.map_err(db)?;
    ok(())
}
pub(super) async fn reconciliation_resubmit(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "重新提交采购对账单")?;
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    if load_reconciliation_status(&state, id).await? != 3 {
        return Err(AppError(Error::biz(
            400,
            "只有已驳回的采购对账单可以重新提交",
        )));
    }
    sqlx::query("UPDATE purchase_reconciliation SET status=1, review_remark=NULL, review_time=NULL, update_time=$1 WHERE id=$2 AND status=3")
        .bind(nextrade_common::utils::now_seconds() as i64).bind(id)
        .execute(&state.repos.pool).await.map_err(db)?;
    ok(())
}
pub(super) async fn reconciliation_void(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    forbid_vendor(&tenant, "作废采购对账单")?;
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    if load_reconciliation_status(&state, id).await? != 3 {
        return Err(AppError(Error::biz(
            400,
            "只有已驳回的采购对账单可以作废",
        )));
    }
    let now = nextrade_common::utils::now_seconds() as i64;
    // 作废须同事务释放来源占用（与 save_reconciliation 的占用回写成对），
    // 否则作废单据的来源永久不可再对账；状态未命中（非已驳回）时不释放。
    let mut tx = state.repos.pool.begin().await.map_err(db)?;
    let res = sqlx::query("UPDATE purchase_reconciliation SET status=4, review_remark=$1, review_time=$2, update_time=$3 WHERE id=$4 AND status=3")
        .bind(body.get("remark").and_then(Value::as_str).unwrap_or("")).bind(now).bind(now).bind(id)
        .execute(&mut *tx).await.map_err(db)?;
    if res.rows_affected() == 1 {
        sqlx::query("UPDATE purchase_receipt r SET reconciliation_id=NULL FROM purchase_reconciliation_source s WHERE s.reconciliation_id=$1 AND s.source_type=1 AND s.source_id=r.id")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        sqlx::query("UPDATE purchase_return pr SET reconciliation_id=NULL FROM purchase_reconciliation_source s WHERE s.reconciliation_id=$1 AND s.source_type=2 AND s.source_id=pr.id")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
    }
    tx.commit().await.map_err(db)?;
    ok(())
}
