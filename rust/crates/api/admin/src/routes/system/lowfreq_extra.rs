//! 低频杂项接口（system::lowfreq_extra） —— 一次性低频接口（b2b2b 5.8.57 新版前端调用，无 Java 参考；
//! 列名取自 overseas pure.sql，简化口径见各 handler 注释）。
use axum::{
    extract::{Path, Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use serde::Deserialize;
use serde_json::Value;
use nextrade_core::Error;
use nextrade_security::web::{ok, ApiResult, AuthUser, TenantContext};

use crate::AdminState;

fn pool(state: &AdminState) -> sqlx::PgPool {
    state.system.config_basic.repo().pool_clone()
}
fn db(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Pg {
    pub page: Option<u64>,
    pub size: Option<u64>,
    pub keyword: Option<String>,
    pub id: Option<i64>,
    pub ids: Option<Vec<i64>>,
    pub field: Option<String>,
    pub value: Option<Value>,
    pub status: Option<i32>,
    pub vendor_id: Option<i32>,
    pub shop_id: Option<i64>,
    pub product_id: Option<i64>,
    pub order_id: Option<i32>,
    pub parent_id: Option<i32>,
    pub tip_id: Option<i64>,
    pub tip_name: Option<String>,
    pub staff_id: Option<i64>,
    pub delivery_order_id: Option<i64>,
    pub cancel_reason: Option<String>,
    pub r#type: Option<i64>,
    pub business_type: Option<i64>,
    pub withdraw_id: Option<i64>,
    /// 骑手轨迹查询时间窗（epoch 秒；帖 487950 完整版新增，其余接口不用）
    pub start_time: Option<i64>,
    pub end_time: Option<i64>,
    /// 工作状态筛选（0 下班 1 空闲 2 忙碌；人员列表/定位总览用）
    pub work_status: Option<i32>,
    /// 仅展示人员端可抢的派送单。
    pub grab_only: Option<bool>,
}

fn json_ids(body: &Value) -> Vec<i64> {
    let mut out = Vec::new();
    if let Some(arr) = body.get("ids").and_then(Value::as_array) {
        for v in arr {
            if let Some(id) = v.as_i64() {
                out.push(id);
            }
        }
    }
    if out.is_empty() {
        if let Some(id) = body.get("id").and_then(Value::as_i64) {
            out.push(id);
        }
    }
    out
}

fn page_of(q: &Pg) -> (i64, i64, i64) {
    let p = q.page.unwrap_or(1).max(1) as i64;
    let s = q.size.unwrap_or(10).clamp(1, 100) as i64;
    (p, s, (p - 1) * s)
}

async fn read_cfg(state: &AdminState, code: &str) -> Result<Value, Error> {
    let raw = state.system.config_basic.repo().find_by_code(code).await?;
    Ok(raw
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| serde_json::json!({})))
}

macro_rules! list_pg {
    ($fn_name:ident, $table:literal, $key:literal, $jo:expr, $like:literal) => {
        async fn $fn_name(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
            let (p, s, off) = page_of(&q);
            let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
            // 同 vendor::lowfreq：整数列（`type` / `add_time` / `merchant_apply_id` 等）不能直接
            // 用 `ILIKE`，PG 报 `operator does not exist: integer ~~ text`，统一 CAST 成 text。
            let (total,): (i64,) = sqlx::query_as(
                &format!("SELECT COUNT(*) FROM \"{}\" WHERE CAST(\"{}\" AS TEXT) ILIKE $1", $table, $like))
                .bind(&kw).fetch_one(&pool(&state)).await.map_err(db)?;
            let rows: Vec<(Value,)> = sqlx::query_as(&format!(
                "SELECT json_build_object({}) FROM \"{}\" WHERE CAST(\"{}\" AS TEXT) ILIKE $1 ORDER BY \"{}\" DESC LIMIT $2 OFFSET $3",
                $jo, $table, $like, $key))
                .bind(&kw).bind(s).bind(off)
                .fetch_all(&pool(&state)).await.map_err(db)?;
            ok(serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}))
        }
    };
}

macro_rules! detail_one {
    ($fn_name:ident, $table:literal, $key:literal, $jo:expr) => {
        async fn $fn_name(
            State(state): State<AdminState>,
            Query(q): Query<Pg>,
        ) -> ApiResult<Value> {
            let row: Option<(Value,)> = sqlx::query_as(&format!(
                "SELECT json_build_object({}) FROM \"{}\" WHERE \"{}\" = $1 LIMIT 1",
                $jo, $table, $key
            ))
            .bind(q.id.unwrap_or(0))
            .fetch_optional(&pool(&state))
            .await
            .map_err(db)?;
            ok(row.map(|(v,)| v).unwrap_or(Value::Null))
        }
    };
}

macro_rules! upd_field {
    ($fn_name:ident, $table:literal, $key:literal, [$($fld:literal),+]) => {
        async fn $fn_name(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
            let f = q.field.clone().unwrap_or_default();
            if ![$($fld),+].contains(&f.as_str()) {
                return Err(nextrade_security::web::AppError(Error::Validation("不支持的字段".into())));
            }
            let v = match q.value.clone().unwrap_or(Value::Null) {
                Value::String(sv) => sv,
                other => other.to_string(),
            };
            sqlx::query(&format!("UPDATE \"{}\" SET \"{}\" = $1 WHERE \"{}\" = $2", $table, f, $key))
                .bind(v).bind(q.id.unwrap_or(0))
                .execute(&pool(&state)).await.map_err(db)?;
            ok(())
        }
    };
}

macro_rules! del_ids {
    ($fn_name:ident, $table:literal, $key:literal) => {
        async fn $fn_name(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
            let ids = q
                .ids
                .clone()
                .or_else(|| q.id.map(|v| vec![v]))
                .unwrap_or_default();
            if ids.is_empty() {
                return Err(nextrade_security::web::AppError(Error::Validation(
                    "缺少 id".into(),
                )));
            }
            let list = ids
                .iter()
                .map(|v| v.to_string())
                .collect::<Vec<_>>()
                .join(",");
            sqlx::query(&format!(
                "DELETE FROM \"{}\" WHERE \"{}\" IN ({})",
                $table, $key, list
            ))
            .execute(&pool(&state))
            .await
            .map_err(db)?;
            ok(())
        }
    };
}

macro_rules! cfg_get {
    ($fn_name:ident, $code:literal) => {
        async fn $fn_name(State(state): State<AdminState>) -> ApiResult<Value> {
            ok(read_cfg(&state, $code).await?)
        }
    };
}

macro_rules! cfg_set {
    ($fn_name:ident, $code:literal) => {
        async fn $fn_name(
            State(state): State<AdminState>,
            Json(body): Json<serde_json::Map<String, Value>>,
        ) -> ApiResult<()> {
            let old = state
                .system
                .config_basic
                .repo()
                .find_by_code($code)
                .await
                .ok()
                .flatten();
            let new_value = Value::Object(body);
            state
                .system
                .config_basic
                .repo()
                .save_code($code, &new_value.to_string())
                .await?;
            let changed =
                nextrade_core::models::identity::admin_log::changed_json_field_names(
                    old.as_deref(),
                    &new_value,
                    &[],
                );
            nextrade_services::identity::admin_log::record_config_save_best_effort(
                &state.repos,
                "admin",
                0,
                "保存配置",
                $code,
                &changed,
            )
            .await;
            ok(())
        }
    };
}

/// 通用状态更新：body {id 或 ids, status?}（缺省 0=撤回待处理）。
async fn set_status(
    state: &AdminState,
    table: &str,
    key: &str,
    q: &Pg,
    status: i32,
) -> Result<(), Error> {
    let ids = q
        .ids
        .clone()
        .or_else(|| q.id.map(|v| vec![v]))
        .unwrap_or_default();
    if ids.is_empty() {
        return Err(Error::Validation("缺少 id".into()));
    }
    let list = ids
        .iter()
        .map(|v| v.to_string())
        .collect::<Vec<_>>()
        .join(",");
    sqlx::query(&format!(
        "UPDATE \"{}\" SET status = $1 WHERE \"{}\" IN ({})",
        table, key, list
    ))
    .bind(status)
    .execute(&pool(state))
    .await
    .map_err(db)?;
    Ok(())
}

// post /o2o/areaStoreManager/list
list_pg!(h_0, "area_store_manager", "area_store_manager_id", "'area_store_manager_id', area_store_manager_id, 'area_store_name', area_store_name, 'sort_order', sort_order, 'create_time', create_time, 'update_time', update_time", "area_store_name");

// post /o2o/areaStoreManager/del
del_ids!(h_1, "area_store_manager", "area_store_manager_id");

// post /o2o/areaStoreManager/removeShop
del_ids!(h_2, "area_store_manager_shop", "area_store_manager_shop_id");

// post /o2o/areaStoreManager/shopList
list_pg!(h_3, "area_store_manager_shop", "area_store_manager_shop_id", "'area_store_manager_shop_id', area_store_manager_shop_id, 'area_store_manager_id', area_store_manager_id, 'shop_id', shop_id, 'create_time', create_time", "area_store_manager_id");

// get /o2o/decorate/decorate/detail
detail_one!(
    h_4,
    "decorate",
    "decorate_id",
    "'decorate_id', decorate_id, 'decorate_title', decorate_title, 'data', data"
);

// post /o2o/decorate/decorate/update
async fn h_5(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    let data = q.value.clone().unwrap_or(Value::Null).to_string();
    sqlx::query("UPDATE decorate SET data = $1 WHERE decorate_id = $2")
        .bind(data)
        .bind(q.id.unwrap_or(0))
        .execute(&pool(&state))
        .await
        .map_err(db)?;
    ok(())
}

/// 指派/改派核心（h_6 / h_8 / h_delivery_dispatch 共用）。
///
/// 骑手 MVP 修复：原 h_6/h_8 是坏占位（乱写 `status = 1`——不在 10/20/30/40/50
/// 状态机内、且不写人员）。现按契约重做，校验链：
/// 派送单存在 → 租户作用域（店铺账号只能操作本店单；缺失作用域哨兵 -1
/// fail-closed）→ 状态可指派（10 待派发 / 20 待取货改派 / 30 配送中改派）
/// → 人员存在、在职（status=1）、同店、同类型（配送单↔配送员、服务单↔服务员）。
/// 成功写人员快照 + dispatch_mode=2 + dispatch_time；10/20 → status=20，
/// 30 改派保持 30（货已取走，新人员继续配送）；改派清 grab_time（非抢单所得）。
async fn do_dispatch(
    state: &AdminState,
    tenant: &TenantContext,
    delivery_order_id: i64,
    staff_id: i64,
    grab_only: bool,
) -> Result<(), Error> {
    let row: Option<(i32, i32, i32)> = sqlx::query_as(
        "SELECT shop_id, type, status FROM delivery_order WHERE delivery_order_id = $1 AND is_delete = 0",
    )
    .bind(delivery_order_id)
    .fetch_optional(&pool(state))
    .await
    .map_err(db)?;
    let Some((shop_id, order_type, status)) = row else {
        return Err(Error::NotFound("派送单不存在".into()));
    };
    if let Some(scope) = tenant.scoped_shop_id() {
        if scope != shop_id {
            return Err(Error::Forbidden("无权操作其他店铺的派送单".into()));
        }
    }
    if !matches!(status, 10 | 20 | 30) {
        return Err(Error::Validation("当前状态不可指派".into()));
    }
    let staff: Option<(String, String, i32, i32, i32)> = sqlx::query_as(
        "SELECT name, phone, store_id, type, status FROM service_staff WHERE id = $1 AND is_delete = 0",
    )
    .bind(staff_id)
    .fetch_optional(&pool(state))
    .await
    .map_err(db)?;
    let Some((name, phone, staff_shop, staff_type, staff_status)) = staff else {
        return Err(Error::Validation("指派人员不存在".into()));
    };
    if staff_status != 1 {
        return Err(Error::Validation("指派人员已被禁用".into()));
    }
    if staff_shop != shop_id {
        return Err(Error::Validation("指派人员不属于该派送单店铺".into()));
    }
    if staff_type != order_type {
        return Err(Error::Validation("指派人员类型与派送单类型不符".into()));
    }
    let now = nextrade_common::utils::now_seconds();
    let new_status = if status == 30 { 30 } else { 20 };
    let affected = sqlx::query(
        "UPDATE delivery_order SET staff_id = $1, staff_name = $2, staff_phone = $3,          status = $4, dispatch_mode = 2, dispatch_time = $5, grab_time = NULL          WHERE delivery_order_id = $6 AND status = $7 AND is_delete = 0 AND (NOT $8 OR (status = 10 AND dispatch_mode = 1 AND staff_id IS NULL))",
    )
    .bind(staff_id)
    .bind(name)
    .bind(phone)
    .bind(new_status)
    .bind(now as i32)
    .bind(delivery_order_id)
    .bind(status)
    .bind(grab_only)
    .execute(&pool(state))
    .await
    .map_err(db)?
    .rows_affected();
    if affected == 0 {
        return Err(Error::Validation("派送单状态已变化，请刷新后重试".into()));
    }
    Ok(())
}

