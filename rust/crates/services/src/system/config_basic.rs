//! 系统配置基础域服务（system::config_basic）。
//!
//! 构造签名固定 `pub fn new(repos: Arc<Repositories>) -> Self`；
//! 仓储访问为扁平命名 `self.repos.system.config_basic`（主会话后续机械重组）。
//!
//! 对应原 Java：
//! - `com.nextrade.service.setting.impl.ConfigServiceImpl`（`getSettings` / `saveConfigSettings`）
//! - `com.nextrade.helper.SettingsHelper`（`get` / `set` / `parse` / 默认值回退）
//! - `com.nextrade.service.setting.ConfigService`（102 个端点背后的用例方法）
//!
//! # 实现模型（为什么不是 102 个方法）
//!
//! Java 的 102 个端点由「每个分组一个强类型 VO/Param + 反射」驱动；本实现把
//! 这份反射结果固化成 `nextrade_core::models::system::config_basic` 里的
//! [`EndpointSpec`] 规格表（846 个字段规格，由 Java 源码机械抽取），服务层只需：
//! - [`ConfigBasicService::get`]：一次 `IN` 查询读齐本组 `biz_code` → 组装 JSON；
//! - [`ConfigBasicService::save`]：从请求体挑出规格表内的字段 → 事务内逐项
//!   「先删后插」（Java `SettingsHelper#set` 的语义）。
//!
//! # 已知缺口（与 Java 的差异，均为**有意记录**的降级）
//!
//! | 端点 | Java | 本实现 |
//! |------|------|--------|
//! | `basicConfig` | 聚合地区表 + `base` 前缀配置 + 存储/敏感字段混淆 | 返回 1001（依赖 region/storage 域） |
//! | `getIcon` | 远程 CSS + Redis 缓存解析图标 | 返回 1001（依赖远程配置） |
//! | `uploadFile` | `LocalStorageService` multipart 落盘 | 返回 1001（multipart/存储未迁移） |
//! | `sendTestEmail` | 真实 SMTP 发信 | 已复用 `system::notify::send_test_email` |
//! | `createPlatformCertificate` | 方法体全部注释（空操作） | 同样返回成功空响应 |
//! | `getAdmin` / `getAdminBase` | 附带 `shopLogo` 域名前缀、`storageUrl`/版本号/开关等计算字段 | 仅返回配置项字段，计算字段缺失 |
//! | `kefuSettings` / `cashierOrderSettings` 的店铺分支 | `shopId > 0` 时走店铺配置/`shop` 表 | 统一走平台 `config` 表（JWT 未签发 `shop_id`） |
//! | `saveOrder` | `afterSalesReasonConfigService.normalizeForSave` | 仅写规格表字段 |
//! | `saveStore` / `saveStoreSelfOperated` | 保存前把若干 JSON 字段重新序列化 | 规格表字段原样保存 |
//! | `saveSearch` | 写 `SEARCH` 聚合 JSON | 规格表字段（`selectSearchType` 等） |
//! | `getLoginProtocolContent` | `SettingsEnum.fromKey` 分支 | 仅支持 3 个协议 code，未知 code 返回 `null`（与 Java default 分支一致） |

use std::sync::Arc;

use serde_json::{Map, Value};
use nextrade_core::models::system::config_basic::{
    build_group, collect_save_pairs, parse_field, EndpointKind,
    EndpointSpec, FieldSpec, ValueType, LOGIN_PROTOCOLS, SERVICE_DATA_ERROR,
};
use nextrade_core::models::identity::admin_log::{changed_field_names, changed_json_field_names};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::system::config_basic::ConfigBasicRepository;
use nextrade_infrastructure::db::Repositories;

/// 系统配置基础域服务。
pub struct ConfigBasicService {
    repos: Arc<Repositories>,
}

