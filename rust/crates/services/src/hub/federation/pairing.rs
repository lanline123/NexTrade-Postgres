//! 联邦配对（设计 §3.3）、连接管理、心跳与地址报备。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use rust_decimal::Decimal;
use serde_json::{json, Value};
use nextrade_common::utils;
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use super::FederationService;
use super::{INSTANCE_VERSION};
use super::common::*;

impl FederationService {
    // ———————————————————— 配对（设计 §3.3，中枢侧） ————————————————————
    /// 生成一次性配对码（只存哈希，明文只回一次；24h 过期）。
    pub async fn create_pairing_code(
        &self,
        dto: &HubPairingCreateDTO,
    ) -> Result<HubPairingCodeVO> {
        let settings = self.gate().await?;
        if !settings.capabilities.federation {
            return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
        }
        let code = gen_pairing_code();
        let expire = self.now() + i32::try_from(PAIRING_TTL_SECONDS).unwrap_or(86_400);
        let id = self
            .repo()
            .insert_pairing_code(
                &utils::sha256_hex(normalize_pairing_code(&code)),
                dto.expect_name.as_deref().unwrap_or_default().trim(),
                expire,
                self.now(),
            )
            .await?;
        Ok(HubPairingCodeVO {
            id,
            code,
            expect_name: dto.expect_name.clone().unwrap_or_default(),
            expire_time: expire,
        })
    }

    /// 配对码近况（哈希不回前端）。
    pub async fn list_pairing_codes(&self) -> Result<Vec<Value>> {
        self.gate().await?;
        let rows = self.repo().list_pairing_codes().await?;
        Ok(rows
            .iter()
            .map(|r| {
                json!({
                    "id": r.id,
                    "expectName": r.expect_name,
                    "status": r.status,
                    "failCount": r.fail_count,
                    "expireTime": r.expire_time,
                    "usedLinkId": r.used_link_id,
                    "addTime": r.add_time,
                })
            })
            .collect())
    }

    /// 作废一张未用配对码。
    pub async fn revoke_pairing_code(&self, id: i32) -> Result<()> {
        self.gate().await?;
        self.repo().void_pairing_code(id).await
    }

