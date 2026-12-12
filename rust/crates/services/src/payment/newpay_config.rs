//! 新聚合支付设置服务（payment::newpay_config，我方新增）：易支付 / 码支付 / 支付宝当面付。
//!
//! 三组管理端端点（GET `{name}Settings` / POST `save{Name}`，platform_only）：
//! - 易支付：`epaySettings` / `saveEpay`，敏感字段 `epayKey` 中段掩码；
//! - 码支付：`codepaySettings` / `saveCodepay`，敏感字段 `codepayKey` 中段掩码；
//! - 当面付：`alipayF2fSettings` / `saveAlipayF2f`，敏感字段
//!   `alipayF2fPrivateKey` 中段掩码（公钥不掩码）。
//!
//! 存储走通用 `config` 表仓储（`repos.system.config_basic`：读 `find_by_codes`、
//! 写 `save_code` 先删后插），字段规格复用
//! [`nextrade_core::models::payment::apple_pay_config`] 的 Settings 引擎
//! （掩码未变不回写）。子方式开关默认 `1`（与 yabanpay 子开关口径一致，
//! 管理员保存设置时落库）。

use std::collections::HashMap;
use std::sync::Arc;

use serde_json::Value;

use nextrade_core::models::payment::apple_pay_config::{
    load_settings, pick_updates, SettingsField, SettingsSpec,
};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 易支付设置字段。
pub const EPAY_FIELDS: &[SettingsField] = &[
    SettingsField { json: "useEpay", biz: "useEpay", default: Some("0") },
    SettingsField { json: "useEpayAlipay", biz: "useEpayAlipay", default: Some("1") },
    SettingsField { json: "useEpayWechat", biz: "useEpayWechat", default: Some("1") },
    SettingsField { json: "useEpayQq", biz: "useEpayQq", default: Some("1") },
    SettingsField { json: "epayGatewayUrl", biz: "epayGatewayUrl", default: None },
    SettingsField { json: "epayPid", biz: "epayPid", default: None },
    SettingsField { json: "epayKey", biz: "epayKey", default: None },
];

/// 易支付设置规格。
pub const EPAY_SPEC: SettingsSpec = SettingsSpec {
    fields: EPAY_FIELDS,
    masked: &["epayKey"],
    derived_arrays: &[],
};

/// 码支付设置字段。
pub const CODEPAY_FIELDS: &[SettingsField] = &[
    SettingsField { json: "useCodepay", biz: "useCodepay", default: Some("0") },
    SettingsField { json: "useCodepayAlipay", biz: "useCodepayAlipay", default: Some("1") },
    SettingsField { json: "useCodepayWechat", biz: "useCodepayWechat", default: Some("1") },
    SettingsField { json: "useCodepayQq", biz: "useCodepayQq", default: Some("1") },
    SettingsField { json: "codepayGatewayUrl", biz: "codepayGatewayUrl", default: None },
    SettingsField { json: "codepayId", biz: "codepayId", default: None },
    SettingsField { json: "codepayKey", biz: "codepayKey", default: None },
    SettingsField { json: "codepayQueryUrl", biz: "codepayQueryUrl", default: None },
];

/// 码支付设置规格。
pub const CODEPAY_SPEC: SettingsSpec = SettingsSpec {
    fields: CODEPAY_FIELDS,
    masked: &["codepayKey"],
    derived_arrays: &[],
};

/// 支付宝当面付设置字段（与网站支付的 `alipay*` 完全独立）。
pub const ALIPAY_F2F_FIELDS: &[SettingsField] = &[
    SettingsField { json: "useAlipayF2f", biz: "useAlipayF2f", default: Some("0") },
    SettingsField { json: "alipayF2fAppid", biz: "alipayF2fAppid", default: None },
    SettingsField { json: "alipayF2fPrivateKey", biz: "alipayF2fPrivateKey", default: None },
    SettingsField { json: "alipayF2fPublicKey", biz: "alipayF2fPublicKey", default: None },
    SettingsField { json: "alipayF2fSellerId", biz: "alipayF2fSellerId", default: None },
];

/// 支付宝当面付设置规格。
pub const ALIPAY_F2F_SPEC: SettingsSpec = SettingsSpec {
    fields: ALIPAY_F2F_FIELDS,
    masked: &["alipayF2fPrivateKey"],
    derived_arrays: &[],
};

/// 三组设置的共用读写（规格驱动）。
struct SettingsStore {
    repos: Arc<Repositories>,
}

impl SettingsStore {
    async fn get(&self, spec: &SettingsSpec) -> Result<Value> {
        let codes: Vec<&str> = spec.fields.iter().map(|f| f.biz).collect();
        let rows: HashMap<String, Option<String>> = self
            .repos
            .system
            .config_basic
            .find_by_codes(&codes)
            .await?
            .into_iter()
            .map(|(k, v)| (k, Some(v)))
            .collect();
        Ok(Value::Object(load_settings(spec, &rows)))
    }

