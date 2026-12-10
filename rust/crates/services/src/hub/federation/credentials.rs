//! 联邦凭证管理（设计 §4）、受众解析与联邦面鉴权/调用日志。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use std::collections::{HashMap, HashSet};
use std::time::Instant;
use rust_decimal::Decimal;
use nextrade_common::utils;
use nextrade_core::models::catalog::product_feed::{
    expand_categories, validate_rule, FeedAudience, FeedProductListQuery, PriceRule,
    SCOPE_CATEGORIES, SCOPE_PRODUCTS,
};
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use super::FederationService;
use super::common::*;

impl FederationService {
    // ———————————————————— 凭证管理（设计 §4） ————————————————————
    /// 凭证 → VO（范围 id 列表按需回填；product_count 入站钥实时算，出站钥 -1）。
    async fn credential_vo(&self, cred: &HubCredential, _with_ids: bool) -> Result<HubCredentialVO> {
        let (shop_ids, product_count) = if i32::from(cred.direction) == DIRECTION_INBOUND {
            let shops = if cred.scope_all_shops == 1 {
                Vec::new()
            } else {
                self.repo()
                    .list_id_list("hub_credential_shop", "shop_id", cred.credential_id)
                    .await?
            };
            let aud = self.audience_for_credential(cred).await?;
            (shops, self.feed.count_for(&aud).await?)
        } else {
            (Vec::new(), -1)
        };
        Ok(HubCredentialVO {
            credential_id: cred.credential_id,
            conn_type: i32::from(cred.conn_type),
            link_id: cred.link_id,
            direction: i32::from(cred.direction),
            peer_base_url: cred.peer_base_url.clone(),
            cred_name: cred.cred_name.clone(),
            access_key: cred.access_key.clone(),
            secret_masked: if i32::from(cred.direction) == DIRECTION_OUTBOUND {
                mask_secret(&self.decrypt_secret(&cred.secret_enc).unwrap_or_default())
            } else {
                String::new()
            },
            scopes: cred.scopes,
            scope_names: scope_names(cred.scopes)
                .into_iter()
                .map(ToString::to_string)
                .collect(),
            scope_all_shops: cred.scope_all_shops == 1,
            shop_ids,
            scope_mode: i32::from(cred.scope_mode),
            include_inquiry: cred.include_inquiry == 1,
            price_rule_type: cred.price_rule_type.clone(),
            price_rule_value: cred.price_rule_value,
            status: i32::from(cred.status),
            expire_time: cred.expire_time,
            rate_limit_per_min: cred.rate_limit_per_min,
            daily_quota: cred.daily_quota,
            ip_whitelist: cred.ip_whitelist.clone(),
            last_used_time: cred.last_used_time,
            call_count: cred.call_count,
            add_time: cred.add_time,
            update_time: cred.update_time,
            product_count,
        })
    }