/// 可指派人员（h_7 / h_9 共用）。
///
/// 骑手 MVP 修复：原实现误查 `admin_user_pos`（POS 收银员表）。现查
/// `service_staff`：店铺解析 = 店铺账号强制本店；平台用 `shopId` 入参，
/// 或由 `deliveryOrderId` 反查派送单店铺；仅在职（status=1），可按 type 收窄。
async fn do_available_staff(
    state: &AdminState,
    tenant: &TenantContext,
    q: &Pg,
) -> Result<Value, Error> {
    let mut shop_id: i64 = q.shop_id.unwrap_or(0);
    if shop_id <= 0 {
        if let Some(doid) = q.delivery_order_id.or(q.id) {
            let row: Option<(i32,)> = sqlx::query_as(
                "SELECT shop_id FROM delivery_order WHERE delivery_order_id = $1 AND is_delete = 0",
            )
            .bind(doid)
            .fetch_optional(&pool(state))
            .await
            .map_err(db)?;
            shop_id = row.map(|(v,)| i64::from(v)).unwrap_or(0);
        }
    }
    if let Some(scope) = tenant.scoped_shop_id() {
        shop_id = i64::from(scope);
    }
    let want_type: i64 = q.r#type.unwrap_or(0);
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('id', id, 'name', name, 'phone', phone, 'storeId', store_id, 'type', type, 'status', status, 'workStatus', work_status, 'completedOrderCount', completed_order_count) FROM service_staff WHERE is_delete = 0 AND status = 1 AND ($1 = 0 OR store_id = $2) AND ($3 = 0 OR type = $4) ORDER BY work_status ASC, id DESC",
    )
    .bind(shop_id).bind(shop_id)
    .bind(want_type).bind(want_type)
    .fetch_all(&pool(state))
    .await
    .map_err(db)?;
    Ok(serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>()}))
}

// post /o2o/dispatch/assign —— 指派（与 /o2o/deliveryOrder/dispatch 同语义同核心）。
// 入参兼容：deliveryOrderId（或 id）+ staffId。
async fn h_6(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let doid = body
        .get("deliveryOrderId")
        .or_else(|| body.get("id"))
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let staff_id = body.get("staffId").and_then(Value::as_i64).unwrap_or(0);
    do_dispatch(&state, &tenant, doid, staff_id, false).await?;
    ok(())
}

// get /o2o/dispatch/availableStaff
async fn h_7(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    ok(do_available_staff(&state, &tenant, &q).await?)
}

// post /order/dispatch/assign（同 h_6）
async fn h_8(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let doid = body
        .get("deliveryOrderId")
        .or_else(|| body.get("id"))
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let staff_id = body.get("staffId").and_then(Value::as_i64).unwrap_or(0);
    do_dispatch(&state, &tenant, doid, staff_id, false).await?;
    ok(())
}

// get /order/dispatch/availableStaff（同 h_7）
async fn h_9(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    ok(do_available_staff(&state, &tenant, &q).await?)
}

// /o2o/homeService/saveConfig 与 /o2o/localDelivery/saveConfig 已由骑手 MVP
// 配置双轨统一迁往 o2o 路由模块的落表实现（routes/o2o/{home_service,
// local_delivery}.rs），原 cfg_set 占位（写通用 config JSON、GET 永不读回）下线，
// 路由注册同步移除（同路径双注册会使 axum 启动 panic）。

// 平台同城配送总控：三开关存整组 JSON（o2oIntraCityDeliveryConfig，
// 既有口径不变）；起送价计算口径 intraCityMinOrderAmountBasis
// （原版 v5.8.63，1=券后金额 / 2=商品原价；我方增 3=活动价券前
// 现行口径为默认）按原版逐字段口径单独存 config 一行
// biz_code='intraCityMinOrderAmountBasis'，结算/下单直接读该行，
// 不进 JSON 整组（避免双源）。GET 合并回显（缺行回默认 3），
// POST 抽出该字段校验后单独落行、其余字段照旧整组落库；旧
// 客户端不带该字段时不触碰该行。
async fn h_12(State(state): State<AdminState>) -> ApiResult<Value> {
    use nextrade_core::models::trade::local_delivery::{
        parse_min_order_amount_basis, CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS,
    };
    let mut cfg = read_cfg(&state, "o2oIntraCityDeliveryConfig").await?;
    let raw = state
        .system
        .config_basic
        .repo()
        .find_by_code(CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS)
        .await?;
    let basis = parse_min_order_amount_basis(raw.as_deref());
    if let Value::Object(map) = &mut cfg {
        map.insert(
            CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS.to_string(),
            Value::from(basis),
        );
    }
    ok(cfg)
}

async fn h_13(
    State(state): State<AdminState>,
    Json(mut body): Json<serde_json::Map<String, Value>>,
) -> ApiResult<()> {
    use nextrade_core::models::trade::local_delivery::{
        normalize_min_order_amount_basis, CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS,
    };
    if let Some(raw) = body.remove(CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS) {
        let value = raw
            .as_i64()
            .or_else(|| raw.as_str().and_then(|v| v.trim().parse::<i64>().ok()))
            .and_then(normalize_min_order_amount_basis)
            .ok_or_else(|| {
                nextrade_security::web::AppError(Error::Validation(
                    "起送价计算口径仅支持 1（券后金额）、2（商品原价）、3（活动价，优惠券抵扣前）"
                        .into(),
                ))
            })?;
        state
            .system
            .config_basic
            .repo()
            .save_code(CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS, &value.to_string())
            .await?;
    }
    state
        .system
        .config_basic
        .repo()
        .save_code("o2oIntraCityDeliveryConfig", &Value::Object(body).to_string())
        .await?;
    ok(())
}

// post /o2o/reservationTpl/batch
del_ids!(h_14, "reservation_tpl", "reservation_tpl_id");

// post /o2o/shopPickupConfig/saveShopPickupTpl
async fn h_15(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    sqlx::query("INSERT INTO shop_pickup_tpl (shop_id, tpl_name, stocking_status, pickup_time_status, pickup_end_status, is_default, create_time, update_time) VALUES ($1, $2, 0, 0, 0, 1, $3, $4)")
        .bind(q.shop_id.unwrap_or(0)).bind(q.keyword.clone().unwrap_or_default()).bind(now).bind(now)
        .execute(&pool(&state)).await.map_err(db)?;
    ok(())
}

// post /o2o/storeProduct/writeOff
async fn h_16(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i32;
    sqlx::query(
        "UPDATE order_pickup_shipment SET shipment_status = 1, check_time = $1 WHERE order_id = $2",
    )
    .bind(now)
    .bind(q.order_id.unwrap_or(0))
    .execute(&pool(&state))
    .await
    .map_err(db)?;
    ok(())
}

// post /o2o/tip/list
list_pg!(
    h_17,
    "tip",
    "tip_id",
    "'tip_id', tip_id, 'tip_name', tip_name, 'status', status, 'add_time', add_time",
    "tip_name"
);

// post /o2o/tip/del
del_ids!(h_18, "tip", "tip_id");

// post /o2o/tip/batch
del_ids!(h_19, "tip", "tip_id");

// get /o2o/tip/selectAllTip
async fn h_20(State(state): State<AdminState>) -> ApiResult<Value> {
    let rows: Vec<(Value,)> = sqlx::query_as("SELECT json_build_object('tipId', tip_id, 'tipName', tip_name, 'status', status) FROM tip WHERE status = 1").fetch_all(&pool(&state)).await.map_err(db)?;
    ok(serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>()}))
}

// get /o2o/tip/tipConfig
cfg_get!(h_21, "o2oTipConfig");

// get /o2o/tip/detail
async fn h_tip_detail(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let id = q.id.or(q.tip_id).unwrap_or(0);
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('tipId', tip_id, 'tipName', tip_name, 'status', status, 'addTime', add_time) FROM tip WHERE tip_id = $1",
    )
    .bind(id)
    .fetch_optional(&pool(&state))
    .await
    .map_err(db)?;
    ok(row.map(|(v,)| v).unwrap_or(Value::Null))
}

// post /o2o/tip/create
async fn h_tip_create(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<i64> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let r: i32 = sqlx::query_scalar("INSERT INTO tip (tip_name, status, add_time) VALUES ($1, $2, $3) RETURNING tip_id")
        .bind(q.tip_name.unwrap_or_default())
        .bind(q.status.unwrap_or(1))
        .bind(now)
        .fetch_one(&pool(&state))
        .await
        .map_err(db)?;
    ok(i64::from(r))
}

// post /o2o/tip/update
async fn h_tip_update(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    let id = q.tip_id.or(q.id).unwrap_or(0);
    sqlx::query("UPDATE tip SET tip_name = $1, status = $2 WHERE tip_id = $3")
        .bind(q.tip_name.unwrap_or_default())
        .bind(q.status.unwrap_or(0))
        .bind(id)
        .execute(&pool(&state))
        .await
        .map_err(db)?;
    ok(())
}

// post /o2o/tip/updateField
async fn h_tip_update_field(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    let id = q.id.or(q.tip_id).unwrap_or(0);
    let field = q.field.unwrap_or_default();
    let column = match field.as_str() {
        "tipName" | "tip_name" => "tip_name",
        "status" => "status",
        other => {
            return Err(nextrade_security::web::AppError(Error::Validation(format!(
                "不支持字段 {other}"
            ))))
        }
    };
    let val = q.value.unwrap_or(Value::Null);
    let sql = format!("UPDATE tip SET {column} = $1 WHERE tip_id = $2");
    if column == "status" {
        sqlx::query(&sql)
            .bind(val.as_i64().unwrap_or(0))
            .bind(id)
            .execute(&pool(&state))
            .await
            .map_err(db)?;
    } else {
        sqlx::query(&sql)
            .bind(val.as_str().unwrap_or_default())
            .bind(id)
            .execute(&pool(&state))
            .await
            .map_err(db)?;
    }
    ok(())
}

// ————————————————————— O2O 服务人员（service_staff） —————————————————————

// get /o2o/serviceStaff/list
// 骑手 MVP 作用域对齐：店铺账号强制本店人员（service_staff.store_id 维度）；
// 平台可按 shopId/type 筛选；缺失作用域哨兵/供应商 → 恒空。
async fn h_staff_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let status = q.status.unwrap_or(-1);
    let shop_id: i64 = match tenant.scoped_shop_id() {
        Some(scope) if scope > 0 => i64::from(scope),
        Some(_) => -1,
        None => q.shop_id.unwrap_or(0),
    };
    let want_type: i64 = q.r#type.unwrap_or(0);
    let work_status = q.work_status.unwrap_or(-1);
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM service_staff WHERE is_delete = 0 AND ($1 = -1 OR status = $2) AND ($3 = 0 OR store_id = $4) AND ($5 = 0 OR type = $6) AND (name ILIKE $7 OR phone ILIKE $8) AND ($9 = -1 OR work_status = $10)",
    )
    .bind(status)
    .bind(status)
    .bind(shop_id)
    .bind(shop_id)
    .bind(want_type)
    .bind(want_type)
    .bind(&kw)
    .bind(&kw)
    .bind(work_status)
    .bind(work_status)
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('id', id, 'name', name, 'nickname', nickname, 'avatar', avatar, 'phone', phone, 'memberId', member_id, 'storeId', store_id, 'type', type, 'status', status, 'workStatus', work_status, 'completedOrderCount', completed_order_count, 'completedOrderAmount', completed_order_amount, 'createTime', create_time, 'idCard', id_card, 'gender', gender, 'vehicleType', vehicle_type, 'plateNo', plate_no, 'emergencyContact', emergency_contact, 'emergencyPhone', emergency_phone, 'entryTime', entry_time, 'adminRemark', admin_remark) FROM service_staff WHERE is_delete = 0 AND ($1 = -1 OR status = $2) AND ($3 = 0 OR store_id = $4) AND ($5 = 0 OR type = $6) AND (name ILIKE $7 OR phone ILIKE $8) AND ($9 = -1 OR work_status = $10) ORDER BY id DESC LIMIT $11 OFFSET $12",
    )
    .bind(status)
    .bind(status)
    .bind(shop_id)
    .bind(shop_id)
    .bind(want_type)
    .bind(want_type)
    .bind(&kw)
    .bind(&kw)
    .bind(work_status)
    .bind(work_status)
    .bind(s)
    .bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