    /// 成员发起 claim（中枢侧）：验码 → 建待审批连接 + 落下行出站凭证 → 发 claim token。
    pub async fn pair_claim(&self, dto: &PairClaimDTO) -> Result<PairClaimVO> {
        let settings = self.gate().await?;
        if !settings.capabilities.federation {
            return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
        }
        if dto.instance_uuid.trim().is_empty() || dto.down_access_key.trim().is_empty() {
            return Err(Error::Validation("成员实例信息不完整".to_string()));
        }
        validate_base_url(dto.base_url.trim()).map_err(Error::Validation)?;
        let now = self.now();
        let hash = utils::sha256_hex(normalize_pairing_code(&dto.pairing_code));
        let pairing = self
            .repo()
            .find_pairing_by_hash(&hash)
            .await?
            .ok_or_else(|| Error::Forbidden(MSG_PAIRING_INVALID.to_string()))?;
        match i32::from(pairing.status) {
            PAIRING_USED => return Err(Error::Forbidden(MSG_PAIRING_EXPIRED.to_string())),
            PAIRING_VOID => return Err(Error::Forbidden(MSG_PAIRING_FORBIDDEN.to_string())),
            _ => {}
        }
        if pairing.expire_time != 0 && pairing.expire_time <= now {
            return Err(Error::Forbidden(MSG_PAIRING_EXPIRED.to_string()));
        }
        let claim_token = gen_claim_token();
        // 先加密后落库：加密失败（主密钥缺失）须在建连接行之前暴露，
        // 不许落进下方补偿区再用 ? 提前返回、绕过孤儿清理。
        let down_secret_enc = self.encrypt_secret(dto.down_secret.trim())?;
        let link_id = self
            .repo()
            .insert_link(
                LINK_ROLE_HUB,
                dto.instance_uuid.trim(),
                dto.instance_name.trim(),
                dto.base_url.trim().trim_end_matches('/'),
                dto.version.trim(),
                LINK_PENDING,
                &utils::sha256_hex(&claim_token),
                "",
                now,
            )
            .await?;
        // 下行钥：中枢持有调成员 → 本库记为出站凭证（secret 加密存）。
        let down_scopes = dto
            .down_scopes
            .unwrap_or(SCOPE_META_READ | SCOPE_PRODUCT_READ | SCOPE_ORDER_READ | SCOPE_ORDER_PLACE | SCOPE_MEMBER_READ | SCOPE_WALLET_POST | SCOPE_CONFIG_PULL);
        // 落钥三步任一失败 → 补偿删除已落的凭证行与连接行，不留孤儿：
        // 配对码尚未标记已用，成员可用同一码重新 claim（从零开始）。
        let mut down_cred_id = 0;
        let mut fail: Option<Error> = None;
        match self
            .repo()
            .insert_credential(
                CONN_FEDERATION,
                link_id,
                DIRECTION_OUTBOUND,
                "",
                &format!("下行钥·{}", dto.instance_name.trim()),
                dto.down_access_key.trim(),
                "",
                &down_secret_enc,
                down_scopes,
                1,
                1,
                0,
                "none",
                Decimal::ZERO,
                0,
                600,
                0,
                "",
                now,
            )
            .await
        {
            Ok(id) => down_cred_id = id,
            Err(e) => fail = Some(e),
        }
        if fail.is_none() {
            if let Err(e) = self
                .repo()
                .update_link_credentials(link_id, 0, down_cred_id, now)
                .await
            {
                fail = Some(e);
            }
        }
        if fail.is_none() {
            if let Err(e) = self.repo().mark_pairing_used(pairing.id, link_id).await {
                fail = Some(e);
            }
        }
        if let Some(e) = fail {
            if down_cred_id > 0 {
                let _ = self.repo().delete_credential(down_cred_id).await;
            }
            let _ = self.repo().delete_link(link_id).await;
            return Err(e);
        }
        tracing::info!("联邦配对 claim 成功: link={link_id}, member={}", dto.instance_uuid);
        Ok(PairClaimVO {
            link_id,
            claim_token,
            status: LINK_PENDING,
        })
    }

    /// 查配对状态（claim token 哈希比对）。
    pub async fn pair_status(&self, dto: &PairStatusDTO) -> Result<PairStatusVO> {
        self.gate().await?;
        let link = self.load_claim_link(dto).await?;
        Ok(PairStatusVO {
            link_id: link.link_id,
            status: i32::from(link.status),
            reject_reason: link.reject_reason.clone(),
            approved_modules: link.approved_modules,
        })
    }

    /// 领取上行钥（批准后 7 天窗口内、凭 claim token 一次性领取）。
    pub async fn pair_activate(&self, dto: &PairStatusDTO) -> Result<PairActivateVO> {
        let settings = self.gate().await?;
        let link = self.load_claim_link(dto).await?;
        let now = self.now();
        if i32::from(link.status) == LINK_ACTIVE && link.claim_expire_time != 0 && link.claim_expire_time <= now
        {
            self.repo()
                .update_link_status(link.link_id, LINK_EXPIRED, "", now)
                .await?;
            return Err(Error::Forbidden(MSG_PAIRING_EXPIRED.to_string()));
        }
        if i32::from(link.status) != LINK_ACTIVE {
            return Err(Error::Forbidden(MSG_HUB_LINK_INACTIVE.to_string()));
        }
        if link.up_credential_id > 0 {
            return Err(Error::Forbidden(MSG_CLAIM_TOKEN_INVALID.to_string()));
        }
        let scopes = up_scopes_for_modules(link.approved_modules);
        settings
            .validate_scopes(scopes)
            .map_err(Error::Validation)?;
        let secret = gen_secret();
        let access_key = gen_access_key();
        let up_id = self
            .repo()
            .insert_credential(
                CONN_FEDERATION,
                link.link_id,
                DIRECTION_INBOUND,
                "",
                &format!("上行钥·{}", link.peer_name),
                &access_key,
                &utils::sha256_hex(&secret),
                "",
                scopes,
                1,
                1,
                0,
                "none",
                Decimal::ZERO,
                0,
                600,
                0,
                "",
                now,
            )
            .await?;
        // 回填/清 token 任一失败 → 补偿：先把连接的上行指针归零，再删已落的上行钥，
        // 不留「连接不知情、却真实有效」的悬空入站钥；claim token 未清，
        // 成员可重新领取（届时重新生成一把新钥，本把已删干净）。
        let mut fail: Option<Error> = None;
        if let Err(e) = self
            .repo()
            .update_link_credentials(link.link_id, up_id, link.down_credential_id, now)
            .await
        {
            fail = Some(e);
        }
        if fail.is_none() {
            if let Err(e) = self.repo().clear_link_claim_token(link.link_id, now).await {
                fail = Some(e);
            }
        }
        if let Some(e) = fail {
            let _ = self
                .repo()
                .update_link_credentials(link.link_id, 0, link.down_credential_id, now)
                .await;
            let _ = self.repo().delete_credential(up_id).await;
            return Err(e);
        }
        tracing::info!("联邦配对领取上行钥: link={}", link.link_id);
        Ok(PairActivateVO {
            link_id: link.link_id,
            status: LINK_ACTIVE,
            up_access_key: access_key,
            up_secret: secret,
        })
    }

