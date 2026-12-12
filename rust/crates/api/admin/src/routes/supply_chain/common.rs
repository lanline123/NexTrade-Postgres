//! TD-003 拆分：supply_chain 子模块 —— 共享助手：分页参数、通用表读写、行转 JSON、单号生成与金额/时间解析。

use serde::Deserialize;
use serde_json::{json, Map, Value};
use sqlx::postgres::PgRow;
use sqlx::{Column, Postgres, QueryBuilder, Row, TypeInfo};
use std::str::FromStr;
use nextrade_core::Error;
use nextrade_security::web::{ok, AppError, TenantContext};

use crate::AdminState;


#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(super) struct Pg {
    pub(super) page: Option<u64>,
    pub(super) size: Option<u64>,
    pub(super) keyword: Option<String>,
    pub(super) id: Option<i64>,
    pub(super) ids: Option<Vec<i64>>,
    pub(super) status: Option<i32>,
    pub(super) shop_id: Option<i32>,
    pub(super) vendor_id: Option<i32>,
    /// 采购订单物流单号搜索（C-12 后端侧，site-audit-backend2）。
    pub(super) tracking_no: Option<String>,
    /// 对账单号搜索（C-12 后端侧；与 keyword 等效，兼容旧前端参数名）。
    pub(super) reconciliation_sn: Option<String>,
    /// 双模式：=1 时供应商列表含已开启进货的入驻供应商。
    pub(super) dual: Option<i32>,
    /// 采购单流程类型过滤：0历史 1双模式进货。
    pub(super) flow_type: Option<i32>,
}

/// 供应商作用域判定（FIX2-B 纯函数）：非供应商账号不限（None）；
/// 供应商账号强制本供应商（Some(id)）；供应商账号缺 vendor_id
/// 上下文 fail-closed 拒绝，绝不退化为全量。
pub(super) fn vendor_scope_decision(
    is_vendor: bool,
    vendor_id: Option<i32>,
) -> Result<Option<i32>, AppError> {
    if !is_vendor {
        return Ok(None);
    }
    vendor_id.filter(|id| *id > 0).map(Some).ok_or_else(|| {
        AppError(Error::Forbidden(
            "供应商账号缺少供应商上下文，无权访问采购单据".to_string(),
        ))
    })
}

/// 当前租户的供应商作用域（平台/店铺账号 None，供应商账号 Some(本家)）。
pub(super) fn vendor_scope_of(tenant: &TenantContext) -> Result<Option<i32>, AppError> {
    vendor_scope_decision(tenant.is_vendor_account(), tenant.vendor_id)
}

/// 买方动作守卫：供应商账号不得执行（建采购单/入库/退货建单等
/// 门店侧动作），其可执行面仅接单发货/确认对账/确认收货。
pub(super) fn forbid_vendor(tenant: &TenantContext, action: &str) -> Result<(), AppError> {
    if tenant.is_vendor_account() {
        return Err(AppError(Error::Forbidden(format!(
            "供应商账号不能{action}，该操作由采购门店执行"
        ))));
    }
    Ok(())
}

/// 供应商作用域列表：供应商账号强制 vendor_id=本家（覆盖前端传参，
/// 防改参看别家单据），其余账号沿用原查询。仅对带 vendor_id 列
/// 且 list_table 已消费 vendor 过滤的表使用。
pub(super) async fn list_table_vendor_scoped(
    state: &AdminState,
    table: &str,
    q: &Pg,
    tenant: &TenantContext,
) -> Result<Value, AppError> {
    let scope = vendor_scope_of(tenant)?;
    let scoped = Pg {
        page: q.page,
        size: q.size,
        keyword: q.keyword.clone(),
        id: q.id,
        ids: q.ids.clone(),
        status: q.status,
        shop_id: q.shop_id,
        vendor_id: scope.or(q.vendor_id),
        tracking_no: q.tracking_no.clone(),
        reconciliation_sn: q.reconciliation_sn.clone(),
        dual: q.dual,
        flow_type: q.flow_type,
    };
    list_table(state, table, &scoped, false).await
}