// get /o2o/serviceStaff/detail（档案全字段 + 最近一次定位，帖 487950 完整版）
async fn h_staff_detail(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('id', id, 'name', name, 'nickname', nickname, 'avatar', avatar, 'phone', phone, 'memberId', member_id, 'storeId', store_id, 'type', type, 'status', status, 'workStatus', work_status, 'completedOrderCount', completed_order_count, 'completedOrderAmount', completed_order_amount, 'createTime', create_time, 'idCard', id_card, 'gender', gender, 'vehicleType', vehicle_type, 'plateNo', plate_no, 'emergencyContact', emergency_contact, 'emergencyPhone', emergency_phone, 'entryTime', entry_time, 'adminRemark', admin_remark, 'lastLongitude', (SELECT longitude FROM staff_location_latest WHERE staff_id = service_staff.id), 'lastLatitude', (SELECT latitude FROM staff_location_latest WHERE staff_id = service_staff.id), 'lastLocationTime', (SELECT update_time FROM staff_location_latest WHERE staff_id = service_staff.id)) FROM service_staff WHERE id = $1 AND is_delete = 0",
    )
    .bind(q.id.unwrap_or(0))
    .fetch_optional(&pool(&state))
    .await
    .map_err(db)?;
    ok(row.map(|(v,)| v).unwrap_or(Value::Null))
}

// get /o2o/serviceStaff/showMobile
async fn h_staff_show_mobile(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('id', id, 'name', name, 'phone', phone) FROM service_staff WHERE id = $1 AND is_delete = 0",
    )
    .bind(q.id.unwrap_or(0))
    .fetch_optional(&pool(&state))
    .await
    .map_err(db)?;
    ok(row.map(|(v,)| v).unwrap_or(Value::Null))
}

/// service_staff 写作用域守卫（骑手 MVP 对齐 B+A+D）：店铺账号只能改本店
/// 人员；缺失作用域哨兵恒不相等 → fail-closed；平台放行。
async fn guard_staff_scope(
    state: &AdminState,
    tenant: &TenantContext,
    staff_id: i64,
) -> Result<(), Error> {
    if let Some(scope) = tenant.scoped_shop_id() {
        let row: Option<(i32,)> = sqlx::query_as(
            "SELECT store_id FROM service_staff WHERE id = $1 AND is_delete = 0",
        )
        .bind(staff_id)
        .fetch_optional(&pool(state))
        .await
        .map_err(db)?;
        return match row {
            Some((store,)) if store == scope => Ok(()),
            Some(_) => Err(Error::Forbidden("无权操作其他店铺的人员".into())),
            None => Err(Error::NotFound("服务人员不存在".into())),
        };
    }
    Ok(())
}

// post /o2o/serviceStaff/create
async fn h_staff_create(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let gs = |k: &str| {
        body.get(k)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    let gi = |k: &str| body.get(k).and_then(Value::as_i64).unwrap_or(0);
    // 店铺账号新建人员强制本店（忽略 body storeId）；平台用 body 值。
    let store_id = match tenant.scoped_shop_id() {
        Some(scope) if scope > 0 => i64::from(scope),
        Some(_) => {
            return Err(nextrade_security::web::AppError(Error::Forbidden(
                "缺少店铺作用域".into(),
            )))
        }
        None => gi("storeId"),
    };
    // 档案字段（迁移 021，我方新增）：入职时间未传则取建档时间。
    let entry_time = {
        let v = gi("entryTime");
        if v > 0 {
            v
        } else {
            now
        }
    };
    let r: i32 = sqlx::query_scalar(
        "INSERT INTO service_staff (name, nickname, avatar, phone, member_id, store_id, type, status, create_time, update_time, id_card, gender, vehicle_type, plate_no, emergency_contact, emergency_phone, entry_time, admin_remark) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING id",
    )
    .bind(gs("name"))
    .bind(gs("nickname"))
    .bind(gs("avatar"))
    .bind(gs("phone"))
    .bind(gi("memberId"))
    .bind(store_id)
    .bind(body.get("type").and_then(Value::as_i64).unwrap_or(1))
    .bind(body.get("status").and_then(Value::as_i64).unwrap_or(1))
    .bind(now)
    .bind(now)
    .bind(gs("idCard"))
    .bind(gi("gender"))
    .bind(gs("vehicleType"))
    .bind(gs("plateNo"))
    .bind(gs("emergencyContact"))
    .bind(gs("emergencyPhone"))
    .bind(entry_time)
    .bind(gs("adminRemark"))
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    ok(i64::from(r))
}

// post /o2o/serviceStaff/update
async fn h_staff_update(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    guard_staff_scope(&state, &tenant, body.get("id").and_then(Value::as_i64).unwrap_or(0)).await?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let gs = |k: &str| {
        body.get(k)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    let gi = |k: &str| body.get(k).and_then(Value::as_i64).unwrap_or(0);
    sqlx::query(
        "UPDATE service_staff SET name = $1, nickname = $2, avatar = $3, phone = $4, member_id = $5, store_id = $6, type = $7, status = COALESCE($8,status), update_time = $9, id_card = $11, gender = $12, vehicle_type = $13, plate_no = $14, emergency_contact = $15, emergency_phone = $16, entry_time = CASE WHEN $17 > 0 THEN $17 ELSE entry_time END, admin_remark = $18 WHERE id = $10 AND is_delete = 0",
    )
    .bind(gs("name"))
    .bind(gs("nickname"))
    .bind(gs("avatar"))
    .bind(gs("phone"))
    .bind(gi("memberId"))
    .bind(match tenant.scoped_shop_id() {
        Some(scope) if scope > 0 => i64::from(scope),
        _ => gi("storeId"),
    })
    .bind(body.get("type").and_then(Value::as_i64).unwrap_or(1))
    // R9：status 省略 COALESCE 保旧值
    .bind(body.get("status").and_then(Value::as_i64))
    .bind(now)
    .bind(gi("id"))
    .bind(gs("idCard"))
    .bind(gi("gender"))
    .bind(gs("vehicleType"))
    .bind(gs("plateNo"))
    .bind(gs("emergencyContact"))
    .bind(gs("emergencyPhone"))
    .bind(gi("entryTime"))
    .bind(gs("adminRemark"))
    .execute(&pool(&state))
    .await
    .map_err(db)?;
    ok(())
}

// post /o2o/serviceStaff/updateField
async fn h_staff_update_field(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    guard_staff_scope(&state, &tenant, id).await?;
    // 店铺账号不得把人员改到他店（store_id 字段写守卫）。
    if tenant.scoped_shop_id().is_some_and(|scope| scope > 0)
        && matches!(body.get("field").and_then(Value::as_str), Some("storeId" | "store_id"))
        && body
            .get("val")
            .or_else(|| body.get("value"))
            .and_then(Value::as_i64)
            != tenant.scoped_shop_id().map(i64::from)
    {
        return Err(nextrade_security::web::AppError(Error::Forbidden(
            "无权将人员改到其他店铺".into(),
        )));
    }
    let field = body
        .get("field")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let column = match field {
        "status" => "status",
        "workStatus" | "work_status" => "work_status",
        "name" => "name",
        "phone" => "phone",
        "storeId" | "store_id" => "store_id",
        other => {
            return Err(nextrade_security::web::AppError(Error::Validation(format!(
                "不支持字段 {other}"
            ))))
        }
    };
    let val = body
        .get("val")
        .cloned()
        .or_else(|| body.get("value").cloned())
        .unwrap_or(Value::Null);
    let sql = format!("UPDATE service_staff SET {column} = $1 WHERE id = $2 AND is_delete = 0");
    if matches!(column, "status" | "work_status" | "store_id") {
        sqlx::query(&sql)
            .bind(val.as_i64().unwrap_or(0))
            .bind(id)
            .execute(&pool(&state))
            .await
            .map_err(db)?;
    } else {
        sqlx::query(&sql)
            .bind(val.as_str().unwrap_or_default())
            .bind(id)
            .execute(&pool(&state))
            .await
            .map_err(db)?;
    }
    ok(())
}

// post /o2o/serviceStaff/del
async fn h_staff_del(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let ids = json_ids(&body);
    for id in &ids {
        guard_staff_scope(&state, &tenant, *id).await?;
    }
    if ids.is_empty() {
        return Err(nextrade_security::web::AppError(Error::Validation(
            "缺少 id".into(),
        )));
    }
    let list = ids
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(",");
    sqlx::query(&format!(
        "UPDATE service_staff SET is_delete = 1 WHERE id IN ({list})"
    ))
    .execute(&pool(&state))
    .await
    .map_err(db)?;
    ok(())
}

// post /o2o/serviceStaff/batch
async fn h_staff_batch(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    h_staff_del(State(state), Extension(tenant), Json(body)).await
}

// ————————————————————— 骑手 MVP 阶段二：入驻申请审核 —————————————————————

// get /o2o/serviceStaffApply/list（店铺账号强制本店申请；平台可按 shopId 筛）
async fn h_apply_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let status = q.status.unwrap_or(-1);
    let shop_id: i64 = match tenant.scoped_shop_id() {
        Some(scope) if scope > 0 => i64::from(scope),
        Some(_) => -1,
        None => q.shop_id.unwrap_or(0),
    };
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM service_staff_apply WHERE is_delete = 0 AND ($1 = -1 OR status = $2) AND ($3 = 0 OR shop_id = $4) AND (name ILIKE $5 OR phone ILIKE $6)",
    )
    .bind(status).bind(status)
    .bind(shop_id).bind(shop_id)
    .bind(&kw).bind(&kw)
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('applyId', a.apply_id, 'memberId', a.member_id, 'shopId', a.shop_id, 'shopTitle', COALESCE(sh.shop_title, ''), 'type', a.type, 'name', a.name, 'phone', a.phone, 'idCard', a.id_card, 'remark', a.remark, 'status', a.status, 'auditRemark', a.audit_remark, 'staffId', a.staff_id, 'createTime', a.create_time, 'updateTime', a.update_time) FROM service_staff_apply a LEFT JOIN shop sh ON sh.shop_id = a.shop_id WHERE a.is_delete = 0 AND ($1 = -1 OR a.status = $2) AND ($3 = 0 OR a.shop_id = $4) AND (a.name ILIKE $5 OR a.phone ILIKE $6) ORDER BY a.apply_id DESC LIMIT $7 OFFSET $8",
    )
    .bind(status).bind(status)
    .bind(shop_id).bind(shop_id)
    .bind(&kw).bind(&kw)
    .bind(s).bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

