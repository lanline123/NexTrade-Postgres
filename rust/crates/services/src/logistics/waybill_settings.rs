//! 电子面单租户物流设置解析（v5.8.68 修复2 移植）。
//!
//! 背景：快递鸟 / 快递100 面单的公司账号参数（客户编码、月结号、网点、
//! 业务类型、快递100 partner / 网点 / 模板等）在后台「配送设置-物流设置」
//! 按操作方保存在 `logistics_company_config`（平台 `shop_id=0,vendor_id=0`；
//! 店铺 `shop_id>0,vendor_id=0`；供应商 `shop_id=0,vendor_id>0`，见
//! `api/admin` 路由 `logistics_company_config` 的租户归一口径）。此前发货
//! 生成面单时只读全局 `logistics_company` 行，店铺 / 供应商配的物流设置
//! 对面单完全无效。本模块按**订单归属** `(shop_id, vendor_id)` 解析租户行
//! 覆盖公司参数，并按订单归属解析发货人。
//!
//! 与 v6 `LogisticsWaybillAccountResolver` 的两处口径差异（有意为之）：
//! 1. v6 按**当前操作方**（请求头）取行；此处按**订单归属**取行——平台
//!    代店铺 / 供应商发货时也应使用该订单所属租户的面单账号。
//! 2. v6 整行覆盖（租户行字段为空也覆盖全局）；此处**逐字段非空覆盖**：
//!    后台表单快递鸟 / 快递100 两组字段同表保存，只配了一组时另一组为空，
//!    整行覆盖会把全局已配好的另一组参数（如 `exp_type` / `temp_id`）
//!    清空导致发货报错。逐字段非空覆盖下，租户未填字段回落全局行。
//!    另：`is_enabled=0` 的租户行视为未配置，继续向下一级回落（v6 不判
//!    启用状态；后台有启用开关，停用行不应驱动面单）。
//!
//! 凭据（快递鸟 `kdniaoBusinessId/kdniaoApiKey`、快递100
//! `kuaidi100Customer/Key/Secret/PrintType/Siid`）与服务商开关
//! `logisticsProvider` 在 `logistics_company_config` 中**没有对应字段**，
//! 后台也无租户级保存入口，故仍读平台 `config`（与 v6 现行口径一致）。
//!
//! 发货人：`logistics_company_config` 同样无发货人字段；店铺 / 供应商的
//! 发货信息保存在 `shop.ship_info` / `vendor.ship_info`（JSON，字段
//! `sender/mobile/provinceName/cityName/areaName/address`，与平台
//! `config` 同名键同构）。按供应商 → 店铺 → 平台逐字段非空解析，镜像
//! 售后退货地址 `vendor.receive_info → shop.receive_info → 平台` 的既有
//! 三级兜底口径。平台单（`shop_id=0` 且无供应商）只读平台配置，行为不变。

use std::collections::HashMap;

use nextrade_core::entities::{LogisticsCompany, LogisticsCompanyConfig};
use nextrade_core::Result;
use nextrade_infrastructure::db::Repositories;

/// 面单发货人（字段与平台 `config` 的
/// `sender/mobile/provinceName/cityName/areaName/address` 一一对应）。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WaybillSender {
    pub sender: String,
    pub mobile: String,
    pub province_name: String,
    pub city_name: String,
    pub area_name: String,
    pub address: String,
}

/// 按订单归属生成 `logistics_company_config` 租户候选（优先级从高到低）。
///
/// 后台保存口径下租户行只有三种形态：供应商 `(0, vendor)`、店铺
/// `(shop, 0)`、平台 `(0, 0)`；供应商订单的 `shop_id` 与 `vendor_id`
/// 可同时大于 0，故不能只按 `(shop_id, vendor_id)` 精确匹配。精确行
/// `(shop, vendor)`（历史 / 手工数据）若存在优先级最高。
#[must_use]
pub fn tenant_candidates(shop_id: i32, vendor_id: Option<i32>) -> Vec<(i32, i32)> {
    let shop = shop_id.max(0);
    let vendor = vendor_id.unwrap_or(0).max(0);
    let mut out: Vec<(i32, i32)> = Vec::new();
    let mut push = |pair: (i32, i32)| {
        if !out.contains(&pair) {
            out.push(pair);
        }
    };
    if shop > 0 && vendor > 0 {
        push((shop, vendor));
    }
    if vendor > 0 {
        push((0, vendor));
    }
    if shop > 0 {
        push((shop, 0));
    }
    push((0, 0));
    out
}

