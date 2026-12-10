//! 出站钥加解密（AES-GCM）与三期②配置分发（迁移 043）。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use nextrade_common::utils;
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use super::FederationService;
use super::common::*;

impl FederationService {
    // ———————————————————— 出站钥加解密（AES-GCM，主密钥走 env） ————————————————————
    pub(super) fn encrypt_secret(&self, plain: &str) -> Result<String> {
        if plain.is_empty() {
            return Ok(String::new());
        }
        let key = fed_master_key()?;
        let cipher = Aes256Gcm::new_from_slice(&key)
            .map_err(|e| Error::Internal(format!("AES-GCM 初始化失败: {e}")))?;
        let nonce_hex = utils::random_hex(24);
        let mut nonce_bytes = [0u8; 12];
        for (i, b) in nonce_bytes.iter_mut().enumerate() {
            *b = u8::from_str_radix(&nonce_hex[i * 2..i * 2 + 2], 16).unwrap_or(0);
        }
        let ciphertext = cipher
            .encrypt(Nonce::from_slice(&nonce_bytes), plain.as_bytes())
            .map_err(|_| Error::Internal("出站凭证加密失败".to_string()))?;
        let mut combined = nonce_bytes.to_vec();
        combined.extend_from_slice(&ciphertext);
        Ok(base64::engine::general_purpose::STANDARD.encode(combined))
    }

    pub(super) fn decrypt_secret(&self, enc: &str) -> Result<String> {
        if enc.is_empty() {
            return Ok(String::new());
        }
        let key = fed_master_key()?;
        let cipher = Aes256Gcm::new_from_slice(&key)
            .map_err(|e| Error::Internal(format!("AES-GCM 初始化失败: {e}")))?;
        let combined = base64::engine::general_purpose::STANDARD
            .decode(enc)
            .map_err(|_| Error::Internal("出站凭证密文格式非法".to_string()))?;
        if combined.len() <= 12 {
            return Err(Error::Internal("出站凭证密文过短".to_string()));
        }
        let (nonce, ciphertext) = combined.split_at(12);
        let plain = cipher
            .decrypt(Nonce::from_slice(nonce), ciphertext)
            .map_err(|_| Error::Internal("出站凭证解密失败（主密钥不匹配）".to_string()))?;
        String::from_utf8(plain).map_err(|_| Error::Internal("出站凭证明文非 UTF-8".to_string()))
    }

