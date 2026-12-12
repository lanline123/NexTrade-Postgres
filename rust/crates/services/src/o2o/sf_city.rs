//! 顺丰同城配送呼叫骑手服务（carrier_type=3）：平台/店铺配置、呼叫、
//! 取消、查状态、状态回调（验签 + 幂等）。
//!
//! 来源与口径：
//! - 渠道座位（店铺配置表、`delivery_order.sf_*` 列、平台配置键
//!   `sfDelivery*`、carrierType=3）为**原版有 v5.8.67**，照 v6 迁移
//!   `V20261202_1139__v5_8_67_sf_delivery` 移植（本仓迁移 047 占位号）。
//! - **顺丰 API 客户端为自研**：v6 可见源码不含顺丰客户端实现，本文件
//!   按顺丰同城开放平台公开协议自研签名与请求结构——
//!   `sign = base64(md5_hex(params_json + "&" + dev_id + "&" + dev_key))`，
//!   POST JSON 报文，`sign`/`dev_id` 走 query。接口路径为可配常量
//!   （网关由 `sfDeliveryApiUrl` 覆盖）。**未经真实商户凭据联调**：
//!   路径、字段名、状态码表、回调报文形态须在凭据到位后以开发者
//!   中心该应用文档为准逐项校准（校准点均收敛在本文件常量与
//!   core::models::o2o::sf_city 状态映射表）。
//! - 未启用/无凭据/店铺未开通时呼叫返回明确关闭提示（业务错误），
//!   不报错崩溃、不发单、不改派送单状态。

use std::sync::Arc;

use base64::Engine as _;
use md5::{Digest, Md5};
use serde_json::{json, Value};

use nextrade_common::utils::now_seconds;
use nextrade_core::entities::o2o::ShopSfDeliveryConfig;
use nextrade_core::models::o2o::sf_city::{
    call_state, check_call_gate, decide_callback, local_status_of, sf_call_state_label,
    sf_status_is_terminal, sf_status_label, CallbackDecision, SfCallParam, SfCallResult,
    SfOrderStatusVO, SfPlatformConfig, SfPlatformConfigSaveParam, SfShopConfigSaveParam,
    SfShopGate, PLATFORM_CFG_CODES,
};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::o2o::sf_city::{SfCallbackApply, SfDeliveryRow};
use nextrade_infrastructure::db::Repositories;

/// 下单接口路径（自研常量，联调校准点）。
pub const PATH_CREATE_ORDER: &str = "/public/v1.0/order";
/// 取消订单接口路径（自研常量，联调校准点）。
pub const PATH_CANCEL_ORDER: &str = "/public/v1.0/order/cancel";
/// 查询订单状态接口路径（自研常量，联调校准点）。
pub const PATH_QUERY_ORDER: &str = "/public/v1.0/order/query";

/// 顺丰同城签名（公开协议）：`base64(md5_hex(json + "&" + dev_id + "&" + dev_key))`。
/// `params_json` 必须是实际发送的 JSON 报文原文（签名与发送同串，勿重序列化）。
#[must_use]
pub fn sign_params(params_json: &str, dev_id: &str, dev_key: &str) -> String {
    let raw = format!("{params_json}&{dev_id}&{dev_key}");
    let digest = Md5::digest(raw.as_bytes());
    base64::engine::general_purpose::STANDARD.encode(format!("{digest:x}"))
}

