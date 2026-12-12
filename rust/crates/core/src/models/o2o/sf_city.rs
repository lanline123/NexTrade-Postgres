//! 顺丰同城配送（carrier_type=3）纯逻辑层：平台配置解析、呼叫门禁判定、
//! 顺丰状态映射与回调幂等判定。无 IO，单测覆盖判定分支。
//!
//! 来源：原版有 v5.8.67（v6 迁移 `V20261202_1139__v5_8_67_sf_delivery`：
//! `shop_sf_delivery_config` 店铺级配置、`delivery_order.sf_*` 列、
//! 平台配置键 `sfDelivery*`、carrierType=3）。顺丰 API 客户端不在 v6
//! 可见源码，本域请求/签名结构按顺丰同城开放平台公开协议自研
//! （见 services::o2o::sf_city），未经真实商户凭据联调。

use serde::{Deserialize, Serialize};

/// 平台配置键（照 v6 迁移种子）。
pub const CFG_ENABLED: &str = "sfDeliveryEnabled";
pub const CFG_DEV_ID: &str = "sfDeliveryDevId";
pub const CFG_DEV_KEY: &str = "sfDeliveryDevKey";
pub const CFG_API_URL: &str = "sfDeliveryApiUrl";
pub const CFG_REMARK: &str = "sfDeliveryRemark";
pub const CFG_SUPPLIER_ID: &str = "sfDeliverySupplierId";
pub const PLATFORM_CFG_CODES: [&str; 6] = [
    CFG_ENABLED,
    CFG_DEV_ID,
    CFG_DEV_KEY,
    CFG_API_URL,
    CFG_REMARK,
    CFG_SUPPLIER_ID,
];

/// 顺丰同城开放平台生产网关（配置 `sfDeliveryApiUrl` 可覆盖，如沙箱）。
pub const DEFAULT_API_URL: &str = "https://openic.sf-express.com";

/// 平台级顺丰配置（config 表六键解析结果；dev_key 为凭据，禁止回显明文）。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SfPlatformConfig {
    pub enabled: bool,
    pub dev_id: String,
    pub dev_key: String,
    pub api_url: String,
    pub remark: String,
    pub supplier_id: String,
}

impl SfPlatformConfig {
    /// 由 config 表 (biz_code, biz_val) 行解析；缺失键按关闭/空处理（fail-closed）。
    #[must_use]
    pub fn parse(rows: &[(String, String)]) -> Self {
        let get = |code: &str| -> String {
            rows.iter()
                .find(|(c, _)| c == code)
                .map(|(_, v)| v.trim().to_string())
                .unwrap_or_default()
        };
        Self {
            enabled: matches!(get(CFG_ENABLED).as_str(), "1" | "true" | "TRUE"),
            dev_id: get(CFG_DEV_ID),
            dev_key: get(CFG_DEV_KEY),
            api_url: get(CFG_API_URL),
            remark: get(CFG_REMARK),
            supplier_id: get(CFG_SUPPLIER_ID),
        }
    }

    /// 实际网关：配置覆盖优先，空则生产网关；去尾斜杠。
    #[must_use]
    pub fn gateway(&self) -> String {
        let raw = self.api_url.trim().trim_end_matches('/');
        if raw.is_empty() {
            DEFAULT_API_URL.to_string()
        } else {
            raw.to_string()
        }
    }

    /// 凭据是否齐备（dev_id + dev_key 均非空）。
    #[must_use]
    pub fn has_credentials(&self) -> bool {
        !self.dev_id.trim().is_empty() && !self.dev_key.trim().is_empty()
    }
}

/// 店铺级顺丰配置的门禁相关快照（仓储行投影，避免 core 逻辑依赖实体全字段）。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SfShopGate {
    /// 店铺是否启用顺丰运力（shop_sf_delivery_config.enabled）。
    pub enabled: bool,
    /// 绑定状态：0未开通 1已开通 2不可用 3审核中 4提交中。
    pub bind_status: i32,
    /// 顺丰店铺ID（发单 shop_id）。
    pub sf_shop_id: String,
}