/// 单据归属守卫：供应商账号只能操作/查看本家单据（table 为内部
/// 字面量白名单，id 为单据主键）；非供应商账号放行。
pub(super) async fn ensure_vendor_owns_doc(
    state: &AdminState,
    table: &str,
    id: i64,
    tenant: &TenantContext,
) -> Result<(), AppError> {
    let Some(scope) = vendor_scope_of(tenant)? else {
        return Ok(());
    };
    debug_assert!(matches!(
        table,
        "purchase_order"
            | "purchase_receipt"
            | "purchase_return"
            | "purchase_reconciliation"
            | "vendor_product"
    ));
    let owner: Option<i32> = sqlx::query_scalar(&format!(
        "SELECT vendor_id FROM {table} WHERE id = $1 AND is_del = 0 LIMIT 1"
    ))
    .bind(id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?;
    match owner {
        Some(v) if v == scope => Ok(()),
        _ => Err(AppError(Error::Forbidden(
            "该单据不属于本供应商，无权查看或操作".to_string(),
        ))),
    }
}

pub(super) fn page_of(q: &Pg) -> (u64, u64, i64) {
    let page = q.page.unwrap_or(1).max(1);
    let size = q.size.unwrap_or(15).clamp(1, 200);
    (page, size, ((page - 1) * size) as i64)
}

/// 列表过滤列按表分派（模式实证，00-pure.sql + PG 对齐脚本）：各表列名
/// 并不一致 —— `vendor_product` 的状态列是 `product_state`、无 `status`
/// 与 `category_name`；采购单据四表有 `status` 但无 `category_name`。
/// 历史实现对一切非 vendor 表硬编码 `status` / `category_name`，带
/// status 或 keyword 的列表请求会拼出不存在的列直接 500（选品弹窗恒
/// 传 status=1、退货/对账列表带 keyword 搜索即触发）。现按表白名单
/// 返回 (状态列, 关键词列集合)，列名均为表内实证存在的列；关键词列
/// 与前端各列表搜索框文案对齐（单号/名称类）。
pub(super) fn list_filter_columns(table: &str) -> (&'static str, &'static [&'static str]) {
    match table {
        "vendor" => ("status", &["vendor_name"]),
        "purchase_supplier_category" => ("status", &["category_name"]),
        "vendor_product" => ("product_state", &["product_name", "product_sn"]),
        "purchase_order" => ("status", &["order_sn", "vendor_name"]),
        "purchase_receipt" => ("status", &["receipt_sn"]),
        "purchase_return" => ("status", &["return_sn"]),
        "purchase_reconciliation" => ("status", &["reconciliation_sn"]),
        _ => ("status", &[]),
    }
}

pub(super) async fn list_table(
    state: &AdminState,
    table: &str,
    q: &Pg,
    supplier_only: bool,
) -> Result<Value, AppError> {
    let (page, size, offset) = page_of(q);
    let (status_col, keyword_cols) = list_filter_columns(table);
    let mut cq: QueryBuilder<'_, Postgres> =
        QueryBuilder::new(format!("SELECT COUNT(*) FROM {table} WHERE 1=1"));
    let mut rq: QueryBuilder<'_, Postgres> =
        QueryBuilder::new(format!("SELECT * FROM {table} WHERE 1=1"));
    if table != "vendor" {
        cq.push(" AND is_del = 0");
        rq.push(" AND is_del = 0");
    }
    if supplier_only {
        if q.dual == Some(1) {
            cq.push(" AND (source_type = 2 OR (source_type = 1 AND purchase_enabled = 1))");
            rq.push(" AND (source_type = 2 OR (source_type = 1 AND purchase_enabled = 1))");
        } else {
            cq.push(" AND source_type = 2");
            rq.push(" AND source_type = 2");
        }
    }
    if table == "purchase_order" {
        if let Some(flow_type) = q.flow_type {
            cq.push(" AND flow_type = ").push_bind(flow_type);
            rq.push(" AND flow_type = ").push_bind(flow_type);
        }
    }
    if let Some(shop_id) = q.shop_id {
        cq.push(" AND shop_id = ").push_bind(shop_id);
        rq.push(" AND shop_id = ").push_bind(shop_id);
    }
    // 供应商过滤（C-12 后端侧，site-audit-backend2）：此前 Pg 有 vendorId
    // 字段但 list_table 从不消费，供应商商品/采购单据按供应商筛选无效。
    // 仅对确有 vendor_id 列的表生效。
    if matches!(
        table,
        "vendor_product"
            | "purchase_order"
            | "purchase_receipt"
            | "purchase_return"
            | "purchase_reconciliation"
    ) {
        if let Some(vendor_id) = q.vendor_id {
            cq.push(" AND vendor_id = ").push_bind(vendor_id);
            rq.push(" AND vendor_id = ").push_bind(vendor_id);
        }
    }
    if let Some(status) = q.status {
        cq.push(format!(" AND {status_col} = ")).push_bind(status);
        rq.push(format!(" AND {status_col} = ")).push_bind(status);
    }
    // 采购订单物流单号搜索（C-12 后端侧，site-audit-backend2）。
    if table == "purchase_order" {
        if let Some(tn) = q
            .tracking_no
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let like = format!("%{tn}%");
            for qb in [&mut cq, &mut rq] {
                qb.push(" AND tracking_no ILIKE ").push_bind(like.clone());
            }
        }
    }
    // 对账列表兼容 reconciliationSn 参数名（与 keyword 等效）。
    let kw_owned: Option<String> = q
        .keyword
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or_else(|| {
            if table == "purchase_reconciliation" {
                q.reconciliation_sn
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string)
            } else {
                None
            }
        });
    if let Some(kw) = kw_owned.as_deref() {
        // 关键词子句按表定制（C-12 后端侧，site-audit-backend2）：入库单
        // 可按采购单号/供应商名搜（本表无此二列，走子查询）；退货单可按
        // 入库单号搜；其余表走 list_filter_columns 的本表列集合。
        let clauses: Vec<String> = match table {
            "purchase_receipt" => vec![
                "receipt_sn ILIKE ".to_string(),
                "order_id IN (SELECT id FROM purchase_order WHERE order_sn ILIKE ".to_string(),
                "vendor_id IN (SELECT vendor_id FROM vendor WHERE vendor_name ILIKE ".to_string(),
            ],
            "purchase_return" => vec![
                "return_sn ILIKE ".to_string(),
                "receipt_id IN (SELECT id FROM purchase_receipt WHERE receipt_sn ILIKE ".to_string(),
            ],
            _ => keyword_cols
                .iter()
                .map(|col| format!("{col} ILIKE "))
                .collect(),
        };
        if !clauses.is_empty() {
            let like = format!("%{kw}%");
            for qb in [&mut cq, &mut rq] {
                qb.push(" AND (");
                for (i, clause) in clauses.iter().enumerate() {
                    if i > 0 {
                        qb.push(" OR ");
                    }
                    qb.push(clause.clone()).push_bind(like.clone());
                    if clause.contains(" IN (SELECT") {
                        qb.push(")");
                    }
                }
                qb.push(")");
            }
        }
    }
    rq.push(" ORDER BY ")
        .push(if table == "vendor" { "vendor_id" } else { "id" })
        .push(" DESC LIMIT ")
        .push_bind(size as i64)
        .push(" OFFSET ")
        .push_bind(offset);
    let (total,): (i64,) = cq
        .build_query_as()
        .fetch_one(&state.repos.pool)
        .await
        .map_err(db)?;
    let rows = rq.build().fetch_all(&state.repos.pool).await.map_err(db)?;
    let mut records: Vec<Value> = rows.iter().map(row_to_json).collect();
    // 采购四单据补驼峰别名层（C-19，site-audit-backend2）。
    if PURCHASE_DOC_TABLES.contains(&table) {
        for record in records.iter_mut() {
            add_camel_aliases(record);
        }
    }
    Ok(json!({"records": records, "total": total, "page": page, "size": size}))
}