    // ———————————————————— 三期②：配置分发（迁移 043；DESIGN.md §2） ————————————————————
    //
    // 拉模式：中枢发布带版本包 → 成员拉取 → 下行钥派生签名 + 内容哈希双验
    // → 落快照 → 自动/手动应用 → 回执。应用语义边界（DESIGN §2.3）：
    // announcement 回写本地平台公告；其余类型只落快照并如实记录，不假装执行。
    /// 中枢侧：成员拉取配置包（路由层已过 config.pull 鉴权）。逐包以该连接
    /// 下行钥密钥派生签名（中枢解密 secret_enc 后取 SHA-256 摘要为 HMAC 钥；
    /// 成员以其入站下行钥的 secret_hash 解码同一摘要验签）。
    pub async fn config_packages(
        &self,
        cred: &HubCredential,
        since_version: i32,
    ) -> Result<ConfigPackagesVO> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("配置拉取凭证未绑定连接".to_string()));
        }
        let link = self.load_link(cred.link_id).await?;
        if i32::from(link.role) != LINK_ROLE_HUB || i32::from(link.status) != LINK_ACTIVE {
            return Err(Error::Validation("仅已激活的中枢侧连接可拉取配置".to_string()));
        }
        let now = self.now();
        let rows = self
            .repo()
            .list_effective_config_packages(since_version.max(0), now, CONFIG_PULL_LIMIT)
            .await?;
        let down = self.load_credential(link.down_credential_id).await?;
        let secret = self.decrypt_secret(&down.secret_enc)?;
        let key = Sha256::digest(secret.as_bytes());
        let packages = rows
            .iter()
            .map(|p| ConfigPackageWireVO {
                package_id: p.id,
                package_type: p.package_type.clone(),
                title: p.title.clone(),
                version: p.version,
                payload: p.payload.clone(),
                content_hash: p.content_hash.clone(),
                apply_mode: i32::from(p.apply_mode),
                effective_from: p.effective_from,
                effective_to: p.effective_to,
                signature: config_package_signature(&key, p.id, p.version, &p.content_hash),
            })
            .collect();
        Ok(ConfigPackagesVO {
            packages,
            latest_version: self.repo().max_config_version().await?,
        })
    }

    /// 中枢侧：接收成员回执（路由层已过 config.pull 鉴权与签名）。
    pub async fn receive_config_ack(
        &self,
        cred: &HubCredential,
        dto: &ConfigAckDTO,
    ) -> Result<()> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("配置回执凭证未绑定连接".to_string()));
        }
        if !(CONFIG_ACK_APPLIED..=CONFIG_ACK_FAILED).contains(&dto.status) {
            return Err(Error::Validation("回执状态不合法".to_string()));
        }
        let pkg = self
            .repo()
            .find_config_package(dto.package_id)
            .await?
            .ok_or_else(|| Error::NotFound(MSG_CONFIG_PACKAGE_INVALID.to_string()))?;
        if pkg.version != dto.version {
            return Err(Error::Validation("回执版本与配置包不一致".to_string()));
        }
        self.repo()
            .upsert_config_ack(
                cred.link_id,
                dto.package_id,
                dto.version,
                dto.status,
                dto.message.trim(),
                self.now(),
            )
            .await
    }

    /// 管理端（中枢）：发布配置包（联邦能力闸）。version 取 max+1。
    pub async fn publish_config_package(
        &self,
        dto: &ConfigPublishDTO,
    ) -> Result<HubConfigPackageVO> {
        let settings = self.gate().await?;
        if !settings.capabilities.federation {
            return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
        }
        let package_type = dto.package_type.trim();
        if !config_package_type_valid(package_type) {
            return Err(Error::Validation(MSG_CONFIG_TYPE_UNKNOWN.to_string()));
        }
        let title = dto.title.trim();
        if title.is_empty() {
            return Err(Error::Validation("配置包标题不能为空".to_string()));
        }
        let apply_mode = dto.apply_mode.unwrap_or(CONFIG_APPLY_MANUAL);
        if apply_mode != CONFIG_APPLY_MANUAL && apply_mode != CONFIG_APPLY_AUTO {
            return Err(Error::Validation("应用方式不合法".to_string()));
        }
        let payload = serde_json::to_string(&dto.payload)
            .map_err(|e| Error::Internal(format!("配置包内容序列化失败: {e}")))?;
        let content_hash = utils::sha256_hex(&payload);
        let now = self.now();
        let version = self.repo().max_config_version().await? + 1;
        let id = self
            .repo()
            .insert_config_package(
                package_type,
                title,
                version,
                &payload,
                &content_hash,
                apply_mode,
                dto.effective_from.unwrap_or(0),
                dto.effective_to.unwrap_or(0),
                now,
            )
            .await?;
        let row = self
            .repo()
            .find_config_package(id)
            .await?
            .ok_or_else(|| Error::Internal("配置包落库后回读失败".to_string()))?;
        Ok(HubConfigPackageVO::from(&row))
    }

    /// 管理端（中枢）：配置包列表（带回执覆盖统计）。
    pub async fn list_config_packages(
        &self,
        q: &HubConfigListQuery,
    ) -> Result<PageResult<HubConfigPackageVO>> {
        let settings = self.gate().await?;
        if !settings.capabilities.federation {
            return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
        }
        let (rows, total) = self.repo().list_config_packages(q).await?;
        let mut list = Vec::with_capacity(rows.len());
        for r in &rows {
            let mut vo = HubConfigPackageVO::from(r);
            let (ack, applied) = self.repo().config_ack_counts(r.id).await?;
            vo.ack_count = ack;
            vo.applied_count = applied;
            list.push(vo);
        }
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

    /// 管理端（中枢）：撤销配置包（撤销后不再下发；已落地成员侧不受影响）。
    pub async fn revoke_config_package(&self, id: i32) -> Result<()> {
        let settings = self.gate().await?;
        if !settings.capabilities.federation {
            return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
        }
        if !self.repo().revoke_config_package(id, self.now()).await? {
            return Err(Error::Validation("配置包不存在或已撤销".to_string()));
        }
        Ok(())
    }

    /// 管理端（中枢）：回执列表（覆盖率核查）。
    pub async fn list_config_acks(
        &self,
        q: &HubConfigAckListQuery,
    ) -> Result<PageResult<HubConfigAckVO>> {
        let settings = self.gate().await?;
        if !settings.capabilities.federation {
            return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
        }
        let (rows, total) = self.repo().list_config_acks(q).await?;
        let mut list = Vec::with_capacity(rows.len());
        for r in &rows {
            let mut vo = HubConfigAckVO::from(r);
            if r.link_id > 0 {
                if let Ok(link) = self.load_link(r.link_id).await {
                    vo.peer_name = link.peer_name.clone();
                }
            }
            list.push(vo);
        }
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

    /// 成员侧：按连接拉取配置包并处理（管理端手动触发，口径同二期手动同步）。
    /// 逐包双验（content_hash + 下行钥派生签名）→ 落快照 → 自动包即时应用、
    /// 手动包待确认；终态包回执补发（upsert 幂等）。回处理计数摘要。
    pub async fn pull_config(&self, link_id: i32) -> Result<Value> {
        self.gate().await?;
        let link = self.load_link(link_id).await?;
        if i32::from(link.role) != LINK_ROLE_MEMBER || i32::from(link.status) != LINK_ACTIVE {
            return Err(Error::Validation("仅已激活的成员连接可拉取配置".to_string()));
        }
        let cred = self.load_credential(link.up_credential_id).await?;
        let secret = self.decrypt_secret(&cred.secret_enc)?;
        let down = self.load_credential(link.down_credential_id).await?;
        let verify_key = hex_decode(&down.secret_hash)
            .filter(|k| k.len() == 32)
            .ok_or_else(|| Error::Internal("入站下行钥缺少 secret 哈希，无法验签".to_string()))?;
        let since = self.repo().max_apply_version(link_id).await?;
        let resp = hub_get_json(
            &link.peer_base_url,
            &format!("/api/hub/v1/config/packages?sinceVersion={since}"),
            &cred.access_key,
            &secret,
        )
        .await?;
        let wires = resp
            .get("packages")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let now = self.now();
        let (mut applied, mut pending, mut failed, mut rejected) = (0i64, 0i64, 0i64, 0i64);
        for w in &wires {
            let package_id = w.get("packageId").and_then(Value::as_i64).unwrap_or(0) as i32;
            let version = w.get("version").and_then(Value::as_i64).unwrap_or(0) as i32;
            let payload = w.get("payload").and_then(Value::as_str).unwrap_or_default();
            let content_hash = w
                .get("contentHash")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let signature = w.get("signature").and_then(Value::as_str).unwrap_or_default();
            // 双验：内容哈希 + 下行钥派生签名，任一不过整包拒收（不落快照）。
            let hash_ok = utils::sha256_hex(payload) == content_hash;
            let expect = config_package_signature(&verify_key, package_id, version, content_hash);
            let sig_ok = constant_time_eq(
                expect.as_bytes(),
                signature.trim().to_ascii_lowercase().as_bytes(),
            );
            if !hash_ok || !sig_ok || package_id <= 0 {
                rejected += 1;
                tracing::warn!(
                    "联邦配置包验签失败已拒收: link={link_id}, package={package_id}, hash_ok={hash_ok}, sig_ok={sig_ok}"
                );
                continue;
            }
            let apply = self
                .repo()
                .upsert_config_apply(
                    link_id,
                    package_id,
                    version,
                    w.get("packageType").and_then(Value::as_str).unwrap_or("custom"),
                    w.get("title").and_then(Value::as_str).unwrap_or_default(),
                    payload,
                    content_hash,
                    w.get("applyMode").and_then(Value::as_i64).unwrap_or(1) as i32,
                    now,
                )
                .await?;
            if i32::from(apply.apply_status) != CONFIG_APPLY_PENDING {
                continue; // 已终态：不复活（回执补发在下方统一处理）
            }
            if i32::from(apply.apply_mode) == CONFIG_APPLY_AUTO {
                let (status, message) = self.apply_config_package(&apply).await;
                self.repo()
                    .set_config_apply_status(apply.id, status, &message, self.now())
                    .await?;
                let ack = if status == CONFIG_APPLY_APPLIED {
                    CONFIG_ACK_APPLIED
                } else {
                    CONFIG_ACK_FAILED
                };
                self.send_config_ack(&link, &apply, ack, &message).await;
                if status == CONFIG_APPLY_APPLIED {
                    applied += 1;
                } else {
                    failed += 1;
                }
            } else {
                pending += 1;
            }
        }
        // 回执补发：本连接全部终态落地包重发回执（中枢 upsert 幂等，防丢报）。
        let (terminal, _) = self
            .repo()
            .list_config_applies(&HubConfigApplyListQuery {
                link_id: Some(link_id),
                page: Some(1),
                page_size: Some(100),
                ..Default::default()
            })
            .await?;
        for a in &terminal {
            let st = i32::from(a.apply_status);
            if st == CONFIG_APPLY_APPLIED || st == CONFIG_APPLY_DENIED || st == CONFIG_APPLY_FAILED
            {
                let ack = if st == CONFIG_APPLY_APPLIED {
                    CONFIG_ACK_APPLIED
                } else if st == CONFIG_APPLY_DENIED {
                    CONFIG_ACK_DENIED
                } else {
                    CONFIG_ACK_FAILED
                };
                self.send_config_ack(&link, a, ack, &a.apply_message).await;
            }
        }
        Ok(json!({
            "fetched": wires.len(),
            "applied": applied,
            "pending": pending,
            "failed": failed,
            "rejected": rejected,
        }))
    }

    /// 配置包业务应用（DESIGN §2.3 边界）：announcement 回写本地平台公告；
    /// 其余类型只落快照。回 (落地状态, 说明)——说明如实记录落地形态。
    async fn apply_config_package(&self, apply: &HubConfigApply) -> (i32, String) {
        if apply.package_type == CONFIG_TYPE_ANNOUNCEMENT {
            let parsed: Value = serde_json::from_str(&apply.payload).unwrap_or(Value::Null);
            let title = parsed.get("title").and_then(Value::as_str).unwrap_or_default();
            let content = parsed
                .get("content")
                .and_then(Value::as_str)
                .unwrap_or_default();
            if title.trim().is_empty() || content.trim().is_empty() {
                return (
                    CONFIG_APPLY_FAILED,
                    "公告包内容缺少 title/content，未回写".to_string(),
                );
            }
            let dto = nextrade_core::models::system::admin_msg::AnnouncementPublishDTO {
                title: Some(title.to_string()),
                content: Some(content.to_string()),
            };
            match crate::system::admin_msg::AdminMsgService::new(self.repos.clone())
                .publish_announcement(0, &dto)
                .await
            {
                Ok(vo) => (
                    CONFIG_APPLY_APPLIED,
                    format!("已回写本地平台公告（admin_msg 主行 #{})", vo.msg_id),
                ),
                Err(e) => (CONFIG_APPLY_FAILED, format!("公告回写失败: {e}")),
            }
        } else {
            (
                CONFIG_APPLY_APPLIED,
                format!(
                    "已落本地快照（类型 {} 业务回写未接入，仅归档）",
                    apply.package_type
                ),
            )
        }
    }

    /// 向中枢回执（失败只告警不回滚本地落地——pull 时会补发）。
    async fn send_config_ack(
        &self,
        link: &HubLink,
        apply: &HubConfigApply,
        ack_status: i32,
        message: &str,
    ) {
        let Ok(cred) = self.load_credential(link.up_credential_id).await else {
            return;
        };
        let Ok(secret) = self.decrypt_secret(&cred.secret_enc) else {
            return;
        };
        let body = json!({
            "packageId": apply.package_id,
            "version": apply.version,
            "status": ack_status,
            "message": message,
        });
        if let Err(e) = hub_post_json_signed(
            &link.peer_base_url,
            "/api/hub/v1/config/ack",
            &cred.access_key,
            &secret,
            &body,
        )
        .await
        {
            tracing::warn!(
                "联邦配置回执发送失败（下次拉取补发）: link={}, package={}, err={e}",
                link.link_id,
                apply.package_id
            );
        }
    }

    /// 管理端（成员）：手动包确认/拒绝。确认 → 应用并回执；拒绝 → 回执拒绝。
    pub async fn decide_config_apply(&self, dto: &ConfigDecideDTO) -> Result<()> {
        self.gate().await?;
        let apply = self
            .repo()
            .find_config_apply(dto.apply_id)
            .await?
            .ok_or_else(|| Error::NotFound("配置落地记录不存在".to_string()))?;
        if i32::from(apply.apply_status) != CONFIG_APPLY_PENDING {
            return Err(Error::Validation("该配置包已处理，不能重复确认".to_string()));
        }
        let link = self.load_link(apply.link_id).await?;
        let now = self.now();
        if dto.agree {
            let (status, message) = self.apply_config_package(&apply).await;
            if !self
                .repo()
                .set_config_apply_status(apply.id, status, &message, now)
                .await?
            {
                return Err(Error::Validation("该配置包已处理，不能重复确认".to_string()));
            }
            let ack = if status == CONFIG_APPLY_APPLIED {
                CONFIG_ACK_APPLIED
            } else {
                CONFIG_ACK_FAILED
            };
            self.send_config_ack(&link, &apply, ack, &message).await;
        } else {
            if !self
                .repo()
                .set_config_apply_status(apply.id, CONFIG_APPLY_DENIED, "成员侧人工拒绝", now)
                .await?
            {
                return Err(Error::Validation("该配置包已处理，不能重复确认".to_string()));
            }
            self.send_config_ack(&link, &apply, CONFIG_ACK_DENIED, "成员侧人工拒绝")
                .await;
        }
        Ok(())
    }

    /// 管理端（成员）：落地列表。
    pub async fn list_config_applies(
        &self,
        q: &HubConfigApplyListQuery,
    ) -> Result<PageResult<HubConfigApplyVO>> {
        self.gate().await?;
        let (rows, total) = self.repo().list_config_applies(q).await?;
        let list = rows.iter().map(HubConfigApplyVO::from).collect();
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

}