    pub async fn list_credentials(
        &self,
        q: &HubCredentialListQuery,
    ) -> Result<PageResult<HubCredentialVO>> {
        let (rows, total) = self.repo().list_credentials(q).await?;
        let mut list = Vec::with_capacity(rows.len());
        for cred in &rows {
            list.push(self.credential_vo(cred, false).await?);
        }
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

    pub(super) async fn load_credential(&self, credential_id: i32) -> Result<HubCredential> {
        self.repo()
            .find_credential_by_id(credential_id)
            .await?
            .ok_or_else(|| Error::NotFound(MSG_CRED_NOT_FOUND.to_string()))
    }

    pub async fn credential_detail(
        &self,
        credential_id: i32,
    ) -> Result<HubCredentialDetailVO> {
        let cred = self.load_credential(credential_id).await?;
        let vo = self.credential_vo(&cred, true).await?;
        let product_ids = self
            .repo()
            .list_id_list("hub_credential_product", "product_id", credential_id)
            .await?;
        let category_ids = self
            .repo()
            .list_id_list("hub_credential_category", "category_id", credential_id)
            .await?;
        let overrides = self.repo().list_all_overrides(credential_id).await?;
        let mut override_vos = Vec::with_capacity(overrides.len());
        for ov in &overrides {
            override_vos.push(HubPriceOverrideVO {
                product_id: ov.product_id,
                product_name: None,
                base_price: None,
                rule_type: ov.rule_type.clone(),
                rule_value: ov.rule_value,
                final_price: None,
            });
        }
        Ok(HubCredentialDetailVO {
            cred: vo,
            product_ids,
            category_ids,
            price_overrides: override_vos,
        })
    }

    /// 校验一份凭证保存入参（名称/scopes/范围/规则），返回清洗后的关键字段。
    #[allow(clippy::too_many_arguments)]
    fn validate_credential_fields(
        settings: &FederationSettings,
        name: &str,
        scopes: i64,
        scope_mode: i32,
        product_ids: &[i32],
        category_ids: &[i32],
        rule_type: &str,
        rule_value: Decimal,
        expire_time: i32,
        now: i32,
    ) -> Result<()> {
        if name.trim().is_empty() {
            return Err(Error::Validation(MSG_CRED_NAME_REQUIRED.to_string()));
        }
        settings
            .validate_scopes(scopes)
            .map_err(Error::Validation)?;
        if !(1..=3).contains(&scope_mode) {
            return Err(Error::Validation("商品范围模式非法".to_string()));
        }
        if scope_mode == SCOPE_PRODUCTS && product_ids.is_empty() {
            return Err(Error::Validation(
                "指定商品范围时商品清单不能为空".to_string(),
            ));
        }
        if scope_mode == SCOPE_CATEGORIES && category_ids.is_empty() {
            return Err(Error::Validation(
                "指定分类范围时分类清单不能为空".to_string(),
            ));
        }
        validate_rule(rule_type, rule_value).map_err(Error::Validation)?;
        if expire_time != 0 && expire_time <= now {
            return Err(Error::Validation("过期时间必须晚于当前时间".to_string()));
        }
        Ok(())
    }

    /// 新建凭证。入站钥：本地签发（secret 明文只回这一次）；
    /// 出站钥：登记对端签发的钥（secret 加密落库）。
    pub async fn create_credential(
        &self,
        dto: &HubCredentialSaveDTO,
    ) -> Result<HubCredentialSecretVO> {
        let settings = self.gate().await?;
        let now = self.now();
        let direction = dto.direction.unwrap_or(DIRECTION_INBOUND);
        let conn_type = dto.conn_type.unwrap_or(CONN_SUPPLY_OUT);
        let name = dto.cred_name.as_deref().unwrap_or_default().trim().to_string();
        let scopes = dto.scopes.unwrap_or(SCOPE_META_READ | SCOPE_PRODUCT_READ);
        let scope_mode = dto.scope_mode.unwrap_or(1);
        let rule_type = dto
            .price_rule_type
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("none")
            .to_string();
        let rule_value = dto.price_rule_value.unwrap_or(Decimal::ZERO);
        let expire_time = dto.expire_time.unwrap_or(0);
        Self::validate_credential_fields(
            &settings,
            &name,
            scopes,
            scope_mode,
            &dto.product_ids,
            &dto.category_ids,
            &rule_type,
            rule_value,
            expire_time,
            now,
        )?;

        let (access_key, secret_plain, secret_hash, secret_enc) = if direction
            == DIRECTION_OUTBOUND
        {
            let ak = dto
                .peer_access_key
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| Error::Validation("出站凭证必须填写对端 accessKey".to_string()))?;
            let secret = dto
                .peer_secret
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| Error::Validation("出站凭证必须填写对端 secret".to_string()))?;
            (
                ak.to_string(),
                String::new(),
                String::new(),
                self.encrypt_secret(secret)?,
            )
        } else {
            let secret = gen_secret();
            let hash = utils::sha256_hex(&secret);
            (gen_access_key(), secret, hash, String::new())
        };

        let peer_base_url = if direction == DIRECTION_OUTBOUND {
            let url = dto.peer_base_url.as_deref().unwrap_or_default().trim();
            validate_base_url(url).map_err(Error::Validation)?;
            url.trim_end_matches('/').to_string()
        } else {
            String::new()
        };