/// 采购四单据（C-19）：list/detail 出参在蛇形原键之外补驼峰别名，
/// 照 supplier_list 的手工别名范式；蛇形键保留不动，前端旧读法不受影响。
const PURCHASE_DOC_TABLES: [&str; 5] = [
    "purchase_order",
    "purchase_receipt",
    "purchase_return",
    "purchase_reconciliation",
    // FIX2-B：供应商商品列表补驼峰别名（purchaseEnabled 进货开关列）。
    "vendor_product",
];

/// 值为 Unix 秒的列：驼峰别名按 supplier createTime 范式格式化为
/// `yyyy-MM-dd HH:mm:ss` 字符串（蛇形原键仍保留原始数值）。
const EPOCH_SECOND_COLS: [&str; 7] = [
    "create_time",
    "update_time",
    "confirm_time",
    "finish_time",
    "business_date",
    "review_time",
    "expected_delivery_date",
];

pub(super) fn snake_to_camel(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let mut upper_next = false;
    for ch in name.chars() {
        if ch == '_' {
            upper_next = true;
        } else if upper_next {
            out.extend(ch.to_uppercase());
            upper_next = false;
        } else {
            out.push(ch);
        }
    }
    out
}

/// 给一行 JSON 补驼峰别名（已存在同名键不覆盖）。
pub(super) fn add_camel_aliases(v: &mut Value) {
    let Some(obj) = v.as_object_mut() else {
        return;
    };
    let keys: Vec<String> = obj.keys().cloned().collect();
    for key in keys {
        if !key.contains('_') {
            continue;
        }
        let camel = snake_to_camel(&key);
        if camel == key || obj.contains_key(&camel) {
            continue;
        }
        let mut val = obj.get(&key).cloned().unwrap_or(Value::Null);
        if EPOCH_SECOND_COLS.contains(&key.as_str()) {
            if let Some(secs) = val.as_i64().filter(|s| *s > 0) {
                val = json!(format_unix_seconds(secs));
            }
        }
        obj.insert(camel, val);
    }
}