    async fn load_claim_link(&self, dto: &PairStatusDTO) -> Result<HubLink> {
        let link = self
            .repo()
            .find_link_by_id(dto.link_id)
            .await?
            .ok_or_else(|| Error::NotFound(MSG_LINK_NOT_FOUND.to_string()))?;
        let provided = utils::sha256_hex(dto.claim_token.trim());
        if link.claim_token_hash.is_empty()
            || !constant_time_eq(provided.as_bytes(), link.claim_token_hash.as_bytes())
        {
            return Err(Error::Unauthorized(MSG_CLAIM_TOKEN_INVALID.to_string()));
        }
        Ok(link)
    }

    // ———————————————————— 连接管理（中枢侧管理端） ————————————————————
    pub async fn list_links(&self, q: &HubLinkListQuery) -> Result<PageResult<HubLinkVO>> {
        let (rows, total) = self.repo().list_links(q).await?;
        let now = utils::now_seconds();
        let list = rows.iter().map(|l| link_to_vo(l, now)).collect();
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

    pub(super) async fn load_link(&self, link_id: i32) -> Result<HubLink> {
        self.repo()
            .find_link_by_id(link_id)
            .await?
            .ok_or_else(|| Error::NotFound(MSG_LINK_NOT_FOUND.to_string()))
    }

    /// 批准连接（写批准模块上限/伙伴账户/结算结构 + 开 7 天领取窗口；不预签上行钥）。
    pub async fn approve_link(&self, dto: &HubLinkApproveDTO) -> Result<()> {
        let settings = self.gate().await?;
        let link = self.load_link(dto.link_id).await?;
        if i32::from(link.status) != LINK_PENDING {
            return Err(Error::Validation("仅待审批连接可批准".to_string()));
        }
        let modules = dto.approved_modules.unwrap_or(settings.module_bits());
        if modules & !settings.module_bits() != 0 {
            return Err(Error::Validation(
                "批准模块超出本机已开启的模块范围".to_string(),
            ));
        }
        let settle_mode = dto.settle_mode.as_deref().unwrap_or("");
        let settle_cycle = dto.settle_cycle.as_deref().unwrap_or("");
        let fund_channel = dto.fund_channel.as_deref().unwrap_or("");
        let rate_source = dto.rate_source.as_deref().unwrap_or("level");
        validate_settle_fields(settle_mode, settle_cycle, fund_channel, rate_source)
            .map_err(Error::Validation)?;
        // 伙伴账户绑定（P1 只落结构）：给了 user_id 必须真实存在。
        let partner_user_id = dto.partner_user_id.unwrap_or(0);
        if partner_user_id > 0
            && self
                .repos
                .member
                .user
                .find_by_id(partner_user_id)
                .await?
                .is_none()
        {
            return Err(Error::Validation("伙伴账户用户不存在".to_string()));
        }
        let now = self.now();
        let claim_expire = now + i32::try_from(CLAIM_WINDOW_SECONDS).unwrap_or(604_800);
        self.repo()
            .approve_link(
                dto.link_id,
                modules,
                partner_user_id,
                settle_mode,
                settle_cycle,
                fund_channel,
                rate_source,
                dto.rate_override.unwrap_or(Decimal::ZERO),
                claim_expire,
                now,
            )
            .await
    }

    /// 拒绝连接（成员轮询到拒绝后自清下行钥）。
    pub async fn reject_link(&self, dto: &HubLinkRejectDTO) -> Result<()> {
        self.gate().await?;
        let link = self.load_link(dto.link_id).await?;
        if i32::from(link.status) != LINK_PENDING {
            return Err(Error::Validation("仅待审批连接可拒绝".to_string()));
        }
        self.repo()
            .update_link_status(
                dto.link_id,
                LINK_REJECTED,
                dto.reason.as_deref().unwrap_or_default().trim(),
                self.now(),
            )
            .await
    }

    /// 连接启停（已激活 ⇄ 已停用；停用后其全部凭证运行时即刻失效）。
    pub async fn set_link_status(&self, link_id: i32, status: i32) -> Result<()> {
        self.gate().await?;
        let link = self.load_link(link_id).await?;
        if !matches!(status, LINK_ACTIVE | LINK_DISABLED) {
            return Err(Error::Validation("仅支持启用/停用两种状态".to_string()));
        }
        if i32::from(link.status) != LINK_ACTIVE && i32::from(link.status) != LINK_DISABLED {
            return Err(Error::Validation("该连接当前状态不可启停".to_string()));
        }
        self.repo()
            .update_link_status(link_id, status, &link.reject_reason, self.now())
            .await
    }

    /// 删除连接（双向凭证删除、已同步数据不自动删、调用日志保留）。
    /// 聚合映射口径变更（2026-11-21 验收观察项后定，偏离设计 §3.5 原口径）：
    /// §3.5 原定映射「置已断开（sync_state=4）保留」，但连接行删除后映射成
    /// 无主孤儿（验收实测 API 删连接后残 63 行、靠人工清扫）；改为随连接
    /// 一并删除——repo delete_link 在同一事务内先删映射、再删连接本体。
    pub async fn delete_link(&self, link_id: i32) -> Result<()> {
        self.gate().await?;
        let link = self.load_link(link_id).await?;
        if link.up_credential_id > 0 {
            self.repo().delete_credential(link.up_credential_id).await?;
        }
        if link.down_credential_id > 0 {
            self.repo()
                .delete_credential(link.down_credential_id)
                .await?;
        }
        self.repo().delete_link(link_id).await
    }

    // ———————————————————— 配对（成员侧，我的连接） ————————————————————
    /// 发起配对：本地签发下行钥 → 调中枢 claim → 建本地待审批连接。
    pub async fn initiate_pairing(&self, dto: &HubPairInitiateDTO) -> Result<HubLinkVO> {
        let settings = self.gate().await?;
        if !settings.capabilities.federation {
            return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
        }
        if settings.instance_uuid.is_empty() || settings.instance_base_url.is_empty() {
            return Err(Error::Validation(
                "请先在「设置 > 平台联邦」中完善本实例身份与对外地址".to_string(),
            ));
        }
        let hub_url = validate_base_url(dto.hub_base_url.as_deref().unwrap_or_default())
            .map_err(Error::Validation)?;
        let code = dto.pairing_code.as_deref().unwrap_or_default().trim();
        if code.is_empty() {
            return Err(Error::Validation("配对码不能为空".to_string()));
        }
        let down_access_key = gen_access_key();
        let down_secret = gen_secret();
        let down_scopes = SCOPE_META_READ | SCOPE_PRODUCT_READ | SCOPE_ORDER_READ
            | SCOPE_ORDER_PLACE | SCOPE_MEMBER_READ | SCOPE_WALLET_POST | SCOPE_CONFIG_PULL;
        let claim = hub_post_json(
            &hub_url,
            "/api/hub/v1/pair/claim",
            "",
            "",
            &json!({
                "pairingCode": code,
                "instanceUuid": settings.instance_uuid,
                "instanceName": settings.instance_name,
                "baseUrl": settings.instance_base_url,
                "version": INSTANCE_VERSION,
                "downAccessKey": down_access_key,
                "downSecret": down_secret,
                "downScopes": down_scopes,
            }),
        )
        .await?;
        let hub_link_id = claim.get("linkId").and_then(Value::as_i64).unwrap_or(0) as i32;
        let claim_token = claim
            .get("claimToken")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        if hub_link_id <= 0 || claim_token.is_empty() {
            return Err(Error::Internal("中枢 claim 响应不完整".to_string()));
        }
        let now = self.now();
        let link_id = self
            .repo()
            .insert_link(
                LINK_ROLE_MEMBER,
                "",
                "",
                &hub_url,
                "",
                LINK_PENDING,
                &utils::sha256_hex(&claim_token),
                &self.encrypt_secret(&claim_token)?,
                now,
            )
            .await?;
        // 本地落行三步任一失败 → 补偿删除已落的下行钥行与连接行，不留孤儿连接
        // （§3 实测：失败后留下 status=待审批、down_credential_id=0 的悬空行）。
        // 中枢侧连接已建、配对码已消耗，补偿只清本侧；成员须向中枢索取新码重试，
        // 中枢侧那条待审批连接由中枢管理员拒绝/过期处置（设计 §3.5）。
        let mut down_cred_id = 0;
        let mut fail: Option<Error> = None;
        if let Err(e) = self
            .repo()
            .update_link_peer_link_id(link_id, hub_link_id, now)
            .await
        {
            fail = Some(e);
        }
        if fail.is_none() {
            match self
                .repo()
                .insert_credential(
                    CONN_FEDERATION,
                    link_id,
                    DIRECTION_INBOUND,
                    "",
                    "下行钥·中枢",
                    &down_access_key,
                    &utils::sha256_hex(&down_secret),
                    "",
                    down_scopes,
                    1,
                    1,
                    0,
                    "none",
                    Decimal::ZERO,
                    0,
                    600,
                    0,
                    "",
                    now,
                )
                .await
            {
                Ok(id) => down_cred_id = id,
                Err(e) => fail = Some(e),
            }
        }
        if fail.is_none() {
            if let Err(e) = self
                .repo()
                .update_link_credentials(link_id, 0, down_cred_id, now)
                .await
            {
                fail = Some(e);
            }
        }
        if let Some(e) = fail {
            if down_cred_id > 0 {
                let _ = self.repo().delete_credential(down_cred_id).await;
            }
            let _ = self.repo().delete_link(link_id).await;
            return Err(e);
        }
        let link = self.load_link(link_id).await?;
        Ok(link_to_vo(&link, utils::now_seconds()))
    }

    /// 轮询配对状态：批准后自动领取上行钥并激活本地连接；被拒则自清下行钥。
    pub async fn poll_link(&self, link_id: i32) -> Result<HubLinkVO> {
        self.gate().await?;
        let link = self.load_link(link_id).await?;
        if i32::from(link.role) != LINK_ROLE_MEMBER || link.claim_token_enc.is_empty() {
            return Ok(link_to_vo(&link, utils::now_seconds()));
        }
        let now = self.now();
        // 角色感知复用（先于一切远程调用）：本连接已有出站行（= 上行钥本地副本）时，
        // 说明上一轮 poll 已领取并落库、只是回填连接中途失败。此刻中枢侧 claim
        // token 已在领取时烧毁，重走 pair/status 只会被以 token 失效拒绝——而本地
        // 这一行是上行 secret 的唯一副本，绝不可删、也无从再领。直接用它补完
        // 回填（批准模块已在领取前先行落库，见 ACTIVE 分支），全程幂等。
        if let Some(existing) = self
            .repo()
            .find_link_credential(link_id, DIRECTION_OUTBOUND)
            .await?
        {
            self.repo()
                .update_link_credentials(link_id, existing.credential_id, link.down_credential_id, now)
                .await?;
            self.repo()
                .update_link_activation(link_id, link.approved_modules, now)
                .await?;
            self.repo().clear_link_claim_token(link_id, now).await?;
            let link = self.load_link(link_id).await?;
            return Ok(link_to_vo(&link, utils::now_seconds()));
        }
        let token = self.decrypt_secret(&link.claim_token_enc)?;
        let body = json!({ "linkId": link.peer_link_id, "claimToken": token });
        let status = hub_post_json(&link.peer_base_url, "/api/hub/v1/pair/status", "", "", &body)
            .await?;
        let remote_status = status.get("status").and_then(Value::as_i64).unwrap_or(0) as i32;
        match remote_status {
            LINK_PENDING => Ok(link_to_vo(&link, utils::now_seconds())),
            LINK_REJECTED => {
                let reason = status
                    .get("rejectReason")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string();
                if link.down_credential_id > 0 {
                    self.repo().delete_credential(link.down_credential_id).await?;
                }
                self.repo()
                    .update_link_status(link_id, LINK_REJECTED, &reason, now)
                    .await?;
                self.repo().clear_link_claim_token(link_id, now).await?;
                let link = self.load_link(link_id).await?;
                Ok(link_to_vo(&link, utils::now_seconds()))
            }
            LINK_EXPIRED => {
                self.repo()
                    .update_link_status(link_id, LINK_EXPIRED, "", now)
                    .await?;
                self.repo().clear_link_claim_token(link_id, now).await?;
                let link = self.load_link(link_id).await?;
                Ok(link_to_vo(&link, utils::now_seconds()))
            }
            LINK_ACTIVE => {
                let approved_modules = status
                    .get("approvedModules")
                    .and_then(Value::as_i64)
                    .unwrap_or(0);
                // 先把批准模块落本地再领取：领取是一次性动作（中枢随即烧 token），
                // 此后任何一步失败都靠 poll 头部的复用路径补完回填，
                // 而复用路径只能从本地行读批准模块——故必须先行落库。
                self.repo()
                    .update_link_approved_modules(link_id, approved_modules, now)
                    .await?;
                let act = hub_post_json(
                    &link.peer_base_url,
                    "/api/hub/v1/pair/activate",
                    "",
                    "",
                    &body,
                )
                .await?;
                let up_access_key = act
                    .get("upAccessKey")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let up_secret = act.get("upSecret").and_then(Value::as_str).unwrap_or_default();
                if up_access_key.is_empty() || up_secret.is_empty() {
                    return Err(Error::Internal("中枢 activate 响应不完整".to_string()));
                }
                // 落钥带复用守卫：同（钥, 方向, 连接）已有行则复用，绝不重复插；
                // 插入报错时再复查一次（连接中断类错误下行可能已落库），查到即复用。
                // 注意失败时不删已落行：它已是上行 secret 的唯一副本（见 poll 头部复用）。
                let up_id = match self
                    .repo()
                    .find_credential_by_key_dir_link(
                        up_access_key,
                        DIRECTION_OUTBOUND,
                        link_id,
                    )
                    .await?
                {
                    Some(existing) => existing.credential_id,
                    None => {
                        let up_secret_enc = self.encrypt_secret(up_secret)?;
                        match self
                            .repo()
                            .insert_credential(
                                CONN_FEDERATION,
                                link_id,
                                DIRECTION_OUTBOUND,
                                "",
                                "上行钥·中枢",
                                up_access_key,
                                "",
                                &up_secret_enc,
                                up_scopes_for_modules(approved_modules),
                                1,
                                1,
                                0,
                                "none",
                                Decimal::ZERO,
                                0,
                                600,
                                0,
                                "",
                                now,
                            )
                            .await
                        {
                            Ok(id) => id,
                            Err(e) => match self
                                .repo()
                                .find_credential_by_key_dir_link(
                                    up_access_key,
                                    DIRECTION_OUTBOUND,
                                    link_id,
                                )
                                .await
                            {
                                Ok(Some(existing)) => existing.credential_id,
                                _ => return Err(e),
                            },
                        }
                    }
                };
                self.repo()
                    .update_link_credentials(link_id, up_id, link.down_credential_id, now)
                    .await?;
                self.repo()
                    .update_link_activation(link_id, approved_modules, now)
                    .await?;
                self.repo().clear_link_claim_token(link_id, now).await?;
                let link = self.load_link(link_id).await?;
                Ok(link_to_vo(&link, utils::now_seconds()))
            }
            _ => Ok(link_to_vo(&link, utils::now_seconds())),
        }
    }

    /// 成员侧手动发一次心跳（自动调度在 P4 随配置下发一并接入）。
    pub async fn send_heartbeat(&self, link_id: i32) -> Result<()> {
        let settings = self.gate().await?;
        let link = self.load_link(link_id).await?;
        if i32::from(link.role) != LINK_ROLE_MEMBER || i32::from(link.status) != LINK_ACTIVE {
            return Err(Error::Validation("仅已激活的成员连接可发送心跳".to_string()));
        }
        let cred = self.load_credential(link.up_credential_id).await?;
        let secret = self.decrypt_secret(&cred.secret_enc)?;
        hub_post_json(
            &link.peer_base_url,
            "/api/hub/v1/heartbeat",
            &cred.access_key,
            &secret,
            &json!({
                "instanceUuid": settings.instance_uuid,
                "version": INSTANCE_VERSION,
                "modules": settings.module_bits(),
            }),
        )
        .await?;
        Ok(())
    }

    // ———————————————————— 心跳与地址报备（被调用侧） ————————————————————
    /// 接收心跳：更新连接注册表（最后心跳时间 + 负载快照）。
    pub async fn receive_heartbeat(
        &self,
        cred: &HubCredential,
        dto: &HeartbeatDTO,
    ) -> Result<HeartbeatVO> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("心跳凭证未绑定连接".to_string()));
        }
        let link = self.load_link(cred.link_id).await?;
        if !link.peer_instance_uuid.is_empty()
            && dto.instance_uuid.trim() != link.peer_instance_uuid
        {
            return Err(Error::Forbidden("心跳实例身份与连接不一致".to_string()));
        }
        let payload = serde_json::to_string(dto).unwrap_or_default();
        let now = self.now();
        self.repo().update_link_heartbeat(link.link_id, &payload, now).await?;
        // 三期②点亮：该连接有高于其回执水位的生效配置包时为 true。
        let has_config_package = self
            .repo()
            .has_unacked_config_package(link.link_id, now)
            .await
            .unwrap_or(false);
        Ok(HeartbeatVO {
            server_time: i64::from(now),
            link_status: i32::from(link.status),
            has_config_package,
        })
    }

    /// 地址变更报备：用下行钥回拨新地址验明实例身份后才切换。
    pub async fn update_endpoint(
        &self,
        cred: &HubCredential,
        dto: &UpdateEndpointDTO,
    ) -> Result<()> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("凭证未绑定连接".to_string()));
        }
        let link = self.load_link(cred.link_id).await?;
        if dto.instance_uuid.trim() != link.peer_instance_uuid {
            return Err(Error::Forbidden("实例身份与连接不一致".to_string()));
        }
        let new_url = validate_base_url(&dto.new_base_url).map_err(Error::Validation)?;
        let down = self.load_credential(link.down_credential_id).await?;
        let secret = self.decrypt_secret(&down.secret_enc)?;
        let meta = hub_get_json(&new_url, "/api/hub/v1/meta", &down.access_key, &secret).await?;
        let remote_uuid = meta
            .get("instanceUuid")
            .and_then(Value::as_str)
            .unwrap_or_default();
        if remote_uuid != link.peer_instance_uuid {
            return Err(Error::Forbidden("新地址实例身份不一致，拒绝切换".to_string()));
        }
        self.repo()
            .update_link_peer_url(link.link_id, &new_url, self.now())
            .await
    }

}
