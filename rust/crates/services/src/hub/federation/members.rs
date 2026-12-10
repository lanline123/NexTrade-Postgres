//! 二期：会员同步（设计 §6.1/§6.2/§6.4）。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use serde_json::{json, Value};
use nextrade_common::utils;
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use super::FederationService;
use super::common::*;

impl FederationService {
    // ———————————————————— 二期：会员同步（设计 §6.1/§6.2/§6.4） ————————————————————
    /// 中枢侧接收一批会员同步事件（member.sync 已由路由鉴权 + 验签）。
    pub async fn receive_member_sync(
        &self,
        cred: &HubCredential,
        dto: &MemberSyncDTO,
    ) -> Result<MemberSyncResultVO> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("会员同步凭证未绑定连接".to_string()));
        }
        let link = self.load_link(cred.link_id).await?;
        let now = self.now();
        let mut results = Vec::with_capacity(dto.events.len());
        for ev in &dto.events {
            results.push(self.apply_member_event(&link, ev, now).await?);
        }
        Ok(MemberSyncResultVO {
            results,
            server_time: i64::from(now),
        })
    }

    /// 单条会员事件落账：已有映射走快照后写优先；新面孔走手机号匹配裁决。
    async fn apply_member_event(
        &self,
        link: &HubLink,
        ev: &MemberSyncEvent,
        now: i32,
    ) -> Result<MemberSyncItemVO> {
        let remote = ev.remote_member_id;
        let item = |gid: &str, outcome: &str| MemberSyncItemVO {
            remote_member_id: remote,
            global_member_id: gid.to_string(),
            outcome: outcome.to_string(),
        };
        if remote <= 0 {
            return Ok(item("", "skipped"));
        }
        let link_id = link.link_id;
        if ev.event_type.trim() == "unbind" {
            return match self.repo().find_member_link_by_remote(link_id, remote).await? {
                Some(row) => {
                    self.repo()
                        .set_member_link_status(link_id, remote, MEMBER_LINK_UNBOUND, now)
                        .await?;
                    Ok(item(&row.global_member_id, "unbound"))
                }
                None => Ok(item("", "skipped")),
            };
        }
        let mobile = ev.mobile.trim().to_string();
        let stamp = i32::try_from(ev.profile_updated_at).unwrap_or(i32::MAX);
        if let Some(row) = self.repo().find_member_link_by_remote(link_id, remote).await? {
            // 换号且新号已被别的全局 ID 占用 → 身份类变更不自动覆盖，进冲突队列。
            if !mobile.is_empty() {
                let new_hash = utils::sha256_hex(&mobile);
                if new_hash != row.mobile_hash {
                    let others = self.repo().list_member_links_by_mobile_hash(&new_hash).await?;
                    if let Some(other) = others
                        .iter()
                        .find(|r| r.global_member_id != row.global_member_id)
                    {
                        let gid = other.global_member_id.clone();
                        self.enqueue_conflict(link_id, ev, &new_hash, CONFLICT_MOBILE_CLAIMED, &gid, now)
                            .await?;
                        return Ok(item("", "conflict"));
                    }
                }
            }
            if stamp >= row.profile_updated_at {
                let (hash, enc) = if mobile.is_empty() {
                    (row.mobile_hash.clone(), row.mobile_enc.clone())
                } else {
                    (utils::sha256_hex(&mobile), self.encrypt_mobile(&mobile))
                };
                self.repo()
                    .update_member_link_snapshot(
                        row.id,
                        &hash,
                        &enc,
                        ev.nickname.trim(),
                        ev.avatar.trim(),
                        ev.birthday.trim(),
                        ev.email.trim(),
                        ev.real_name.trim(),
                        stamp,
                        now,
                    )
                    .await?;
            }
            return Ok(item(&row.global_member_id, "linked"));
        }
        // 新面孔：只有已验证手机号能进自动匹配（设计 §6.2）。
        if mobile.is_empty() {
            return Ok(item("", "skipped"));
        }
        let hash = utils::sha256_hex(&mobile);
        if !ev.mobile_validated {
            self.enqueue_conflict(link_id, ev, &hash, CONFLICT_UNVERIFIED_MOBILE, "", now)
                .await?;
            return Ok(item("", "conflict"));
        }
        let rows = self.repo().list_member_links_by_mobile_hash(&hash).await?;
        let match_rows: Vec<MobileMatchRow> = rows
            .iter()
            .map(|r| MobileMatchRow {
                global_member_id: r.global_member_id.clone(),
                link_id: r.link_id,
                remote_member_id: r.remote_member_id,
                real_name: r.real_name.clone(),
            })
            .collect();
        match decide_member_match(&match_rows, link_id, ev.real_name.trim()) {
            MemberMatchDecision::CreateNew => {
                let gid = format_global_member_id(&uuid::Uuid::new_v4().to_string());
                self.insert_member_link_from_event(&gid, link_id, ev, &hash, stamp, now)
                    .await?;
                Ok(item(&gid, "created"))
            }
            MemberMatchDecision::LinkTo(gid) => {
                self.insert_member_link_from_event(&gid, link_id, ev, &hash, stamp, now)
                    .await?;
                Ok(item(&gid, "linked"))
            }
            MemberMatchDecision::Conflict(kind, candidate) => {
                self.enqueue_conflict(link_id, ev, &hash, kind, &candidate, now)
                    .await?;
                Ok(item("", "conflict"))
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    async fn insert_member_link_from_event(
        &self,
        gid: &str,
        link_id: i32,
        ev: &MemberSyncEvent,
        mobile_hash: &str,
        stamp: i32,
        now: i32,
    ) -> Result<()> {
        self.repo()
            .insert_member_link(
                gid,
                link_id,
                ev.remote_member_id,
                mobile_hash,
                &self.encrypt_mobile(ev.mobile.trim()),
                ev.nickname.trim(),
                ev.avatar.trim(),
                ev.birthday.trim(),
                ev.email.trim(),
                ev.real_name.trim(),
                stamp,
                now,
            )
            .await?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    async fn enqueue_conflict(
        &self,
        link_id: i32,
        ev: &MemberSyncEvent,
        mobile_hash: &str,
        conflict_type: &str,
        candidate: &str,
        now: i32,
    ) -> Result<()> {
        self.repo()
            .insert_member_conflict(
                link_id,
                ev.remote_member_id,
                mobile_hash,
                &self.encrypt_mobile(ev.mobile.trim()),
                ev.nickname.trim(),
                ev.avatar.trim(),
                ev.birthday.trim(),
                ev.email.trim(),
                ev.real_name.trim(),
                i32::try_from(ev.profile_updated_at).unwrap_or(i32::MAX),
                candidate,
                conflict_type,
                now,
            )
            .await
    }

    /// 成员侧应答中枢下钻（member.read）：按全局 ID（经本地映射）或手机号
    /// 回本地会员资料。查无此人 → 404（范围外与不存在不区分，设计 §9.4）。
    pub async fn hub_member_query(
        &self,
        cred: &HubCredential,
        global_member_id: &str,
        mobile: &str,
    ) -> Result<MemberQueryVO> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("会员查询凭证未绑定连接".to_string()));
        }
        let gid = global_member_id.trim();
        let user = if !gid.is_empty() {
            let map = self
                .repo()
                .find_member_map_by_global(cred.link_id, gid)
                .await?
                .ok_or_else(|| Error::NotFound(MSG_MEMBER_NOT_FOUND.to_string()))?;
            self.repo()
                .find_local_member_by_id(map.local_user_id)
                .await?
        } else if !mobile.trim().is_empty() {
            self.repo().find_local_member_by_mobile(mobile.trim()).await?
        } else {
            return Err(Error::Validation("缺少 globalMemberId 或 mobile".to_string()));
        };
        let user = user.ok_or_else(|| Error::NotFound(MSG_MEMBER_NOT_FOUND.to_string()))?;
        let mapped_gid = self
            .repo()
            .find_member_map_by_user(cred.link_id, user.user_id)
            .await?
            .map(|m| m.global_member_id)
            .unwrap_or_else(|| gid.to_string());
        Ok(MemberQueryVO {
            global_member_id: mapped_gid,
            local_member_id: user.user_id,
            mobile_masked: mask_mobile(&user.mobile),
            nickname: user.nickname.clone().unwrap_or_default(),
            avatar: user.avatar.clone().unwrap_or_default(),
            birthday: user.birthday.clone().unwrap_or_default(),
            email: user.email.clone().unwrap_or_default(),
            account_status: user.status.unwrap_or(-1),
        })
    }

    /// 中枢侧应答成员锚点核对（member.sync 通道）：回该全局 ID 在调用方
    /// 连接名下的映射状态与资料版本戳（身份类以中枢为准，设计 §6.4）。
    pub async fn hub_member_anchor(
        &self,
        cred: &HubCredential,
        global_member_id: &str,
    ) -> Result<MemberAnchorVO> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("锚点核对凭证未绑定连接".to_string()));
        }
        let gid = global_member_id.trim();
        let any = self.repo().find_member_link_by_global(gid).await?;
        let mine = self
            .repo()
            .find_member_link_by_link_global(cred.link_id, gid)
            .await?;
        Ok(MemberAnchorVO {
            global_member_id: gid.to_string(),
            exists: any.is_some(),
            link_status: mine
                .as_ref()
                .map(|r| i32::from(r.status))
                .unwrap_or(0),
            mobile_masked: mine
                .as_ref()
                .map(|r| self.masked_mobile_of(&r.mobile_enc))
                .unwrap_or_else(|| "****".to_string()),
            profile_updated_at: mine.map(|r| r.profile_updated_at).unwrap_or(0),
        })
    }

    /// 成员侧手动同步会员到中枢（自动调度同心跳口径留后续）：按 user_id
    /// 游标增量分批推送，回执的全局 ID 落本地映射 hub_member_map。
    pub async fn sync_members(&self, link_id: i32) -> Result<Value> {
        let settings = self.gate().await?;
        if !settings.modules.member {
            return Err(Error::Forbidden(MSG_MEMBER_MODULE_OFF.to_string()));
        }
        let link = self.load_link(link_id).await?;
        if i32::from(link.role) != LINK_ROLE_MEMBER || i32::from(link.status) != LINK_ACTIVE {
            return Err(Error::Validation("仅已激活的成员连接可同步会员".to_string()));
        }
        if link.approved_modules & MODULE_MEMBER == 0 {
            return Err(Error::Forbidden(MSG_MEMBER_MODULE_OFF.to_string()));
        }
        let cred = self.load_credential(link.up_credential_id).await?;
        let secret = self.decrypt_secret(&cred.secret_enc)?;
        let now = self.now();
        let mut cursor = link.member_sync_cursor;
        let (mut scanned, mut created, mut linked, mut conflict, mut skipped) =
            (0i64, 0i64, 0i64, 0i64, 0i64);
        for _ in 0..20 {
            let rows = self.repo().list_local_members_after(cursor, 100).await?;
            if rows.is_empty() {
                break;
            }
            let events: Vec<MemberSyncEvent> = rows
                .iter()
                .map(|u| MemberSyncEvent {
                    remote_member_id: u.user_id,
                    event_type: "upsert".to_string(),
                    mobile: u.mobile.clone(),
                    mobile_validated: u.mobile_validated == 1,
                    email: u.email.clone().unwrap_or_default(),
                    nickname: u.nickname.clone().unwrap_or_default(),
                    avatar: u.avatar.clone().unwrap_or_default(),
                    birthday: u.birthday.clone().unwrap_or_default(),
                    real_name: String::new(),
                    profile_updated_at: i64::from(u.reg_time.max(u.last_login)),
                })
                .collect();
            let resp = hub_post_json_signed(
                &link.peer_base_url,
                "/api/hub/v1/members/sync",
                &cred.access_key,
                &secret,
                &json!({ "events": events }),
            )
            .await?;
            let results = resp
                .get("results")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            for (u, r) in rows.iter().zip(results.iter()) {
                let outcome = r.get("outcome").and_then(Value::as_str).unwrap_or("");
                let gid = r
                    .get("globalMemberId")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                match outcome {
                    "created" => created += 1,
                    "linked" => linked += 1,
                    "conflict" => conflict += 1,
                    _ => skipped += 1,
                }
                if !gid.is_empty() && matches!(outcome, "created" | "linked") {
                    self.repo()
                        .upsert_member_map(
                            link_id,
                            u.user_id,
                            gid,
                            u.reg_time.max(u.last_login),
                            now,
                        )
                        .await?;
                }
            }
            scanned += rows.len() as i64;
            cursor = rows.last().map(|u| u.user_id).unwrap_or(cursor);
            self.repo().update_link_member_cursor(link_id, cursor, now).await?;
            if rows.len() < 100 {
                break;
            }
        }
        tracing::info!(
            "联邦会员同步完成: link={link_id}, scanned={scanned}, created={created}, linked={linked}, conflict={conflict}"
        );
        Ok(json!({
            "scanned": scanned,
            "created": created,
            "linked": linked,
            "conflict": conflict,
            "skipped": skipped,
            "cursor": cursor,
        }))
    }

    /// 管理端：会员映射列表（中枢侧，会员模块闸）。
    pub async fn list_members(
        &self,
        q: &HubMemberListQuery,
    ) -> Result<PageResult<HubMemberLinkVO>> {
        self.gate_module(MODULE_MEMBER, MSG_MEMBER_MODULE_OFF).await?;
        let (rows, total) = self.repo().list_member_links(q).await?;
        let list = rows
            .iter()
            .map(|r| HubMemberLinkVO {
                id: r.id,
                global_member_id: r.global_member_id.clone(),
                link_id: r.link_id,
                remote_member_id: r.remote_member_id,
                mobile_masked: self.masked_mobile_of(&r.mobile_enc),
                nickname: r.nickname.clone(),
                avatar: r.avatar.clone(),
                birthday: r.birthday.clone(),
                email: r.email.clone(),
                profile_updated_at: r.profile_updated_at,
                status: i32::from(r.status),
                add_time: r.add_time,
                update_time: r.update_time,
            })
            .collect();
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

    /// 管理端：冲突队列列表。
    pub async fn list_member_conflicts(
        &self,
        q: &HubMemberConflictListQuery,
    ) -> Result<PageResult<HubMemberConflictVO>> {
        self.gate_module(MODULE_MEMBER, MSG_MEMBER_MODULE_OFF).await?;
        let (rows, total) = self.repo().list_member_conflicts(q).await?;
        let list = rows
            .iter()
            .map(|r| HubMemberConflictVO {
                id: r.id,
                link_id: r.link_id,
                remote_member_id: r.remote_member_id,
                mobile_masked: self.masked_mobile_of(&r.mobile_enc),
                nickname: r.nickname.clone(),
                email: r.email.clone(),
                candidate_global_member_id: r.candidate_global_member_id.clone(),
                conflict_type: r.conflict_type.clone(),
                status: i32::from(r.status),
                add_time: r.add_time,
                update_time: r.update_time,
            })
            .collect();
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

    /// 管理端：冲突裁决（link 关联候选 / separate 独立建号 / ignore 忽略）。
    /// 裁决落映射时复用冲突行内的上报快照，不回源再取。
    pub async fn resolve_member_conflict(&self, dto: &HubMemberResolveDTO) -> Result<()> {
        self.gate_module(MODULE_MEMBER, MSG_MEMBER_MODULE_OFF).await?;
        let conflict = self
            .repo()
            .find_member_conflict(dto.conflict_id)
            .await?
            .ok_or_else(|| Error::NotFound(MSG_CONFLICT_NOT_FOUND.to_string()))?;
        if i32::from(conflict.status) != MEMBER_CONFLICT_PENDING {
            return Err(Error::Validation("该冲突已处理".to_string()));
        }
        let now = self.now();
        let (gid, resolved) = match dto.action.trim() {
            "link" => {
                if conflict.candidate_global_member_id.is_empty() {
                    return Err(Error::Validation(
                        "该冲突无候选全局会员，请改用独立建号".to_string(),
                    ));
                }
                (conflict.candidate_global_member_id.clone(), MEMBER_CONFLICT_LINKED)
            }
            "separate" => (
                format_global_member_id(&uuid::Uuid::new_v4().to_string()),
                MEMBER_CONFLICT_SEPARATE,
            ),
            "ignore" => (String::new(), MEMBER_CONFLICT_IGNORED),
            _ => return Err(Error::Validation("裁决动作非法".to_string())),
        };
        if !gid.is_empty()
            && self
                .repo()
                .find_member_link_by_remote(conflict.link_id, conflict.remote_member_id)
                .await?
                .is_none()
        {
            self.repo()
                .insert_member_link(
                    &gid,
                    conflict.link_id,
                    conflict.remote_member_id,
                    &conflict.mobile_hash,
                    &conflict.mobile_enc,
                    &conflict.nickname,
                    &conflict.avatar,
                    &conflict.birthday,
                    &conflict.email,
                    &conflict.real_name,
                    conflict.profile_updated_at,
                    now,
                )
                .await?;
        }
        self.repo()
            .update_member_conflict_status(conflict.id, resolved, now)
            .await
    }

}