        let id = self
            .repo()
            .insert_credential(
                conn_type,
                0,
                direction,
                &peer_base_url,
                &name,
                &access_key,
                &secret_hash,
                &secret_enc,
                scopes,
                i32::from(dto.scope_all_shops.unwrap_or(true)),
                scope_mode,
                i32::from(dto.include_inquiry.unwrap_or(false)),
                &rule_type,
                rule_value,
                expire_time,
                dto.rate_limit_per_min.unwrap_or(600),
                dto.daily_quota.unwrap_or(0),
                dto.ip_whitelist.as_deref().unwrap_or_default(),
                now,
            )
            .await?;
        self.replace_credential_scopes(id, dto).await?;
        tracing::info!("新建联邦凭证: id={id}, access_key={access_key}, direction={direction}");
        Ok(HubCredentialSecretVO {
            credential_id: id,
            access_key,
            secret: secret_plain,
        })
    }

    async fn replace_credential_scopes(
        &self,
        credential_id: i32,
        dto: &HubCredentialSaveDTO,
    ) -> Result<()> {
        let repo = self.repo();
        if dto.scope_all_shops.unwrap_or(true) {
            repo.replace_id_list("hub_credential_shop", "shop_id", credential_id, &[])
                .await?;
        } else {
            repo.replace_id_list(
                "hub_credential_shop",
                "shop_id",
                credential_id,
                &dto.shop_ids,
            )
            .await?;
        }
        repo.replace_id_list(
            "hub_credential_product",
            "product_id",
            credential_id,
            &dto.product_ids,
        )
        .await?;
        repo.replace_id_list(
            "hub_credential_category",
            "category_id",
            credential_id,
            &dto.category_ids,
        )
        .await?;
        Ok(())
    }

    /// 编辑凭证（范围清单整体替换；secret 不可经编辑改，出站钥换钥走 peer 字段）。
    pub async fn update_credential(&self, dto: &HubCredentialSaveDTO) -> Result<()> {
        let settings = self.gate().await?;
        let credential_id = dto
            .credential_id
            .ok_or_else(|| Error::Validation("缺少 credentialId".to_string()))?;
        let existing = self.load_credential(credential_id).await?;
        let now = self.now();
        let name = dto
            .cred_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&existing.cred_name)
            .to_string();
        let scopes = dto.scopes.unwrap_or(existing.scopes);
        let scope_mode = dto.scope_mode.unwrap_or(i32::from(existing.scope_mode));
        let rule_type = dto
            .price_rule_type
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&existing.price_rule_type)
            .to_string();
        let rule_value = dto.price_rule_value.unwrap_or(existing.price_rule_value);
        let expire_time = dto.expire_time.unwrap_or(existing.expire_time);
        Self::validate_credential_fields(
            &settings,
            &name,
            scopes,
            scope_mode,
            &dto.product_ids,
            &dto.category_ids,
            &rule_type,
            rule_value,
            expire_time,
            now,
        )?;
        let peer_base_url = if i32::from(existing.direction) == DIRECTION_OUTBOUND {
            match dto.peer_base_url.as_deref().map(str::trim) {
                Some(url) if !url.is_empty() => {
                    validate_base_url(url).map_err(Error::Validation)?;
                    url.trim_end_matches('/').to_string()
                }
                _ => existing.peer_base_url.clone(),
            }
        } else {
            existing.peer_base_url.clone()
        };
        self.repo()
            .update_credential_fields(
                credential_id,
                &name,
                scopes,
                i32::from(dto.scope_all_shops.unwrap_or(existing.scope_all_shops == 1)),
                scope_mode,
                i32::from(dto.include_inquiry.unwrap_or(existing.include_inquiry == 1)),
                &rule_type,
                rule_value,
                dto.status.unwrap_or(i32::from(existing.status)),
                expire_time,
                dto.rate_limit_per_min
                    .unwrap_or(existing.rate_limit_per_min),
                dto.daily_quota.unwrap_or(existing.daily_quota),
                dto.ip_whitelist
                    .as_deref()
                    .unwrap_or(&existing.ip_whitelist),
                &peer_base_url,
                now,
            )
            .await?;
        // 出站钥换钥：填了新 secret/accessKey 才更新。
        if i32::from(existing.direction) == DIRECTION_OUTBOUND {
            if let Some(secret) = dto
                .peer_secret
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let enc = self.encrypt_secret(secret)?;
                self.repo()
                    .update_credential_secret_enc(credential_id, &enc, now)
                    .await?;
            }
            if let Some(ak) = dto
                .peer_access_key
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                self.repo()
                    .update_credential_access_key(credential_id, ak, now)
                    .await?;
            }
        }
        self.replace_credential_scopes(credential_id, dto).await?;
        Ok(())
    }

    /// 重置入站钥 secret（旧 secret 立即失效；明文只回这一次）。
    pub async fn reset_credential_secret(
        &self,
        credential_id: i32,
    ) -> Result<HubCredentialSecretVO> {
        self.gate().await?;
        let cred = self.load_credential(credential_id).await?;
        if i32::from(cred.direction) != DIRECTION_INBOUND {
            return Err(Error::Validation(
                "出站凭证的 secret 由对端签发，不能在此重置".to_string(),
            ));
        }
        let secret = gen_secret();
        self.repo()
            .update_credential_secret_hash(
                credential_id,
                &utils::sha256_hex(&secret),
                self.now(),
            )
            .await?;
        Ok(HubCredentialSecretVO {
            credential_id,
            access_key: cred.access_key,
            secret,
        })
    }

    /// 删除凭证（连带范围子表与覆盖；调用日志保留）。
    pub async fn delete_credential(&self, credential_id: i32) -> Result<()> {
        self.gate().await?;
        let _ = self.load_credential(credential_id).await?;
        self.repo().delete_credential(credential_id).await
    }

    /// 保存单品价格覆盖。
    pub async fn save_override(&self, dto: &HubPriceOverrideSaveDTO) -> Result<()> {
        self.gate().await?;
        let _ = self.load_credential(dto.credential_id).await?;
        let rule_type = dto
            .rule_type
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("none");
        let rule_value = dto.rule_value.unwrap_or(Decimal::ZERO);
        validate_rule(rule_type, rule_value).map_err(Error::Validation)?;
        self.repo()
            .upsert_override(
                dto.credential_id,
                dto.product_id,
                rule_type,
                rule_value,
                self.now(),
            )
            .await
    }

    pub async fn delete_override(&self, credential_id: i32, product_id: i32) -> Result<()> {
        self.gate().await?;
        self.repo().delete_override(credential_id, product_id).await
    }

    /// feed 钥「一键生成等价凭证」（设计 §4.5）：范围/规则/覆盖整表复制，
    /// scopes = meta.read + product.read，连接类型=单向供货。
    pub async fn from_feed_key(&self, feed_key_id: i32) -> Result<HubCredentialSecretVO> {
        let settings = self.gate().await?;
        let detail = self.feed.detail(feed_key_id).await?;
        let key = &detail.key;
        let scopes = SCOPE_META_READ | SCOPE_PRODUCT_READ;
        settings
            .validate_scopes(scopes)
            .map_err(Error::Validation)?;
        let now = self.now();
        let access_key = gen_access_key();
        let secret = gen_secret();
        let id = self
            .repo()
            .insert_credential(
                CONN_SUPPLY_OUT,
                0,
                DIRECTION_INBOUND,
                "",
                &format!("{}（feed 等价凭证）", key.key_name),
                &access_key,
                &utils::sha256_hex(&secret),
                "",
                scopes,
                1,
                i32::from(key.scope_mode),
                i32::from(key.include_inquiry),
                &key.price_rule_type,
                key.price_rule_value,
                key.expire_time,
                600,
                0,
                "",
                now,
            )
            .await?;
        let repo = self.repo();
        repo.replace_id_list(
            "hub_credential_product",
            "product_id",
            id,
            &detail.product_ids,
        )
        .await?;
        repo.replace_id_list(
            "hub_credential_category",
            "category_id",
            id,
            &detail.category_ids,
        )
        .await?;
        for ov in &detail.price_overrides {
            repo.upsert_override(id, ov.product_id, &ov.rule_type, ov.rule_value, now)
                .await?;
        }
        tracing::info!("feed 钥 {feed_key_id} 生成等价联邦凭证: id={id}");
        Ok(HubCredentialSecretVO {
            credential_id: id,
            access_key,
            secret,
        })
    }

    // ———————————————————— 受众解析（与 feed 同口径） ————————————————————
    /// 凭证 → 商品受众（范围集合 + 价格规则），与 feed 钥共用查询口径。
    pub async fn audience_for_credential(
        &self,
        cred: &HubCredential,
    ) -> Result<FeedAudience> {
        let repo = self.repo();
        let product_ids = if i32::from(cred.scope_mode) == SCOPE_PRODUCTS {
            Some(
                repo.list_id_list("hub_credential_product", "product_id", cred.credential_id)
                    .await?
                    .into_iter()
                    .collect::<HashSet<i32>>(),
            )
        } else {
            None
        };
        let category_ids = if i32::from(cred.scope_mode) == SCOPE_CATEGORIES {
            let selected = repo
                .list_id_list("hub_credential_category", "category_id", cred.credential_id)
                .await?;
            let all = self.repos.catalog.product_feed.list_all_categories().await?;
            let pairs: Vec<(i32, i32)> = all
                .iter()
                .map(|c| (c.category_id, c.parent_id))
                .collect();
            Some(expand_categories(&selected, &pairs))
        } else {
            None
        };
        let shop_ids = if cred.scope_all_shops == 1 {
            None
        } else {
            Some(
                repo.list_id_list("hub_credential_shop", "shop_id", cred.credential_id)
                    .await?
                    .into_iter()
                    .collect::<HashSet<i32>>(),
            )
        };
        let overrides = repo
            .list_all_overrides(cred.credential_id)
            .await?
            .into_iter()
            .map(|ov| {
                (
                    ov.product_id,
                    PriceRule {
                        rule_type: ov.rule_type,
                        value: ov.rule_value,
                    },
                )
            })
            .collect::<HashMap<i32, PriceRule>>();
        Ok(FeedAudience {
            scope_mode: i32::from(cred.scope_mode),
            include_inquiry: cred.include_inquiry == 1,
            product_ids,
            category_ids,
            shop_ids,
            default_rule: PriceRule {
                rule_type: cred.price_rule_type.clone(),
                value: cred.price_rule_value,
            },
            overrides,
        })
    }

    // ———————————————————— 联邦面鉴权（设计 §4.2/§8） ————————————————————
    /// 凭证鉴权：哈希恒定时间比对 → 状态/过期 → 连接状态 → 模块交集 →
    /// scope 位 → 限流/配额。通过返回 (凭证, 所属连接, 生效设置)。
    pub async fn authenticate(
        &self,
        access_key: &str,
        secret: &str,
        required_scope: i64,
    ) -> Result<(HubCredential, Option<HubLink>, FederationSettings)> {
        let settings = self.gate().await?;
        // 定向取入站行：同一把钥在持有方另有出站孪生行（同 access_key），
        // 回环同库时两行共存，按钥裸查取行不确定——鉴权只认入站行（存哈希方）。
        let cred = self
            .repo()
            .find_inbound_credential_by_access_key(access_key.trim())
            .await?
            .ok_or_else(|| Error::Unauthorized(MSG_HUB_UNAUTHORIZED.to_string()))?;
        let provided = utils::sha256_hex(secret.trim());
        if !constant_time_eq(provided.as_bytes(), cred.secret_hash.as_bytes()) {
            return Err(Error::Unauthorized(MSG_HUB_UNAUTHORIZED.to_string()));
        }
        if cred.status != 1 {
            return Err(Error::Forbidden(MSG_HUB_DISABLED.to_string()));
        }
        let now = self.now();
        if cred.expire_time != 0 && cred.expire_time <= now {
            return Err(Error::Forbidden(MSG_HUB_EXPIRED.to_string()));
        }
        // 能力门：单向供货钥要求「开放供货」开；联邦钥要求「全联邦」开。
        match i32::from(cred.conn_type) {
            CONN_SUPPLY_OUT => {
                if !settings.capabilities.supply_out && !settings.capabilities.federation {
                    return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
                }
            }
            CONN_FEDERATION => {
                if !settings.capabilities.federation {
                    return Err(Error::Forbidden(MSG_FEDERATION_DISABLED.to_string()));
                }
            }
            _ => {}
        }
        // 连接联动：所属连接必须已激活（停用即断）。
        let link = if cred.link_id > 0 {
            let link = self
                .repo()
                .find_link_by_id(cred.link_id)
                .await?
                .ok_or_else(|| Error::Forbidden(MSG_HUB_LINK_INACTIVE.to_string()))?;
            if i32::from(link.status) != LINK_ACTIVE {
                return Err(Error::Forbidden(MSG_HUB_LINK_INACTIVE.to_string()));
            }
            Some(link)
        } else {
            None
        };
        // 模块交集：scope 所属模块须在本机模块开关内，且（联邦钥）须在连接批准上限内。
        if let Some(module) = scope_module(required_scope) {
            if settings.module_bits() & module == 0 {
                return Err(Error::Forbidden(MSG_HUB_SCOPE_DENIED.to_string()));
            }
            if let Some(link) = &link {
                if link.approved_modules & module == 0 {
                    return Err(Error::Forbidden(MSG_HUB_SCOPE_DENIED.to_string()));
                }
            }
        }
        if cred.scopes & required_scope == 0 {
            return Err(Error::Forbidden(MSG_HUB_SCOPE_DENIED.to_string()));
        }
        // 限流（分钟窗口，进程内）与日配额（调用日志计数）。
        if cred.rate_limit_per_min > 0 {
            let now_s = utils::now_seconds();
            let mut windows = self.rate_windows.lock().unwrap_or_else(|p| p.into_inner());
            let entry = windows.entry(cred.credential_id).or_insert((now_s, 0));
            if now_s - entry.0 >= 60 {
                *entry = (now_s, 0);
            }
            entry.1 += 1;
            if entry.1 > cred.rate_limit_per_min.max(0) as u32 {
                return Err(Error::Biz {
                    code: 429,
                    msg: MSG_HUB_RATE_LIMITED.to_string(),
                });
            }
        }
        if cred.daily_quota > 0 {
            let day_start = (utils::now_seconds() / 86_400 * 86_400) as i32;
            let used = self
                .repo()
                .count_calls_today(cred.credential_id, day_start)
                .await?;
            if used >= cred.daily_quota {
                return Err(Error::Biz {
                    code: 429,
                    msg: MSG_HUB_RATE_LIMITED.to_string(),
                });
            }
        }
        // 用量节流回写（60 秒最多一次）。
        {
            let mut touches = self.last_touch.lock().unwrap_or_else(|p| p.into_inner());
            let last = touches.get(&cred.credential_id).copied().unwrap_or(0);
            if now - last >= 60 {
                touches.insert(cred.credential_id, now);
                let repo = self.repo().clone();
                let cid = cred.credential_id;
                tokio::spawn(async move {
                    let _ = repo.touch_credential_usage(cid, now).await;
                });
            }
        }
        Ok((cred, link, settings))
    }

    /// 调用日志落表（路由层在 handler 完成时调用；失败不影响主流程）。
    #[allow(clippy::too_many_arguments)]
    pub async fn record_call(
        &self,
        cred: &HubCredential,
        endpoint: &str,
        scope: &str,
        http_status: i32,
        result_count: i32,
        client_ip: &str,
        started: Instant,
    ) {
        let duration_ms = i32::try_from(started.elapsed().as_millis()).unwrap_or(i32::MAX);
        let _ = self
            .repo()
            .insert_call_log(
                cred.link_id,
                cred.credential_id,
                &cred.access_key,
                endpoint,
                scope,
                i32::from(cred.direction),
                http_status,
                result_count,
                client_ip,
                duration_ms,
                self.now(),
            )
            .await;
    }

    pub async fn list_call_logs(
        &self,
        q: &HubCallLogListQuery,
    ) -> Result<PageResult<HubCallLogVO>> {
        let (rows, total) = self.repo().list_call_logs(q).await?;
        // 行结构是 snake_case 的 DB 形态，一律经 VO 转 camelCase 出 API
        //（全仓 VO 口径统一；前端表格按 camelCase 取数）。
        let list: Vec<HubCallLogVO> = rows.iter().map(HubCallLogVO::from).collect();
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

}