impl ConfigBasicService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 本特性仓储（扁平字段命名 `<ctx>_<feature>`）。
    #[must_use]
    pub fn repo(&self) -> &ConfigBasicRepository {
        &self.repos.system.config_basic
    }

    /// 读取一个设置分组 / 特殊 GET 端点。
    ///
    /// 对应 Java `ConfigController` 的 52 个 GET 方法
    /// （`configService.getXxxSettings()` → `getSettings(VO.class)`）。
    ///
    /// # Errors
    /// - 未迁移的聚合端点 → 1001 业务错误
    /// - 数据库失败 → `Error::Database`
    pub async fn get(&self, ep: &EndpointSpec, code: Option<&str>) -> Result<Value> {
        if let Some(message) = placeholder_message(ep.kind) {
            return Err(Error::biz(SERVICE_DATA_ERROR, message));
        }
        match ep.kind {
            EndpointKind::BasicConfig => Ok(self.get_basic_config().await?),
            EndpointKind::IconSettings => Ok(self.get_icon_settings().await?),
            EndpointKind::Group | EndpointKind::SaveReturningVo => {
                let rows = self.load_rows(ep.fields, ep.nested).await?;
                Ok(build_group(ep.fields, ep.nested, &rows))
            }
            EndpointKind::RawConfigByCode => {
                // Java: `code != null ? code : "base"`
                let wanted = code.filter(|c| !c.is_empty()).unwrap_or("base");
                match self.repo().find_by_code(wanted).await? {
                    Some(val) => Ok(serde_json::json!({ "bizCode": wanted, "bizVal": val })),
                    None => Ok(Value::Null),
                }
            }
            EndpointKind::LoginProtocolContent => {
                let Some(code) = code.filter(|c| !c.is_empty()) else {
                    return Ok(Value::Null);
                };
                match login_protocol_index(code) {
                    Some(idx) => {
                        let (_, show_code, content_code) = LOGIN_PROTOCOLS[idx];
                        let rows = self.repo().find_by_codes(&[show_code, content_code]).await?;
                        let get = |c: &str| {
                            rows.iter()
                                .find(|(k, _)| k == c)
                                .map(|(_, v)| v.as_str())
                        };
                        Ok(login_protocol_content_view(
                            code,
                            get(show_code),
                            get(content_code),
                        )
                        .unwrap_or(Value::Null))
                    }
                    None => Ok(Value::Null),
                }
            }
            EndpointKind::CreatePlatformCertificate => Ok(Value::Null),
            _ => Err(Error::biz(
                SERVICE_DATA_ERROR,
                "该端点不是 GET 端点（内部规格表错误）",
            )),
        }
    }

    /// 保存一个设置分组 / 特殊 POST 端点（带 JSON 请求体）。
    ///
    /// 对应 Java `ConfigController` 的 45 个 `@RequestBody` POST 方法
    /// （`configService.saveXxx(param)` → `saveConfigSettings(param)`）。
    ///
    /// 返回保存后的分组 JSON 仅当 `EndpointKind::SaveReturningVo`
    /// （Java `saveGlobalSettings` 返回 `GlobalSettingsVO`），其余返回 `null`。
    ///
    /// # Errors
    /// 数据库失败 → `Error::Database`。
    pub async fn save(&self, ep: &EndpointSpec, body: &Map<String, Value>) -> Result<Value> {
        match ep.kind {
            EndpointKind::LoginProtocolSave => {
                let pairs = self.save_login_protocol(body).await?;
                self.log_config_pairs(ep, &pairs).await;
                Ok(Value::Null)
            }
            EndpointKind::Group | EndpointKind::SaveReturningVo => {
                // 代客下单跨店三方分成（我方新增）：saveOrder 保存前强校验
                // 三方比例（有效值 = 本次提交 ?? 已存值 ?? 规格默认），
                // 任一越界或合计 > 100% 直接拒绝、不落库（用户口径）。
                if ep.path == "/setting/config/saveOrder" {
                    self.validate_proxy_split_rates(body).await?;
                    validate_reschedule_policy(body)?;
                }
                // T1 平台时区：保存前校验（未知时区拒绝不落库），保存后即时生效。
                let tz_change = body
                    .get(nextrade_core::time::PLATFORM_TIMEZONE_CODE)
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|v| !v.is_empty())
                    .map(str::to_string);
                if let Some(tz) = &tz_change {
                    if nextrade_core::time::parse_timezone_offset(tz).is_none() {
                        return Err(Error::biz(
                            SERVICE_DATA_ERROR,
                            "平台时区不合法（示例 Asia/Shanghai 或 UTC+08:00）",
                        ));
                    }
                }
                let pairs = collect_save_pairs(ep.fields, ep.nested, body);
                if !pairs.is_empty() {
                    // 保存前快照已存值算变更字段（只记字段名）；快照失败不
                    // 阻断保存，退化为全部提交字段名。
                    let changed = self.changed_pairs(&pairs).await;
                    self.write_pairs(&pairs).await?;
                    if let Some(tz) = &tz_change {
                        nextrade_core::time::set_platform_timezone(tz);
                    }
                    crate::identity::admin_log::record_config_save_best_effort(
                        &self.repos,
                        "admin",
                        0,
                        ep.summary,
                        ep.path,
                        &changed,
                    )
                    .await;
                }
                if ep.kind == EndpointKind::SaveReturningVo {
                    let rows = self.load_rows(ep.fields, ep.nested).await?;
                    Ok(build_group(ep.fields, ep.nested, &rows))
                } else {
                    Ok(Value::Null)
                }
            }
            _ => Err(Error::biz(
                SERVICE_DATA_ERROR,
                "该端点不是 JSON 请求体的 POST 端点（内部规格表错误）",
            )),
        }
    }

    /// 代客下单跨店三方分成比例保存校验（我方新增，用户 2026-11-21 口径：
    /// 比例平台可自定义、三方合计不得超过 100%，超限拒绝保存）。
    ///
    /// 有效值口径与读配置一致：本次提交值优先，其次已存配置行，
    /// 最后规格默认值（平台 5 / 下单店 5 / 履约店 90）。
    async fn validate_proxy_split_rates(&self, body: &Map<String, Value>) -> Result<()> {
        let stored = self
            .repo()
            .find_by_codes(&[
                "proxyPlatformRate",
                "proxyShopRate",
                "proxyFulfillRate",
            ])
            .await?;
        let stored_map: std::collections::HashMap<String, String> = stored.into_iter().collect();
        let pick = |field: &str, default: &str| -> Option<rust_decimal::Decimal> {
            use std::str::FromStr;
            if let Some(v) = body.get(field) {
                let text = match v {
                    Value::String(s) => s.trim().to_string(),
                    Value::Number(n) => n.to_string(),
                    _ => String::new(),
                };
                if !text.is_empty() {
                    return rust_decimal::Decimal::from_str(&text).ok();
                }
            }
            if let Some(s) = stored_map.get(field) {
                return rust_decimal::Decimal::from_str(s.trim()).ok();
            }
            rust_decimal::Decimal::from_str(default).ok()
        };
        let platform = pick("proxyPlatformRate", "5");
        let shop = pick("proxyShopRate", "5");
        let fulfill = pick("proxyFulfillRate", "90");
        validate_proxy_split_rates(platform, shop, fulfill)
    }

    /// `POST /adminapi/setting/config/sendTestEmail`：发送测试邮件（SMTP）。
    ///
    /// # Errors
    /// 邮箱为空/非法、SMTP 未配置、发送失败。
    pub async fn send_test_email(&self, test_mail_address: Option<&str>) -> Result<()> {
        let to = test_mail_address
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| Error::biz(1001, "测试邮箱不能为空"))?;
        if !to.contains('@') || to.starts_with('@') || to.ends_with('@') {
            return Err(Error::biz(1001, "邮箱地址不正确"));
        }
        crate::system::notify::send_test_email(&self.repos, to).await
    }

    /// 无 JSON 请求体的 POST（Java 方法没有 `@RequestBody`）：
    /// `createPlatformCertificate` / `uploadFile` / `sendTestEmail`。
    ///
    /// # Errors
    /// 数据库失败 → `Error::Database`。
    pub async fn post_without_body(
        &self,
        ep: &EndpointSpec,
        test_mail_address: Option<&str>,
    ) -> Result<Value> {
        match ep.kind {
            // Java `createPlatformCertificate` 方法体全部被注释 → 空操作成功
            EndpointKind::CreatePlatformCertificate => Ok(Value::Null),
            EndpointKind::SendTestEmail => {
                self.send_test_email(test_mail_address).await?;
                Ok(Value::Null)
            }
            EndpointKind::UploadFile => Ok(Value::Null),
            kind => Err(Error::biz(
                SERVICE_DATA_ERROR,
                placeholder_message(kind).unwrap_or("该端点尚未迁移"),
            )),
        }
    }

    /// `GET /adminapi/setting/config/basicConfig`：基础配置聚合（地区列表 + base 前缀配置项 + 存储混淆）。
    pub async fn get_basic_config(&self) -> Result<Value> {
        let (_, countrys) = self
            .repos
            .system
            .region
            .paginate(&nextrade_core::models::system::region::RegionListQuery {
                parent_id: Some(0),
                page: Some(1),
                size: Some(1000),
                ..Default::default()
            })
            .await?;

        let base_rows = self.repo().find_by_code_like("base").await?;
        let mut config_map: serde_json::Map<String, Value> = serde_json::Map::new();
        for (code, val) in base_rows {
            let parsed: Value = serde_json::from_str(&val).unwrap_or_else(|_| Value::String(val));
            config_map.insert(code, parsed);
        }

        const STORAGE_KEYS: [&str; 12] = [
            "storageType",
            "storageLocalUrl",
            "storageOssUrl",
            "storageOssAccessKeyId",
            "storageOssAccessKeySecret",
            "storageOssBucket",
            "storageOssRegion",
            "storageCosUrl",
            "storageCosSecretId",
            "storageCosSecretKey",
            "storageCosBucket",
            "storageCosRegion",
        ];
        let storage_rows = self.repo().find_by_codes(&STORAGE_KEYS).await?;
        let mut storage_map = serde_json::Map::new();
        for (code, val) in storage_rows {
            let masked_val = if code == "storageOssAccessKeySecret" || code == "storageCosSecretKey" {
                mask_secret(&val)
            } else {
                val
            };
            storage_map.insert(code, Value::String(masked_val));
        }
        if !storage_map.is_empty() {
            config_map.insert("storageConfig".to_string(), Value::Object(storage_map));
        }

        let sensitive_keys = [
            ("base_sms", "sms_key_secret"),
            ("base_api_wechat", "wechat_appSecret"),
            ("base_api_mini_program", "wechat_miniProgram_secret"),
            ("base_api_app_pay", "wechat_pay_app_secret"),
            ("base_api_lang", "lang_volcengine_secret"),
        ];
        for (cfg_code, secret_field) in sensitive_keys {
            if let Some(Value::Object(map)) = config_map.get_mut(cfg_code) {
                if let Some(val) = map.get_mut(secret_field) {
                    if let Some(s) = val.as_str() {
                        *val = Value::String(mask_secret(s));
                    }
                }
            }
        }

        Ok(serde_json::json!({
            "countrys": countrys,
            "item": config_map,
        }))
    }

    /// `GET /adminapi/setting/config/getIcon`：图标配置解析。
    /// 读取价格显示配置（生效值：已存配置清洗后，或内置默认）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_price_display(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::price_display::PRICE_DISPLAY_CODE)
            .await?;
        Ok(super::price_display::effective_price_display(stored.as_deref()))
    }

    /// 读取投流配置（生效值：已存配置清洗后，或内置默认）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_ad_settings(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::ad_settings::AD_SETTINGS_CODE)
            .await?;
        Ok(super::ad_settings::effective_ad_settings(stored.as_deref()))
    }

    /// 保存投流配置（清洗后整块 JSON 落 config 表 `adSettings` 行）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_ad_settings(&self, payload: &Value) -> Result<()> {
        let clean = super::ad_settings::sanitize_ad_settings(payload);
        self.save_blob(super::ad_settings::AD_SETTINGS_CODE, &clean, "保存投流配置").await
    }

    /// 保存价格显示配置（清洗后整块 JSON 落 config 表 `priceDisplay` 行）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_price_display(&self, payload: &Value) -> Result<()> {
        let clean = super::price_display::sanitize_price_display(payload);
        self.save_blob(super::price_display::PRICE_DISPLAY_CODE, &clean, "保存价格显示配置").await
    }

    /// 读取已付未发货买家取消直退设置（生效值：已存配置清洗后，
    /// 或内置默认——主开关关、小额免审关、进财务审核队列开）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_paid_cancel_refund(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::paid_cancel_refund::PAID_CANCEL_REFUND_CODE)
            .await?;
        Ok(super::paid_cancel_refund::effective_paid_cancel_refund(
            stored.as_deref(),
        )
        .to_json())
    }

    /// 保存已付未发货买家取消直退设置（清洗后整块 JSON 落 config 表
    /// `paidCancelRefund` 行）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_paid_cancel_refund(&self, payload: &Value) -> Result<()> {
        let clean = super::paid_cancel_refund::sanitize_paid_cancel_refund(payload);
        self.save_blob(super::paid_cancel_refund::PAID_CANCEL_REFUND_CODE, &clean, "保存买家取消退款设置").await
    }

    pub async fn activity_notes(&self) -> Result<Value> {
        let raw = self.repo().find_by_code(super::activity_notes::CODE).await?;
        let data = serde_json::from_str(raw.as_deref().unwrap_or("[]"))
            .map_err(|_| Error::Validation("无法读取活动说明".into()))?;
        super::activity_notes::normalize(data)
    }

    pub async fn save_activity_notes(&self, payload: Value) -> Result<Value> {
        let code = super::activity_notes::CODE;
        let previous = super::activity_notes::normalize(payload["previous"].clone())?;
        let clean = super::activity_notes::normalize(payload["items"].clone())?;
        self.repo().replace_if_current(code, &previous.to_string(), &clean.to_string()).await?;
        crate::identity::admin_log::record_config_save_best_effort(
            &self.repos, "admin", 0, "保存商品活动说明", code, &[code.to_owned()],
        ).await;
        Ok(clean)
    }

    /// 读取购买按钮样式配置（生效值：已存配置清洗后，或内置默认）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_buy_style(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::buy_style::BUY_STYLE_CODE)
            .await?;
        Ok(super::buy_style::effective_buy_style(stored.as_deref()))
    }

    /// 保存购买按钮样式配置（清洗后整块 JSON 落 config 表 `buyStyle` 行）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_buy_style(&self, payload: &Value) -> Result<()> {
        let clean = super::buy_style::sanitize_buy_style(payload);
        self.save_blob(super::buy_style::BUY_STYLE_CODE, &clean, "保存购买按钮样式配置").await
    }

    /// 读取账号安全设置（生效值：已存配置清洗后，或内置默认
    /// ——默认开启、5 次 / 15 分钟，口径见 `account_security` 模块）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_account_security(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::account_security::ACCOUNT_SECURITY_CODE)
            .await?;
        Ok(super::account_security::effective_account_security(stored.as_deref()))
    }

    /// 保存账号安全设置（清洗后整块 JSON 落 config 表 `accountSecurity` 行）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_account_security(&self, payload: &Value) -> Result<()> {
        let clean = super::account_security::sanitize_account_security(payload);
        self.save_blob(super::account_security::ACCOUNT_SECURITY_CODE, &clean, "保存账号安全设置").await
    }

    /// 读取运营代码与验证配置（生效值：已存配置清洗后，或内置默认
    /// ——全部为空串 = 前台零注入）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_ops_code(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::ops_code::OPS_CODE_SETTINGS_CODE)
            .await?;
        Ok(super::ops_code::effective_ops_code(stored.as_deref()))
    }

    /// 保存运营代码与验证配置（严格校验后整块 JSON 落 config 表
    /// `opsCodeSettings` 行；验证文件名非法/文件名与内容只填其一时
    /// 明确报错，不静默丢弃）。
    ///
    /// # Errors
    /// - 字段非法 ⇒ `Error::Validation`（文案指明字段）
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_ops_code(&self, payload: &Value) -> Result<()> {
        let clean = super::ops_code::validate_ops_code(payload)
            .map_err(Error::Validation)?;
        self.save_blob(super::ops_code::OPS_CODE_SETTINGS_CODE, &clean, "保存运营代码与验证配置").await
    }

    /// 读取系统模式配置（我方新增；生效值：已存配置归一化后，或默认 `all`）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_system_mode(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::system_mode::SYSTEM_MODE_CODE)
            .await?;
        Ok(super::system_mode::effective_system_mode(stored.as_deref()))
    }

    /// 保存系统模式配置（归一化后整块 JSON 落 config 表 `systemMode` 行；
    /// 非法 mode 保存为 `all`，不报错，与 buyStyle 回落口径一致）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_system_mode(&self, payload: &Value) -> Result<()> {
        let clean = super::system_mode::sanitize_system_mode(payload);
        self.save_blob(super::system_mode::SYSTEM_MODE_CODE, &clean, "保存系统模式配置").await
    }

    /// 读取平台经营/资金模式配置（原版有·v6.0.1；默认 operate +
    /// store_balance = 现行行为）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_platform_mode(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::platform_mode::PLATFORM_MODE_CODE)
            .await?;
        Ok(super::platform_mode::effective_platform_mode(stored.as_deref()))
    }

    /// 保存平台经营/资金模式（归一化后整块 JSON 落 config 表
    /// `platformModeSettings` 行，version 在现行值上 +1 供前端
    /// 感知切换；模式切换不回溯存量订单，见 platform_mode 文件头）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_platform_mode(&self, payload: &Value) -> Result<()> {
        let current = self.get_platform_mode().await?;
        let mut clean = super::platform_mode::sanitize_platform_mode(payload);
        let next_version = current
            .get("version")
            .and_then(Value::as_i64)
            .unwrap_or(0)
            + 1;
        if let Some(obj) = clean.as_object_mut() {
            obj.insert("version".into(), Value::from(next_version));
        }
        self.save_blob(
            super::platform_mode::PLATFORM_MODE_CODE,
            &clean,
            "保存平台经营/资金模式配置",
        )
        .await
    }

    /// 读取网站字体配置（生效值：已存配置清洗后，或内置默认）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn get_font_settings(&self) -> Result<Value> {
        let stored = self
            .repo()
            .find_by_code(super::font_settings::FONT_SETTINGS_CODE)
            .await?;
        Ok(super::font_settings::effective_font_settings(stored.as_deref()))
    }

    /// 保存网站字体配置（清洗后整块 JSON 落 config 表 `fontSettings` 行）。
    ///
    /// # Errors
    /// - 仓储层失败 ⇒ `Error::Database`
    pub async fn save_font_settings(&self, payload: &Value) -> Result<()> {
        let clean = super::font_settings::sanitize_font_settings(payload);
        self.save_blob(super::font_settings::FONT_SETTINGS_CODE, &clean, "保存网站字体配置").await
    }

    pub async fn get_icon_settings(&self) -> Result<Value> {
        let rows = self
            .repo()
            .find_by_codes(&["icoTigCss", "icoDefinedCss"])
            .await?;
        let map: std::collections::HashMap<_, _> = rows.into_iter().collect();

        let mut ico_tig = Vec::new();
        let mut tig_class = String::new();
        let mut ico_defined = Vec::new();
        let mut defined_class = String::new();

        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(5))
            .build()
            .unwrap_or_default();

        if let Some(url) = map.get("icoTigCss").filter(|u| u.starts_with("http")) {
            if let Ok(resp) = client.get(url).send().await {
                if let Ok(css) = resp.text().await {
                    ico_tig = extract_icons(&css);
                    tig_class = extract_font_family(&css);
                }
            }
        }
        if let Some(url) = map.get("icoDefinedCss").filter(|u| u.starts_with("http")) {
            if let Ok(resp) = client.get(url).send().await {
                if let Ok(css) = resp.text().await {
                    ico_defined = extract_icons(&css);
                    defined_class = extract_font_family(&css);
                }
            }
        }

        Ok(serde_json::json!({
            "icoTig": ico_tig,
            "tigClass": tig_class,
            "icoDefined": ico_defined,
            "definedClass": defined_class,
        }))
    }

    /// 读齐一组字段涉及的 `biz_code`（一次 `IN` 查询，等价 Java 逐个 `get` 但少往返）。
    async fn load_rows(
        &self,
        fields: &[FieldSpec],
        nested: &[nextrade_core::models::system::config_basic::NestedSpec],
    ) -> Result<std::collections::HashMap<String, String>> {
        let mut codes: Vec<&str> = Vec::new();
        for spec in fields {
            if !codes.contains(&spec.code) {
                codes.push(spec.code);
            }
        }
        for n in nested {
            for spec in n.fields {
                if !codes.contains(&spec.code) {
                    codes.push(spec.code);
                }
            }
        }
        let rows = self.repo().find_by_codes(&codes).await?;
        Ok(rows.into_iter().collect())
    }

    /// 事务内逐项「先删后插」（Java `SettingsHelper#set`）。
    async fn write_pairs(&self, pairs: &[(String, String)]) -> Result<()> {
        let mut tx = self.repo().begin().await?;
        for (code, value) in pairs {
            self.repo().replace_in_tx(&mut tx, code, value).await?;
        }
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        Ok(())
    }

    /// 整块 JSON 配置保存 + 审计：读旧值算变更字段名，落库后 best-effort
    /// 记管理日志（`version` 自增键不计变更，避免无操作也刷日志）。
    async fn save_blob(&self, code: &str, clean: &Value, summary: &str) -> Result<()> {
        let old = self.repo().find_by_code(code).await.ok().flatten();
        self.repo().save_code(code, &clean.to_string()).await?;
        let changed = changed_json_field_names(old.as_deref(), clean, &["version"]);
        crate::identity::admin_log::record_config_save_best_effort(
            &self.repos,
            "admin",
            0,
            summary,
            code,
            &changed,
        )
        .await;
        Ok(())
    }

    /// 键值对保存的变更字段名（保存前调用）；已存快照读取失败时退化为
    /// 全部提交字段名（审计宁多勿漏，保存本身不受影响）。
    async fn changed_pairs(&self, pairs: &[(String, String)]) -> Vec<String> {
        let codes: Vec<&str> = pairs.iter().map(|(c, _)| c.as_str()).collect();
        match self.repo().find_by_codes(&codes).await {
            Ok(rows) => changed_field_names(pairs, &rows.into_iter().collect()),
            Err(_) => pairs.iter().map(|(c, _)| c.clone()).collect(),
        }
    }

    /// 登录协议保存审计（pairs 为空/无变更时不记）。
    async fn log_config_pairs(&self, ep: &EndpointSpec, pairs: &[(String, String)]) {
        // 此处已落库，无法再与旧值比对，按提交字段名记（协议正文不进日志）。
        let changed: Vec<String> = pairs.iter().map(|(c, _)| c.clone()).collect();
        crate::identity::admin_log::record_config_save_best_effort(
            &self.repos,
            "admin",
            0,
            ep.summary,
            ep.path,
            &changed,
        )
        .await;
    }

    /// Java `saveLoginProtocol`：`{code, show, content}` → 写 show/content 两项。
    /// 返回实际写入的键值对（供审计记字段名）。
    async fn save_login_protocol(
        &self,
        body: &Map<String, Value>,
    ) -> Result<Vec<(String, String)>> {
        let code = body.get("code").and_then(Value::as_str).unwrap_or("");
        let pairs = login_protocol_pairs(
            code,
            body.get("show"),
            body.get("content"),
        );
        match pairs {
            Some(pairs) => {
                self.write_pairs(&pairs).await?;
                Ok(pairs)
            }
            None => Ok(Vec::new()),
        }
    }
}

