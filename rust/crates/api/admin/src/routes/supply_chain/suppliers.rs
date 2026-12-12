//! TD-003 拆分：supply_chain 子模块 —— 供应商与供应商分类。

use axum::{
    extract::{Extension, Multipart, Query, State}, Json,
};
use serde_json::{json, Map, Value};
use sqlx::{Row};
use std::str::FromStr;
use nextrade_core::Error;
use nextrade_infrastructure::db::repo::marketing::tenant::TenantScope;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser};

use crate::AdminState;

use super::common::*;

// ————————————————— supplier —————————————————

/// 供应商表单（admin SupplierFormDrawer 既有契约）扩展字段的落库口径：
/// 分类落 `purchase_category_id` 列（表单字段名 `categoryId`，兼容旧名
/// `purchaseCategoryId`）；联系人/电话组/资质/地址/备注/结算账户进
/// `vendor_data` JSON——与商家域 vendor_data 的 `contactName` 键同义共存，
/// 合并写入不覆盖既有键；主电话（primary，缺省取首个）同步落
/// `contact_mobile` 列（采购单快照等存量消费方仍读该列）。
/// `person_data` 为个人主体信息，供应链表单无对应入参，不写入。
pub(super) struct SupplierFormExtract {
    /// 主电话（contact_mobile 落值）；表单未传电话时为 None（更新时不覆盖）。
    pub(super) primary_mobile: Option<String>,
    /// 待合并进 vendor_data 的键（仅含表单实际传来的键）。
    pub(super) data_patch: Map<String, Value>,
}

pub(super) fn extract_supplier_form(body: &Value) -> SupplierFormExtract {
    let mut patch = Map::new();
    let mut primary_mobile: Option<String> = None;
    if let Some(phones) = body.get("contactPhones").and_then(Value::as_array) {
        let normalized: Vec<Value> = phones
            .iter()
            .filter_map(|p| {
                let number = p
                    .get("number")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim();
                if number.is_empty() {
                    return None;
                }
                let mut row = Map::new();
                row.insert(
                    "type".into(),
                    Value::String(
                        p.get("type")
                            .and_then(Value::as_str)
                            .unwrap_or("mobile")
                            .to_string(),
                    ),
                );
                row.insert("number".into(), Value::String(number.to_string()));
                if let Some(area) = p
                    .get("areaCode")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    row.insert("areaCode".into(), Value::String(area.to_string()));
                }
                if p.get("primary").and_then(Value::as_bool).unwrap_or(false) {
                    row.insert("primary".into(), Value::Bool(true));
                }
                Some(Value::Object(row))
            })
            .collect();
        let primary = normalized
            .iter()
            .find(|p| {
                p.get("primary")
                    .and_then(Value::as_bool)
                    .unwrap_or(false)
            })
            .or_else(|| normalized.first());
        primary_mobile = primary
            .and_then(|p| p.get("number"))
            .and_then(Value::as_str)
            .map(ToString::to_string);
        patch.insert("contactPhones".into(), Value::Array(normalized));
    } else if let Some(mobile) = body
        .get("contactMobile")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        primary_mobile = Some(mobile.to_string());
    }
    for key in [
        "contactName",
        "detailedAddress",
        "remark",
        "address",
        "qualificationImages",
        "account",
    ] {
        if let Some(v) = body.get(key) {
            patch.insert(key.to_string(), v.clone());
        }
    }
    SupplierFormExtract {
        primary_mobile,
        data_patch: patch,
    }
}

/// 把 patch 合并进既有 vendor_data JSON 文本（非对象/非法 JSON 按空对象处理）。
pub(super) fn merge_vendor_data(existing: Option<&str>, patch: &Map<String, Value>) -> String {
    let mut base = parse_vendor_data(existing.map(|s| Value::String(s.to_string())).as_ref());
    for (k, v) in patch {
        base.insert(k.clone(), v.clone());
    }
    Value::Object(base).to_string()
}

