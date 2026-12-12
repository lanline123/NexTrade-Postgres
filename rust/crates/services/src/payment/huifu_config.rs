//! 汇付斗拱设置服务（payment::huifu_config，2 个管理端端点）。
//!
//! GET  `huifuSettings` / POST `saveHuifu`。
//! biz_code 与字段 camelCase 属性同名（Java `SettingsEnum`）；敏感字段
//! `huifuRsaPrivateKey` / `huifuPublicKey` 中段掩码，掩码未变不回写。
//! 默认值按 `SettingsEnum`：huifuProfitSharingEnabled=0、huifuDelayAcctEnabled=0、
//! huifuProfitSharingMaxRatio=20.00、huifuProfitSharingRuleOrigin=01。

use std::sync::Arc;

use serde_json::Value;

use nextrade_core::models::payment::apple_pay_config::{
    load_settings, pick_updates, SettingsField, SettingsSpec,
};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 汇付设置字段（与 Java `HuifuSettingsVO` 一致）。
pub const HUIFU_FIELDS: &[SettingsField] = &[
    SettingsField { json: "useHuifu", biz: "useHuifu", default: None },
    SettingsField { json: "huifuSysId", biz: "huifuSysId", default: None },
    SettingsField { json: "huifuProductId", biz: "huifuProductId", default: None },
    SettingsField { json: "huifuMerchantId", biz: "huifuMerchantId", default: None },
    SettingsField { json: "huifuRsaPrivateKey", biz: "huifuRsaPrivateKey", default: None },
    SettingsField { json: "huifuPublicKey", biz: "huifuPublicKey", default: None },
    SettingsField { json: "huifuGateway", biz: "huifuGateway", default: None },
    SettingsField { json: "huifuProfitSharingEnabled", biz: "huifuProfitSharingEnabled", default: Some("0") },
    SettingsField { json: "huifuDelayAcctEnabled", biz: "huifuDelayAcctEnabled", default: Some("0") },
    SettingsField { json: "huifuProfitSharingNotifyUrl", biz: "huifuProfitSharingNotifyUrl", default: None },
    SettingsField { json: "huifuProfitSharingMaxRatio", biz: "huifuProfitSharingMaxRatio", default: Some("20.00") },
    SettingsField { json: "huifuProfitSharingRuleOrigin", biz: "huifuProfitSharingRuleOrigin", default: Some("01") },
    SettingsField { json: "huifuHostingProjectId", biz: "huifuHostingProjectId", default: None },
    // 延时分账确认接口路径（联调后配置；空 = 确认未接通、明确报错）
    SettingsField { json: "huifuDelayConfirmPath", biz: "huifuDelayConfirmPath", default: None },
];

/// 汇付设置规格。
pub const HUIFU_SPEC: SettingsSpec = SettingsSpec {
    fields: HUIFU_FIELDS,
    masked: &["huifuRsaPrivateKey", "huifuPublicKey"],
    derived_arrays: &[],
};

pub struct HuifuConfigService {
    repos: Arc<Repositories>,
}

impl HuifuConfigService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// `GET /adminapi/setting/config/huifuSettings`：读取汇付设置。
    pub async fn get_settings(&self) -> Result<Value> {
        let codes: Vec<&str> = HUIFU_SPEC.fields.iter().map(|f| f.biz).collect();
        let rows = self.repos.payment.huifu_config.load(&codes).await?;
        Ok(Value::Object(load_settings(&HUIFU_SPEC, &rows)))
    }

    /// `POST /adminapi/setting/config/saveHuifu`：保存汇付设置（部分更新）。
    pub async fn save_settings(&self, payload: &Value) -> Result<()> {
        if payload.as_object().is_none() {
            return Err(Error::Validation("参数缺失".into()));
        }
        let current = self.get_settings().await?;
        // 硬守卫（FIX2-C）：延时分账确认通道未接通（确认路径为空）时
        // 拒绝开启延迟入账——开启即冻结店铺资金，无确认入口放出即成
        // 死账；联调完成并配置 huifuDelayConfirmPath 后才可开启。
        validate_delay_enable(payload, &current)?;
        let empty = serde_json::Map::new();
        let current_masked = current.as_object().unwrap_or(&empty);
        let updates = pick_updates(&HUIFU_SPEC, payload, current_masked);
        let changed: Vec<String> = updates.iter().map(|(c, _)| c.clone()).collect();
        for (biz_code, biz_val) in updates {
            self.repos
                .payment
                .huifu_config
                .upsert(&biz_code, &biz_val)
                .await?;
        }
        crate::identity::admin_log::record_config_save_best_effort(
            &self.repos,
            "admin",
            0,
            "保存汇付天下支付设置",
            "/setting/config/saveHuifu",
            &changed,
        )
        .await;
        Ok(())
    }
}