/// 回调验签：以同一签名构造对回调报文原文验算（常数时间比较防时序侧信道）。
#[must_use]
pub fn verify_callback_sign(body: &str, dev_id: &str, dev_key: &str, sign: &str) -> bool {
    let expected = sign_params(body, dev_id, dev_key);
    let (a, b) = (expected.as_bytes(), sign.trim().as_bytes());
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b.iter()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// 顺丰同城出站客户端（无状态，凭据每次由平台配置传入）。
pub struct SfCityClient {
    http: reqwest::Client,
    gateway: String,
    dev_id: String,
    dev_key: String,
}

impl SfCityClient {
    #[must_use]
    pub fn new(platform: &SfPlatformConfig) -> Self {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .unwrap_or_default();
        Self {
            http,
            gateway: platform.gateway(),
            dev_id: platform.dev_id.clone(),
            dev_key: platform.dev_key.clone(),
        }
    }

    /// 签名并 POST 一个接口。成功判据：HTTP 200 且响应 JSON
    /// `error_code == 0` / `code == 0` / `success == true` 任一成立；
    /// 否则 Err 带顺丰返回摘要——不把失败包装成成功。
    async fn call(&self, path: &str, payload: &Value) -> Result<Value> {
        let body = payload.to_string();
        let sign = sign_params(&body, &self.dev_id, &self.dev_key);
        let url = format!("{}{path}", self.gateway);
        let resp = self
            .http
            .post(&url)
            .query(&[("sign", sign.as_str()), ("dev_id", self.dev_id.as_str())])
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(body)
            .send()
            .await
            .map_err(|e| Error::Biz {
                code: 502,
                msg: format!("顺丰同城接口请求失败：{e}"),
            })?;
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let value: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        let ok = status.is_success()
            && (value.get("error_code").and_then(Value::as_i64) == Some(0)
                || value.get("code").and_then(Value::as_i64) == Some(0)
                || value.get("success").and_then(Value::as_bool) == Some(true));
        if ok {
            Ok(value)
        } else {
            let summary: String = text.chars().take(300).collect();
            Err(Error::Biz {
                code: 502,
                msg: format!("顺丰同城接口返回失败（HTTP {status}）：{summary}"),
            })
        }
    }

    /// 下单呼叫骑手。报文按公开协议自研组装（字段名联调校准点）。
    pub async fn create_order(&self, payload: &Value) -> Result<Value> {
        self.call(PATH_CREATE_ORDER, payload).await
    }

    /// 取消订单。
    pub async fn cancel_order(&self, payload: &Value) -> Result<Value> {
        self.call(PATH_CANCEL_ORDER, payload).await
    }

    /// 查询订单状态。
    pub async fn query_order(&self, payload: &Value) -> Result<Value> {
        self.call(PATH_QUERY_ORDER, payload).await
    }
}

/// 从顺丰响应里宽容提取结果对象（result/data 嵌套或顶层）。
fn result_obj(v: &Value) -> &Value {
    v.get("result")
        .filter(|r| r.is_object())
        .or_else(|| v.get("data").filter(|r| r.is_object()))
        .unwrap_or(v)
}

fn str_field(v: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|k| match v.get(*k) {
        Some(Value::String(s)) if !s.trim().is_empty() => Some(s.trim().to_string()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    })
}

fn i64_field(v: &Value, keys: &[&str]) -> Option<i64> {
    keys.iter().find_map(|k| match v.get(*k) {
        Some(Value::Number(n)) => n.as_i64(),
        Some(Value::String(s)) => s.trim().parse().ok(),
        _ => None,
    })
}

fn decimal_field(v: &Value, keys: &[&str]) -> Option<rust_decimal::Decimal> {
    str_field(v, keys).and_then(|s| s.parse().ok())
}

/// 顺丰同城服务（挂载于 `o2o.sf_city`）。
pub struct SfCityService {
    repos: Arc<Repositories>,
}

impl SfCityService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn repo(&self) -> &nextrade_infrastructure::db::repo::o2o::sf_city::SfCityRepository {
        &self.repos.o2o.sf_city
    }

    /// 平台配置（config 表六键）。
    pub async fn platform_config(&self) -> Result<SfPlatformConfig> {
        let rows = self
            .repos
            .system
            .config_basic
            .find_by_codes(&PLATFORM_CFG_CODES)
            .await?;
        Ok(SfPlatformConfig::parse(&rows))
    }

    /// 平台配置回显（dev_key 脱敏：只回是否已配置，永不回明文）。
    pub async fn platform_config_vo(&self) -> Result<Value> {
        let cfg = self.platform_config().await?;
        Ok(json!({
            "enabled": if cfg.enabled { 1 } else { 0 },
            "devId": cfg.dev_id,
            "devKeyConfigured": !cfg.dev_key.trim().is_empty(),
            "apiUrl": cfg.api_url,
            "remark": cfg.remark,
            "supplierId": cfg.supplier_id,
        }))
    }

    /// 保存平台配置（平台账号专用，路由层守卫）；dev_key 空串=保留已存凭据。
    pub async fn save_platform_config(&self, p: &SfPlatformConfigSaveParam) -> Result<()> {
        use nextrade_core::models::o2o::sf_city::{
            CFG_API_URL, CFG_DEV_ID, CFG_DEV_KEY, CFG_ENABLED, CFG_REMARK, CFG_SUPPLIER_ID,
        };
        let repo = &self.repos.system.config_basic;
        if let Some(enabled) = p.enabled {
            repo.save_code(CFG_ENABLED, if enabled == 1 { "1" } else { "0" })
                .await?;
        }
        if let Some(v) = &p.dev_id {
            repo.save_code(CFG_DEV_ID, v.trim()).await?;
        }
        if let Some(v) = &p.dev_key {
            if !v.trim().is_empty() {
                repo.save_code(CFG_DEV_KEY, v.trim()).await?;
            }
        }
        if let Some(v) = &p.api_url {
            repo.save_code(CFG_API_URL, v.trim()).await?;
        }
        if let Some(v) = &p.remark {
            repo.save_code(CFG_REMARK, v.trim()).await?;
        }
        if let Some(v) = &p.supplier_id {
            repo.save_code(CFG_SUPPLIER_ID, v.trim()).await?;
        }
        Ok(())
    }

    /// 店铺顺丰配置回显（无行返回空对象语义由路由层处理）。
    pub async fn shop_config(&self, shop_id: i32) -> Result<Option<Value>> {
        let Some(c) = self.repo().find_shop_config(shop_id).await? else {
            return Ok(None);
        };
        Ok(Some(json!({
            "shopId": c.shop_id,
            "enabled": c.enabled,
            "sfShopId": c.sf_shop_id,
            "sfShopName": c.sf_shop_name,
            "sfShopType": c.sf_shop_type,
            "productType": c.product_type,
            "bindStatus": c.bind_status,
            "bindRemark": c.bind_remark,
            "bindTime": c.bind_time,
            "outShopId": c.out_shop_id,
            "submittedShopName": c.submitted_shop_name,
            "submittedCityName": c.submitted_city_name,
            "submittedAddress": c.submitted_address,
            "submittedLongitude": c.submitted_longitude,
            "submittedLatitude": c.submitted_latitude,
            "submittedContactName": c.submitted_contact_name,
            "submittedContactPhone": c.submitted_contact_phone,
            "changeStatus": c.change_status,
        })))
    }

    /// 保存店铺顺丰配置（与既有行合并：未传字段保留原值）。
    pub async fn save_shop_config(
        &self,
        shop_id: i32,
        p: &SfShopConfigSaveParam,
    ) -> Result<()> {
        let now = now_seconds();
        let mut cfg = self
            .repo()
            .find_shop_config(shop_id)
            .await?
            .unwrap_or_else(|| ShopSfDeliveryConfig {
                shop_id,
                create_time: now,
                ..Default::default()
            });
        if let Some(v) = p.enabled {
            cfg.enabled = if v == 1 { 1 } else { 0 };
        }
        macro_rules! merge {
            ($field:ident, $param:ident) => {
                if let Some(v) = &p.$param {
                    cfg.$field = Some(v.trim().to_string()).filter(|s| !s.is_empty());
                }
            };
        }
        merge!(sf_shop_id, sf_shop_id);
        merge!(sf_shop_name, sf_shop_name);
        merge!(bind_remark, bind_remark);
        merge!(out_shop_id, out_shop_id);
        merge!(submitted_shop_name, submitted_shop_name);
        merge!(submitted_city_name, submitted_city_name);
        merge!(submitted_address, submitted_address);
        merge!(submitted_longitude, submitted_longitude);
        merge!(submitted_latitude, submitted_latitude);
        merge!(submitted_contact_name, submitted_contact_name);
        merge!(submitted_contact_phone, submitted_contact_phone);
        if let Some(v) = p.sf_shop_type {
            cfg.sf_shop_type = Some(v);
        }
        if let Some(v) = p.product_type {
            cfg.product_type = Some(v);
        }
        if let Some(v) = p.bind_status {
            cfg.bind_status = v;
            if v == 1 && cfg.bind_time.is_none() {
                cfg.bind_time = Some(now);
            }
        }
        if cfg.out_shop_id.as_deref().unwrap_or_default().is_empty() {
            cfg.out_shop_id = Some(shop_id.to_string());
        }
        cfg.update_time = now;
        self.repo().save_shop_config(&cfg).await
    }

    /// 解析呼叫锚点派送单（deliveryOrderId 优先，否则 orderId 的 type=1 单）。
    async fn resolve_delivery(
        &self,
        p: &SfCallParam,
        shop_scope: Option<i32>,
    ) -> Result<SfDeliveryRow> {
        let row = if let Some(id) = p.delivery_order_id {
            self.repo().find_delivery(id).await?
        } else if let Some(order_id) = p.order_id {
            self.repo().find_delivery_by_order_id(order_id).await?
        } else {
            None
        };
        let row = row.ok_or_else(|| Error::Biz {
            code: 404,
            msg: "派送单不存在（请传 deliveryOrderId 或 orderId）".to_string(),
        })?;
        if let Some(scope) = shop_scope {
            if row.shop_id != scope {
                return Err(Error::Forbidden(
                    "该派送单不属于本店，无权操作顺丰同城配送".to_string(),
                ));
            }
        }
        Ok(row)
    }

    fn result_of(row: &SfDeliveryRow, message: &str) -> SfCallResult {
        SfCallResult {
            delivery_order_id: row.delivery_order_id,
            carrier_type: row.carrier_type,
            sf_order_id: row.sf_order_id.clone(),
            sf_bill_id: row.sf_bill_id.clone(),
            sf_status: row.sf_status,
            sf_call_state: row.sf_call_state,
            sf_fee: row.sf_fee.map(|d| d.to_string()),
            sf_distance: row.sf_distance,
            message: message.to_string(),
        }
    }

    /// admin 订单顺丰状态（FIX2-B）：`sf_*` 字段下发 + 门禁判定回显，
    /// 前端据此置灰呼叫/取消/查状态并展示原因。无派送单不报错，
    /// 回 `has_delivery_order=false`（普通快递单打开详情不该吃错误）。
    /// 店铺账号跨店查看 Forbidden（与呼叫同作用域口径）。
    pub async fn order_status(
        &self,
        p: &SfCallParam,
        shop_scope: Option<i32>,
    ) -> Result<SfOrderStatusVO> {
        let platform = self.platform_config().await?;
        let row = if let Some(id) = p.delivery_order_id {
            self.repo().find_delivery(id).await?
        } else if let Some(order_id) = p.order_id {
            self.repo().find_delivery_by_order_id(order_id).await?
        } else {
            None
        };
        let Some(row) = row else {
            return Ok(SfOrderStatusVO {
                platform_enabled: platform.enabled,
                credentials_configured: platform.has_credentials(),
                sf_status_label: sf_status_label(None).to_string(),
                sf_call_state_label: sf_call_state_label(None).to_string(),
                gate_reason: Some("该订单无同城派送单，暂不可呼叫顺丰骑手".to_string()),
                ..Default::default()
            });
        };
        if let Some(scope) = shop_scope {
            if row.shop_id != scope {
                return Err(Error::Forbidden(
                    "该派送单不属于本店，无权查看顺丰同城配送状态".to_string(),
                ));
            }
        }
        let shop_cfg = self.repo().find_shop_config(row.shop_id).await?;
        let gate = shop_cfg.as_ref().map(|c| SfShopGate {
            enabled: c.enabled == 1,
            bind_status: c.bind_status,
            sf_shop_id: c.sf_shop_id.clone().unwrap_or_default(),
        });
        let already_accepted = row.sf_call_state == Some(call_state::ACCEPTED)
            && !row.sf_order_id.as_deref().unwrap_or_default().is_empty();
        let terminal = row.sf_status.is_some_and(sf_status_is_terminal);
        let (can_call, gate_reason) = if already_accepted && !terminal {
            (false, Some("顺丰同城已受理，无需重复呼叫".to_string()))
        } else if terminal {
            (false, Some("顺丰同城订单已终态（已送达/已取消），不可再呼叫".to_string()))
        } else {
            match check_call_gate(&platform, gate.as_ref()) {
                Ok(()) => (true, None),
                Err(reject) => (false, Some(reject.message().to_string())),
            }
        };
        Ok(SfOrderStatusVO {
            has_delivery_order: true,
            delivery_order_id: Some(row.delivery_order_id),
            delivery_order_sn: Some(row.delivery_order_sn.clone()),
            order_id: Some(row.order_id),
            shop_id: Some(row.shop_id),
            delivery_status: Some(row.status),
            carrier_type: Some(row.carrier_type),
            sf_order_id: row.sf_order_id.clone(),
            sf_bill_id: row.sf_bill_id.clone(),
            sf_status: row.sf_status,
            sf_status_label: sf_status_label(row.sf_status).to_string(),
            sf_call_state: row.sf_call_state,
            sf_call_state_label: sf_call_state_label(row.sf_call_state).to_string(),
            sf_fee: row.sf_fee.map(|d| d.to_string()),
            sf_distance: row.sf_distance,
            platform_enabled: platform.enabled,
            credentials_configured: platform.has_credentials(),
            shop_enabled: gate.as_ref().is_some_and(|g| g.enabled),
            shop_bind_status: shop_cfg.as_ref().map(|c| c.bind_status),
            can_call,
            gate_reason,
            can_cancel: already_accepted && !terminal,
            can_query: already_accepted,
        })
    }

    /// 呼叫顺丰同城骑手：门禁 → 预留 → 下单 → 受理落库。
    /// 未启用/无凭据/未开通返回明确关闭提示；已受理重复呼叫幂等回现有单。
    pub async fn call_rider(&self, p: &SfCallParam, shop_scope: Option<i32>) -> Result<SfCallResult> {
        let row = self.resolve_delivery(p, shop_scope).await?;
        if row.sf_call_state == Some(2)
            && row.sf_order_id.as_deref().unwrap_or_default() != ""
        {
            return Ok(Self::result_of(&row, "顺丰同城已受理，无需重复呼叫"));
        }
        let platform = self.platform_config().await?;
        let shop_cfg = self.repo().find_shop_config(row.shop_id).await?;
        let gate = shop_cfg.as_ref().map(|c| SfShopGate {
            enabled: c.enabled == 1,
            bind_status: c.bind_status,
            sf_shop_id: c.sf_shop_id.clone().unwrap_or_default(),
        });
        if let Err(reject) = check_call_gate(&platform, gate.as_ref()) {
            return Err(Error::Biz {
                code: 400,
                msg: reject.message().to_string(),
            });
        }
        let shop_cfg = shop_cfg.expect("gate passed implies shop config exists");
        let sf_shop_id = shop_cfg.sf_shop_id.clone().unwrap_or_default();
        let now = now_seconds();
        if !self
            .repo()
            .reserve_call(row.delivery_order_id, &sf_shop_id, now)
            .await?
        {
            let fresh = self.resolve_delivery(p, shop_scope).await?;
            return Ok(Self::result_of(&fresh, "顺丰同城已受理，无需重复呼叫"));
        }
        let payload = build_create_payload(&row, &shop_cfg, &platform);
        let client = SfCityClient::new(&platform);
        match client.create_order(&payload).await {
            Ok(resp) => {
                let r = result_obj(&resp);
                let sf_order_id =
                    str_field(r, &["sf_order_id", "order_id", "sfOrderId"]).unwrap_or_default();
                if sf_order_id.is_empty() {
                    self.repo().release_call(row.delivery_order_id, now).await?;
                    return Err(Error::Biz {
                        code: 502,
                        msg: "顺丰同城下单响应缺少订单号，已释放发单预留，可重试或改自送"
                            .to_string(),
                    });
                }
                self.repo()
                    .mark_accepted(
                        row.delivery_order_id,
                        &sf_order_id,
                        str_field(r, &["sf_bill_id", "bill_id", "waybill_no"]).as_deref(),
                        i64_field(r, &["order_status", "sf_status", "status"])
                            .map(|v| v as i32),
                        decimal_field(r, &["total_price", "sf_fee", "fee", "price"]),
                        i64_field(r, &["distance", "sf_distance"]).map(|v| v as i32),
                        now_seconds(),
                    )
                    .await?;
                let fresh = self.resolve_delivery(p, shop_scope).await?;
                Ok(Self::result_of(&fresh, "已呼叫顺丰同城骑手"))
            }
            Err(e) => {
                self.repo().release_call(row.delivery_order_id, now).await?;
                Err(e)
            }
        }
    }

    /// 取消顺丰同城订单：门禁同呼叫；未发单直接提示；顺丰取消成功后本地落取消。
    pub async fn cancel_rider(&self, p: &SfCallParam, shop_scope: Option<i32>) -> Result<SfCallResult> {
        let row = self.resolve_delivery(p, shop_scope).await?;
        let Some(sf_order_id) = row.sf_order_id.clone().filter(|s| !s.is_empty()) else {
            return Err(Error::Biz {
                code: 400,
                msg: "该派送单尚未呼叫顺丰同城，无需取消".to_string(),
            });
        };
        if row.sf_call_state == Some(3) {
            return Ok(Self::result_of(&row, "顺丰同城订单已取消"));
        }
        let platform = self.platform_config().await?;
        if !platform.enabled || !platform.has_credentials() {
            return Err(Error::Biz {
                code: 400,
                msg: "顺丰同城配送未启用或未配置凭据，无法在线取消，请联系顺丰客服处理"
                    .to_string(),
            });
        }
        let payload = json!({
            "order_id": sf_order_id,
            "shop_order_id": row.delivery_order_sn,
            "cancel_code": p.cancel_code,
            "cancel_reason": p.cancel_reason.clone().unwrap_or_else(|| "商家取消".to_string()),
        });
        SfCityClient::new(&platform).cancel_order(&payload).await?;
        self.repo()
            .mark_cancelled(
                row.delivery_order_id,
                p.cancel_code,
                p.cancel_reason.as_deref(),
                now_seconds(),
            )
            .await?;
        let fresh = self.resolve_delivery(p, shop_scope).await?;
        Ok(Self::result_of(&fresh, "顺丰同城订单已取消"))
    }

    /// 查询顺丰订单状态并同步落库（走回调同款幂等应用路径）。
    pub async fn query_status(&self, p: &SfCallParam, shop_scope: Option<i32>) -> Result<SfCallResult> {
        let row = self.resolve_delivery(p, shop_scope).await?;
        let Some(sf_order_id) = row.sf_order_id.clone().filter(|s| !s.is_empty()) else {
            return Ok(Self::result_of(&row, "该派送单尚未呼叫顺丰同城"));
        };
        let platform = self.platform_config().await?;
        if !platform.enabled || !platform.has_credentials() {
            return Ok(Self::result_of(
                &row,
                "顺丰同城配送未启用或未配置凭据，返回本地记录状态",
            ));
        }
        let payload = json!({
            "order_id": sf_order_id,
            "shop_order_id": row.delivery_order_sn,
        });
        let resp = SfCityClient::new(&platform).query_order(&payload).await?;
        let r = result_obj(&resp).clone();
        if let Some(status) = i64_field(&r, &["order_status", "sf_status", "status"]) {
            let apply = SfCallbackApply {
                sf_order_id: sf_order_id.clone(),
                sf_status: status as i32,
                push_time: now_seconds(),
                sf_bill_id: str_field(&r, &["sf_bill_id", "bill_id", "waybill_no"]),
                sf_fee: decimal_field(&r, &["total_price", "sf_fee", "fee", "price"]),
                sf_distance: i64_field(&r, &["distance", "sf_distance"]).map(|v| v as i32),
                local_status: local_status_of(status as i32),
                is_terminal: sf_status_is_terminal(status as i32),
                ..Default::default()
            };
            self.repo().apply_callback(&apply, now_seconds()).await?;
        }
        let fresh = self.resolve_delivery(p, shop_scope).await?;
        Ok(Self::result_of(&fresh, "顺丰同城状态已同步"))
    }

    /// 状态回调处理：验签 → 定位派送单 → 幂等判定 → 应用。
    /// 返回 Ok(true)=已应用，Ok(false)=重复/过期/未知单（仍应答成功防重试风暴）；
    /// 验签失败 Err（路由回 403）。平台未配置凭据时无法验签，Err 明确拒绝。
    pub async fn handle_callback(&self, body: &str, sign: Option<&str>) -> Result<bool> {
        let platform = self.platform_config().await?;
        if !platform.has_credentials() {
            return Err(Error::Biz {
                code: 503,
                msg: "顺丰同城未配置开发者凭据，回调无法验签".to_string(),
            });
        }
        let value: Value = serde_json::from_str(body).map_err(|_| Error::Biz {
            code: 400,
            msg: "顺丰同城回调报文不是合法 JSON".to_string(),
        })?;
        // 签名来源：query sign 优先（对报文原文验算）；否则报文内 sign 字段
        // （剔除 sign 后紧凑重序列化验算——字段序差异风险见文件头联调说明）。
        let verified = match sign.filter(|s| !s.trim().is_empty()) {
            Some(s) => verify_callback_sign(body, &platform.dev_id, &platform.dev_key, s),
            None => match value.get("sign").and_then(Value::as_str) {
                Some(s) => {
                    let mut stripped = value.clone();
                    if let Some(obj) = stripped.as_object_mut() {
                        obj.remove("sign");
                    }
                    verify_callback_sign(
                        &stripped.to_string(),
                        &platform.dev_id,
                        &platform.dev_key,
                        s,
                    )
                }
                None => false,
            },
        };
        if !verified {
            return Err(Error::Biz {
                code: 403,
                msg: "顺丰同城回调验签失败".to_string(),
            });
        }
        let r = result_obj(&value);
        let Some(sf_order_id) = str_field(r, &["sf_order_id", "order_id", "sfOrderId"]) else {
            return Ok(false);
        };
        let Some(status) = i64_field(r, &["order_status", "sf_status", "status"]) else {
            return Ok(false);
        };
        let Some(row) = self.repo().find_delivery_by_sf_order_id(&sf_order_id).await? else {
            return Ok(false); // 未知单：应答成功，避免平台无限重试；排查靠日志侧
        };
        let push_time = i64_field(r, &["push_time", "update_time", "timestamp"])
            .unwrap_or_else(now_seconds);
        if decide_callback(row.sf_status, row.sf_push_time, status as i32, push_time)
            == CallbackDecision::Duplicate
        {
            return Ok(false);
        }
        let apply = SfCallbackApply {
            sf_order_id,
            sf_status: status as i32,
            push_time,
            sf_bill_id: str_field(r, &["sf_bill_id", "bill_id", "waybill_no"]),
            sf_fee: decimal_field(r, &["total_price", "sf_fee", "fee", "price"]),
            sf_distance: i64_field(r, &["distance", "sf_distance"]).map(|v| v as i32),
            sf_cancel_code: i64_field(r, &["cancel_code", "sf_cancel_code"])
                .map(|v| v as i32),
            sf_cancel_reason: str_field(r, &["cancel_reason", "sf_cancel_reason"]),
            sf_ex_id: i64_field(r, &["ex_id", "sf_ex_id", "exception_code"])
                .map(|v| v as i32),
            sf_ex_content: str_field(r, &["ex_content", "sf_ex_content", "exception_content"]),
            sf_order_ver: i64_field(r, &["order_ver", "sf_order_ver", "version"])
                .map(|v| v as i32),
            local_status: local_status_of(status as i32),
            is_terminal: sf_status_is_terminal(status as i32),
        };
        self.repo().apply_callback(&apply, now_seconds()).await
    }
}