/// 解析 vendor_data（行内为 JSON 文本字符串，兼容已解析对象）为对象。
pub(super) fn parse_vendor_data(raw: Option<&Value>) -> Map<String, Value> {
    match raw {
        Some(Value::Object(m)) => m.clone(),
        Some(Value::String(s)) => serde_json::from_str::<Value>(s)
            .ok()
            .and_then(|v| match v {
                Value::Object(m) => Some(m),
                _ => None,
            })
            .unwrap_or_default(),
        _ => Map::new(),
    }
}

pub(super) async fn supplier_list(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let mut result = list_table(&state, "vendor", &q, true).await?;
    // 列表行补驼峰别名与展示字段（前端列契约 vendorName / categoryName /
    // contactName / createTime）：分类名按行内分类 ID 一次批量查，
    // 联系人自 vendor_data 解析；原始蛇形键保留不动。
    if let Some(records) = result
        .get_mut("records")
        .and_then(Value::as_array_mut)
    {
        let cat_ids: Vec<i64> = records
            .iter()
            .filter_map(|r| r.get("purchase_category_id").and_then(Value::as_i64))
            .filter(|v| *v > 0)
            .collect();
        let mut cat_names: std::collections::HashMap<i64, String> =
            std::collections::HashMap::new();
        if !cat_ids.is_empty() {
            if let Ok(rows) =
                sqlx::query("SELECT id, category_name FROM purchase_supplier_category WHERE id = ANY($1)")
                    .bind(cat_ids.as_slice())
                    .fetch_all(&state.repos.pool)
                    .await
            {
                for row in &rows {
                    cat_names.insert(
                        row.try_get::<i64, _>("id").unwrap_or(0),
                        row.try_get::<String, _>("category_name")
                            .unwrap_or_default(),
                    );
                }
            }
        }
        for record in records.iter_mut() {
            let Some(obj) = record.as_object_mut() else {
                continue;
            };
            let vendor_id = obj.get("vendor_id").cloned().unwrap_or(Value::Null);
            let vendor_name = obj.get("vendor_name").cloned().unwrap_or(Value::Null);
            let vendor_code = obj.get("vendor_code").cloned().unwrap_or(Value::Null);
            let cat_id = obj
                .get("purchase_category_id")
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let data = parse_vendor_data(obj.get("vendor_data"));
            let contact_name = data
                .get("contactName")
                .cloned()
                .unwrap_or_else(|| json!(""));
            let add_time = obj.get("add_time").and_then(Value::as_i64).unwrap_or(0);
            obj.insert("vendorId".into(), vendor_id);
            obj.insert("vendorName".into(), vendor_name);
            obj.insert("vendorCode".into(), vendor_code);
            let purchase_enabled = obj.get("purchase_enabled").cloned().unwrap_or(json!(0));
            let purchase_scope = obj.get("purchase_scope").cloned().unwrap_or(json!(0));
            let source_type = obj.get("source_type").cloned().unwrap_or(json!(2));
            obj.insert("purchaseEnabled".into(), purchase_enabled);
            obj.insert("purchaseScope".into(), purchase_scope);
            obj.insert("sourceType".into(), source_type);
            obj.insert(
                "categoryName".into(),
                json!(cat_names.get(&cat_id).cloned().unwrap_or_default()),
            );
            obj.insert("contactName".into(), contact_name);
            obj.insert("createTime".into(), json!(format_unix_seconds(add_time)));
        }
    }
    ok(result)
}
pub(super) async fn supplier_detail(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let mut detail = detail_table(&state, "vendor", q.id.unwrap_or(0)).await?;
    // 编辑回显组装：原始蛇形键保留，叠加表单契约的驼峰键——分类自
    // purchase_category_id 列，其余扩展字段自 vendor_data JSON 回读。
    if let Some(obj) = detail.as_object_mut() {
        let data = parse_vendor_data(obj.get("vendor_data"));
        let vendor_id = obj.get("vendor_id").cloned().unwrap_or(Value::Null);
        let shop_id = obj.get("shop_id").cloned().unwrap_or(Value::Null);
        let vendor_name = obj.get("vendor_name").cloned().unwrap_or(Value::Null);
        let vendor_code = obj.get("vendor_code").cloned().unwrap_or(Value::Null);
        let category_id = obj
            .get("purchase_category_id")
            .cloned()
            .unwrap_or(Value::Null);
        let contact_mobile = obj.get("contact_mobile").cloned().unwrap_or(Value::Null);
        let vendor_logo = obj.get("vendor_logo").cloned().unwrap_or(Value::Null);
        obj.insert("vendorId".into(), vendor_id);
        obj.insert("shopId".into(), shop_id);
        obj.insert("vendorName".into(), vendor_name);
        obj.insert("vendorCode".into(), vendor_code);
        obj.insert("categoryId".into(), category_id);
        obj.insert("contactMobile".into(), contact_mobile);
        obj.insert("vendorLogo".into(), vendor_logo);
        let purchase_enabled = obj.get("purchase_enabled").cloned().unwrap_or(json!(0));
        let purchase_scope = obj.get("purchase_scope").cloned().unwrap_or(json!(0));
        obj.insert("purchaseEnabled".into(), purchase_enabled);
        obj.insert("purchaseScope".into(), purchase_scope);
        for key in [
            "contactName",
            "contactPhones",
            "qualificationImages",
            "address",
            "detailedAddress",
            "remark",
            "account",
        ] {
            if let Some(v) = data.get(key) {
                obj.insert(key.to_string(), v.clone());
            }
        }
        // 存量行（旧实现只落 contact_mobile）合成单条主电话供表单回显。
        let phones_empty = obj
            .get("contactPhones")
            .and_then(Value::as_array)
            .map_or(true, |a| a.is_empty());
        if phones_empty {
            if let Some(mobile) = obj
                .get("contact_mobile")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                obj.insert(
                    "contactPhones".into(),
                    json!([{"type": "mobile", "number": mobile, "primary": true}]),
                );
            }
        }
        // 表单必读键缺省兜底，免前端逐个判空。
        obj.entry("contactName".to_string())
            .or_insert_with(|| json!(""));
        obj.entry("contactPhones".to_string())
            .or_insert_with(|| json!([]));
        obj.entry("qualificationImages".to_string())
            .or_insert_with(|| json!([]));
        obj.entry("address".to_string())
            .or_insert_with(|| json!([]));
        obj.entry("detailedAddress".to_string())
            .or_insert_with(|| json!(""));
        obj.entry("remark".to_string()).or_insert_with(|| json!(""));
        obj.entry("account".to_string())
            .or_insert_with(|| json!({}));
    }
    ok(detail)
}
pub(super) async fn supplier_create(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    let name = body
        .get("vendorName")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if name.is_empty() {
        return Err(AppError(Error::biz(400, "供应商名称不能为空")));
    }
    let extract = extract_supplier_form(&body);
    let vendor_data = merge_vendor_data(None, &extract.data_patch);
    let now = nextrade_common::utils::now_seconds() as i64;
    let r: i32 = sqlx::query_scalar(
        "INSERT INTO vendor(source_type, shop_id, vendor_code, vendor_name, contact_mobile, purchase_category_id, vendor_logo, description, status, add_time, vendor_data, purchase_enabled, purchase_scope) VALUES(2,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING vendor_id",
    )
    .bind(body.get("shopId").and_then(Value::as_i64).unwrap_or(0) as i32)
    .bind(body.get("vendorCode").and_then(Value::as_str).unwrap_or(""))
    .bind(name)
    .bind(extract.primary_mobile.as_deref().unwrap_or(""))
    .bind(body.get("categoryId").or_else(|| body.get("purchaseCategoryId")).and_then(Value::as_i64).unwrap_or(0))
    .bind(body.get("vendorLogo").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("description").and_then(Value::as_str).unwrap_or(""))
    .bind(body.get("status").and_then(Value::as_i64).unwrap_or(1) as i32)
    .bind(now)
    .bind(vendor_data)
    .bind(body.get("purchaseEnabled").and_then(Value::as_i64).unwrap_or(0) as i32)
    .bind(body.get("purchaseScope").and_then(Value::as_i64).unwrap_or(0) as i32)
    .fetch_one(&state.repos.pool).await.map_err(db)?;
    ok(i64::from(r))
}
pub(super) async fn supplier_update(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    // 表单契约传 id（兼容 vendorId）；未传的字段一律不覆盖（COALESCE 保旧值），
    // 扩展字段合并进既有 vendor_data，不冲掉商家域写入的键。
    let id = body
        .get("id")
        .or_else(|| body.get("vendorId"))
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let existing_row = sqlx::query(
        "SELECT vendor_data FROM vendor WHERE vendor_id=$1 AND source_type=2",
    )
    .bind(id)
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(db)?;
    let existing: Option<String> = existing_row
        .and_then(|row| row.try_get::<Option<String>, _>("vendor_data").ok())
        .flatten();
    let extract = extract_supplier_form(&body);
    let vendor_data = if extract.data_patch.is_empty() {
        None
    } else {
        Some(merge_vendor_data(existing.as_deref(), &extract.data_patch))
    };
    let text_field = |key: &str| {
        body.get(key)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
    };
    let result = sqlx::query("UPDATE vendor SET vendor_name=COALESCE($1,vendor_name), vendor_code=COALESCE($2,vendor_code), purchase_category_id=COALESCE($3,purchase_category_id), contact_mobile=COALESCE($4,contact_mobile), status=COALESCE($5,status), vendor_logo=COALESCE($6,vendor_logo), vendor_data=COALESCE($7,vendor_data), purchase_enabled=COALESCE($9,purchase_enabled), purchase_scope=COALESCE($10,purchase_scope) WHERE vendor_id=$8 AND source_type=2")
        .bind(text_field("vendorName"))
        .bind(text_field("vendorCode"))
        .bind(body.get("categoryId").or_else(|| body.get("purchaseCategoryId")).and_then(Value::as_i64))
        .bind(extract.primary_mobile.as_deref())
        .bind(body.get("status").and_then(Value::as_i64).map(|v| v as i32))
        .bind(text_field("vendorLogo"))
        .bind(vendor_data.as_deref())
        .bind(id)
        .bind(body.get("purchaseEnabled").and_then(Value::as_i64).map(|v| v as i32))
        .bind(body.get("purchaseScope").and_then(Value::as_i64).map(|v| v as i32))
        .execute(&state.repos.pool).await.map_err(db)?;
    if result.rows_affected() == 0 {
        return Err(AppError(Error::biz(400, "供应商不存在")));
    }
    ok(())
}
pub(super) async fn supplier_status(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    // R9：状态专用端点 status 必填，省略不得默认启用
    let status = body
        .get("status")
        .and_then(Value::as_i64)
        .ok_or_else(|| AppError(Error::biz(400, "status不能为空")))? as i32;
    set_status(&state, "vendor", id, status).await?;
    ok(())
}
pub(super) async fn supplier_delete(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    soft_delete(
        &state,
        "vendor",
        body.get("id").and_then(Value::as_i64).unwrap_or(0),
    )
    .await?;
    ok(())
}
pub(super) async fn qualification_upload(
    State(state): State<AdminState>,
    Extension(auth): Extension<AuthUser>,
    mut multipart: Multipart,
) -> ApiResult<String> {
    let mut payload: Option<(Option<String>, Option<String>, Vec<u8>)> = None;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError(Error::Validation(format!("文件不能为空: {e}"))))?
    {
        if field.name() != Some("file") {
            continue;
        }
        let content_type = field.content_type().map(ToString::to_string);
        let file_name = field.file_name().map(ToString::to_string);
        let bytes = field
            .bytes()
            .await
            .map_err(|e| AppError(Error::Validation(format!("文件不能为空: {e}"))))?
            .to_vec();
        payload = Some((content_type, file_name, bytes));
        break;
    }
    let Some((content_type, file_name, bytes)) = payload else {
        return Err(AppError(Error::Validation("资质图片不能为空".into())));
    };
    if bytes.len() > 10 * 1024 * 1024 {
        return Err(AppError(Error::Validation(
            "单张资质图片不能超过10MB".into(),
        )));
    }
    if !matches!(
        content_type.as_deref(),
        Some("image/png" | "image/jpeg" | "image/jpg")
    ) {
        return Err(AppError(Error::Validation(
            "资质图片仅支持png、jpg、jpeg格式".into(),
        )));
    }
    let size = u64::try_from(bytes.len()).unwrap_or(u64::MAX);
    let shop_id = TenantScope::current().write_shop_id(None)?;
    let vo = state
        .content
        .gallery_pic
        .upload_img(
            None,
            content_type.as_deref(),
            size,
            file_name.as_deref(),
            &bytes,
            shop_id,
            auth.id,
        )
        .await?;
    ok(serde_json::to_value(vo)
        .ok()
        .and_then(|v| {
            v.get("url")
                .and_then(Value::as_str)
                .map(ToString::to_string)
        })
        .unwrap_or_default())
}