// post /o2o/serviceStaffApply/audit —— 通过则生成 service_staff（type 同申请），
// 驳回置 status=2。通过前校验：申请待审核、作用域同店、该会员尚未绑定任何
// 在册人员（C 端按 member_id 全局解析绑定，重复绑定会使解析不确定）。
async fn h_apply_audit(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    auth: Option<Extension<AuthUser>>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let apply_id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let pass = body.get("pass").and_then(Value::as_bool).unwrap_or(false);
    let remark = body.get("remark").and_then(Value::as_str).unwrap_or_default();
    let admin_id = auth.map(|Extension(u)| u.id).unwrap_or(0);
    let pool = pool(&state);
    let mut tx = pool.begin().await.map_err(db)?;
    let row: Option<(i32, i32, i32, String, String, String, i32)> = sqlx::query_as(
        "SELECT member_id, shop_id, type, name, phone, id_card, status FROM service_staff_apply WHERE apply_id = $1 AND is_delete = 0 FOR UPDATE",
    )
    .bind(apply_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?;
    let Some((member_id, shop_id, apply_type, name, phone, id_card, status)) = row else {
        return Err(nextrade_security::web::AppError(Error::NotFound(
            "入驻申请不存在".into(),
        )));
    };
    if let Some(scope) = tenant.scoped_shop_id() {
        if scope != shop_id {
            return Err(nextrade_security::web::AppError(Error::Forbidden(
                "无权审核其他店铺的入驻申请".into(),
            )));
        }
    }
    if status != 0 {
        return Err(nextrade_security::web::AppError(Error::Validation(
            "该申请已审核".into(),
        )));
    }
    let now = nextrade_common::utils::now_seconds();
    if pass {
        let (bound,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM service_staff WHERE member_id = $1 AND is_delete = 0",
        )
        .bind(member_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(db)?;
        if bound > 0 {
            return Err(nextrade_security::web::AppError(Error::Validation(
                "该会员已绑定服务人员，不能重复入驻".into(),
            )));
        }
        // 档案带入（帖 487950 完整版）：申请留存的证件号随审核通过落入人员档案，
        // 入职时间取审核通过时刻（迁移 021 两列）。
        let staff_id: i32 = sqlx::query_scalar(
            "INSERT INTO service_staff (name, nickname, avatar, phone, member_id, store_id, type, status, work_status, create_time, update_time, id_card, entry_time) VALUES ($1, '', '', $2, $3, $4, $5, 1, 0, $6, $6, $7, $6) RETURNING id",
        )
        .bind(&name)
        .bind(&phone)
        .bind(member_id)
        .bind(shop_id)
        .bind(apply_type)
        .bind(now)
        .bind(&id_card)
        .fetch_one(&mut *tx)
        .await
        .map_err(db)?;
        sqlx::query(
            "UPDATE service_staff_apply SET status = 1, staff_id = $1, audit_remark = $2, audit_admin_id = $3, update_time = $4 WHERE apply_id = $5",
        )
        .bind(staff_id)
        .bind(remark)
        .bind(admin_id)
        .bind(now)
        .bind(apply_id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    } else {
        sqlx::query(
            "UPDATE service_staff_apply SET status = 2, audit_remark = $1, audit_admin_id = $2, update_time = $3 WHERE apply_id = $4",
        )
        .bind(remark)
        .bind(admin_id)
        .bind(now)
        .bind(apply_id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    }
    tx.commit().await.map_err(db)?;
    ok(())
}

// ————————————————————— 骑手管理完整版（帖 487950，我方新增） —————————————————————

/// 后台强制工作状态决策（纯函数，供单测）：work_status 2（忙碌）是系统派生
/// 状态，后台只能写 0（下班）/1（空闲）；有在途单（delivery_order status=30）
/// 时一律拒绝，避免把正在配送的人打下线或把忙碌标记误清。
fn admin_work_status_decision(in_transit: i64, target: i64) -> Result<i32, &'static str> {
    if !(0..=1).contains(&target) {
        return Err("目标工作状态仅允许 0（下班）或 1（空闲），忙碌状态由系统派生");
    }
    if in_transit > 0 {
        return Err("该人员有在途派送单，不能强制变更工作状态");
    }
    Ok(target as i32)
}

// post /o2o/serviceStaff/setWorkStatus —— 后台强制下线 / 忙碌卡死重置。
// 与 C 端 updateWorkStatus（本人切换）分工：本口给管理端纠偏（骑手掉线后
// 状态残留、设备丢失等），同店作用域守卫与人员写口一致。
async fn h_staff_set_work_status(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let target = body.get("workStatus").and_then(Value::as_i64).unwrap_or(-1);
    guard_staff_scope(&state, &tenant, id).await?;
    let (in_transit,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM delivery_order WHERE staff_id = $1 AND status = 30 AND is_delete = 0",
    )
    .bind(id)
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    let target = admin_work_status_decision(in_transit, target)
        .map_err(|msg| nextrade_security::web::AppError(Error::Validation(msg.into())))?;
    let now = nextrade_common::utils::now_seconds();
    sqlx::query(
        "UPDATE service_staff SET work_status = $1, update_time = $2 WHERE id = $3 AND is_delete = 0",
    )
    .bind(target)
    .bind(now)
    .bind(id)
    .execute(&pool(&state))
    .await
    .map_err(db)?;
    ok(())
}

// get /o2o/serviceStaff/locationList —— 人员最新位置总览（定位读侧）。
// 数据来自阶段三动作打点（接单/取货/送达）与在岗上报（report，C 端新口）：
// 无骑手端 App 的前提下这是后台可达成的最新位置视图；locationAgeSec 为
// 距今秒数（无定位记录时为 null），前端据此标示新鲜度。
async fn h_staff_location_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let shop_id: i64 = match tenant.scoped_shop_id() {
        Some(scope) if scope > 0 => i64::from(scope),
        Some(_) => -1,
        None => q.shop_id.unwrap_or(0),
    };
    let want_type: i64 = q.r#type.unwrap_or(0);
    let work_status = q.work_status.unwrap_or(-1);
    let now = nextrade_common::utils::now_seconds();
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM service_staff s WHERE s.is_delete = 0 AND ($1 = 0 OR s.store_id = $2) AND ($3 = 0 OR s.type = $4) AND ($5 = -1 OR s.work_status = $6) AND (s.name ILIKE $7 OR s.phone ILIKE $8)",
    )
    .bind(shop_id)
    .bind(shop_id)
    .bind(want_type)
    .bind(want_type)
    .bind(work_status)
    .bind(work_status)
    .bind(&kw)
    .bind(&kw)
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('staffId', s.id, 'name', s.name, 'phone', s.phone, 'storeId', s.store_id, 'type', s.type, 'status', s.status, 'workStatus', s.work_status, 'longitude', l.longitude, 'latitude', l.latitude, 'locationTime', l.update_time, 'locationAgeSec', CASE WHEN l.update_time IS NULL THEN NULL ELSE $9 - l.update_time END) FROM service_staff s LEFT JOIN staff_location_latest l ON l.staff_id = s.id WHERE s.is_delete = 0 AND ($1 = 0 OR s.store_id = $2) AND ($3 = 0 OR s.type = $4) AND ($5 = -1 OR s.work_status = $6) AND (s.name ILIKE $7 OR s.phone ILIKE $8) ORDER BY s.work_status DESC, l.update_time DESC NULLS LAST, s.id DESC LIMIT $10 OFFSET $11",
    )
    .bind(shop_id)
    .bind(shop_id)
    .bind(want_type)
    .bind(want_type)
    .bind(work_status)
    .bind(work_status)
    .bind(&kw)
    .bind(&kw)
    .bind(now)
    .bind(s)
    .bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

// get /o2o/serviceStaff/trackList —— 轨迹点查询（按人员 / 派送单 / 时间窗）。
// 轨迹表无 shop 列，店铺账号经人员归属 JOIN 收窄到本店（哨兵 -1 恒空）。
async fn h_staff_track_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let shop_id: i64 = match tenant.scoped_shop_id() {
        Some(scope) if scope > 0 => i64::from(scope),
        Some(_) => -1,
        None => q.shop_id.unwrap_or(0),
    };
    let staff_id = q.staff_id.unwrap_or(0);
    let delivery_order_id = q.delivery_order_id.unwrap_or(0);
    let start_time = q.start_time.unwrap_or(0);
    let end_time = q.end_time.unwrap_or(0);
    let where_sql = "FROM staff_track_point tp JOIN service_staff s ON s.id = tp.staff_id LEFT JOIN delivery_order d ON d.delivery_order_id = tp.delivery_order_id WHERE s.is_delete = 0 AND ($1 = 0 OR s.store_id = $2) AND ($3 = 0 OR tp.staff_id = $4) AND ($5 = 0 OR tp.delivery_order_id = $6) AND ($7 = 0 OR tp.create_time >= $8) AND ($9 = 0 OR tp.create_time <= $10)";
    let (total,): (i64,) = sqlx::query_as(&format!("SELECT COUNT(*) {where_sql}"))
        .bind(shop_id)
        .bind(shop_id)
        .bind(staff_id)
        .bind(staff_id)
        .bind(delivery_order_id)
        .bind(delivery_order_id)
        .bind(start_time)
        .bind(start_time)
        .bind(end_time)
        .bind(end_time)
        .fetch_one(&pool(&state))
        .await
        .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(&format!(
        "SELECT json_build_object('pointId', tp.point_id, 'staffId', tp.staff_id, 'staffName', s.name, 'staffPhone', s.phone, 'storeId', s.store_id, 'deliveryOrderId', tp.delivery_order_id, 'deliveryOrderSn', COALESCE(d.delivery_order_sn, ''), 'action', tp.action, 'longitude', tp.longitude, 'latitude', tp.latitude, 'createTime', tp.create_time) {where_sql} ORDER BY tp.create_time DESC, tp.point_id DESC LIMIT $11 OFFSET $12"
    ))
    .bind(shop_id)
    .bind(shop_id)
    .bind(staff_id)
    .bind(staff_id)
    .bind(delivery_order_id)
    .bind(delivery_order_id)
    .bind(start_time)
    .bind(start_time)
    .bind(end_time)
    .bind(end_time)
    .bind(s)
    .bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

// ————————————————————— O2O 区域管理（area_store_manager） —————————————————————

fn shop_ids_of(body: &Value) -> Vec<i64> {
    let mut out = Vec::new();
    if let Some(arr) = body.get("shopIds").and_then(Value::as_array) {
        for v in arr {
            if let Some(id) = v.as_i64() {
                out.push(id);
            }
        }
    }
    out
}

async fn replace_area_shops(
    state: &AdminState,
    area_id: i64,
    shop_ids: &[i64],
) -> Result<(), nextrade_core::Error> {
    sqlx::query("DELETE FROM area_store_manager_shop WHERE area_store_manager_id = $1")
        .bind(area_id)
        .execute(&pool(state))
        .await
        .map_err(db)?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    for shop_id in shop_ids {
        sqlx::query("INSERT INTO area_store_manager_shop (area_store_manager_id, shop_id, create_time) VALUES ($1, $2, $3)")
            .bind(area_id)
            .bind(shop_id)
            .bind(now)
            .execute(&pool(state))
            .await
            .map_err(db)?;
    }
    Ok(())
}

// get /o2o/areaStoreManager/detail
async fn h_area_detail(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let id = q.id.unwrap_or(0);
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('areaStoreManagerId', area_store_manager_id, 'areaStoreName', area_store_name, 'sortOrder', sort_order, 'createTime', create_time, 'updateTime', update_time) FROM area_store_manager WHERE area_store_manager_id = $1",
    )
    .bind(id)
    .fetch_optional(&pool(&state))
    .await
    .map_err(db)?;
    let Some((mut obj,)) = row else {
        return ok(Value::Null);
    };
    let shops: Vec<(i64,)> = sqlx::query_as(
        "SELECT shop_id FROM area_store_manager_shop WHERE area_store_manager_id = $1 ORDER BY area_store_manager_shop_id",
    )
    .bind(id)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    obj["shopIds"] = Value::Array(shops.into_iter().map(|(v,)| Value::from(v)).collect());
    ok(obj)
}

// post /o2o/areaStoreManager/create
async fn h_area_create(State(state): State<AdminState>, Json(body): Json<Value>) -> ApiResult<i64> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let name = body
        .get("areaStoreName")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let sort = body.get("sortOrder").and_then(Value::as_i64).unwrap_or(50);
    let r: i32 = sqlx::query_scalar("INSERT INTO area_store_manager (area_store_name, sort_order, create_time, update_time) VALUES ($1, $2, $3, $4) RETURNING area_store_manager_id")
        .bind(name)
        .bind(sort)
        .bind(now)
        .bind(now)
        .fetch_one(&pool(&state))
        .await
        .map_err(db)?;
    let id = i64::from(r);
    replace_area_shops(&state, id, &shop_ids_of(&body)).await?;
    ok(id)
}

// post /o2o/areaStoreManager/update
async fn h_area_update(State(state): State<AdminState>, Json(body): Json<Value>) -> ApiResult<()> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let id = body
        .get("areaStoreManagerId")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let name = body
        .get("areaStoreName")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let sort = body.get("sortOrder").and_then(Value::as_i64).unwrap_or(50);
    sqlx::query("UPDATE area_store_manager SET area_store_name = $1, sort_order = $2, update_time = $3 WHERE area_store_manager_id = $4")
        .bind(name)
        .bind(sort)
        .bind(now)
        .bind(id)
        .execute(&pool(&state))
        .await
        .map_err(db)?;
    replace_area_shops(&state, id, &shop_ids_of(&body)).await?;
    ok(())
}

// post /o2o/areaStoreManager/bindShop
async fn h_area_bind_shop(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body
        .get("areaStoreManagerId")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    for shop_id in shop_ids_of(&body) {
        sqlx::query("INSERT INTO area_store_manager_shop (area_store_manager_id, shop_id, create_time) VALUES ($1, $2, $3)")
            .bind(id)
            .bind(shop_id)
            .bind(now)
            .execute(&pool(&state))
            .await
            .map_err(db)?;
    }
    ok(())
}

// post /o2o/areaStoreManager/batch
async fn h_area_batch(State(state): State<AdminState>, Json(body): Json<Value>) -> ApiResult<()> {
    let ids = json_ids(&body);
    if ids.is_empty() {
        return Err(nextrade_security::web::AppError(Error::Validation(
            "缺少 id".into(),
        )));
    }
    let list = ids
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(",");
    sqlx::query(&format!(
        "DELETE FROM area_store_manager_shop WHERE area_store_manager_id IN ({list})"
    ))
    .execute(&pool(&state))
    .await
    .map_err(db)?;
    sqlx::query(&format!(
        "DELETE FROM area_store_manager WHERE area_store_manager_id IN ({list})"
    ))
    .execute(&pool(&state))
    .await
    .map_err(db)?;
    ok(())
}

// ————————————————————— O2O 派送订单后台 —————————————————————

const DELIVERY_JSON: &str = "'deliveryOrderId', delivery_order_id, 'deliveryOrderSn', delivery_order_sn, 'orderId', order_id, 'orderSn', order_sn, 'shopId', shop_id, 'type', type, 'dispatchMode', dispatch_mode, 'status', status, 'staffId', staff_id, 'staffName', staff_name, 'staffPhone', staff_phone, 'consignee', consignee, 'mobile', mobile, 'address', address, 'regionNames', region_names, 'orderAmount', order_amount, 'buyerNote', buyer_note, 'dispatchTime', dispatch_time, 'grabTime', grab_time, 'pickupTime', pickup_time, 'completeTime', complete_time, 'cancelTime', cancel_time, 'cancelReason', cancel_reason, 'cancelBy', cancel_by, 'createTime', create_time";