/// 代客下单跨店三方分成比例校验（纯函数）：三方比例均须在 [0, 100] 内，
/// 合计不得超过 100%（用户 2026-11-21 硬口径，保存强校验、超限拒绝）。
/// 任一值缺失/不可解析同样拒绝（不静默放行非法比例进结算链）。
pub fn validate_proxy_split_rates(
    platform: Option<rust_decimal::Decimal>,
    shop: Option<rust_decimal::Decimal>,
    fulfill: Option<rust_decimal::Decimal>,
) -> Result<()> {
    use rust_decimal::Decimal;
    let hundred = Decimal::from(100);
    let parts = [
        ("平台", platform),
        ("代下单店", shop),
        ("履约店", fulfill),
    ];
    let mut sum = Decimal::ZERO;
    for (name, value) in parts {
        let Some(v) = value else {
            return Err(Error::biz(
                SERVICE_DATA_ERROR,
                format!("代客下单跨店分成{name}比例不合法"),
            ));
        };
        if v < Decimal::ZERO || v > hundred {
            return Err(Error::biz(
                SERVICE_DATA_ERROR,
                format!("代客下单跨店分成{name}比例须在 0% 到 100% 之间"),
            ));
        }
        sum += v;
    }
    if sum > hundred {
        return Err(Error::biz(
            SERVICE_DATA_ERROR,
            "代客下单跨店分成比例合计不能超过 100%".to_string(),
        ));
    }
    Ok(())
}