// ————————————————— category —————————————————
pub(super) async fn category_list(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    ok(list_table(&state, "purchase_supplier_category", &q, false).await?)
}
pub(super) async fn category_save(State(state): State<AdminState>, Json(body): Json<Value>) -> ApiResult<i64> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let name = body
        .get("categoryName")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let now = nextrade_common::utils::now_seconds() as i64;
    if id > 0 {
        // R9：status 省略 COALESCE 保旧值，不默认重新启用
        sqlx::query("UPDATE purchase_supplier_category SET category_name=$1, sort_order=$2, status=COALESCE($3,status), remark=$4, update_time=$5 WHERE id=$6")
            .bind(name)
            .bind(body.get("sortOrder").and_then(Value::as_i64).unwrap_or(50) as i32)
            .bind(body.get("status").and_then(Value::as_i64).map(|v| v as i32))
            .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
            .bind(now).bind(id)
            .execute(&state.repos.pool).await.map_err(db)?;
        ok(id)
    } else {
        let r: i64 = sqlx::query_scalar("INSERT INTO purchase_supplier_category(shop_id,category_name,sort_order,status,remark,create_time,update_time) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id")
            .bind(body.get("shopId").and_then(Value::as_i64).unwrap_or(0) as i32)
            .bind(name)
            .bind(body.get("sortOrder").and_then(Value::as_i64).unwrap_or(50) as i32)
            .bind(body.get("status").and_then(Value::as_i64).unwrap_or(1) as i32)
            .bind(body.get("remark").and_then(Value::as_str).unwrap_or(""))
            .bind(now).bind(now)
            .fetch_one(&state.repos.pool).await.map_err(db)?;
        ok(r)
    }
}
pub(super) async fn category_status(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    // R9：状态专用端点 status 必填，省略不得默认启用
    let status = body
        .get("status")
        .and_then(Value::as_i64)
        .ok_or_else(|| AppError(Error::biz(400, "status不能为空")))? as i32;
    set_status(
        &state,
        "purchase_supplier_category",
        body.get("id").and_then(Value::as_i64).unwrap_or(0),
        status,
    )
    .await?;
    ok(())
}
pub(super) async fn category_delete(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    soft_delete(
        &state,
        "purchase_supplier_category",
        body.get("id").and_then(Value::as_i64).unwrap_or(0),
    )
    .await?;
    ok(())
}