/// 租户行是否可用于面单：停用（`is_enabled=0`）视为未配置。
/// `is_enabled` 为 `None`（历史行）按启用处理，与建行缺省 1 一致。
#[must_use]
pub fn config_usable(config: &LogisticsCompanyConfig) -> bool {
    config.is_enabled != Some(0)
}

fn non_blank(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|s| !s.is_empty())
}

/// 把租户行的面单账号字段逐字段非空覆盖到全局物流公司行。
///
/// 只覆盖账号参数；物流公司名称 / 编码 / 快递100 编码等目录字段始终取
/// 全局行（与 v6 一致）。租户字段为空时保留全局值。
#[must_use]
pub fn apply_tenant_config(
    company: &LogisticsCompany,
    config: &LogisticsCompanyConfig,
) -> LogisticsCompany {
    let mut merged = company.clone();
    // 快递鸟电子面单账号
    if let Some(v) = non_blank(config.customer_name.as_deref()) {
        merged.customer_name = Some(v.to_string());
    }
    if let Some(v) = non_blank(config.customer_pwd.as_deref()) {
        merged.customer_pwd = Some(v.to_string());
    }
    if let Some(v) = non_blank(config.month_code.as_deref()) {
        merged.month_code = Some(v.to_string());
    }
    if let Some(v) = non_blank(config.send_site.as_deref()) {
        merged.send_site = Some(v.to_string());
    }
    if let Some(v) = non_blank(config.send_staff.as_deref()) {
        merged.send_staff = Some(v.to_string());
    }
    if let Some(v) = non_blank(config.exp_type.as_deref()) {
        merged.exp_type = Some(v.to_string());
    }
    // 快递100 网点电子面单参数
    if let Some(v) = non_blank(Some(&config.kuaidi100_partner_id)) {
        merged.kuaidi100_partner_id = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_partner_key)) {
        merged.kuaidi100_partner_key = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_partner_secret)) {
        merged.kuaidi100_partner_secret = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_net)) {
        merged.kuaidi100_net = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_check_man)) {
        merged.kuaidi100_check_man = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_exp_type)) {
        merged.kuaidi100_exp_type = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_temp_id)) {
        merged.kuaidi100_temp_id = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_child_temp_id)) {
        merged.kuaidi100_child_temp_id = v.to_string();
    }
    if let Some(v) = non_blank(Some(&config.kuaidi100_back_temp_id)) {
        merged.kuaidi100_back_temp_id = v.to_string();
    }
    merged
}