/// 改约策略保存校验（FIX2-B 纯函数）：本次提交的两键若出现，须为
/// 非负整数（0 合法：次数 0 关闭改约、截止 0 开始前均可改）；负数/
/// 小数/非数字拒绝保存，不让非法值落库后被读侧静默回默认掩盖。
/// 未提交的键不校验（部分保存口径与其它订单设置一致）。
pub fn validate_reschedule_policy(body: &Map<String, Value>) -> Result<()> {
    for (field, label) in [
        ("orderRescheduleMaxCount", "改约次数上限"),
        ("orderRescheduleDeadlineHours", "改约截止提前小时数"),
    ] {
        let Some(v) = body.get(field) else { continue };
        let text = match v {
            Value::String(s) => s.trim().to_string(),
            Value::Number(n) => n.to_string(),
            _ => String::new(),
        };
        if text.is_empty() {
            continue;
        }
        match text.parse::<i64>() {
            Ok(n) if n >= 0 => {}
            _ => {
                return Err(Error::biz(
                    SERVICE_DATA_ERROR,
                    format!("{label}须为非负整数（0 有明确含义，见设置说明）"),
                ));
            }
        }
    }
    Ok(())
}

/// 未迁移端点的业务错误文案（`None` = 已实现）。
#[must_use]
pub fn placeholder_message(_kind: EndpointKind) -> Option<&'static str> {
    None
}

