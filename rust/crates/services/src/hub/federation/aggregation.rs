//! 商品上行聚合（设计 §5）与模块闸/推送签名（§2.3/§9.3）。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use serde_json::{json, Value};
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use super::FederationService;
use super::{SYNC_PAGE_SIZE, SYNC_MAX_PAGES, SYNC_MAX_DETAILS};
use super::common::*;

impl FederationService {
    // ———————————————————— 商品上行聚合（设计 §5） ————————————————————
    pub async fn list_aggregation(
        &self,
        q: &HubAggregationListQuery,
    ) -> Result<PageResult<HubAggregationVO>> {
        let (rows, total) = self.repo().list_product_maps(q).await?;
        let list = rows
            .iter()
            .map(|m| HubAggregationVO {
                map_id: m.map_id,
                link_id: m.link_id,
                credential_id: m.credential_id,
                remote_instance_uuid: m.remote_instance_uuid.clone(),
                remote_shop_id: m.remote_shop_id,
                remote_shop_name: m.remote_shop_name.clone(),
                remote_product_id: m.remote_product_id,
                hub_product_id: m.hub_product_id,
                product_name: m.product_name.clone(),
                pic_url: m.pic_url.clone(),
                price: m.price,
                market_price: m.market_price,
                stock: m.stock,
                content_hash: m.content_hash.clone(),
                sync_state: i32::from(m.sync_state),
                last_sync_time: m.last_sync_time,
            })
            .collect();
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

    pub async fn set_map_state(&self, map_id: i32, sync_state: i32) -> Result<()> {
        self.gate().await?;
        if !(1..=4).contains(&sync_state) {
            return Err(Error::Validation("同步状态非法".to_string()));
        }
        self.repo().set_map_state(map_id, sync_state, self.now()).await
    }

    /// 执行一次聚合拉取：meta 验身份 → 分页拉列表 → 变更项拉详情快照 →
    /// upsert 映射 → 未见商品置「源不可见」。来源标记取自对端实例/店铺。
    pub async fn sync_aggregation(&self, link_id: i32, credential_id: i32) -> Result<Value> {
        self.gate().await?;
        let (eff_link_id, cred, base_url) = if link_id > 0 {
            let link = self.load_link(link_id).await?;
            if i32::from(link.role) != LINK_ROLE_HUB || i32::from(link.status) != LINK_ACTIVE {
                return Err(Error::Validation("仅已激活的中枢侧连接可同步".to_string()));
            }
            let cred = self.load_credential(link.down_credential_id).await?;
            (link_id, cred, link.peer_base_url.clone())
        } else if credential_id > 0 {
            let cred = self.load_credential(credential_id).await?;
            if i32::from(cred.direction) != DIRECTION_OUTBOUND {
                return Err(Error::Validation("仅出站凭证（单向接入）可同步".to_string()));
            }
            let base_url = cred.peer_base_url.clone();
            (0, cred, base_url)
        } else {
            return Err(Error::Validation("缺少 linkId 或 credentialId".to_string()));
        };
        let eff_cred_id = cred.credential_id;
        let secret = self.decrypt_secret(&cred.secret_enc)?;
        let meta = hub_get_json(&base_url, "/api/hub/v1/meta", &cred.access_key, &secret).await?;
        let remote_uuid = meta
            .get("instanceUuid")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        let remote_name = meta
            .get("instanceName")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();

        let now = self.now();
        let mut seen: Vec<i32> = Vec::new();
        let (mut created, mut updated, mut unchanged, mut details) = (0u64, 0u64, 0u64, 0usize);
        let mut page_no = 1u64;
        loop {
            let path = format!(
                "/api/hub/v1/products?page={page_no}&size={SYNC_PAGE_SIZE}"
            );
            let data = hub_get_json(&base_url, &path, &cred.access_key, &secret).await?;
            let items = data
                .get("list")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            if items.is_empty() {
                break;
            }
            for item in &items {
                let remote_pid = item.get("productId").and_then(Value::as_i64).unwrap_or(0) as i32;
                if remote_pid <= 0 {
                    continue;
                }
                seen.push(remote_pid);
                let hash = item
                    .get("contentHash")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string();
                let existing = self
                    .repo()
                    .find_map_by_key(eff_link_id, eff_cred_id, remote_pid)
                    .await?;
                let changed = match &existing {
                    None => true,
                    Some(m) => m.content_hash != hash || m.sync_state != 1,
                };
                let snapshot = if changed && details < SYNC_MAX_DETAILS {
                    details += 1;
                    let detail_path =
                        format!("/api/hub/v1/products/detail?productId={remote_pid}");
                    match hub_get_json(&base_url, &detail_path, &cred.access_key, &secret).await {
                        Ok(d) => d.to_string(),
                        Err(_) => item.to_string(),
                    }
                } else if let Some(m) = &existing {
                    m.snapshot.clone()
                } else {
                    item.to_string()
                };
                self.repo()
                    .upsert_product_map(
                        eff_link_id,
                        eff_cred_id,
                        &remote_uuid,
                        item.get("shopId").and_then(Value::as_i64).unwrap_or(0) as i32,
                        item.get("shopName")
                            .and_then(Value::as_str)
                            .unwrap_or(&remote_name),
                        remote_pid,
                        item.get("productName")
                            .and_then(Value::as_str)
                            .unwrap_or_default(),
                        item.get("picUrl").and_then(Value::as_str).unwrap_or_default(),
                        decimal_of(item.get("price")),
                        decimal_of(item.get("marketPrice")),
                        item.get("stock").and_then(Value::as_i64).unwrap_or(0) as i32,
                        &hash,
                        &snapshot,
                        now,
                    )
                    .await?;
                match &existing {
                    None => created += 1,
                    Some(_) if changed => updated += 1,
                    Some(_) => unchanged += 1,
                }
            }
            if (items.len() as u64) < SYNC_PAGE_SIZE || page_no >= SYNC_MAX_PAGES {
                break;
            }
            page_no += 1;
        }
        self.repo()
            .mark_map_missing(eff_link_id, eff_cred_id, &seen, now)
            .await?;
        tracing::info!(
            "联邦聚合同步完成: link={eff_link_id}, cred={eff_cred_id}, fetched={}, created={created}, updated={updated}",
            seen.len()
        );
        Ok(json!({
            "fetched": seen.len(),
            "created": created,
            "updated": updated,
            "unchanged": unchanged,
            "remoteInstanceUuid": remote_uuid,
            "remoteInstanceName": remote_name,
        }))
    }

    // ———————————————————— 二期：模块闸与推送签名（设计 §2.3/§9.3） ————————————————————
    /// 管理端模块闸：模块开关关 ⇒ 403（联邦面由 authenticate 的模块交集把关）。
    pub(super) async fn gate_module(&self, module: i64, msg: &str) -> Result<FederationSettings> {
        let settings = self.gate().await?;
        if settings.module_bits() & module == 0 {
            return Err(Error::Forbidden(msg.to_string()));
        }
        Ok(settings)
    }

    /// 校验推送类端点的 HMAC 签名（路由层在 authenticate 通过后调用）。
    /// 签名 = HMAC-SHA256(key = SHA-256(secret) 摘要, "{timestamp}.{body}")；
    /// 中枢侧只存 secret_hash（即摘要的 hex），解码即同一密钥。
    ///
    /// # Errors
    /// 时间戳超 ±5 分钟窗口 / 签名不符 → Forbidden 统一文案。
    pub fn verify_push_signature(
        &self,
        cred: &HubCredential,
        timestamp: i64,
        signature: &str,
        body: &str,
    ) -> Result<()> {
        verify_signature_with_hash(&cred.secret_hash, timestamp, signature, body)
    }

    /// 手机号密文（落映射/冲突快照用）：主密钥未配置时回落空串（展示全掩），
    /// 不因加密不可用拖垮整批同步——哈希匹配面不受影响。
    pub(super) fn encrypt_mobile(&self, mobile: &str) -> String {
        if mobile.is_empty() {
            return String::new();
        }
        self.encrypt_secret(mobile).unwrap_or_default()
    }

    /// 映射行手机号脱敏展示（解密失败/无密文 → 全掩）。
    pub(super) fn masked_mobile_of(&self, mobile_enc: &str) -> String {
        if mobile_enc.is_empty() {
            return "****".to_string();
        }
        match self.decrypt_secret(mobile_enc) {
            Ok(m) if !m.is_empty() => mask_mobile(&m),
            _ => "****".to_string(),
        }
    }

}