// get /o2o/deliveryOrder/list
// 骑手 MVP 作用域对齐（B+A+D 口径）：店铺账号强制本店（忽略请求 shopId）；
// 缺失作用域哨兵/供应商 → 恒空（fail-closed，不退化为全量）。
async fn h_delivery_list(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let shop_id = match tenant.scoped_shop_id() {
        Some(scope) if scope > 0 => i64::from(scope),
        Some(_) => -1,
        None => q.shop_id.unwrap_or(0),
    };
    let dtype = q.r#type.unwrap_or(0);
    let status = q.status.unwrap_or(-1);
    let staff_id = q.staff_id.unwrap_or(0);
    // 与人员端 grab_list 使用相同的候选条件，计数和分页共用筛选。
    let filter = "is_delete = 0 AND ($1 = 0 OR shop_id = $1) AND ($2 = 0 OR type = $2)
        AND ($3 = -1 OR status = $3) AND ($4 = 0 OR staff_id = $4)
        AND (delivery_order_sn ILIKE $5 OR order_sn ILIKE $5 OR consignee ILIKE $5)
        AND (NOT $6 OR (status = 10 AND dispatch_mode = 1 AND staff_id IS NULL))";
    let grab_only = q.grab_only.unwrap_or(false);
    let (total,): (i64,) = sqlx::query_as(&format!("SELECT COUNT(*) FROM delivery_order WHERE {filter}"))
        .bind(shop_id).bind(dtype).bind(status).bind(staff_id).bind(&kw).bind(grab_only)
        .fetch_one(&pool(&state)).await.map_err(db)?;
    let fields = if grab_only {
        ", 'pickupAddress', pickup_address, 'pickupRegionNames', pickup_region_names,
           'serviceTime', service_time, 'shopTitle', (SELECT shop_title FROM shop WHERE shop_id = delivery_order.shop_id),
           'items', (SELECT json_agg(json_build_object('name', product_name, 'quantity', quantity) ORDER BY item_id)
                     FROM order_item WHERE order_id = delivery_order.order_id)"
    } else {
        ""
    };
    let rows: Vec<(Value,)> = sqlx::query_as(&format!(
        "SELECT json_build_object({DELIVERY_JSON}{fields}) FROM delivery_order WHERE {filter}
         ORDER BY delivery_order_id DESC LIMIT $7 OFFSET $8"
    ))
    .bind(shop_id).bind(dtype).bind(status).bind(staff_id).bind(&kw).bind(grab_only)
    .bind(s).bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

// get /o2o/deliveryOrder/detail（店铺账号查他店单 → 返回空，不泄露存在性）
async fn h_delivery_detail(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let row: Option<(i32, Value)> = sqlx::query_as(&format!(
        "SELECT shop_id, json_build_object({DELIVERY_JSON}) FROM delivery_order WHERE delivery_order_id = $1 AND is_delete = 0"
    ))
    .bind(q.id.or(q.delivery_order_id).unwrap_or(0))
    .fetch_optional(&pool(&state))
    .await
    .map_err(db)?;
    let out = match (row, tenant.scoped_shop_id()) {
        (Some((shop, v)), Some(scope)) if scope != shop => Value::Null,
        (Some((_, v)), _) => v,
        _ => Value::Null,
    };
    ok(out)
}

// post /o2o/deliveryOrder/dispatch —— 指派/改派（骑手 MVP 加固后与
// /o2o/dispatch/assign 共用 do_dispatch 校验链；原实现无状态校验、无人员
// 校验、人员不存在也写空快照）。入参 orderId 实为 delivery_order_id（历史
// 前端口径），兼容 deliveryOrderId。
async fn h_delivery_dispatch(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let doid = body
        .get("deliveryOrderId")
        .or_else(|| body.get("orderId"))
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let staff_id = body.get("staffId").and_then(Value::as_i64).unwrap_or(0);
    let grab_only = body.get("grabOnly").and_then(Value::as_bool).unwrap_or(false);
    do_dispatch(&state, &tenant, doid, staff_id, grab_only).await?;
    ok(())
}

// post /o2o/deliveryOrder/cancel
async fn h_delivery_cancel(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body
        .get("deliveryOrderId")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let reason = body
        .get("cancelReason")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    // 骑手 MVP 加固：补 cancel_by=2（管理员）口径 + 状态守卫（已完成/已取消不可再取消）。
    let affected = sqlx::query("UPDATE delivery_order SET status = 50, cancel_reason = $1, cancel_time = $2, cancel_by = 2 WHERE delivery_order_id = $3 AND status IN (10,20,30) AND is_delete = 0")
        .bind(reason)
        .bind(now)
        .bind(id)
        .execute(&pool(&state))
        .await
        .map_err(db)?
        .rows_affected();
    if affected == 0 {
        return Err(nextrade_security::web::AppError(Error::Validation(
            "当前状态不可取消".into(),
        )));
    }
    ok(())
}

// ————————————————————— O2O 商品组织分配 —————————————————————

async fn insert_product_org(
    state: &AdminState,
    product_id: i64,
    org_type: i64,
    org_id: i64,
    now: i64,
) -> Result<(), Error> {
    sqlx::query(
        "INSERT INTO product_org (product_id, org_type, org_id, add_time) VALUES ($1, $2, $3, $4)",
    )
    .bind(product_id)
    .bind(org_type)
    .bind(org_id)
    .bind(now)
    .execute(&pool(state))
    .await
    .map_err(db)?;
    Ok(())
}

// get /o2o/productOrg/info/{productId}
async fn h_product_org_info(
    State(state): State<AdminState>,
    Path(product_id): Path<i64>,
) -> ApiResult<Value> {
    let rows: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT org_type, org_id FROM product_org WHERE product_id = $1 ORDER BY product_org_id",
    )
    .bind(product_id)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    let mut groups: std::collections::BTreeMap<i64, Vec<i64>> = std::collections::BTreeMap::new();
    for (org_type, org_id) in rows {
        groups.entry(org_type).or_default().push(org_id);
    }
    let org_items: Vec<Value> = groups
        .into_iter()
        .map(|(org_type, ids)| serde_json::json!({"orgType": org_type, "isAll": 0, "orgIds": ids}))
        .collect();
    ok(serde_json::json!({"productId": product_id, "orgItems": org_items}))
}

// post /o2o/productOrg/distribution
async fn h_product_org_distribution(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let product_id = body.get("productId").and_then(Value::as_i64).unwrap_or(0);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    sqlx::query("DELETE FROM product_org WHERE product_id = $1")
        .bind(product_id)
        .execute(&pool(&state))
        .await
        .map_err(db)?;
    let mut pending: Vec<(i64, i64)> = Vec::new();
    if let Some(items) = body.get("orgItems").and_then(Value::as_array) {
        for item in items {
            let org_type = item.get("orgType").and_then(Value::as_i64).unwrap_or(1);
            for org_id in item
                .get("orgIds")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                if let Some(org_id) = org_id.as_i64() {
                    pending.push((org_type, org_id));
                }
            }
        }
    }
    for (key, org_type) in [("regionOrgIds", 2i64), ("shopOrgIds", 1i64)] {
        for org_id in body
            .get(key)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let Some(org_id) = org_id.as_i64() {
                pending.push((org_type, org_id));
            }
        }
    }
    for (org_type, org_id) in pending {
        insert_product_org(&state, product_id, org_type, org_id, now).await?;
    }
    ok(())
}

// ————————————————————— O2O 配送员钱包后台 —————————————————————

// get /o2o/serviceStaffWallet/detail
async fn h_staff_wallet_detail(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let staff_id = q.staff_id.unwrap_or(0);
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('walletId', wallet_id, 'staffId', staff_id, 'balance', balance, 'frozenBalance', frozen_balance, 'totalIncome', total_income, 'createTime', create_time, 'updateTime', update_time) FROM service_staff_wallet WHERE staff_id = $1",
    )
    .bind(staff_id)
    .fetch_optional(&pool(&state))
    .await
    .map_err(db)?;
    let (mut obj,) = row.unwrap_or((serde_json::json!({"walletId": 0, "staffId": staff_id, "balance": 0, "frozenBalance": 0, "totalIncome": 0, "createTime": 0, "updateTime": 0}),));
    let (withdrawn,): (Value,) = sqlx::query_as(
        // SUM(...) 在 PG 返回 NUMERIC，直接按 (Value,) 解码会报 `Value (JSONB) is not compatible with NUMERIC`；用 to_jsonb 包一层即可。
        "SELECT to_jsonb(COALESCE(ABS(SUM(amount)), 0)) FROM service_staff_wallet_log WHERE staff_id = $1 AND type = 2",
    )
    .bind(staff_id)
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    obj["totalWithdrawn"] = withdrawn;
    ok(obj)
}

// get /o2o/serviceStaffWallet/logList
async fn h_staff_wallet_log_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let staff_id = q.staff_id.unwrap_or(0);
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM service_staff_wallet_log WHERE ($1 = 0 OR staff_id = $2)",
    )
    .bind(staff_id)
    .bind(staff_id)
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('logId', log_id, 'staffId', staff_id, 'orderId', order_id, 'withdrawId', withdraw_id, 'transactionSn', transaction_sn, 'amount', amount, 'balanceAfter', balance_after, 'frozenAfter', frozen_after, 'businessType', business_type, 'type', type, 'remark', remark, 'createTime', create_time) FROM service_staff_wallet_log WHERE ($1 = 0 OR staff_id = $2) ORDER BY log_id DESC LIMIT $3 OFFSET $4",
    )
    .bind(staff_id).bind(staff_id).bind(s).bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "size": s, "current": p, "pages": (total + s - 1) / s}),
    )
}

// ————————————————————— 财务：员工提现/钱包 —————————————————————

async fn finance_withdraw_list(
    state: &AdminState,
    business_type: Option<i64>,
    q: &Pg,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let btype = business_type.or(q.business_type).unwrap_or(0);
    let status = q.status.unwrap_or(-1);
    let staff_id = q.staff_id.unwrap_or(0);
    let count_sql = "SELECT COUNT(*) FROM service_staff_withdraw w LEFT JOIN service_staff s ON s.id = w.staff_id WHERE w.is_delete = 0 AND ($1 = 0 OR w.business_type = $2) AND ($3 = -1 OR w.status = $4) AND ($5 = 0 OR w.staff_id = $6) AND (w.withdraw_sn ILIKE $7 OR s.name ILIKE $8)".to_string();
    let (total,): (i64,) = sqlx::query_as(&count_sql)
        .bind(btype)
        .bind(btype)
        .bind(status)
        .bind(status)
        .bind(staff_id)
        .bind(staff_id)
        .bind(&kw)
        .bind(&kw)
        .fetch_one(&pool(state))
        .await
        .map_err(db)?;
    let list_sql = "SELECT json_build_object('withdrawId', w.withdraw_id, 'withdrawSn', w.withdraw_sn, 'staffId', w.staff_id, 'staffName', s.name, 'staffPhone', s.phone, 'businessType', w.business_type, 'amount', w.amount, 'status', w.status, 'accountId', w.account_id, 'accountType', w.account_type, 'accountName', w.account_name, 'accountNo', w.account_no, 'bankName', w.bank_name, 'adminRemark', w.admin_remark, 'paymentVoucher', w.payment_voucher, 'rejectReason', w.reject_reason, 'applyTime', w.apply_time, 'auditTime', w.audit_time) FROM service_staff_withdraw w LEFT JOIN service_staff s ON s.id = w.staff_id WHERE w.is_delete = 0 AND ($1 = 0 OR w.business_type = $2) AND ($3 = -1 OR w.status = $4) AND ($5 = 0 OR w.staff_id = $6) AND (w.withdraw_sn ILIKE $7 OR s.name ILIKE $8) ORDER BY w.withdraw_id DESC LIMIT $9 OFFSET $10".to_string();
    let rows: Vec<(Value,)> = sqlx::query_as(&list_sql)
        .bind(btype)
        .bind(btype)
        .bind(status)
        .bind(status)
        .bind(staff_id)
        .bind(staff_id)
        .bind(&kw)
        .bind(&kw)
        .bind(s)
        .bind(off)
        .fetch_all(&pool(state))
        .await
        .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

async fn finance_withdraw_detail(state: &AdminState, q: &Pg) -> ApiResult<Value> {
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('withdrawId', w.withdraw_id, 'withdrawSn', w.withdraw_sn, 'staffId', w.staff_id, 'staffName', s.name, 'staffPhone', s.phone, 'businessType', w.business_type, 'amount', w.amount, 'status', w.status, 'accountId', w.account_id, 'accountType', w.account_type, 'accountName', w.account_name, 'accountNo', w.account_no, 'bankName', w.bank_name, 'adminRemark', w.admin_remark, 'paymentVoucher', w.payment_voucher, 'rejectReason', w.reject_reason, 'applyTime', w.apply_time, 'auditTime', w.audit_time) FROM service_staff_withdraw w LEFT JOIN service_staff s ON s.id = w.staff_id WHERE w.withdraw_id = $1 AND w.is_delete = 0",
    )
    .bind(q.withdraw_id.or(q.id).unwrap_or(0))
    .fetch_optional(&pool(state)).await.map_err(db)?;
    ok(row.map(|(v,)| v).unwrap_or(Value::Null))
}