fn mask_secret(s: &str) -> String {
    let len = s.chars().count();
    if len <= 4 {
        return "*".repeat(len);
    }
    let start = (len / 4).max(1);
    let end = (len - start).max(start);
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(len);
    for (i, c) in chars.into_iter().enumerate() {
        if i >= start && i < end {
            out.push('*');
        } else {
            out.push(c);
        }
    }
    out
}

fn extract_icons(content: &str) -> Vec<String> {
    let mut icons = Vec::new();
    let mut rest = content;
    while let Some(pos) = rest.find(":before") {
        let prefix = &rest[..pos];
        if let Some(dot_pos) = prefix.rfind('.') {
            let class_name = prefix[dot_pos + 1..].trim();
            if !class_name.is_empty()
                && class_name
                    .chars()
                    .all(|c| c.is_alphanumeric() || c == '-' || c == '_')
            {
                icons.push(class_name.to_string());
            }
        }
        rest = &rest[pos + 7..];
    }
    icons
}

fn extract_font_family(content: &str) -> String {
    if let Some(pos) = content.find("font-family:") {
        let after = content[pos + 12..].trim_start();
        if let Some(quote_start) = after.find('"') {
            let after_quote = &after[quote_start + 1..];
            if let Some(quote_end) = after_quote.find('"') {
                return after_quote[..quote_end].to_string();
            }
        }
    }
    String::new()
}

