//! 联邦开关体系（设计 §2）：设置读写、总闸与组织概览。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use nextrade_core::models::identity::admin_log::changed_json_field_names;
use serde_json::{json, Value};
use nextrade_core::models::hub::federation::*;
use nextrade_core::{Error, Result};
use super::FederationService;

impl FederationService {
    // ———————————————————— 开关体系（设计 §2） ————————————————————
    /// 读取生效中的联邦设置（未保存过 ⇒ 全关默认）。
    pub async fn get_settings(&self) -> Result<FederationSettings> {
        let stored = self
            .repos
            .system
            .config_basic
            .find_by_code(FEDERATION_SETTINGS_CODE)
            .await?;
        Ok(effective_federation_settings(stored.as_deref()))
    }

    /// 保存联邦设置（清洗后整块 JSON 落 config 表；首次生成实例 UUID 并持久化）。
    pub async fn save_settings(&self, payload: &Value) -> Result<FederationSettings> {
        let current = self.get_settings().await?;
        let mut next = sanitize_federation_settings(payload);
        if next.instance_uuid.is_empty() {
            next.instance_uuid = if current.instance_uuid.is_empty() {
                uuid::Uuid::new_v4().to_string()
            } else {
                current.instance_uuid.clone()
            };
        }
        let text = serde_json::to_string(&next)
            .map_err(|e| Error::Internal(format!("联邦设置序列化失败: {e}")))?;
        let old = serde_json::to_value(&current).ok();
        self.repos
            .system
            .config_basic
            .save_code(FEDERATION_SETTINGS_CODE, &text)
            .await?;
        let changed = changed_json_field_names(
            old.as_ref().map(|v| v.to_string()).as_deref(),
            &serde_json::to_value(&next).unwrap_or(Value::Null),
            &["instanceUuid", "instance_uuid"],
        );
        crate::identity::admin_log::record_config_save_best_effort(
            &self.repos,
            "admin",
            0,
            "保存万象互联设置",
            FEDERATION_SETTINGS_CODE,
            &changed,
        )
        .await;
        Ok(next)
    }

    /// 联邦面总闸：总开关关 ⇒ NotFound（路由层据此一律 404，全站零行为变化）。
    pub async fn gate(&self) -> Result<FederationSettings> {
        let settings = self.get_settings().await?;
        if !settings.enabled {
            return Err(Error::NotFound(MSG_FEDERATION_DISABLED.to_string()));
        }
        Ok(settings)
    }

    /// 组织概览（设置摘要 + 计数）。
    pub async fn overview(&self) -> Result<Value> {
        let settings = self.get_settings().await?;
        let repo = self.repo();
        Ok(json!({
            "settings": settings,
            "linksPending": repo.count_links_by_status(LINK_PENDING).await?,
            "linksActive": repo.count_links_by_status(LINK_ACTIVE).await?,
            "linksDisabled": repo.count_links_by_status(LINK_DISABLED).await?,
            "credentials": repo.count_credentials().await?,
            "aggregationProducts": repo.count_maps().await?,
            // 二期计数（迁移 028 未执行时回落 0，不拖垮概览）。
            "membersLinked": repo.count_member_links().await.unwrap_or(0),
            "memberConflictsPending": repo.count_pending_conflicts().await.unwrap_or(0),
            "ordersReported": repo.sum_order_summaries(None).await.map(|t| t.0).unwrap_or(0),
        }))
    }

}