async fn finance_withdraw_audit(state: &AdminState, body: &Value) -> ApiResult<()> {
    let withdraw_id = body
        .get("withdrawId")
        .or_else(|| body.get("id"))
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let status = body.get("status").and_then(Value::as_i64).unwrap_or(0);
    let remark = body
        .get("adminRemark")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let voucher = body
        .get("paymentVoucher")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let reject = body
        .get("rejectReason")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let row: Option<(i64, rust_decimal::Decimal, i64, i64)> = sqlx::query_as(
        "SELECT staff_id, amount, business_type, status FROM service_staff_withdraw WHERE withdraw_id = $1 AND is_delete = 0",
    ).bind(withdraw_id).fetch_optional(&pool(state)).await.map_err(db)?;
    let Some((staff_id, amount, business_type, old_status)) = row else {
        return Err(nextrade_security::web::AppError(Error::Validation(
            "提现单不存在".into(),
        )));
    };
    if old_status != 0 {
        return Err(nextrade_security::web::AppError(Error::Validation(
            "该提现单已审核".into(),
        )));
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    sqlx::query("UPDATE service_staff_withdraw SET status = $1, admin_remark = $2, payment_voucher = $3, reject_reason = $4, audit_time = $5, update_time = $6 WHERE withdraw_id = $7")
        .bind(status).bind(remark).bind(voucher).bind(reject).bind(now).bind(now).bind(withdraw_id)
        .execute(&pool(state)).await.map_err(db)?;
    if status == 1 {
        sqlx::query("UPDATE service_staff_wallet SET frozen_balance = frozen_balance - $1, update_time = $2 WHERE staff_id = $3")
            .bind(amount).bind(now).bind(staff_id).execute(&pool(state)).await.map_err(db)?;
        sqlx::query("INSERT INTO service_staff_wallet_log (staff_id, withdraw_id, amount, balance_after, frozen_after, business_type, type, remark, create_time) SELECT staff_id, $1, $2, balance, frozen_balance, $3, 2, '提现打款', $4 FROM service_staff_wallet WHERE staff_id = $5")
            .bind(withdraw_id).bind(-amount).bind(business_type).bind(now).bind(staff_id)
            .execute(&pool(state)).await.map_err(db)?;
    } else if status == 2 {
        sqlx::query("UPDATE service_staff_wallet SET frozen_balance = frozen_balance - $1, balance = balance + $2, update_time = $3 WHERE staff_id = $4")
            .bind(amount).bind(amount).bind(now).bind(staff_id).execute(&pool(state)).await.map_err(db)?;
        sqlx::query("INSERT INTO service_staff_wallet_log (staff_id, withdraw_id, amount, balance_after, frozen_after, business_type, type, remark, create_time) SELECT staff_id, $1, $2, balance, frozen_balance, $3, 5, '提现驳回退回', $4 FROM service_staff_wallet WHERE staff_id = $5")
            .bind(withdraw_id).bind(amount).bind(business_type).bind(now).bind(staff_id)
            .execute(&pool(state)).await.map_err(db)?;
    }
    ok(())
}

// GET /finance/staffFundWithdraw/list | /deliveryStaffWithdraw/list | /serverStaffWithdraw/list
async fn h_fin_staff_withdraw_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    finance_withdraw_list(&state, None, &q).await
}
async fn h_fin_delivery_withdraw_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    finance_withdraw_list(&state, Some(1), &q).await
}
async fn h_fin_server_withdraw_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    finance_withdraw_list(&state, Some(2), &q).await
}
async fn h_fin_staff_withdraw_detail(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    finance_withdraw_detail(&state, &q).await
}
async fn h_fin_staff_withdraw_audit(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    finance_withdraw_audit(&state, &body).await
}

// GET /finance/staffFundWallet/overview|ranking|staffList|incomeTrend
async fn h_fin_wallet_overview(State(state): State<AdminState>) -> ApiResult<Value> {
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('totalIncome', COALESCE(SUM(total_income),0), 'availableBalance', COALESCE(SUM(balance),0), 'frozenBalance', COALESCE(SUM(frozen_balance),0)) FROM service_staff_wallet",
    ).fetch_optional(&pool(&state)).await.map_err(db)?;
    let (withdrawn,): (Value,) = sqlx::query_as(
        "SELECT to_jsonb(COALESCE(SUM(ABS(amount)),0)) FROM service_staff_wallet_log WHERE type = 2",
    )
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    let mut obj = row.map(|(v,)| v).unwrap_or_else(|| serde_json::json!({}));
    obj["totalWithdrawn"] = withdrawn;
    ok(obj)
}

async fn h_fin_wallet_staff_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let btype = q.business_type.unwrap_or(0);
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM service_staff s LEFT JOIN service_staff_wallet w ON w.staff_id = s.id WHERE s.is_delete = 0 AND ($1 = 0 OR s.type = $2) AND s.name ILIKE $3",
    ).bind(btype).bind(btype).bind(&kw).fetch_one(&pool(&state)).await.map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('staffId', s.id, 'staffName', s.name, 'staffPhone', s.phone, 'type', s.type, 'status', s.status, 'workStatus', s.work_status, 'balance', COALESCE(w.balance,0), 'frozenBalance', COALESCE(w.frozen_balance,0), 'totalIncome', COALESCE(w.total_income,0)) FROM service_staff s LEFT JOIN service_staff_wallet w ON w.staff_id = s.id WHERE s.is_delete = 0 AND ($1 = 0 OR s.type = $2) AND s.name ILIKE $3 ORDER BY s.id DESC LIMIT $4 OFFSET $5",
    ).bind(btype).bind(btype).bind(&kw).bind(s).bind(off).fetch_all(&pool(&state)).await.map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

async fn h_fin_wallet_ranking(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    h_fin_wallet_staff_list(State(state), Query(q)).await
}

async fn h_fin_wallet_log_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let btype = q.business_type.unwrap_or(0);
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM service_staff_wallet_log l LEFT JOIN service_staff s ON s.id = l.staff_id WHERE ($1 = 0 OR l.business_type = $2)",
    ).bind(btype).bind(btype).fetch_one(&pool(&state)).await.map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('logId', l.log_id, 'staffId', l.staff_id, 'staffName', s.name, 'orderId', l.order_id, 'withdrawId', l.withdraw_id, 'transactionSn', l.transaction_sn, 'amount', l.amount, 'balanceAfter', l.balance_after, 'frozenAfter', l.frozen_after, 'businessType', l.business_type, 'type', l.type, 'remark', l.remark, 'createTime', l.create_time) FROM service_staff_wallet_log l LEFT JOIN service_staff s ON s.id = l.staff_id WHERE ($1 = 0 OR l.business_type = $2) ORDER BY l.log_id DESC LIMIT $3 OFFSET $4",
    ).bind(btype).bind(btype).bind(s).bind(off).fetch_all(&pool(&state)).await.map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

async fn h_fin_wallet_log_detail(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('staffId', id, 'walletId', w.wallet_id, 'balance', w.balance, 'frozenBalance', w.frozen_balance, 'totalIncome', w.total_income, 'staffName', name, 'staffPhone', phone) FROM service_staff s LEFT JOIN service_staff_wallet w ON w.staff_id = s.id WHERE s.id = $1",
    ).bind(q.staff_id.unwrap_or(0)).fetch_optional(&pool(&state)).await.map_err(db)?;
    ok(row.map(|(v,)| v).unwrap_or(Value::Null))
}

async fn h_fin_wallet_income_trend(State(state): State<AdminState>) -> ApiResult<Value> {
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('day', TO_CHAR(TO_TIMESTAMP(create_time), 'YYYY-MM-DD'), 'income', COALESCE(SUM(amount),0)) FROM service_staff_wallet_log WHERE create_time >= CAST(EXTRACT(EPOCH FROM (CURRENT_DATE - INTERVAL '30 day')) AS BIGINT) GROUP BY TO_CHAR(TO_TIMESTAMP(create_time), 'YYYY-MM-DD') ORDER BY TO_CHAR(TO_TIMESTAMP(create_time), 'YYYY-MM-DD')",
    ).fetch_all(&pool(&state)).await.map_err(db)?;
    ok(Value::Array(rows.into_iter().map(|(v,)| v).collect()))
}

// GET /finance/statement/getStatementDownloadList
async fn h_statement_download_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let (total,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM statement_download WHERE ($1 = '%%' OR remark ILIKE $2)")
            .bind(&kw)
            .bind(&kw)
            .fetch_one(&pool(&state))
            .await
            .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('statementDownloadId', statement_download_id, 'vendorId', vendor_id, 'shopId', shop_id, 'gmtCreate', gmt_create, 'startTime', start_time, 'endTime', end_time, 'remark', remark) FROM statement_download WHERE ($1 = '%%' OR remark ILIKE $2) ORDER BY statement_download_id DESC LIMIT $3 OFFSET $4",
    )
    .bind(&kw)
    .bind(&kw)
    .bind(s)
    .bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

// GET /pos/order/OrderReservation/list
async fn h_order_reservation_list(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let order_id = q.order_id.unwrap_or(0);
    let (total,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM order_reservations WHERE ($1 = 0 OR order_id = $2)")
            .bind(order_id)
            .bind(order_id)
            .fetch_one(&pool(&state))
            .await
            .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('orderReservationsId', order_reservations_id, 'orderId', order_id, 'productReservationTimeId', product_reservation_time_id, 'skuId', sku_id, 'reservationDate', reservation_date, 'startTime', start_time, 'endTime', end_time, 'timeSlotDescription', time_slot_description, 'addTime', add_time) FROM order_reservations WHERE ($1 = 0 OR order_id = $2) ORDER BY order_reservations_id DESC LIMIT $3 OFFSET $4",
    )
    .bind(order_id)
    .bind(order_id)
    .bind(s)
    .bind(off)
    .fetch_all(&pool(&state))
    .await
    .map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

// 财务提现设置（JSON 配置表）
cfg_get!(h_fin_delivery_cfg, "o2oDeliveryFundConfig");
cfg_set!(h_fin_delivery_cfg_save, "o2oDeliveryFundConfig");
cfg_get!(h_fin_server_cfg, "o2oServerFundConfig");
cfg_set!(h_fin_server_cfg_save, "o2oServerFundConfig");

// ————————————————————— 权限组：供应商 —————————————————————

async fn h_supplier_list(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let (total,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM suppliers WHERE suppliers_name ILIKE $1 OR contact_name ILIKE $2",
    )
    .bind(&kw)
    .bind(&kw)
    .fetch_one(&pool(&state))
    .await
    .map_err(db)?;
    let rows: Vec<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('suppliersId', suppliers_id, 'suppliersName', suppliers_name, 'suppliersDesc', suppliers_desc, 'isCheck', is_check, 'country', country, 'province', province, 'city', city, 'district', district, 'contactName', contact_name, 'contactPhone', contact_phone, 'contactAddress', contact_address, 'isShow', is_show, 'shopId', shop_id) FROM suppliers WHERE suppliers_name ILIKE $1 OR contact_name ILIKE $2 ORDER BY suppliers_id DESC LIMIT $3 OFFSET $4",
    ).bind(&kw).bind(&kw).bind(s).bind(off).fetch_all(&pool(&state)).await.map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "total": total, "page": p, "size": s}),
    )
}

async fn h_supplier_detail(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    let row: Option<(Value,)> = sqlx::query_as(
        "SELECT json_build_object('suppliersId', suppliers_id, 'suppliersName', suppliers_name, 'suppliersDesc', suppliers_desc, 'isCheck', is_check, 'country', country, 'province', province, 'city', city, 'district', district, 'contactName', contact_name, 'contactPhone', contact_phone, 'contactAddress', contact_address, 'isShow', is_show, 'shopId', shop_id) FROM suppliers WHERE suppliers_id = $1",
    ).bind(q.id.unwrap_or(0)).fetch_optional(&pool(&state)).await.map_err(db)?;
    ok(row.map(|(v,)| v).unwrap_or(Value::Null))
}