/// 登录协议 code → 配置项三元组下标（Java `SettingsEnum.fromKey`）。
#[must_use]
pub fn login_protocol_index(code: &str) -> Option<usize> {
    LOGIN_PROTOCOLS.iter().position(|(k, _, _)| *k == code)
}

/// 组装 `getLoginProtocolContent` 的返回（Java `GetLoginProtocolContentVO(show, content)`）。
///
/// 默认值语义与 `SettingsHelper#get` 一致：缺失 → `getRaw` 回退 `"0"`
/// → `show = 0`、`content = "0"`。
#[must_use]
pub fn login_protocol_content_view(
    code: &str,
    show_raw: Option<&str>,
    content_raw: Option<&str>,
) -> Option<Value> {
    if login_protocol_index(code).is_none() {
        return None;
    }
    let show = parse_field(
        &FieldSpec::new("show", "show", ValueType::Int, None, false),
        show_raw.unwrap_or("0"),
    );
    let content = content_raw.unwrap_or("0");
    Some(serde_json::json!({ "show": show, "content": content }))
}

/// `saveLoginProtocol` 的写入项（Java 3 分支 switch）。
///
/// Java 对 `show` / `content` 是**无条件** `settingsHelper.set(enum, value)`：
/// 值为 `null` 时 `String.valueOf(null)` 得到字面量 `"null"`，这里同样复刻。
#[must_use]
pub fn login_protocol_pairs(
    code: &str,
    show: Option<&Value>,
    content: Option<&Value>,
) -> Option<Vec<(String, String)>> {
    let idx = login_protocol_index(code)?;
    let (_, show_code, content_code) = LOGIN_PROTOCOLS[idx];
    Some(vec![
        (show_code.to_string(), scalar_string(show)),
        (content_code.to_string(), scalar_string(content)),
    ])
}