/// 给 detail 的主行与明细数组逐行补驼峰别名（C-19）。
pub(super) fn alias_detail_with_items(v: &mut Value, item_keys: &[&str]) {
    add_camel_aliases(v);
    for key in item_keys {
        if let Some(arr) = v.get_mut(*key).and_then(Value::as_array_mut) {
            for row in arr.iter_mut() {
                add_camel_aliases(row);
            }
        }
    }
}

pub(super) async fn detail_table(state: &AdminState, table: &str, id: i64) -> Result<Value, AppError> {
    let key = if table == "vendor" { "vendor_id" } else { "id" };
    let row = sqlx::query(&format!("SELECT * FROM {table} WHERE {key} = $1 LIMIT 1"))
        .bind(id)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(db)?;
    Ok(row.as_ref().map(row_to_json).unwrap_or(Value::Null))
}

pub(super) async fn set_status(state: &AdminState, table: &str, id: i64, status: i32) -> Result<(), AppError> {
    let key = if table == "vendor" { "vendor_id" } else { "id" };
    sqlx::query(&format!("UPDATE {table} SET status = $1 WHERE {key} = $2"))
        .bind(status)
        .bind(id)
        .execute(&state.repos.pool)
        .await
        .map_err(db)?;
    Ok(())
}

pub(super) async fn soft_delete(state: &AdminState, table: &str, id: i64) -> Result<(), AppError> {
    let key = if table == "vendor" { "vendor_id" } else { "id" };
    let sql = if table == "vendor" {
        format!("DELETE FROM {table} WHERE {key} = $1")
    } else {
        format!("UPDATE {table} SET is_del = 1 WHERE {key} = $1")
    };
    sqlx::query(&sql)
        .bind(id)
        .execute(&state.repos.pool)
        .await
        .map_err(db)?;
    Ok(())
}

pub(super) fn db(e: sqlx::Error) -> AppError {
    AppError(Error::Database(e.to_string()))
}

pub(crate) fn row_to_json(row: &PgRow) -> Value {
    let mut map = Map::new();
    for (idx, col) in row.columns().iter().enumerate() {
        let name = col.name();
        let type_name = col.type_info().name().to_ascii_uppercase();
        let value = if type_name.contains("INT") {
            row.try_get::<Option<i64>, _>(idx)
                .ok()
                .flatten()
                .map(Value::from)
        } else if type_name.contains("DECIMAL") || type_name.contains("NUMERIC") {
            row.try_get::<Option<rust_decimal::Decimal>, _>(idx)
                .ok()
                .flatten()
                .map(|v| Value::String(v.to_string()))
        } else if type_name.contains("FLOAT") || type_name.contains("DOUBLE") {
            row.try_get::<Option<f64>, _>(idx)
                .ok()
                .flatten()
                .map(Value::from)
        } else if type_name.contains("TIMESTAMP") {
            row.try_get::<Option<sqlx::types::chrono::NaiveDateTime>, _>(idx)
                .ok()
                .flatten()
                .map(|v| Value::String(v.format("%Y-%m-%d %H:%M:%S").to_string()))
        } else if type_name == "DATE" {
            row.try_get::<Option<sqlx::types::chrono::NaiveDate>, _>(idx)
                .ok()
                .flatten()
                .map(|v| Value::String(v.format("%Y-%m-%d").to_string()))
        } else if type_name.contains("JSON") {
            row.try_get::<Option<Value>, _>(idx).ok().flatten()
        } else {
            row.try_get::<Option<String>, _>(idx)
                .ok()
                .flatten()
                .map(Value::from)
        };
        map.insert(name.to_string(), value.unwrap_or(Value::Null));
    }
    Value::Object(map)
}