/// 解析 `shop.ship_info` / `vendor.ship_info` JSON（空 / 非 JSON → `None`）。
#[must_use]
pub fn parse_sender_info(raw: Option<&str>) -> Option<WaybillSender> {
    let value: serde_json::Value = serde_json::from_str(raw?.trim()).ok()?;
    let get = |key: &str| {
        value
            .get(key)
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    Some(WaybillSender {
        sender: get("sender"),
        mobile: get("mobile"),
        province_name: get("provinceName"),
        city_name: get("cityName"),
        area_name: get("areaName"),
        address: get("address"),
    })
}

/// 平台 `config` 键值 → 发货人。
#[must_use]
pub fn sender_from_platform_config(cfg: &HashMap<String, String>) -> WaybillSender {
    let get = |key: &str| cfg.get(key).cloned().unwrap_or_default();
    WaybillSender {
        sender: get("sender"),
        mobile: get("mobile"),
        province_name: get("provinceName"),
        city_name: get("cityName"),
        area_name: get("areaName"),
        address: get("address"),
    }
}

/// 发货人三级解析：供应商 → 店铺 → 平台，逐字段非空优先。
#[must_use]
pub fn resolve_sender(
    platform: &WaybillSender,
    shop: Option<&WaybillSender>,
    vendor: Option<&WaybillSender>,
) -> WaybillSender {
    fn pick(
        vendor: Option<&WaybillSender>,
        shop: Option<&WaybillSender>,
        platform: &str,
        field: fn(&WaybillSender) -> &str,
    ) -> String {
        vendor
            .and_then(|s| non_blank(Some(field(s))))
            .or_else(|| shop.and_then(|s| non_blank(Some(field(s)))))
            .map_or_else(|| platform.to_string(), ToString::to_string)
    }
    WaybillSender {
        sender: pick(vendor, shop, &platform.sender, |s| &s.sender),
        mobile: pick(vendor, shop, &platform.mobile, |s| &s.mobile),
        province_name: pick(vendor, shop, &platform.province_name, |s| &s.province_name),
        city_name: pick(vendor, shop, &platform.city_name, |s| &s.city_name),
        area_name: pick(vendor, shop, &platform.area_name, |s| &s.area_name),
        address: pick(vendor, shop, &platform.address, |s| &s.address),
    }
}

/// 按订单归属解析面单用物流公司：全局行 + 租户行账号参数覆盖。
///
/// 物流公司不存在返回 `None`（由调用方按各自文案报错）；无可用租户行时
/// 原样返回全局行（平台单 / 未配租户设置时行为与改造前一致）。
pub async fn resolve_waybill_company(
    repos: &Repositories,
    logistics_id: i32,
    shop_id: i32,
    vendor_id: Option<i32>,
) -> Result<Option<LogisticsCompany>> {
    let Some(company) = repos.logistics.logistics_company.find_by_id(logistics_id).await?
    else {
        return Ok(None);
    };
    for (cand_shop, cand_vendor) in tenant_candidates(shop_id, vendor_id) {
        let config = repos
            .logistics
            .logistics_company_config
            .find_config_by_tenant(logistics_id, cand_shop, cand_vendor)
            .await?;
        if let Some(config) = config.filter(config_usable) {
            tracing::info!(
                "电子面单使用租户物流设置: logistics_id={logistics_id}, order_shop_id={shop_id}, \
                 order_vendor_id={vendor_id:?}, config_shop_id={cand_shop}, \
                 config_vendor_id={cand_vendor}, config_id={}",
                config.config_id
            );
            return Ok(Some(apply_tenant_config(&company, &config)));
        }
    }
    Ok(Some(company))
}

/// 按订单归属解析面单发货人：供应商 `ship_info` → 店铺 `ship_info` →
/// 平台 `config`，逐字段非空优先。
pub async fn resolve_waybill_sender(
    repos: &Repositories,
    shop_id: i32,
    vendor_id: Option<i32>,
) -> Result<WaybillSender> {
    let cfg: HashMap<String, String> = repos
        .system
        .config_basic
        .find_by_codes(&[
            "sender",
            "mobile",
            "provinceName",
            "cityName",
            "areaName",
            "address",
        ])
        .await?
        .into_iter()
        .collect();
    let platform = sender_from_platform_config(&cfg);

    let vendor_sender = match vendor_id.filter(|v| *v > 0) {
        Some(vid) => repos
            .merchant
            .deposit_recharge
            .find_vendor(vid)
            .await?
            .and_then(|v| parse_sender_info(v.ship_info.as_deref())),
        None => None,
    };
    let shop_sender = if shop_id > 0 {
        repos
            .identity
            .admin_user
            .find_shop(shop_id)
            .await?
            .and_then(|s| parse_sender_info(s.ship_info.as_deref()))
    } else {
        None
    };
    Ok(resolve_sender(
        &platform,
        shop_sender.as_ref(),
        vendor_sender.as_ref(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn company() -> LogisticsCompany {
        LogisticsCompany {
            logistics_id: 7,
            logistics_code: "SF".to_string(),
            logistics_name: "顺丰".to_string(),
            customer_name: Some("global-customer".to_string()),
            customer_pwd: Some("global-pwd".to_string()),
            month_code: Some("global-month".to_string()),
            send_site: Some("global-site".to_string()),
            send_staff: Some("global-staff".to_string()),
            exp_type: Some("1".to_string()),
            kuaidi100_code: "shunfeng".to_string(),
            kuaidi100_partner_id: "global-partner".to_string(),
            kuaidi100_temp_id: "global-temp".to_string(),
            ..Default::default()
        }
    }

    fn config() -> LogisticsCompanyConfig {
        LogisticsCompanyConfig {
            config_id: 3,
            logistics_id: 7,
            shop_id: 9,
            vendor_id: 0,
            is_enabled: Some(1),
            ..Default::default()
        }
    }

    #[test]
    fn candidates_platform_order_only_platform() {
        assert_eq!(tenant_candidates(0, None), vec![(0, 0)]);
        assert_eq!(tenant_candidates(0, Some(0)), vec![(0, 0)]);
    }

    #[test]
    fn candidates_shop_order_shop_then_platform() {
        assert_eq!(tenant_candidates(9, None), vec![(9, 0), (0, 0)]);
        assert_eq!(tenant_candidates(9, Some(0)), vec![(9, 0), (0, 0)]);
    }

    #[test]
    fn candidates_vendor_order_vendor_then_shop_then_platform() {
        // 供应商订单 shop_id 与 vendor_id 同时大于 0：保存口径下租户行是
        // (0, vendor) 与 (shop, 0)，精确行 (shop, vendor) 仅历史数据可能有
        assert_eq!(
            tenant_candidates(9, Some(5)),
            vec![(9, 5), (0, 5), (9, 0), (0, 0)]
        );
        assert_eq!(tenant_candidates(0, Some(5)), vec![(0, 5), (0, 0)]);
    }

    #[test]
    fn disabled_config_is_not_usable() {
        let mut c = config();
        assert!(config_usable(&c));
        c.is_enabled = Some(0);
        assert!(!config_usable(&c));
        c.is_enabled = None;
        assert!(config_usable(&c));
    }

    #[test]
    fn tenant_fields_override_global_when_non_blank() {
        let mut c = config();
        c.customer_name = Some("shop-customer".to_string());
        c.month_code = Some("shop-month".to_string());
        c.exp_type = Some("2".to_string());
        c.kuaidi100_partner_id = "shop-partner".to_string();
        c.kuaidi100_temp_id = "shop-temp".to_string();
        let merged = apply_tenant_config(&company(), &c);
        assert_eq!(merged.customer_name.as_deref(), Some("shop-customer"));
        assert_eq!(merged.month_code.as_deref(), Some("shop-month"));
        assert_eq!(merged.exp_type.as_deref(), Some("2"));
        assert_eq!(merged.kuaidi100_partner_id, "shop-partner");
        assert_eq!(merged.kuaidi100_temp_id, "shop-temp");
        // 目录字段不被租户行覆盖
        assert_eq!(merged.logistics_code, "SF");
        assert_eq!(merged.logistics_name, "顺丰");
        assert_eq!(merged.kuaidi100_code, "shunfeng");
    }

    #[test]
    fn blank_tenant_fields_fall_back_to_global() {
        // 只配了快递100 一组、快递鸟组为空时，快递鸟参数保留全局值，
        // 不因整行覆盖被清空（与 v6 整行覆盖的有意差异）
        let mut c = config();
        c.kuaidi100_temp_id = "shop-temp".to_string();
        c.customer_name = Some("   ".to_string());
        let merged = apply_tenant_config(&company(), &c);
        assert_eq!(merged.kuaidi100_temp_id, "shop-temp");
        assert_eq!(merged.customer_name.as_deref(), Some("global-customer"));
        assert_eq!(merged.exp_type.as_deref(), Some("1"));
        assert_eq!(merged.kuaidi100_partner_id, "global-partner");
    }

    fn sender(name: &str) -> WaybillSender {
        WaybillSender {
            sender: name.to_string(),
            mobile: format!("{name}-mobile"),
            province_name: format!("{name}-省"),
            city_name: format!("{name}-市"),
            area_name: format!("{name}-区"),
            address: format!("{name}-路1号"),
        }
    }

    #[test]
    fn sender_vendor_beats_shop_beats_platform() {
        let platform = sender("平台");
        let shop = sender("店铺");
        let vendor = sender("供应商");
        assert_eq!(resolve_sender(&platform, None, None), platform);
        assert_eq!(resolve_sender(&platform, Some(&shop), None), shop);
        assert_eq!(
            resolve_sender(&platform, Some(&shop), Some(&vendor)),
            vendor
        );
    }

    #[test]
    fn sender_blank_fields_fall_back_per_field() {
        let platform = sender("平台");
        let mut shop = sender("店铺");
        shop.mobile = String::new();
        shop.address = "  ".to_string();
        let resolved = resolve_sender(&platform, Some(&shop), None);
        assert_eq!(resolved.sender, "店铺");
        assert_eq!(resolved.mobile, "平台-mobile");
        assert_eq!(resolved.address, "平台-路1号");
    }

    #[test]
    fn parse_sender_info_reads_ship_info_json() {
        let parsed = parse_sender_info(Some(
            r#"{"sender":"张三","mobile":"13800000000","provinceName":"山东省","cityName":"青岛市","areaName":"市南区","address":"香港中路1号"}"#,
        ))
        .unwrap();
        assert_eq!(parsed.sender, "张三");
        assert_eq!(parsed.province_name, "山东省");
        assert_eq!(parsed.address, "香港中路1号");
        assert!(parse_sender_info(None).is_none());
        assert!(parse_sender_info(Some("")).is_none());
        assert!(parse_sender_info(Some("not-json")).is_none());
    }
}