/// 呼叫门禁拒绝原因（明确关闭提示，不报错崩溃；文案可直接回前端）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SfGateReject {
    /// 平台总开关关闭。
    PlatformDisabled,
    /// 平台凭据未配置。
    NoCredentials,
    /// 店铺未启用顺丰运力（无配置行或 enabled=0）。
    ShopDisabled,
    /// 店铺未开通/不可用（bind_status != 1 或 sf_shop_id 为空）。
    ShopNotBound,
}

impl SfGateReject {
    #[must_use]
    pub fn message(self) -> &'static str {
        match self {
            Self::PlatformDisabled => "顺丰同城配送未启用（平台总开关关闭），请联系平台管理员开启",
            Self::NoCredentials => "顺丰同城配送未配置开发者凭据（devId/devKey），暂不可呼叫骑手",
            Self::ShopDisabled => "本店未启用顺丰同城配送，请先在配送设置中开启",
            Self::ShopNotBound => "本店顺丰同城尚未开通或不可用（门店未绑定/审核未通过），暂不可呼叫骑手",
        }
    }
}

/// 呼叫门禁：平台开关 → 凭据 → 店铺启用 → 店铺开通，任一不满足即拒绝。
/// `shop=None` 表示店铺无配置行，等同未启用。
pub fn check_call_gate(
    platform: &SfPlatformConfig,
    shop: Option<&SfShopGate>,
) -> Result<(), SfGateReject> {
    if !platform.enabled {
        return Err(SfGateReject::PlatformDisabled);
    }
    if !platform.has_credentials() {
        return Err(SfGateReject::NoCredentials);
    }
    let Some(shop) = shop else {
        return Err(SfGateReject::ShopDisabled);
    };
    if !shop.enabled {
        return Err(SfGateReject::ShopDisabled);
    }
    if shop.bind_status != 1 || shop.sf_shop_id.trim().is_empty() {
        return Err(SfGateReject::ShopNotBound);
    }
    Ok(())
}

/// 本地呼叫状态（delivery_order.sf_call_state，照 v6 列注释）。
pub mod call_state {
    pub const NONE: i32 = 0;
    pub const CALLING: i32 = 1;
    pub const ACCEPTED: i32 = 2;
    pub const CANCELLED: i32 = 3;
}

/// 顺丰订单状态原始码 → 本地派送单状态（delivery_order.status：
/// 10待派发 20待取货 30配送中 40已完成 50已取消）与推进秩。
///
/// ⚠️ 自研映射（顺丰 API 客户端不在 v6 可见源码）：原始码按顺丰同城
/// 开放平台公开协议常见口径——1已下单/待接单、2已接单、3已到店、
/// 4已取货、5配送中、6已送达、7已取消、8异常。真实联调时以商户
/// 开发者中心该应用的回调状态码表为准校准本表（单点修改）。
#[must_use]
pub fn sf_status_rank(sf_status: i32) -> Option<i32> {
    match sf_status {
        1 => Some(1),
        2 => Some(2),
        3 => Some(3),
        4 => Some(4),
        5 => Some(5),
        6 => Some(6),
        7 => Some(6), // 已取消为终态，与已送达同秩（终态互斥由幂等判定兜底）
        8 => Some(0), // 异常不推进秩，仅记录 sf_ex_*
        _ => None,
    }
}

/// 顺丰状态是否为终态（已送达/已取消）。
#[must_use]
pub fn sf_status_is_terminal(sf_status: i32) -> bool {
    matches!(sf_status, 6 | 7)
}

/// 顺丰状态 → 本地派送单状态；异常/未知码返回 None（不推进本地状态）。
#[must_use]
pub fn local_status_of(sf_status: i32) -> Option<i32> {
    match sf_status {
        1 => Some(10),
        2 | 3 => Some(20),
        4 | 5 => Some(30),
        6 => Some(40),
        7 => Some(50),
        _ => None,
    }
}