/// Unix 秒 → `yyyy-MM-dd HH:mm:ss`（UTC；列表 createTime 展示口径）。
pub(super) fn format_unix_seconds(secs: i64) -> String {
    if secs <= 0 {
        return String::new();
    }
    sqlx::types::chrono::DateTime::<sqlx::types::chrono::Utc>::from_timestamp(secs, 0)
        .map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string())
        .unwrap_or_default()
}


/// 金额入参双口径解析（我方修复，门店采购全流程批）：历史实现只认字符串，
/// 而线上抽屉提交的 purchasePrice / returnPrice 均为 JSON 数字 —— 按字符串
/// 取不到值便恒落 0，采购价/退货价与后续入库、对账金额全线失真。现字符串
/// 与数字均可解析，缺失/非法按 0（退货价缺失的回退口径在 return_save 单独处理）。
pub(super) fn parse_decimal_flex(v: Option<&Value>) -> rust_decimal::Decimal {
    match v {
        Some(Value::String(s)) => {
            rust_decimal::Decimal::from_str(s.trim()).unwrap_or(rust_decimal::Decimal::ZERO)
        }
        Some(Value::Number(n)) => {
            rust_decimal::Decimal::from_str(&n.to_string()).unwrap_or(rust_decimal::Decimal::ZERO)
        }
        _ => rust_decimal::Decimal::ZERO,
    }
}

/// 采购单明细入参（create / update 共用解析口径；purchasePrice 走

pub(super) fn rand_suffix() -> u32 {
    use std::time::{SystemTime, UNIX_EPOCH};
    (SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0))
        % 10000
}

/// 单据号生成（防同秒碰撞）：单号 = 前缀 + 秒级时间戳 + 4 位随机后缀，
/// 同秒同后缀概率约 1/10000，而四类单号列均有唯一索引，撞号即整单
/// 创建失败且历史实现无重试。现生成前先查存量占用，撞号换后缀重试
/// （最多 10 次），仍冲突则叠加一段后缀兜底；唯一索引仍是最终防线。
/// table / column 只接受本模块内部字面量，不拼入参。
pub(super) async fn unique_doc_sn(
    state: &AdminState,
    table: &str,
    column: &str,
    prefix: &str,
    now: i64,
) -> Result<String, AppError> {
    for _ in 0..10 {
        let sn = format!("{prefix}{now}{:04}", rand_suffix());
        let (n,): (i64,) = sqlx::query_as(&format!(
            "SELECT COUNT(*) FROM {table} WHERE {column} = $1"
        ))
        .bind(&sn)
        .fetch_one(&state.repos.pool)
        .await
        .map_err(db)?;
        if n == 0 {
            return Ok(sn);
        }
    }
    Ok(format!(
        "{prefix}{now}{:04}{:04}",
        rand_suffix(),
        rand_suffix()
    ))
}

#[cfg(test)]
mod vendor_scope_tests {
    use super::*;

    #[test]
    fn vendor_scope_decision_fail_closed() {
        assert_eq!(vendor_scope_decision(false, None).unwrap(), None);
        assert_eq!(vendor_scope_decision(false, Some(9)).unwrap(), None);
        assert_eq!(vendor_scope_decision(true, Some(9)).unwrap(), Some(9));
        assert!(vendor_scope_decision(true, None).is_err());
        assert!(vendor_scope_decision(true, Some(0)).is_err());
    }
}