async fn h_supplier_save(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<i64> {
    let gs = |k: &str| {
        body.get(k)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    let gi = |k: &str| body.get(k).and_then(Value::as_i64).unwrap_or(0);
    let id = gi("suppliersId");
    if id > 0 {
        sqlx::query("UPDATE suppliers SET suppliers_name = $1, suppliers_desc = $2, is_check = $3, country = $4, province = $5, city = $6, district = $7, contact_name = $8, contact_phone = $9, contact_address = $10, is_show = $11, shop_id = $12 WHERE suppliers_id = $13")
            .bind(gs("suppliersName")).bind(gs("suppliersDesc")).bind(gi("isCheck"))
            .bind(gi("country")).bind(gi("province")).bind(gi("city")).bind(gi("district"))
            .bind(gs("contactName")).bind(gs("contactPhone")).bind(gs("contactAddress"))
            .bind(gi("isShow")).bind(gi("shopId")).bind(id)
            .execute(&pool(&state)).await.map_err(db)?;
        return ok(id);
    }
    let r: i32 = sqlx::query_scalar("INSERT INTO suppliers (suppliers_name, suppliers_desc, is_check, country, province, city, district, contact_name, contact_phone, contact_address, is_show, shop_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING suppliers_id")
        .bind(gs("suppliersName")).bind(gs("suppliersDesc")).bind(gi("isCheck"))
        .bind(gi("country")).bind(gi("province")).bind(gi("city")).bind(gi("district"))
        .bind(gs("contactName")).bind(gs("contactPhone")).bind(gs("contactAddress"))
        .bind(gi("isShow")).bind(gi("shopId"))
        .fetch_one(&pool(&state)).await.map_err(db)?;
    ok(i64::from(r))
}

async fn h_supplier_update_field(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body.get("id").and_then(Value::as_i64).unwrap_or(0);
    let field = body
        .get("field")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let column = match field {
        "isCheck" | "is_check" => "is_check",
        "isShow" | "is_show" => "is_show",
        "suppliersName" | "suppliers_name" => "suppliers_name",
        other => {
            return Err(nextrade_security::web::AppError(Error::Validation(format!(
                "不支持字段 {other}"
            ))))
        }
    };
    let val = body
        .get("val")
        .cloned()
        .or_else(|| body.get("value").cloned())
        .unwrap_or(Value::Null);
    let sql = format!("UPDATE suppliers SET {column} = $1 WHERE suppliers_id = $2");
    if matches!(column, "is_check" | "is_show") {
        sqlx::query(&sql)
            .bind(val.as_i64().unwrap_or(0))
            .bind(id)
            .execute(&pool(&state))
            .await
            .map_err(db)?;
    } else {
        sqlx::query(&sql)
            .bind(val.as_str().unwrap_or_default())
            .bind(id)
            .execute(&pool(&state))
            .await
            .map_err(db)?;
    }
    ok(())
}

async fn h_supplier_del(State(state): State<AdminState>, Json(body): Json<Value>) -> ApiResult<()> {
    let ids = json_ids(&body);
    if ids.is_empty() {
        return Err(nextrade_security::web::AppError(Error::Validation(
            "缺少 id".into(),
        )));
    }
    let list = ids
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(",");
    sqlx::query(&format!(
        "DELETE FROM suppliers WHERE suppliers_id IN ({list})"
    ))
    .execute(&pool(&state))
    .await
    .map_err(db)?;
    ok(())
}

async fn h_supplier_batch(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    h_supplier_del(State(state), Json(body)).await
}

// POST /promotion/lotteryActivity/updateStatus
async fn h_lottery_update_status(
    State(state): State<AdminState>,
    Json(body): Json<Value>,
) -> ApiResult<()> {
    let id = body
        .get("activityId")
        .or_else(|| body.get("id"))
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let status = body.get("status").and_then(Value::as_i64).unwrap_or(0);
    sqlx::query("UPDATE lottery_activity SET is_delete = CASE WHEN $1 = 0 THEN 1 ELSE 0 END WHERE activity_id = $2")
        .bind(status)
        .bind(id)
        .execute(&pool(&state))
        .await
        .map_err(db)?;
    ok(())
}

// post /pos/table/cart/list
async fn h_22(
    State(state): State<AdminState>,
    Json(q): Json<Pg>,
) -> ApiResult<nextrade_core::models::pos::cashier::PosCartVO> {
    ok(state
        .pos
        .cashier
        .cart(0, 0, q.id.unwrap_or(0) as i32)
        .await?)
}

// post /pos/table/cart/addToCart
async fn h_23(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<i64> {
    use nextrade_core::models::pos::cashier::PosCartAddDTO;
    ok(state
        .pos
        .cashier
        .add_to_cart(
            0,
            &PosCartAddDTO {
                product_id: q.product_id.unwrap_or(0),
                table_id: q.id.map(|v| v as i32),
                ..Default::default()
            },
        )
        .await?)
}

// post /pos/table/cart/removeItem
async fn h_24(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    use nextrade_core::models::pos::cashier::PosCartRemoveDTO;
    state
        .pos
        .cashier
        .remove_items(
            0,
            &PosCartRemoveDTO {
                item_ids: q.ids.clone(),
                ..Default::default()
            },
        )
        .await?;
    ok(())
}

// post /pos/table/cart/updateItem
async fn h_25(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    use nextrade_core::models::pos::cashier::PosCartUpdateDTO;
    state
        .pos
        .cashier
        .update_item(
            0,
            &PosCartUpdateDTO {
                item_id: q.id,
                quantity: q.status,
                is_checked: None,
                ..Default::default()
            },
        )
        .await?;
    ok(())
}

// get /salesman/category/config
cfg_get!(h_26, "salesmanCategoryConfig");

// get /salesman/group/config
cfg_get!(h_27, "salesmanGroupConfig");

// get /salesman/material/config
cfg_get!(h_28, "salesmanMaterialConfig");

// get /salesman/salesman/config
cfg_get!(h_29, "salesmanConfig");

// post /salesman/group/updateField
upd_field!(h_30, "salesman_group", "group_id", ["groupName", "status"]);

// post /salesman/product/updateField
upd_field!(h_31, "salesman_product", "salesman_product_id", ["status"]);

// post /salesman/salesman/updateField
upd_field!(h_32, "salesman", "salesman_id", ["status", "mobile"]);

// post /salesman/salesman/batch
del_ids!(h_33, "salesman", "salesman_id");

// get /setting/areaCode/config
cfg_get!(h_34, "areaCodeConfig");

// post /setting/areaCode/translation
async fn h_35(_state: State<AdminState>, Json(q): Json<Pg>) -> ApiResult<Value> {
    // 无翻译凭据：原样返回
    let kw = q.keyword.clone().unwrap_or_default();
    ok(serde_json::json!({ "translation": kw }))
}

// get /setting/friendLinks/getAll
async fn h_36(State(state): State<AdminState>) -> ApiResult<Value> {
    let rows: Vec<(Value,)> = sqlx::query_as("SELECT json_build_object('linkId', link_id, 'linkTitle', link_title, 'linkUrl', link_url, 'isShow', true) FROM friend_links").fetch_all(&pool(&state)).await.map_err(db)?;
    ok(serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>()}))
}

// get /setting/shippingTpl/getAll
async fn h_37(State(state): State<AdminState>) -> ApiResult<Value> {
    let rows: Vec<(Value,)> = sqlx::query_as("SELECT json_build_object('shippingTplId', shipping_tpl_id, 'tplName', shipping_tpl_name, 'isDefault', is_default) FROM shipping_tpl").fetch_all(&pool(&state)).await.map_err(db)?;
    ok(serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>()}))
}

// post /setting/gallery/updateField
upd_field!(h_38, "album", "id", ["albumName", "isShow"]);

// get /setting/region/getChildRegion
async fn h_39(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let rows: Vec<(Value,)> = sqlx::query_as("SELECT json_build_object('regionId', region_id, 'regionName', region_name, 'parentId', parent_id, 'level', level) FROM region WHERE parent_id = $1 ORDER BY region_id")
        .bind(q.parent_id.unwrap_or(1)).fetch_all(&pool(&state)).await.map_err(db)?;
    ok(serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>()}))
}

// post /setting/messageType/batch
del_ids!(h_40, "message_type", "message_id");

// post /setting/messageType/miniProgramMessageTemplateSync
async fn h_41(_state: State<AdminState>) -> ApiResult<()> {
    ok(())
}

// post /setting/messageType/wechatMessageTemplateSync
async fn h_42(_state: State<AdminState>) -> ApiResult<()> {
    ok(())
}

// post /content/articleCategory/moveCat
async fn h_43(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    sqlx::query("UPDATE article_category SET parent_id = $1 WHERE article_category_id = $2")
        .bind(q.parent_id.unwrap_or(0))
        .bind(q.id.unwrap_or(0))
        .execute(&pool(&state))
        .await
        .map_err(db)?;
    ok(())
}

// post /merchant/shopProductCategory/moveCat
async fn h_44(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    // shop 商品分类表按 shop_id 区分（表名 shop_product_category，主键 category_id）
    sqlx::query("UPDATE shop_product_category SET parent_id = $1 WHERE category_id = $2")
        .bind(q.parent_id.unwrap_or(0))
        .bind(q.id.unwrap_or(0))
        .execute(&pool(&state))
        .await
        .map_err(db)?;
    ok(())
}

// post /content/wechatLiveProduct/batch
del_ids!(h_45, "wechat_live_goods", "id");

// post /merchant/merchant/search
list_pg!(h_46, "merchant", "merchant_id", "'merchant_id', merchant_id, 'merchant_apply_id', merchant_apply_id, 'user_id', user_id, 'add_time', add_time, 'base_data', base_data, 'shop_data', shop_data, 'merchant_data', merchant_data, 'status', status, 'is_delete', is_delete, 'type', type, 'company_name', company_name, 'corporate_name', corporate_name, 'settlement_cycle', settlement_cycle", "merchant_apply_id");

// get /merchant/merchant/userCount
async fn h_47(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let (c,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM \"user\"")
        .fetch_one(&pool(&state))
        .await
        .map_err(db)?;
    ok(serde_json::json!({ "count": c }))
}

// get /merchant/shop/isPlatformAllocation
cfg_get!(h_48, "platformAllocation");

// post /order/aftersales/batch
async fn h_49(State(state): State<AdminState>, Json(q): Json<Pg>) -> ApiResult<()> {
    set_status(
        &state,
        "aftersales",
        "aftersales_id",
        &q,
        q.status.unwrap_or(0),
    )
    .await?;
    ok(())
}

// post /order/aftersales/rejectReceive —— 见 trade::aftersales（重复，未挂载）
// get /order/aftersales/returnGoodsStatus —— 见 trade::aftersales（重复，未挂载）

// post /order/aftersales/updateField
upd_field!(
    h_52,
    "aftersales",
    "aftersale_id",
    ["status", "adminRemark"]
);

// post /order/order/updateField
upd_field!(h_53, "order", "order_id", ["order_status", "admin_remark"]);

// get /product/eCardGroup/cardList
list_pg!(h_54, "e_card_group", "group_id", "'group_id', group_id, 'group_name', group_name, 'shop_id', shop_id, 'remark', remark, 'is_use', is_use, 'add_time', add_time, 'up_time', up_time", "group_name");

// post /product/productGroup/search
list_pg!(h_55, "product_group", "product_group_id", "'product_group_id', product_group_id, 'product_group_name', product_group_name, 'product_group_sn', product_group_sn, 'product_group_description', product_group_description, 'product_ids', product_ids, 'add_time', add_time, 'shop_id', shop_id", "product_group_name");

// post /promotion/giftCard/batch
del_ids!(h_56, "gift_cards", "gift_cards_id");

// post /promotion/seckill/updateField
upd_field!(h_57, "seckill", "seckill_id", ["status"]);

// post /promotion/timeDiscount/updateField
upd_field!(h_58, "time_discount", "discount_id", ["status"]);

// post /promotion/wechatLive/batch
del_ids!(h_59, "wechat_live", "wechat_live_id");

// post /user/userCompany/updateField
upd_field!(h_60, "user_company", "id", ["status", "audit_remark"]);

// get /user/pushLog/list
list_pg!(h_61, "unipush_log", "unipush_log_id", "'unipush_log_id', unipush_log_id, 'type', type, 'add_time', add_time, 'data', data, 'respond_data', respond_data, 'is_success', is_success, 'user_ids', user_ids, 'message_title', message_title, 'message_content', message_content, 'send_user_type', send_user_type", "type");

// post /user/pushLog/del
del_ids!(h_62, "unipush_log", "unipush_log_id");

// get /user/oauth/render
async fn h_63(_state: State<AdminState>, Query(_q): Query<Pg>) -> ApiResult<()> {
    Err(nextrade_security::web::AppError(Error::Validation(
        "OAuth 未配置".into(),
    )))
}

// get /user/oauth/callback
async fn h_64(_state: State<AdminState>) -> ApiResult<()> {
    Err(nextrade_security::web::AppError(Error::Validation(
        "OAuth 未配置".into(),
    )))
}

// get /finance/serverFundManagement/settings/detail
cfg_get!(h_65, "serverFundManagement");