/// 回调幂等判定结果。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CallbackDecision {
    /// 应用本次回调（推进状态/记录字段）。
    Apply,
    /// 重复或过期回调：不重复推进，仍回成功应答（平台停止重试）。
    Duplicate,
}

/// 回调幂等判定（纯函数，仓储层另以 SQL 守卫做并发兜底）：
/// - 已落终态（sf_status 终态）后一切回调均 Duplicate（终态不回退、不互转）；
/// - 非终态回调 push_time 不晚于已应用的 sf_push_time → Duplicate（重复/乱序）；
/// - 新状态秩低于当前秩 → Duplicate（状态不回退；异常码秩 0 只在
///   push_time 更新时放行记录，不推进本地状态）；
/// - 其余 Apply。
#[must_use]
pub fn decide_callback(
    current_sf_status: Option<i32>,
    current_push_time: Option<i64>,
    incoming_sf_status: i32,
    incoming_push_time: i64,
) -> CallbackDecision {
    if let Some(cur) = current_sf_status {
        if sf_status_is_terminal(cur) {
            return CallbackDecision::Duplicate;
        }
    }
    if !sf_status_is_terminal(incoming_sf_status) {
        if let Some(applied) = current_push_time {
            if incoming_push_time <= applied {
                return CallbackDecision::Duplicate;
            }
        }
    }
    if let (Some(cur), Some(new_rank)) = (
        current_sf_status.and_then(sf_status_rank),
        sf_status_rank(incoming_sf_status),
    ) {
        // 异常码（秩 0）不算回退：放行记录异常详情。
        if new_rank != 0 && new_rank < cur {
            return CallbackDecision::Duplicate;
        }
    }
    CallbackDecision::Apply
}

/// admin 店铺顺丰配置保存入参（camelCase 对齐前端）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SfShopConfigSaveParam {
    pub shop_id: Option<i32>,
    pub enabled: Option<i32>,
    pub sf_shop_id: Option<String>,
    pub sf_shop_name: Option<String>,
    pub sf_shop_type: Option<i32>,
    pub product_type: Option<i32>,
    pub bind_status: Option<i32>,
    pub bind_remark: Option<String>,
    pub out_shop_id: Option<String>,
    pub submitted_shop_name: Option<String>,
    pub submitted_city_name: Option<String>,
    pub submitted_address: Option<String>,
    pub submitted_longitude: Option<String>,
    pub submitted_latitude: Option<String>,
    pub submitted_contact_name: Option<String>,
    pub submitted_contact_phone: Option<String>,
}

/// admin 平台顺丰配置保存入参；dev_key 为空表示不修改已存凭据
/// （回显脱敏，禁止把脱敏值写回——服务层以空串判定保留）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SfPlatformConfigSaveParam {
    pub enabled: Option<i32>,
    pub dev_id: Option<String>,
    pub dev_key: Option<String>,
    pub api_url: Option<String>,
    pub remark: Option<String>,
    pub supplier_id: Option<String>,
}

/// 呼叫/取消/查状态入参：以本地派送单为锚（deliveryOrderId 优先，
/// 或商城 orderId 解析其 type=1 派送单）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SfCallParam {
    pub delivery_order_id: Option<i32>,
    pub order_id: Option<i32>,
    /// 取消原因码（取消接口可选）。
    pub cancel_code: Option<i32>,
    /// 取消原因文案（取消接口可选）。
    pub cancel_reason: Option<String>,
}

/// 呼叫结果回显。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SfCallResult {
    pub delivery_order_id: i32,
    pub carrier_type: i32,
    pub sf_order_id: Option<String>,
    pub sf_bill_id: Option<String>,
    pub sf_status: Option<i32>,
    pub sf_call_state: Option<i32>,
    pub sf_fee: Option<String>,
    pub sf_distance: Option<i32>,
    pub message: String,
}