    async fn save(
        &self,
        spec: &SettingsSpec,
        payload: &Value,
        summary: &str,
        biz_id: &str,
    ) -> Result<()> {
        if payload.as_object().is_none() {
            return Err(Error::Validation("参数缺失".into()));
        }
        let current = self.get(spec).await?;
        let empty = serde_json::Map::new();
        let current_masked = current.as_object().unwrap_or(&empty);
        let updates = pick_updates(spec, payload, current_masked);
        let changed: Vec<String> = updates.iter().map(|(c, _)| c.clone()).collect();
        for (biz_code, biz_val) in updates {
            self.repos
                .system
                .config_basic
                .save_code(&biz_code, &biz_val)
                .await?;
        }
        crate::identity::admin_log::record_config_save_best_effort(
            &self.repos,
            "admin",
            0,
            summary,
            biz_id,
            &changed,
        )
        .await;
        Ok(())
    }
}

/// 易支付设置服务。
pub struct EpayConfigService {
    store: SettingsStore,
}

impl EpayConfigService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { store: SettingsStore { repos } }
    }

    /// `GET /adminapi/setting/config/epaySettings`。
    pub async fn get_settings(&self) -> Result<Value> {
        self.store.get(&EPAY_SPEC).await
    }

    /// `POST /adminapi/setting/config/saveEpay`。
    pub async fn save_settings(&self, payload: &Value) -> Result<()> {
        self.store
            .save(&EPAY_SPEC, payload, "保存易支付设置", "/setting/config/saveEpay")
            .await
    }
}

/// 码支付设置服务。
pub struct CodepayConfigService {
    store: SettingsStore,
}

impl CodepayConfigService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { store: SettingsStore { repos } }
    }

    /// `GET /adminapi/setting/config/codepaySettings`。
    pub async fn get_settings(&self) -> Result<Value> {
        self.store.get(&CODEPAY_SPEC).await
    }

    /// `POST /adminapi/setting/config/saveCodepay`。
    pub async fn save_settings(&self, payload: &Value) -> Result<()> {
        self.store
            .save(
                &CODEPAY_SPEC,
                payload,
                "保存码支付设置",
                "/setting/config/saveCodepay",
            )
            .await
    }
}

/// 支付宝当面付设置服务。
pub struct AlipayF2fConfigService {
    store: SettingsStore,
}

impl AlipayF2fConfigService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { store: SettingsStore { repos } }
    }

    /// `GET /adminapi/setting/config/alipayF2fSettings`。
    pub async fn get_settings(&self) -> Result<Value> {
        self.store.get(&ALIPAY_F2F_SPEC).await
    }

    /// `POST /adminapi/setting/config/saveAlipayF2f`。
    pub async fn save_settings(&self, payload: &Value) -> Result<()> {
        self.store
            .save(
                &ALIPAY_F2F_SPEC,
                payload,
                "保存支付宝当面付设置",
                "/setting/config/saveAlipayF2f",
            )
            .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use nextrade_core::models::payment::apple_pay_config::mask_middle_half;

    #[test]
    fn epay_key_masked_and_not_rewritten() {
        let mut rows = HashMap::new();
        rows.insert("epayKey".to_string(), Some("abcdefgh".to_string()));
        let out = load_settings(&EPAY_SPEC, &rows);
        assert_eq!(out["epayKey"], Value::String("ab****gh".into()));
        assert_eq!(out["useEpay"], Value::String("0".into()));
        assert_eq!(out["useEpayAlipay"], Value::String("1".into()));
        let current = serde_json::json!({"epayKey": "ab****gh"});
        let payload = serde_json::json!({"epayKey": "ab****gh", "epayPid": "1001"});
        let updates = pick_updates(&EPAY_SPEC, &payload, current.as_object().unwrap());
        assert_eq!(updates, vec![("epayPid".to_string(), "1001".to_string())]);
    }

    #[test]
    fn f2f_private_key_masked_public_key_plain() {
        let mut rows = HashMap::new();
        rows.insert("alipayF2fPrivateKey".to_string(), Some("abcdefgh".to_string()));
        rows.insert("alipayF2fPublicKey".to_string(), Some("pubkey".to_string()));
        let out = load_settings(&ALIPAY_F2F_SPEC, &rows);
        assert_eq!(out["alipayF2fPrivateKey"], Value::String("ab****gh".into()));
        assert_eq!(out["alipayF2fPublicKey"], Value::String("pubkey".into()));
        assert_eq!(mask_middle_half(Some("ab")), Some("*b".into()));
    }

    #[test]
    fn codepay_defaults() {
        let out = load_settings(&CODEPAY_SPEC, &HashMap::new());
        assert_eq!(out["useCodepay"], Value::String("0".into()));
        assert_eq!(out["useCodepayQq"], Value::String("1".into()));
        assert_eq!(out["codepayQueryUrl"], Value::Null);
    }
}