/// 下单报文组装（自研字段结构，联调校准点）：门店取货点 + 收货人 + 订单金额。
fn build_create_payload(
    row: &SfDeliveryRow,
    shop_cfg: &ShopSfDeliveryConfig,
    platform: &SfPlatformConfig,
) -> Value {
    let dec = |d: Option<rust_decimal::Decimal>| d.map(|v| v.to_string());
    json!({
        "shop_id": shop_cfg.sf_shop_id.clone().unwrap_or_default(),
        "shop_order_id": row.delivery_order_sn,
        "order_type": 1,
        "product_type": shop_cfg.product_type,
        "supplier_id": if platform.supplier_id.is_empty() { Value::Null } else { json!(platform.supplier_id) },
        "remark": row.buyer_note.clone().unwrap_or_default(),
        "order_amount": row.order_amount.to_string(),
        "pickup": {
            "name": shop_cfg.submitted_shop_name.clone().or_else(|| shop_cfg.sf_shop_name.clone()).unwrap_or_default(),
            "phone": shop_cfg.submitted_contact_phone.clone().or_else(|| row.pickup_phone.clone()).unwrap_or_default(),
            "address": row.pickup_address.clone().or_else(|| shop_cfg.submitted_address.clone()).unwrap_or_default(),
            "longitude": dec(row.pickup_longitude).or_else(|| shop_cfg.submitted_longitude.clone()),
            "latitude": dec(row.pickup_latitude).or_else(|| shop_cfg.submitted_latitude.clone()),
        },
        "receiver": {
            "name": row.consignee,
            "phone": row.mobile,
            "address": format!("{}{}", row.region_names.clone().unwrap_or_default(), row.address),
            "longitude": dec(row.longitude),
            "latitude": dec(row.latitude),
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sign_construction_is_stable() {
        // 向量按公开协议公式独立计算：base64(md5_hex(json&dev_id&dev_key))。
        let body = r#"{"shop_order_id":"DO1231"}"#;
        let sign = sign_params(body, "10001", "test-key");
        let expected = {
            let raw = format!("{body}&10001&test-key");
            let digest = Md5::digest(raw.as_bytes());
            base64::engine::general_purpose::STANDARD.encode(format!("{digest:x}"))
        };
        assert_eq!(sign, expected);
        // 同输入恒定、改任一要素即变。
        assert_eq!(sign, sign_params(body, "10001", "test-key"));
        assert_ne!(sign, sign_params(body, "10002", "test-key"));
        assert_ne!(sign, sign_params(body, "10001", "other-key"));
        assert_ne!(sign, sign_params("{}", "10001", "test-key"));
    }

    #[test]
    fn callback_sign_verify_accepts_and_rejects() {
        let body = r#"{"order_id":"SF1","order_status":2}"#;
        let sign = sign_params(body, "10001", "test-key");
        assert!(verify_callback_sign(body, "10001", "test-key", &sign));
        assert!(!verify_callback_sign(body, "10001", "wrong-key", &sign));
        assert!(!verify_callback_sign(
            r#"{"order_id":"SF1","order_status":6}"#,
            "10001",
            "test-key",
            &sign
        ));
        assert!(!verify_callback_sign(body, "10001", "test-key", ""));
        assert!(!verify_callback_sign(body, "10001", "test-key", "AAAA"));
    }
}
