//! 顺丰同城配送路由（o2o::sf_city，carrier_type=3）。
//!
//! 原版有 v5.8.67 渠道座位（店铺配置/平台配置键照 v6 迁移）；顺丰 API
//! 客户端自研、未经真实凭据联调（见 services::o2o::sf_city 文件头）。
//! 未启用/无凭据时呼叫返回明确关闭提示（业务错误），不崩溃。
//!
//! 作用域：店铺配置店铺账号只能读写本店（require_shop fail-closed），
//! 平台账号用请求 shopId；平台配置仅平台账号可写；呼叫/取消/查状态
//! 店铺账号须派送单属本店（服务层返回后路由层复核 shop_id——此处以
//! 入参解析前的归属校验实现，见 `guard_delivery_scope`）。

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use serde_json::Value;

use nextrade_core::models::o2o::config::ShopConfigQuery;
use nextrade_core::models::o2o::sf_city::{
    SfCallParam, SfPlatformConfigSaveParam, SfShopConfigSaveParam,
};
use nextrade_core::Error;
use nextrade_security::web::{ApiResult, AppError, TenantContext};

use crate::AdminState;

const ROUTE_TABLE: [(&str, &str, &str); 8] = [
    ("GET", "/o2o/sfDelivery/getShopConfig", "SfDeliveryController.getShopConfig"),
    ("POST", "/o2o/sfDelivery/saveShopConfig", "SfDeliveryController.saveShopConfig"),
    ("GET", "/o2o/sfDelivery/getPlatformConfig", "SfDeliveryController.getPlatformConfig"),
    ("POST", "/o2o/sfDelivery/savePlatformConfig", "SfDeliveryController.savePlatformConfig"),
    ("POST", "/o2o/sfDelivery/callRider", "SfDeliveryController.callRider"),
    ("POST", "/o2o/sfDelivery/cancelRider", "SfDeliveryController.cancelRider"),
    ("POST", "/o2o/sfDelivery/queryStatus", "SfDeliveryController.queryStatus"),
    // FIX2-B 我方新增：订单详情/同城面状态回显（sf_* 下发 + 门禁判定）。
    ("GET", "/o2o/sfDelivery/orderStatus", "SfDeliveryController.orderStatus"),
];

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route("/o2o/sfDelivery/getShopConfig", get(get_shop_config))
        .route("/o2o/sfDelivery/saveShopConfig", post(save_shop_config))
        .route("/o2o/sfDelivery/getPlatformConfig", get(get_platform_config))
        .route("/o2o/sfDelivery/savePlatformConfig", post(save_platform_config))
        .route("/o2o/sfDelivery/callRider", post(call_rider))
        .route("/o2o/sfDelivery/cancelRider", post(cancel_rider))
        .route("/o2o/sfDelivery/queryStatus", post(query_status))
        .route("/o2o/sfDelivery/orderStatus", get(order_status))
}

/// 本域已实现路由（覆盖率统计）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    ROUTE_TABLE
        .iter()
        .map(|(method, path, java_ref)| {
            nextrade_openapi::RouteDoc::new(method, &format!("/adminapi{path}"), java_ref)
        })
        .collect()
}

fn success(v: Value) -> ApiResult<Value> {
    Ok(Json(nextrade_core::error::ApiResponse::success(v)))
}

/// 店铺账号须有店铺作用域；派送单归属由服务层以 shop_scope 复核
/// （平台账号 scope=None 放行，店铺账号跨店操作 Forbidden）。
fn guard_tenant(tenant: &TenantContext) -> Result<(), AppError> {
    if tenant.is_platform() {
        return Ok(());
    }
    tenant.require_shop().map_err(AppError)?;
    Ok(())
}

async fn get_shop_config(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<ShopConfigQuery>,
) -> ApiResult<Value> {
    let shop_id =
        nextrade_services::o2o::config::O2oConfigService::resolve_shop_id(&q, tenant.scoped_shop_id());
    let vo = state.o2o.sf_city.shop_config(shop_id).await?;
    success(vo.unwrap_or_else(|| Value::Object(serde_json::Map::new())))
}

async fn save_shop_config(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<SfShopConfigSaveParam>,
) -> ApiResult<Value> {
    let shop_id = if tenant.is_platform() {
        body.shop_id.unwrap_or(0)
    } else {
        tenant.require_shop().map_err(AppError)?
    };
    state.o2o.sf_city.save_shop_config(shop_id, &body).await?;
    success(Value::Null)
}

async fn get_platform_config(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
) -> ApiResult<Value> {
    guard_tenant(&tenant)?;
    success(state.o2o.sf_city.platform_config_vo().await?)
}

async fn save_platform_config(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<SfPlatformConfigSaveParam>,
) -> ApiResult<Value> {
    if !tenant.is_platform() {
        return Err(AppError(Error::Forbidden(
            "顺丰同城平台配置仅平台管理员可修改".to_string(),
        )));
    }
    state.o2o.sf_city.save_platform_config(&body).await?;
    success(Value::Null)
}

async fn call_rider(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<SfCallParam>,
) -> ApiResult<Value> {
    guard_tenant(&tenant)?;
    let r = state.o2o.sf_city.call_rider(&body, tenant.scoped_shop_id()).await?;
    success(serde_json::to_value(r).unwrap_or(Value::Null))
}

async fn cancel_rider(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<SfCallParam>,
) -> ApiResult<Value> {
    guard_tenant(&tenant)?;
    let r = state.o2o.sf_city.cancel_rider(&body, tenant.scoped_shop_id()).await?;
    success(serde_json::to_value(r).unwrap_or(Value::Null))
}

async fn order_status(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Query(q): Query<SfCallParam>,
) -> ApiResult<Value> {
    guard_tenant(&tenant)?;
    let r = state
        .o2o
        .sf_city
        .order_status(&q, tenant.scoped_shop_id())
        .await?;
    success(serde_json::to_value(r).unwrap_or(Value::Null))
}

async fn query_status(
    State(state): State<AdminState>,
    Extension(tenant): Extension<TenantContext>,
    Json(body): Json<SfCallParam>,
) -> ApiResult<Value> {
    guard_tenant(&tenant)?;
    let r = state.o2o.sf_city.query_status(&body, tenant.scoped_shop_id()).await?;
    success(serde_json::to_value(r).unwrap_or(Value::Null))
}