// get /decorate/themeStyle/list
// get /o2o/meituanDelivery/platformConfig/getConfig
cfg_get!(h_72, "o2oMeituanDeliveryConfig");

// post /o2o/meituanDelivery/platformConfig/saveConfig
cfg_set!(h_73, "o2oMeituanDeliveryConfig");

cfg_get!(h_66, "themeStyle");

// post /decorate/themeStyle/saveThemeStyle
cfg_set!(h_67, "themeStyle");

// post /decorate/mobileDecorate/list
list_pg!(h_68, "decorate", "decorate_id", "'decorate_id', decorate_id, 'decorate_title', decorate_title, 'data', data, 'draft_data', draft_data, 'decorate_type', decorate_type, 'page_type', page_type, 'is_home', is_home, 'shop_id', shop_id, 'status', status, 'update_time', update_time, 'locale_id', locale_id, 'parent_id', parent_id, 'sort_order', sort_order, 'binded_h5_id', binded_h5_id, 'share_info', share_info", "decorate_title");

// post /decorate/mobileDecorate/batch
del_ids!(h_69, "decorate", "decorate_id");

// post /decorate/mobileDecorate/updateField
upd_field!(
    h_70,
    "decorate",
    "decorate_id",
    ["decorate_title", "is_home"]
);

// post /decorate/decorateRequest/productList
async fn h_71(State(state): State<AdminState>, Query(q): Query<Pg>) -> ApiResult<Value> {
    let (p, s, off) = page_of(&q);
    let kw = format!("%{}%", q.keyword.clone().unwrap_or_default().trim());
    let rows: Vec<(Value,)> = sqlx::query_as("SELECT json_build_object('productId', product_id, 'productName', product_name, 'picThumb', pic_thumb, 'productPrice', product_price) FROM product WHERE product_name ILIKE $1 ORDER BY product_id DESC LIMIT $2 OFFSET $3")
        .bind(&kw).bind(s).bind(off).fetch_all(&pool(&state)).await.map_err(db)?;
    ok(
        serde_json::json!({"records": rows.into_iter().map(|(v,)| v).collect::<Vec<_>>(), "page": p, "size": s}),
    )
}

/// 域路由（挂载于 /adminapi 下）。
pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/o2o/areaStoreManager/list", post(h_0))
        .route("/o2o/areaStoreManager/del", post(h_1))
        .route("/o2o/areaStoreManager/removeShop", post(h_2))
        .route("/o2o/areaStoreManager/shopList", post(h_3))
        .route("/o2o/areaStoreManager/detail", get(h_area_detail))
        .route("/o2o/areaStoreManager/create", post(h_area_create))
        .route("/o2o/areaStoreManager/update", post(h_area_update))
        .route("/o2o/areaStoreManager/bindShop", post(h_area_bind_shop))
        .route("/o2o/areaStoreManager/batch", post(h_area_batch))
        .route("/o2o/deliveryOrder/list", get(h_delivery_list))
        .route("/o2o/deliveryOrder/detail", get(h_delivery_detail))
        .route("/o2o/deliveryOrder/dispatch", post(h_delivery_dispatch))
        .route("/o2o/deliveryOrder/cancel", post(h_delivery_cancel))
        .route("/o2o/productOrg/info/{productId}", get(h_product_org_info))
        .route(
            "/o2o/productOrg/distribution",
            post(h_product_org_distribution),
        )
        .route("/o2o/serviceStaffWallet/detail", get(h_staff_wallet_detail))
        .route(
            "/o2o/serviceStaffWallet/logList",
            get(h_staff_wallet_log_list),
        )
        .route(
            "/finance/staffFundWithdraw/list",
            get(h_fin_staff_withdraw_list),
        )
        .route(
            "/finance/staffFundWithdraw/detail",
            get(h_fin_staff_withdraw_detail),
        )
        .route(
            "/finance/staffFundWithdraw/audit",
            post(h_fin_staff_withdraw_audit),
        )
        .route(
            "/finance/deliveryStaffWithdraw/list",
            get(h_fin_delivery_withdraw_list),
        )
        .route(
            "/finance/deliveryStaffWithdraw/detail",
            get(h_fin_staff_withdraw_detail),
        )
        .route(
            "/finance/deliveryStaffWithdraw/audit",
            post(h_fin_staff_withdraw_audit),
        )
        .route(
            "/finance/serverStaffWithdraw/list",
            get(h_fin_server_withdraw_list),
        )
        .route(
            "/finance/serverStaffWithdraw/detail",
            get(h_fin_staff_withdraw_detail),
        )
        .route(
            "/finance/serverStaffWithdraw/audit",
            post(h_fin_staff_withdraw_audit),
        )
        .route(
            "/finance/staffFundWallet/overview",
            get(h_fin_wallet_overview),
        )
        .route(
            "/finance/staffFundWallet/staffList",
            get(h_fin_wallet_staff_list),
        )
        .route(
            "/finance/staffFundWallet/ranking",
            get(h_fin_wallet_ranking),
        )
        .route(
            "/finance/staffFundWallet/incomeTrend",
            get(h_fin_wallet_income_trend),
        )
        .route(
            "/finance/staffFundWalletLog/list",
            get(h_fin_wallet_log_list),
        )
        .route(
            "/finance/staffFundWalletLog/walletDetail",
            get(h_fin_wallet_log_detail),
        )
        .route(
            "/finance/deliveryFundManagement/settings/detail",
            get(h_fin_delivery_cfg),
        )
        .route(
            "/finance/deliveryFundManagement/settings/save",
            post(h_fin_delivery_cfg_save),
        )
        .route(
            "/finance/serverFundManagement/settings/save",
            post(h_fin_server_cfg_save),
        )
        .route(
            "/finance/statement/getStatementDownloadList",
            get(h_statement_download_list),
        )
        .route(
            "/pos/order/OrderReservation/list",
            get(h_order_reservation_list),
        )
        .route("/authority/suppliers/list", get(h_supplier_list))
        .route("/authority/suppliers/detail", get(h_supplier_detail))
        .route("/authority/suppliers/create", post(h_supplier_save))
        .route("/authority/suppliers/update", post(h_supplier_save))
        .route(
            "/authority/suppliers/updateField",
            post(h_supplier_update_field),
        )
        .route("/authority/suppliers/del", post(h_supplier_del))
        .route("/authority/suppliers/batch", post(h_supplier_batch))
        .route(
            "/promotion/lotteryActivity/updateStatus",
            post(h_lottery_update_status),
        )
        .route("/o2o/decorate/decorate/detail", get(h_4))
        .route("/o2o/decorate/decorate/update", post(h_5))
        .route("/o2o/dispatch/assign", post(h_6))
        .route("/o2o/dispatch/availableStaff", get(h_7))
        .route("/order/dispatch/assign", post(h_8))
        .route("/order/dispatch/availableStaff", get(h_9))
        .route("/o2o/intraCityDelivery/platformConfig/getConfig", get(h_12))
        .route(
            "/o2o/intraCityDelivery/platformConfig/saveConfig",
            post(h_13),
        )
        .route("/o2o/reservationTpl/batch", post(h_14))
        .route("/o2o/shopPickupConfig/saveShopPickupTpl", post(h_15))
        .route("/o2o/storeProduct/writeOff", post(h_16))
        .route("/o2o/tip/list", post(h_17))
        .route("/o2o/tip/del", post(h_18))
        .route("/o2o/tip/batch", post(h_19))
        .route("/o2o/tip/selectAllTip", get(h_20))
        .route("/o2o/tip/tipConfig", get(h_21))
        .route("/o2o/tip/detail", get(h_tip_detail))
        .route("/o2o/tip/create", post(h_tip_create))
        .route("/o2o/tip/update", post(h_tip_update))
        .route("/o2o/tip/updateField", post(h_tip_update_field))
        .route("/o2o/serviceStaff/list", get(h_staff_list))
        .route("/o2o/serviceStaff/detail", get(h_staff_detail))
        .route("/o2o/serviceStaff/showMobile", get(h_staff_show_mobile))
        .route("/o2o/serviceStaff/create", post(h_staff_create))
        .route("/o2o/serviceStaff/update", post(h_staff_update))
        .route("/o2o/serviceStaff/updateField", post(h_staff_update_field))
        .route("/o2o/serviceStaff/del", post(h_staff_del))
        .route("/o2o/serviceStaff/batch", post(h_staff_batch))
        .route("/o2o/serviceStaffApply/list", get(h_apply_list))
        .route("/o2o/serviceStaffApply/audit", post(h_apply_audit))
        .route("/o2o/serviceStaff/setWorkStatus", post(h_staff_set_work_status))
        .route("/o2o/serviceStaff/locationList", get(h_staff_location_list))
        .route("/o2o/serviceStaff/trackList", get(h_staff_track_list))
        .route("/pos/table/cart/list", post(h_22))
        .route("/pos/table/cart/addToCart", post(h_23))
        .route("/pos/table/cart/removeItem", post(h_24))
        .route("/pos/table/cart/updateItem", post(h_25))
        .route("/salesman/category/config", get(h_26))
        .route("/salesman/group/config", get(h_27))
        .route("/salesman/material/config", get(h_28))
        .route("/salesman/salesman/config", get(h_29))
        .route("/salesman/group/updateField", post(h_30))
        .route("/salesman/product/updateField", post(h_31))
        .route("/salesman/salesman/updateField", post(h_32))
        .route("/salesman/salesman/batch", post(h_33))
        .route("/setting/areaCode/config", get(h_34))
        .route("/setting/areaCode/translation", post(h_35))
        .route("/setting/friendLinks/getAll", get(h_36))
        .route("/setting/shippingTpl/getAll", get(h_37))
        .route("/setting/gallery/updateField", post(h_38))
        .route("/setting/region/getChildRegion", get(h_39))
        .route("/setting/messageType/batch", post(h_40))
        .route(
            "/setting/messageType/miniProgramMessageTemplateSync",
            post(h_41),
        )
        .route("/setting/messageType/wechatMessageTemplateSync", post(h_42))
        .route("/content/articleCategory/moveCat", post(h_43))
        .route("/merchant/shopProductCategory/moveCat", post(h_44))
        .route("/content/wechatLiveProduct/batch", post(h_45))
        .route("/merchant/merchant/search", post(h_46))
        .route("/merchant/merchant/userCount", get(h_47))
        .route("/merchant/shop/isPlatformAllocation", get(h_48))
        .route("/order/aftersales/batch", post(h_49))
        // rejectReceive / returnGoodsStatus 已由 trade::aftersales 完整实现
        // （Java 对照版），此处不再重复注册（同方法同路径 = 启动 panic）
        .route("/order/aftersales/updateField", post(h_52))
        .route("/order/order/updateField", post(h_53))
        .route("/product/eCardGroup/cardList", get(h_54))
        .route("/product/productGroup/search", post(h_55))
        .route("/promotion/giftCard/batch", post(h_56))
        .route("/promotion/seckill/updateField", post(h_57))
        .route("/promotion/timeDiscount/updateField", post(h_58))
        .route("/promotion/wechatLive/batch", post(h_59))
        .route("/user/userCompany/updateField", post(h_60))
        .route("/user/pushLog/list", get(h_61))
        .route("/user/pushLog/del", post(h_62))
        .route("/user/oauth/render", get(h_63))
        .route("/user/oauth/callback", get(h_64))
        .route("/finance/serverFundManagement/settings/detail", get(h_65))
        .route(
            "/o2o/meituanDelivery/platformConfig/getConfig",
            get(h_72),
        )
        .route(
            "/o2o/meituanDelivery/platformConfig/saveConfig",
            post(h_73),
        )
        .route("/decorate/themeStyle/list", get(h_66))
        .route("/decorate/themeStyle/saveThemeStyle", post(h_67))
        .route("/decorate/mobileDecorate/list", post(h_68))
        .route("/decorate/mobileDecorate/batch", post(h_69))
        .route("/decorate/mobileDecorate/updateField", post(h_70))
        .route("/decorate/decorateRequest/productList", post(h_71))
}

#[cfg(test)]
mod rider_admin_tests {
    use super::admin_work_status_decision;

    #[test]
    fn work_status_decision_rejects_derived_or_invalid_target() {
        // 2（忙碌）是系统派生状态，后台不可直写；越界值同样拒绝。
        assert!(admin_work_status_decision(0, 2).is_err());
        assert!(admin_work_status_decision(0, -1).is_err());
        assert!(admin_work_status_decision(0, 9).is_err());
    }

    #[test]
    fn work_status_decision_blocks_when_in_transit() {
        assert!(admin_work_status_decision(1, 0).is_err());
        assert!(admin_work_status_decision(3, 1).is_err());
    }

    #[test]
    fn work_status_decision_allows_idle_staff() {
        assert_eq!(admin_work_status_decision(0, 0).unwrap(), 0);
        assert_eq!(admin_work_status_decision(0, 1).unwrap(), 1);
    }
}