/// 延时分账开启校验（纯函数）：合并 payload 与当前值后的生效值
/// `huifuDelayAcctEnabled=1` 且 `huifuDelayConfirmPath` 为空 ⇒ 拒绝。
/// 关闭延时、或同批填好确认路径再开启，均放行。
///
/// # Errors
/// 确认通道未接通却开启延迟入账时返回业务错误 1001。
pub fn validate_delay_enable(payload: &Value, current: &Value) -> Result<()> {
    let pick = |key: &str| -> String {
        payload
            .get(key)
            .or_else(|| current.get(key))
            .map(|v| match v {
                Value::String(s) => s.trim().to_string(),
                Value::Number(n) => n.to_string(),
                Value::Bool(b) => i32::from(*b).to_string(),
                _ => String::new(),
            })
            .unwrap_or_default()
    };
    if pick("huifuDelayAcctEnabled") == "1" && pick("huifuDelayConfirmPath").is_empty() {
        return Err(Error::biz(
            1001,
            "汇付延迟入账确认通道未接通：请先完成延时分账确认接口联调并配置确认接口路径（huifuDelayConfirmPath），再开启延迟入账；未接通前开启会冻结店铺资金且无法放出",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use nextrade_core::models::payment::apple_pay_config::mask_middle_half;

    #[test]
    fn masked_fields_are_not_overwritten_when_unchanged() {
        let current = serde_json::json!({"huifuRsaPrivateKey": "ab****gh"});
        let payload = serde_json::json!({
            "huifuRsaPrivateKey": "ab****gh",
            "huifuSysId": "SYS1",
        });
        let updates = pick_updates(&HUIFU_SPEC, &payload, current.as_object().unwrap());
        assert_eq!(updates, vec![("huifuSysId".to_string(), "SYS1".to_string())]);
    }

    #[test]
    fn defaults_match_settings_enum() {
        let out = load_settings(&HUIFU_SPEC, &std::collections::HashMap::new());
        assert_eq!(out["huifuProfitSharingEnabled"], Value::String("0".into()));
        assert_eq!(out["huifuDelayAcctEnabled"], Value::String("0".into()));
        assert_eq!(out["huifuProfitSharingMaxRatio"], Value::String("20.00".into()));
        assert_eq!(out["huifuProfitSharingRuleOrigin"], Value::String("01".into()));
        assert_eq!(out["huifuSysId"], Value::Null);
    }

    #[test]
    fn delay_enable_rejected_without_confirm_path() {
        let current = serde_json::json!({"huifuDelayAcctEnabled": "0", "huifuDelayConfirmPath": null});
        // 无确认路径开启 → 拒绝（数字/字符串两种形态）
        assert!(validate_delay_enable(&serde_json::json!({"huifuDelayAcctEnabled": 1}), &current).is_err());
        assert!(validate_delay_enable(&serde_json::json!({"huifuDelayAcctEnabled": "1"}), &current).is_err());
        // 同批填路径开启 → 放行；关闭 → 放行；不涉及延时字段 → 放行
        assert!(validate_delay_enable(
            &serde_json::json!({"huifuDelayAcctEnabled": 1, "huifuDelayConfirmPath": "/v2/confirm"}),
            &current,
        )
        .is_ok());
        assert!(validate_delay_enable(&serde_json::json!({"huifuDelayAcctEnabled": 0}), &current).is_ok());
        assert!(validate_delay_enable(&serde_json::json!({"huifuSysId": "S"}), &current).is_ok());
        // 存量已开但路径被清空 → 同样拒绝（防绕过）
        let opened = serde_json::json!({"huifuDelayAcctEnabled": "1", "huifuDelayConfirmPath": "/v2/confirm"});
        assert!(validate_delay_enable(&serde_json::json!({"huifuDelayConfirmPath": ""}), &opened).is_err());
    }

    #[test]
    fn masking_helper_shared() {
        assert_eq!(mask_middle_half(Some("abcdefgh")), Some("ab****gh".into()));
    }
}