/// Java `String.valueOf(Object)`：`null` → `"null"`。
fn scalar_string(value: Option<&Value>) -> String {
    match value {
        None | Some(Value::Null) => "null".to_string(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(other) => serde_json::to_string(other).unwrap_or_else(|_| "null".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reschedule_policy_rejects_negative_and_fraction() {
        let mut body = Map::new();
        assert!(validate_reschedule_policy(&body).is_ok());
        body.insert("orderRescheduleMaxCount".into(), Value::from(0));
        body.insert("orderRescheduleDeadlineHours".into(), Value::from("2"));
        assert!(validate_reschedule_policy(&body).is_ok());
        body.insert("orderRescheduleMaxCount".into(), Value::from(-1));
        assert!(validate_reschedule_policy(&body).is_err());
        body.insert("orderRescheduleMaxCount".into(), Value::from("1.5"));
        assert!(validate_reschedule_policy(&body).is_err());
    }

    #[test]
    fn proxy_split_rates_sum_over_100_rejected() {
        use rust_decimal::Decimal;
        let d = |s: &str| Some(s.parse::<Decimal>().unwrap());
        // 默认口径 5/5/90 = 100，恰满通过
        assert!(validate_proxy_split_rates(d("5"), d("5"), d("90")).is_ok());
        // 合计 < 100 通过（未分配部分归履约店）
        assert!(validate_proxy_split_rates(d("5"), d("5"), d("80")).is_ok());
        // 合计 101 拒绝
        assert!(validate_proxy_split_rates(d("10"), d("10"), d("81")).is_err());
        // 单项越界拒绝
        assert!(validate_proxy_split_rates(d("101"), d("0"), d("0")).is_err());
        assert!(validate_proxy_split_rates(d("-1"), d("0"), d("0")).is_err());
        // 缺失/不可解析拒绝（不静默放行）
        assert!(validate_proxy_split_rates(None, d("5"), d("90")).is_err());
        // 小数比例合法
        assert!(validate_proxy_split_rates(d("2.5"), d("2.5"), d("95")).is_ok());
    }

    #[test]
    fn login_protocol_content_matches_java_switch_and_defaults() {
        // 三个合法 code
        for (code, _, _) in LOGIN_PROTOCOLS {
            assert!(login_protocol_content_view(code, None, None).is_some());
        }
        // 未知 code → Java default 分支返回 null
        assert!(login_protocol_content_view("unknown", Some("1"), Some("x")).is_none());
        // 缺失时回退 "0"
        assert_eq!(
            login_protocol_content_view("termsOfService", None, None).unwrap(),
            serde_json::json!({ "show": 0, "content": "0" })
        );
        // 正常值
        assert_eq!(
            login_protocol_content_view("privacyPolicy", Some("1"), Some("政策")).unwrap(),
            serde_json::json!({ "show": 1, "content": "政策" })
        );
        // 非法 show → null（Java parse 捕获异常返回 null）
        assert_eq!(
            login_protocol_content_view("privacyPolicy", Some("abc"), None).unwrap()["show"],
            Value::Null
        );
    }

    #[test]
    fn login_protocol_save_pairs_are_three_branch_switch() {
        let pairs = login_protocol_pairs(
            "afterSalesService",
            Some(&serde_json::json!(1)),
            Some(&serde_json::json!("售后")),
        )
        .expect("合法 code");
        assert_eq!(pairs.len(), 2);
        assert_eq!(pairs[0].1, "1");
        assert_eq!(pairs[1].1, "售后");
        assert!(pairs[0].0.ends_with("Show"));
        // 未知 code → Java switch 无 default 分支 → 不写库
        assert!(login_protocol_pairs("nope", None, None).is_none());
        // null 值 → Java String.valueOf(null) 的字面量 "null"
        let pairs = login_protocol_pairs("termsOfService", None, None).unwrap();
        assert_eq!(pairs[0].1, "null");
        assert_eq!(pairs[1].1, "null");
    }

    #[test]
    fn no_endpoint_kind_uses_placeholder_errors() {
        // 102 个端点均已迁移到真实实现（或返回明确的空响应），不再有占位错误。
        use nextrade_core::models::system::config_basic::endpoints;
        for ep in endpoints() {
            assert!(
                placeholder_message(ep.kind).is_none(),
                "{:?} 不应再有占位错误",
                ep.kind
            );
        }
    }

    #[test]
    fn endpoint_kinds_partition_all_102_paths() {
        use nextrade_core::models::system::config_basic::endpoints;
        let all = endpoints();
        assert_eq!(all.len(), 105);
        let with_body = all
            .iter()
            .filter(|ep| ep.verb == nextrade_core::models::system::config_basic::Verb::Post
                && ep.kind.has_json_body())
            .count();
        let without_body = all
            .iter()
            .filter(|ep| ep.verb == nextrade_core::models::system::config_basic::Verb::Post
                && !ep.kind.has_json_body())
            .count();
        let gets = all
            .iter()
            .filter(|ep| ep.verb == nextrade_core::models::system::config_basic::Verb::Get)
            .count();
        assert_eq!(gets + with_body + without_body, 105);
        assert_eq!(without_body, 3, "证书/上传/测试邮件无请求体");
    }
}