/// 顺丰状态原始码 → 中文文案（与 `sf_status_rank` 同表，联调校准点）。
#[must_use]
pub fn sf_status_label(sf_status: Option<i32>) -> &'static str {
    match sf_status {
        Some(1) => "已下单待接单",
        Some(2) => "骑手已接单",
        Some(3) => "骑手已到店",
        Some(4) => "骑手已取货",
        Some(5) => "配送中",
        Some(6) => "已送达",
        Some(7) => "已取消",
        Some(8) => "配送异常",
        Some(_) => "未知状态",
        None => "未呼叫",
    }
}

/// 本地呼叫状态文案（`sf_call_state`）。
#[must_use]
pub fn sf_call_state_label(sf_call_state: Option<i32>) -> &'static str {
    match sf_call_state {
        Some(call_state::CALLING) => "发单中",
        Some(call_state::ACCEPTED) => "已受理",
        Some(call_state::CANCELLED) => "已取消",
        _ => "未呼叫",
    }
}

/// admin 订单顺丰状态回显（FIX2-B 补 VO：`delivery_order.sf_*` 下发 +
/// 门禁判定，前端据此置灰呼叫按钮并展示明确原因；不含任何凭据明文）。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SfOrderStatusVO {
    /// 是否存在 type=1 派送单（false 时其余派送字段为空，按钮全置灰）。
    pub has_delivery_order: bool,
    pub delivery_order_id: Option<i32>,
    pub delivery_order_sn: Option<String>,
    pub order_id: Option<i32>,
    pub shop_id: Option<i32>,
    /// 本地派送单状态（10待派发 20待取货 30配送中 40已完成 50已取消）。
    pub delivery_status: Option<i32>,
    pub carrier_type: Option<i32>,
    pub sf_order_id: Option<String>,
    pub sf_bill_id: Option<String>,
    pub sf_status: Option<i32>,
    pub sf_status_label: String,
    pub sf_call_state: Option<i32>,
    pub sf_call_state_label: String,
    pub sf_fee: Option<String>,
    pub sf_distance: Option<i32>,
    /// 平台总开关 / 凭据是否齐备 / 本店启用 / 本店开通状态。
    pub platform_enabled: bool,
    pub credentials_configured: bool,
    pub shop_enabled: bool,
    pub shop_bind_status: Option<i32>,
    /// 门禁是否放行呼叫；不放行时 `gate_reason` 为可直接展示的文案。
    pub can_call: bool,
    pub gate_reason: Option<String>,
    /// 已受理且未终态才可取消 / 查状态（前端置灰口径，后端仍复核）。
    pub can_cancel: bool,
    pub can_query: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn platform(enabled: bool, creds: bool) -> SfPlatformConfig {
        SfPlatformConfig {
            enabled,
            dev_id: if creds { "12345".into() } else { String::new() },
            dev_key: if creds { "secret".into() } else { String::new() },
            ..Default::default()
        }
    }

    fn shop(enabled: bool, bind: i32) -> SfShopGate {
        SfShopGate {
            enabled,
            bind_status: bind,
            sf_shop_id: "SF-SHOP-1".into(),
        }
    }

    #[test]
    fn gate_rejects_when_platform_disabled_or_no_credentials() {
        assert_eq!(
            check_call_gate(&platform(false, true), Some(&shop(true, 1))),
            Err(SfGateReject::PlatformDisabled)
        );
        assert_eq!(
            check_call_gate(&platform(true, false), Some(&shop(true, 1))),
            Err(SfGateReject::NoCredentials)
        );
        // 无配置行（种子默认关）同样走关闭提示而非崩溃。
        let empty = SfPlatformConfig::parse(&[]);
        assert_eq!(
            check_call_gate(&empty, None),
            Err(SfGateReject::PlatformDisabled)
        );
    }

    #[test]
    fn gate_rejects_shop_disabled_or_unbound() {
        let p = platform(true, true);
        assert_eq!(check_call_gate(&p, None), Err(SfGateReject::ShopDisabled));
        assert_eq!(
            check_call_gate(&p, Some(&shop(false, 1))),
            Err(SfGateReject::ShopDisabled)
        );
        for bind in [0, 2, 3, 4] {
            assert_eq!(
                check_call_gate(&p, Some(&shop(true, bind))),
                Err(SfGateReject::ShopNotBound)
            );
        }
        let mut no_id = shop(true, 1);
        no_id.sf_shop_id = "  ".into();
        assert_eq!(
            check_call_gate(&p, Some(&no_id)),
            Err(SfGateReject::ShopNotBound)
        );
        assert_eq!(check_call_gate(&p, Some(&shop(true, 1))), Ok(()));
    }

    #[test]
    fn platform_config_parse_and_gateway() {
        let rows = vec![
            (CFG_ENABLED.to_string(), "1".to_string()),
            (CFG_API_URL.to_string(), "https://sandbox.example.com/".to_string()),
        ];
        let cfg = SfPlatformConfig::parse(&rows);
        assert!(cfg.enabled);
        assert_eq!(cfg.gateway(), "https://sandbox.example.com");
        assert_eq!(SfPlatformConfig::default().gateway(), DEFAULT_API_URL);
    }

    #[test]
    fn callback_idempotent_duplicate_and_out_of_order() {
        // 首次回调应用。
        assert_eq!(decide_callback(None, None, 2, 100), CallbackDecision::Apply);
        // 同 push_time 重复投递不重复推进。
        assert_eq!(
            decide_callback(Some(2), Some(100), 2, 100),
            CallbackDecision::Duplicate
        );
        // 乱序旧回调丢弃。
        assert_eq!(
            decide_callback(Some(4), Some(200), 2, 150),
            CallbackDecision::Duplicate
        );
        // 状态回退（push_time 更新但秩更低）丢弃。
        assert_eq!(
            decide_callback(Some(4), Some(200), 2, 300),
            CallbackDecision::Duplicate
        );
        // 正常推进。
        assert_eq!(
            decide_callback(Some(2), Some(100), 4, 200),
            CallbackDecision::Apply
        );
        // 异常码放行记录、不算回退。
        assert_eq!(
            decide_callback(Some(4), Some(100), 8, 200),
            CallbackDecision::Apply
        );
    }

    #[test]
    fn callback_terminal_never_reopens() {
        // 已送达后取消回调不互转；已取消后送达回调不复活。
        assert_eq!(
            decide_callback(Some(6), Some(100), 7, 999),
            CallbackDecision::Duplicate
        );
        assert_eq!(
            decide_callback(Some(7), Some(100), 6, 999),
            CallbackDecision::Duplicate
        );
        // 终态回调本身不受 push_time 守卫拦截（先到终态者胜）。
        assert_eq!(
            decide_callback(Some(5), Some(500), 6, 400),
            CallbackDecision::Apply
        );
    }

    #[test]
    fn status_mapping() {
        assert_eq!(local_status_of(1), Some(10));
        assert_eq!(local_status_of(2), Some(20));
        assert_eq!(local_status_of(5), Some(30));
        assert_eq!(local_status_of(6), Some(40));
        assert_eq!(local_status_of(7), Some(50));
        assert_eq!(local_status_of(8), None);
        assert_eq!(local_status_of(99), None);
    }

    #[test]
    fn status_labels_cover_call_and_sf_codes() {
        assert_eq!(sf_status_label(None), "未呼叫");
        assert_eq!(sf_status_label(Some(5)), "配送中");
        assert_eq!(sf_status_label(Some(99)), "未知状态");
        assert_eq!(sf_call_state_label(Some(call_state::ACCEPTED)), "已受理");
        assert_eq!(sf_call_state_label(None), "未呼叫");
        // VO 序列化为 camelCase 且不含凭据字段。
        let vo = SfOrderStatusVO {
            has_delivery_order: true,
            can_call: false,
            gate_reason: Some(SfGateReject::NoCredentials.message().to_string()),
            ..Default::default()
        };
        let json = serde_json::to_value(&vo).unwrap();
        assert_eq!(json["hasDeliveryOrder"], true);
        assert_eq!(json["canCall"], false);
        assert!(json.get("devKey").is_none());
    }
}
