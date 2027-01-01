//! Shop Bot 上游货源服务（catalog::upstream_source，我方新增）。
//!
//! 方案：`~/workspace/goals/downstream-product-sharing-api/files/shop-bot货源对接方案.md`。
//!
//! 职责：货源配置（Key 经 `ai::vault` AES-256-GCM 加密存、只回掩码）、
//! 货源表同步（全量含无货、三态、双语机翻走 `lang::translations::machine_translate`
//! 无凭据自动降级原文）、规格绑定（建/改 SKU）、下单校验与预登记
//! （供 `trade::order` 建单事务调用）、支付成功后采购（stock 型 /api/buy；
//! buff 型组单提交 + 轮询回写；buff-link 型生成履约链接、额度账、
//! 链接页提交与时间线，方案 3.4）。
//!
//! 安全：Key 与交付内容不进日志；交付内容密文存、仅订单本人接口解密。

use std::collections::HashMap;
use std::sync::Arc;

use rust_decimal::Decimal;
use serde_json::Value;
use sha2::{Digest, Sha256};

use nextrade_core::models::catalog::upstream_source::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::catalog::upstream_source::UpstreamSourceRepository;
use nextrade_infrastructure::db::Repositories;

use crate::ai::vault;

/// 履约链接状态：1 有效 / 0 作废。
const LINK_ACTIVE: i16 = 1;
const LINK_REVOKED: i16 = 0;

/// 上游接口错误（HTTP 状态 + 上游 message）。
#[derive(Debug)]
struct ApiErr {
    http: u16,
    message: String,
}

impl std::fmt::Display for ApiErr {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "上游接口错误({}): {}", self.http, self.message)
    }
}

/// Shop Bot 客户端（X-API-Key 头）。
struct ShopBotClient {
    base: String,
    key: String,
    http: reqwest::Client,
}

impl ShopBotClient {
    fn new(base: &str, key: &str) -> Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(45))
            .build()
            .map_err(|e| Error::biz(500, format!("HTTP 客户端初始化失败: {e}")))?;
        Ok(Self {
            base: base.trim_end_matches('/').to_string(),
            key: key.to_string(),
            http,
        })
    }

    async fn get_json(&self, path: &str) -> std::result::Result<Value, ApiErr> {
        let resp = self
            .http
            .get(format!("{}{path}", self.base))
            .header("X-API-Key", &self.key)
            .send()
            .await
            .map_err(|e| ApiErr { http: 0, message: e.to_string() })?;
        parse_resp(resp).await
    }

    async fn post_json(&self, path: &str, body: Value) -> std::result::Result<Value, ApiErr> {
        let resp = self
            .http
            .post(format!("{}{path}", self.base))
            .header("X-API-Key", &self.key)
            .json(&body)
            .send()
            .await
            .map_err(|e| ApiErr { http: 0, message: e.to_string() })?;
        parse_resp(resp).await
    }
}

async fn parse_resp(resp: reqwest::Response) -> std::result::Result<Value, ApiErr> {
    let status = resp.status().as_u16();
    let text = resp.text().await.unwrap_or_default();
    let value: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    // 202 = 已扣款未确认（buff），带 batch_id 按已提交处理，交给状态轮询。
    if (200..300).contains(&status)
        && value.get("success").and_then(Value::as_bool) != Some(false)
    {
        return Ok(value);
    }
    let message = value
        .get("error")
        .and_then(Value::as_str)
        .unwrap_or("上游返回异常")
        .to_string();
    Err(ApiErr { http: status, message })
}

fn dec(v: &Value, key: &str) -> Decimal {
    match v.get(key) {
        Some(Value::Number(n)) => n.to_string().parse::<Decimal>().unwrap_or_default(),
        Some(Value::String(s)) => s.trim().parse::<Decimal>().unwrap_or_default(),
        _ => Decimal::ZERO,
    }
}

fn dec_f64(v: &Value, key: &str) -> Decimal {
    v.get(key)
        .and_then(Value::as_f64)
        .and_then(Decimal::from_f64_retain)
        .unwrap_or_default()
}

fn sha256_hex(text: &str) -> String {
    let mut h = Sha256::new();
    h.update(text.as_bytes());
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// 绑定层级文案：sku_id = 0 为商品级，其余为 SKU 级（2026-12-09 双层改造）。
fn binding_scope(b: &ProductSourceBinding) -> &'static str {
    if b.sku_id == 0 {
        "product"
    } else {
        "sku"
    }
}

fn uses_mode(schema:&Value, mode:&str)->bool {
    schema["modes"].as_array().map_or_else(||schema["timing"]==mode,|m|m.iter().any(|v|v==mode))
}

fn err_text(e: &Error) -> String {
    match e {
        Error::Biz { msg, .. } => msg.clone(),
        other => other.to_string(),
    }
}

/// 上游货源服务。
pub struct UpstreamSourceService {
    repos: Arc<Repositories>,
}

impl UpstreamSourceService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn repo(&self) -> &UpstreamSourceRepository {
        &self.repos.catalog.upstream_source
    }

    fn now(&self) -> i64 {
        nextrade_core::time::now_seconds()
    }

    fn decrypt_key(&self, source: &UpstreamSource) -> Result<String> {
        if source.api_key_enc.is_empty() {
            return Err(Error::biz(400, MSG_API_KEY_REQUIRED));
        }
        vault::decrypt(&source.api_key_enc, &source.api_key_nonce)
            .map_err(|e| Error::biz(500, format!("API Key 解密失败（{e}）")))
    }

    fn client_for(&self, source: &UpstreamSource) -> Result<ShopBotClient> {
        ShopBotClient::new(&source.base_url, &self.decrypt_key(source)?)
    }

    /// 机翻（系统现有翻译能力；无凭据/失败时返回空 + ZH_NONE，原文兜底）。
    async fn translate(&self, text: &str) -> (String, i16) {
        if text.trim().is_empty() {
            return (String::new(), ZH_NONE);
        }
        match crate::lang::translations::machine_translate(&self.repos, "zh", text).await {
            Ok(zh) if zh != text => (zh, ZH_MACHINE),
            _ => (String::new(), ZH_NONE),
        }
    }

    async fn translate_text(&self, text: &str) -> String {
        self.translate(text).await.0
    }

    /// 写日志失败原因（英文原文 + 中文译文双列）。
    async fn fail_log(&self, log_id: i32, status: &str, error_en: &str, inc_retry: bool) {
        let zh = self.translate_text(error_en).await;
        let _ = self
            .repo()
            .update_log_result(
                log_id,
                status,
                None,
                None,
                None,
                None,
                None,
                None,
                Some(error_en),
                if zh.is_empty() { None } else { Some(&zh) },
                inc_retry,
                self.now(),
            )
            .await;
    }

    // ———————————————————— 管理面：货源配置 ————————————————————

    pub async fn list_sources(&self) -> Result<Vec<SourceVO>> {
        let mut out = Vec::new();
        for s in self.repo().list_sources().await? {
            let masked = self
                .decrypt_key(&s)
                .map(|k| vault::mask_of(&k))
                .unwrap_or_else(|_| "****".to_string());
            out.push(SourceVO {
                id: s.id,
                name: s.name.clone(),
                base_url: s.base_url.clone(),
                api_key_masked: masked,
                enabled: s.enabled == 1,
                sync_interval_mins: s.sync_interval_mins,
                balance_alert_threshold: s.balance_alert_threshold,
                balance_vnd: s.balance_vnd,
                balance_usdt: s.balance_usdt,
                rate_vnd: s.rate_vnd,
                last_sync_time: s.last_sync_time,
                product_count: self.repo().count_products(s.id).await.unwrap_or(0),
            });
        }
        Ok(out)
    }

    pub async fn save_source(&self, dto: &SourceSaveDTO) -> Result<i32> {
        if dto.base_url.trim().is_empty() {
            return Err(Error::biz(400, MSG_BASE_URL_REQUIRED));
        }
        let now = self.now();
        // R9：新建省略默认启用；更新省略保持原状态（见 update 分支重算）
        let enabled: i16 = if dto.enabled.unwrap_or(true) { 1 } else { 0 };
        let interval = dto.sync_interval_mins.unwrap_or(30).max(1);
        let threshold = dto.balance_alert_threshold.unwrap_or_default();
        match dto.id {
            Some(id) if id > 0 => {
                // R9：enabled 省略保持原状态，不把停用货源重新启用
                let enabled: i16 = match dto.enabled {
                    Some(v) => i16::from(v),
                    None => self
                        .repo()
                        .find_source(id)
                        .await?
                        .ok_or_else(|| Error::biz(404, MSG_SOURCE_NOT_FOUND))?
                        .enabled,
                };
                let key = match dto.api_key.as_deref().map(str::trim) {
                    Some(k) if !k.is_empty() => {
                        let (enc, nonce) = vault::encrypt(k)
                            .map_err(|e| Error::biz(500, format!("API Key 加密失败（{e}）")))?;
                        Some((enc, nonce))
                    }
                    _ => None,
                };
                self.repo()
                    .update_source(
                        id,
                        dto.name.trim(),
                        dto.base_url.trim(),
                        key.as_ref().map(|(a, b)| (a.as_str(), b.as_str())),
                        enabled,
                        interval,
                        threshold,
                        now,
                    )
                    .await?;
                Ok(id)
            }
            _ => {
                let key_plain = dto
                    .api_key
                    .as_deref()
                    .map(str::trim)
                    .filter(|k| !k.is_empty())
                    .ok_or_else(|| Error::biz(400, MSG_API_KEY_REQUIRED))?;
                let (enc, nonce) = vault::encrypt(key_plain)
                    .map_err(|e| Error::biz(500, format!("API Key 加密失败（{e}）")))?;
                self.repo()
                    .insert_source(
                        dto.name.trim(),
                        dto.base_url.trim(),
                        &enc,
                        &nonce,
                        enabled,
                        interval,
                        threshold,
                        now,
                    )
                    .await
            }
        }
    }

    pub async fn delete_source(&self, id: i32) -> Result<()> {
        self.repo().delete_source(id).await
    }

    async fn fetch_balance(&self, source: &UpstreamSource) -> Result<(Value, Decimal)> {
        let client = self.client_for(source)?;
        let balance = client
            .get_json("/api/balance")
            .await
            .map_err(|e| Error::biz(502, e.to_string()))?;
        let rate = client.get_json("/api/rate").await.unwrap_or(Value::Null);
        Ok((balance, dec(&rate, "usdt_vnd")))
    }

    pub async fn test_source(&self, id: i32) -> Result<SourceTestVO> {
        let source = self
            .repo()
            .find_source(id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_SOURCE_NOT_FOUND))?;
        let (balance, rate) = self.fetch_balance(&source).await?;
        let vo = SourceTestVO {
            username: balance
                .get("username")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            balance_vnd: dec(&balance, "balance_vnd"),
            balance_usdt: dec(&balance, "balance_usdt"),
            rate_vnd: rate,
        };
        self.repo()
            .update_source_balance(
                id,
                vo.balance_vnd,
                vo.balance_usdt,
                vo.rate_vnd,
                None,
                self.now(),
            )
            .await?;
        Ok(vo)
    }

    // ———————————————————— 同步 ————————————————————

    /// 全量同步一个货源：产品（含无货）+ 余额 + 汇率，并回写绑定 SKU 库存。
    pub async fn sync_source(&self, id: i32) -> Result<SyncResultVO> {
        let source = self
            .repo()
            .find_source(id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_SOURCE_NOT_FOUND))?;
        if source.enabled != 1 {
            return Err(Error::biz(400, MSG_SOURCE_DISABLED));
        }
        let client = self.client_for(&source)?;
        let products_resp = client
            .get_json("/api/products")
            .await
            .map_err(|e| Error::biz(502, e.to_string()))?;
        let items = products_resp
            .get("products")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let now = self.now();
        let mut seen: Vec<String> = Vec::new();
        let (mut added, mut updated, mut out_of_stock) = (0i32, 0i32, 0i32);
        for item in &items {
            let upid = match item.get("id") {
                Some(Value::Number(n)) => n.to_string(),
                Some(Value::String(s)) => s.clone(),
                _ => continue,
            };
            seen.push(upid.clone());
            let name = item.get("name").and_then(Value::as_str).unwrap_or("").to_string();
            let description = item
                .get("description")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let stock = item
                .get("stock")
                .and_then(|v| v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok())))
                .unwrap_or(0) as i32;
            let status = stock_status(stock);
            if status == UP_OUT_OF_STOCK {
                out_of_stock += 1;
            }
            let existing = self.repo().find_product_by_upstream_id(id, &upid).await?;
            // 译文：原文未变且已有译文 → 沿用；人工版由仓储 upsert 的 CASE 保护。
            let (name_zh, name_zh_source) = match &existing {
                Some(e) if e.name == name && e.name_zh_source != ZH_NONE => {
                    (e.name_zh.clone(), e.name_zh_source)
                }
                _ => self.translate(&name).await,
            };
            let (desc_zh, desc_zh_source) = match &existing {
                Some(e) if e.description == description && e.desc_zh_source != ZH_NONE => {
                    (e.description_zh.clone(), e.desc_zh_source)
                }
                _ => self.translate(&description).await,
            };
            let is_new = existing.is_none();
            self.repo()
                .upsert_product(
                    id,
                    &upid,
                    &name,
                    &name_zh,
                    name_zh_source,
                    &description,
                    &desc_zh,
                    desc_zh_source,
                    dec(item, "price_vnd"),
                    dec(item, "price_usdt"),
                    stock,
                    status,
                    now,
                )
                .await?;
            if is_new {
                added += 1;
            } else {
                updated += 1;
            }
        }
        let invalidated = if seen.is_empty() {
            0
        } else {
            self.repo().mark_products_invalid(id, &seen, now).await.unwrap_or(0) as i32
        };
        // 余额/汇率顺带刷新（失败不阻断产品同步）。
        if let Ok((balance, rate)) = self.fetch_balance(&source).await {
            let _ = self
                .repo()
                .update_source_balance(
                    id,
                    dec(&balance, "balance_vnd"),
                    dec(&balance, "balance_usdt"),
                    rate,
                    Some(now),
                    now,
                )
                .await;
        } else {
            let _ = self
                .repo()
                .update_source_balance(
                    id,
                    source.balance_vnd,
                    source.balance_usdt,
                    source.rate_vnd,
                    Some(now),
                    now,
                )
                .await;
        }
        // 回写绑定 SKU 库存（失效=0）。
        for b in self.repo().list_all_bindings().await.unwrap_or_default() {
            if let Ok(Some(p)) = self.repo().find_product(b.upstream_product_id).await {
                if p.source_id == id {
                    let _ = self.refresh_chain(b.product_id, b.sku_id).await;
                }
            }
        }
        Ok(SyncResultVO {
            total: items.len() as i32,
            added,
            updated,
            out_of_stock,
            invalidated,
        })
    }

    /// 定时同步入口（调度器调用）：到期且启用的货源逐个同步，单个失败不影响其他。
    pub async fn sync_due_sources(&self) {
        let now = self.now();
        for s in self.repo().list_sources().await.unwrap_or_default() {
            if s.enabled != 1 {
                continue;
            }
            let due = s.last_sync_time == 0
                || now.saturating_sub(s.last_sync_time) >= i64::from(s.sync_interval_mins.max(1)) * 60;
            if due {
                if let Err(e) = self.sync_source(s.id).await {
                    tracing::warn!("上游货源 {} 定时同步失败: {e}", s.id);
                }
            }
        }
    }

    // ———————————————————— 管理面：货源产品 ————————————————————

    pub async fn list_products(
        &self,
        q: &UpstreamProductQuery,
    ) -> Result<PageResult<UpstreamProductVO>> {
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20).min(200),
        };
        let (limit, offset) = page.limit_offset();
        let status = q.status.as_deref().and_then(|s| match s {
            "in_stock" | "1" => Some(UP_IN_STOCK),
            "out_of_stock" | "2" => Some(UP_OUT_OF_STOCK),
            "invalid" | "3" => Some(UP_INVALID),
            _ => None,
        });
        let (total, rows) = self
            .repo()
            .list_products(q.source_id, q.keyword.as_deref(), status, limit, offset)
            .await?;
        let mut list = Vec::new();
        for p in rows {
            let bound = self.repo().count_bindings_for_product(p.id).await.unwrap_or(0);
            list.push(UpstreamProductVO {
                id: p.id,
                source_id: p.source_id,
                upstream_product_id: p.upstream_product_id.clone(),
                name: p.name.clone(),
                name_zh: p.name_zh.clone(),
                name_zh_source: p.name_zh_source,
                description: p.description.clone(),
                description_zh: p.description_zh.clone(),
                price_vnd: p.price_vnd,
                price_usdt: p.price_usdt,
                stock: p.stock,
                status: p.status,
                enabled: p.enabled == 1,
                bound_count: bound,
                last_synced_at: p.last_synced_at,
            });
        }
        Ok(PageResult::new(total, list, &page))
    }

    pub async fn translate_product(&self, dto: &ProductTranslateDTO) -> Result<()> {
        self.repo()
            .update_product_zh(dto.id, dto.name_zh.as_deref(), dto.description_zh.as_deref(), self.now())
            .await
    }

    pub async fn toggle_product(&self, id: i32, enabled: bool) -> Result<()> {
        self.repo()
            .toggle_product(id, if enabled { 1 } else { 0 }, self.now())
            .await
    }

    // ———————————————————— 管理面：绑定（规格） ————————————————————

    fn binding_vo(b: &ProductSourceBinding, p: &UpstreamProduct) -> BindingVO {
        BindingVO {
            id: b.id,
            product_id: b.product_id,
            sku_id: b.sku_id,
            scope: binding_scope(b).to_string(),
            upstream_product_ref: b.upstream_product_id.max(0),
            local_group_id: (b.upstream_product_id < 0).then(|| -b.upstream_product_id),
            upstream_name: p.name.clone(),
            display_name: b.display_name.clone(),
            sale_price: b.sale_price,
            cost_price_usdt: p.price_usdt,
            cost_price_vnd: p.price_vnd,
            upstream_stock: if p.status == UP_INVALID { 0 } else { p.stock },
            sort: b.sort,
            enabled: b.enabled == 1,
            fulfillment_type: b.fulfillment_type.clone(),
            fulfillment_mode: b.fulfillment_mode.clone(),
            quota_field: b.quota_field.clone(),
            quota_per_unit: b.quota_per_unit,
            link_valid_days: b.link_valid_days,
            form_schema: serde_json::from_str(&b.form_schema).unwrap_or(Value::Null),
            submit_template: serde_json::from_str(&b.submit_template).unwrap_or(Value::Null),
            result_mapping: serde_json::from_str(&b.result_mapping).unwrap_or(Value::Null),
        }
    }

    pub async fn list_bindings(&self, product_id: i32) -> Result<Vec<BindingVO>> {
        let mut out = Vec::new();
        for b in self.repo().list_bindings_by_product(product_id).await? {
            let p = self.supply(&b).await?.unwrap_or_else(|| UpstreamProduct {
                name: "来源不可用".into(), ..Default::default()
            });
            out.push(Self::binding_vo(&b, &p));
        }
        Ok(out)
    }

    async fn supply(&self, b: &ProductSourceBinding) -> Result<Option<UpstreamProduct>> {
        if b.upstream_product_id < 0 {
            return self.repo().local_supply(b.product_id, -b.upstream_product_id).await;
        }
        let mut p = self.repo().find_product(b.upstream_product_id).await?;
        if let Some(item) = &mut p {
            if !self.repo().find_source(item.source_id).await?.is_some_and(|s| s.enabled == 1) {
                item.enabled = 0;
            }
        }
        Ok(p)
    }

    // 每个规格独立排序；仅完全没有规格级来源时继承商品默认组。一次购买不能跨来源拼库存。
    async fn chain(&self, product_id: i32, sku_id: i32) -> Result<Vec<ProductSourceBinding>> {
        let mut rows = self.repo().list_bindings_by_product(product_id).await?;
        let exact = rows.iter().any(|b| b.enabled == 1 && b.sku_id == sku_id);
        let target = if exact { sku_id } else { 0 };
        rows.retain(|b| b.enabled == 1 && b.sku_id == target);
        Ok(rows)
    }

    async fn capacity(&self, head: &ProductSourceBinding, live: bool) -> Result<i32> {
        let mut max = 0;
        let mut cache = HashMap::new();
        for b in self.chain(head.product_id, head.sku_id).await? {
            let Some(p) = self.supply(&b).await? else { continue };
            if p.enabled != 1 { continue; }
            let stock = if live && p.id > 0 && b.fulfillment_type == FULFILL_STOCK {
                self.stock_check_binding(&b, &mut cache).await?.map_or(0, |v| v.stock)
            } else if p.status == UP_INVALID { 0 } else { p.stock };
            max = max.max(stock);
        }
        Ok(max)
    }

    pub(crate) async fn refresh_local_group(&self, group: i32) {
        if group <= 0 { return; }
        match self.repo().local_targets(group).await {
            Ok(targets) => for (pid, sid) in targets {
                if let Err(e) = self.refresh_chain(pid, sid).await {
                    tracing::warn!("刷新卡券库存失败 product={pid} sku={sid}: {e}");
                }
            },
            Err(e) => tracing::warn!("查询卡券关联商品失败 group={group}: {e}"),
        }
    }

    async fn refresh_chain(&self, pid: i32, sid: i32) -> Result<()> {
        if let Some(b) = self.chain(pid, sid).await?.first() {
            let stock = self.capacity(b, false).await?;
            self.repo().refresh_supply_stock(pid, sid, stock).await?;
        }
        Ok(())
    }

    /// 有效卡券组（双层口径，2026-12-09）：SKU 级组 > 0 用之，否则回落
    /// 商品级 `product.card_group_id`；两级皆 0 返回 0（不发本地卡）。
    pub async fn effective_card_group(&self, product_id: i32, sku_id: i32) -> Result<i32> {
        if sku_id > 0 {
            if let Some((_, group)) = self.repo().find_sku_owner(sku_id).await? {
                if group > 0 {
                    return Ok(group);
                }
            }
        }
        Ok(self.repo().product_card_group(product_id).await?.unwrap_or(0))
    }

    /// 取绑定统一解析（双层口径，2026-12-09）：SKU 级绑定优先，
    /// 商品级绑定（sku_id = 0）兜底；只认启用中的绑定。建单校验与
    /// 预登记共用此解析，不再各查各的。
    pub async fn resolve_binding(
        &self,
        product_id: i32,
        sku_id: i32,
    ) -> Result<Option<ProductSourceBinding>> {
        if sku_id > 0 {
            if let Some(b) = self.repo().list_bindings_by_sku(sku_id).await? {
                if b.product_id == product_id {
                    return Ok(Some(b));
                }
            }
        }
        self.repo()
            .list_bindings_by_product_sku(product_id, 0)
            .await
    }

    pub async fn save_binding(&self, dto: &BindingSaveDTO) -> Result<i32> {
        if dto.sale_price <= Decimal::ZERO {
            return Err(Error::biz(400, MSG_SALE_PRICE_POSITIVE));
        }
        let upstream = if let Some(group) = dto.local_group_id.filter(|g| *g > 0) {
            if dto.fulfillment_type != FULFILL_STOCK {
                return Err(Error::biz(400, "本地卡密仅支持自动发卡"));
            }
            self.repo().local_supply(dto.product_id, group).await?
        } else {
            self.repo().find_product(dto.upstream_product_ref).await?
        }.ok_or_else(|| Error::biz(404, "货源不存在或卡券组不可用"))?;
        // 商品须存在（SKU 挂靠）。
        let product_group = self.repo().product_card_group(dto.product_id).await?
            .ok_or_else(|| Error::biz(404, MSG_PRODUCT_NOT_FOUND))?;
        let ftype = if dto.fulfillment_type == FULFILL_BUFF {
            FULFILL_BUFF
        } else {
            FULFILL_STOCK
        }
        .to_string();
        let fmode = if ftype == FULFILL_BUFF
            && dto.fulfillment_mode.as_deref() == Some(MODE_LINK)
        {
            MODE_LINK
        } else {
            MODE_IMMEDIATE
        }
        .to_string();
        let quota_field = dto
            .quota_field
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("quantity")
            .to_string();
        let quota_per_unit = dto
            .quota_per_unit
            .filter(|v| *v > Decimal::ZERO)
            .unwrap_or(Decimal::ONE);
        let link_valid_days = dto.link_valid_days.unwrap_or(0).max(0);
        let (form_schema, submit_template, result_mapping) = if ftype == FULFILL_BUFF {
            let (p_form, p_tpl, p_map) = buff_preset();
            (
                dto.form_schema.clone().unwrap_or(p_form),
                dto.submit_template.clone().unwrap_or(p_tpl),
                dto.result_mapping.clone().unwrap_or(p_map),
            )
        } else {
            (
                dto.form_schema.clone().unwrap_or(Value::Null),
                dto.submit_template.clone().unwrap_or(Value::Null),
                dto.result_mapping.clone().unwrap_or(Value::Null),
            )
        };
        let now = self.now();
        // R9：enabled 省略时新建默认启用、更新保持原状态（existing 加载后重算）
        let mut enabled: i16 = if dto.enabled.unwrap_or(true) { 1 } else { 0 };
        let stock = if upstream.status == UP_INVALID { 0 } else { upstream.stock };
        // —— 双层改造（2026-12-09）：先定层级与目标 sku_id ——
        // 更新：层级以库中绑定为准（sku_id 不可迁移层级）；
        // 新建：scope=product → 商品级（sku_id = 0、不建 SKU）；
        //       scope=sku → 挂商家已有 SKU（校验归属、不新建、不改写）；
        //       缺省 → 旧行为（自动新建挂靠 SKU，历史管理端逐字兼容）。
        let existing = match dto.id {
            Some(id) if id > 0 => Some(
                self.repo()
                    .find_binding(id)
                    .await?
                    .ok_or_else(|| Error::biz(404, MSG_BINDING_NOT_FOUND))?,
            ),
            _ => None,
        };
        if dto.enabled.is_none() {
            if let Some(b) = &existing {
                enabled = b.enabled;
            }
        }
        let mut legacy_new_sku = false;
        let target_sku_id = if let Some(b) = &existing {
            if b.product_id != dto.product_id || b.upstream_product_id != upstream.id {
                return Err(Error::biz(400, "不能修改绑定所属商品或来源"));
            }
            b.sku_id
        } else {
            match dto.scope.as_deref() {
                Some("product") => 0,
                Some("sku") => {
                    let sid = dto
                        .sku_id
                        .filter(|v| *v > 0)
                        .ok_or_else(|| Error::biz(400, MSG_BINDING_SKU_REQUIRED))?;
                    let (owner, _) = self
                        .repo()
                        .find_sku_owner(sid)
                        .await?
                        .ok_or_else(|| Error::biz(400, MSG_BINDING_SKU_REQUIRED))?;
                    if owner != dto.product_id {
                        return Err(Error::biz(400, MSG_BINDING_SKU_MISMATCH));
                    }
                    sid
                }
                _ => {
                    legacy_new_sku = true;
                    0
                }
            }
        };
        // —— 判重 + 互斥（仅启用中的绑定参与；停用保存是解除冲突的路径）——
        if enabled == 1 {
            if !legacy_new_sku {
                for other in self.repo().list_bindings_by_product(dto.product_id).await? {
                    if other.enabled != 1 || other.sku_id != target_sku_id || Some(other.id) == dto.id { continue; }
                    if other.upstream_product_id == upstream.id {
                        return Err(Error::biz(400, "该规格已添加此来源"));
                    }
                    if other.fulfillment_type != ftype || other.fulfillment_mode != fmode ||
                        (ftype == FULFILL_BUFF && (serde_json::from_str::<Value>(&other.form_schema).ok().as_ref() != Some(&form_schema)
                        || other.quota_field != quota_field || other.quota_per_unit != quota_per_unit
                        || other.link_valid_days != link_valid_days)) {
                        return Err(Error::biz(400, "同规格备用货源须使用相同交付方式、表单及额度"));
                    }
                }
            }
            // 有效卡券组（SKU 级 ?? 商品级）> 0 时同层不可再挂启用绑定，
            // 否则支付后本地发卡与上游采购双发。旧路径新建 SKU 的有效组
            // 恒为商品级回落，按商品级组判定。
            let sku_group = if target_sku_id > 0 {
                self.repo().find_sku_owner(target_sku_id).await?.map_or(0, |(_, group)| group)
            } else {
                0
            };
            if sku_group > 0 || product_group > 0 {
                return Err(Error::biz(
                    400,
                    if target_sku_id > 0 {
                        MSG_CARD_BINDING_CONFLICT_SKU
                    } else {
                        MSG_CARD_BINDING_CONFLICT_PRODUCT
                    },
                ));
            }
        }
        match existing {
            Some(existing) => {
                let id = existing.id;
                self.repo()
                    .update_binding(
                        id,
                        &dto.display_name,
                        dto.sale_price,
                        dto.sort.unwrap_or(0),
                        enabled,
                        &ftype,
                        &fmode,
                        &quota_field,
                        quota_per_unit,
                        link_valid_days,
                        &form_schema.to_string(),
                        &submit_template.to_string(),
                        &result_mapping.to_string(),
                        now,
                    )
                    .await?;
                self.refresh_chain(dto.product_id, target_sku_id).await?;
                Ok(id)
            }
            _ => {
                let sku_id = if legacy_new_sku {
                    self.repo()
                        .insert_sku(
                            dto.product_id,
                            &dto.display_name,
                            stock,
                            dto.sale_price,
                            Decimal::ZERO,
                        )
                        .await?
                } else {
                    target_sku_id
                };
                let id = self.repo()
                    .insert_binding(
                        dto.product_id,
                        sku_id,
                        upstream.id,
                        &dto.display_name,
                        dto.sale_price,
                        dto.sort.unwrap_or(0),
                        enabled,
                        &ftype,
                        &fmode,
                        &quota_field,
                        quota_per_unit,
                        link_valid_days,
                        &form_schema.to_string(),
                        &submit_template.to_string(),
                        &result_mapping.to_string(),
                        now,
                    )
                    .await?;
                self.refresh_chain(dto.product_id, sku_id).await?;
                Ok(id)
            }
        }
    }

    pub async fn delete_binding(&self, id: i32) -> Result<()> {
        let binding = self
            .repo()
            .find_binding(id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_BINDING_NOT_FOUND))?;
        self.repo().delete_binding(id).await?;
        self.refresh_chain(binding.product_id, binding.sku_id).await?;
        Ok(())
    }

    // ———————————————————— 前台：规格与实时库存 ————————————————————

    /// 实时拉取某货源产品库存表（上游商品ID → (库存， VND价， USDT价）)。
    async fn fetch_upstream_products(
        &self,
        source_id: i32,
    ) -> Result<HashMap<String, (i32, Decimal, Decimal)>> {
        let source = self
            .repo()
            .find_source(source_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_SOURCE_NOT_FOUND))?;
        let client = self.client_for(&source)?;
        let resp = client
            .get_json("/api/products")
            .await
            .map_err(|e| Error::biz(502, e.to_string()))?;
        let mut map = HashMap::new();
        if let Some(items) = resp.get("products").and_then(Value::as_array) {
            for item in items {
                let upid = match item.get("id") {
                    Some(Value::Number(n)) => n.to_string(),
                    Some(Value::String(s)) => s.clone(),
                    _ => continue,
                };
                let stock = item.get("stock").and_then(Value::as_i64).unwrap_or(0) as i32;
                map.insert(upid, (stock, dec(item, "price_vnd"), dec(item, "price_usdt")));
            }
        }
        Ok(map)
    }

    async fn checkout_capacity(&self, b: &ProductSourceBinding, live: bool) -> Result<i32> {
        if b.fulfillment_type == FULFILL_STOCK {
            if let Some(qty) = self.repo().restock_available(b.product_id).await? {return Ok(qty);}
        }
        self.capacity(b,live).await
    }

    pub async fn list_specs(&self, product_id: i32) -> Result<Vec<SpecVO>> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for b in self.repo().list_bindings_by_product(product_id).await? {
            if b.enabled != 1 || !seen.insert(b.sku_id) { continue; }
            let stock = self.checkout_capacity(&b, false).await?;
            let sku = if b.sku_id > 0 {
                let Some(row) = self.repos.catalog.product_manage.find_sku(b.sku_id).await? else {continue};
                if row.is_enabled == 0 {continue;}
                Some(row)
            } else { None };
            out.push(SpecVO {
                binding_id: b.id,
                sku_id: b.sku_id,
                scope: binding_scope(&b).to_string(),
                display_name: sku.as_ref().map_or_else(|| b.display_name.clone(), |r| r.sku_value.clone()),
                sale_price: sku.and_then(|r| r.sku_price).unwrap_or(b.sale_price),
                stock,
                status: stock_status(stock),
                fulfillment_type: b.fulfillment_type.clone(),
                fulfillment_mode: b.fulfillment_mode.clone(),
                quota_field: b.quota_field.clone(),
                quota_per_unit: b.quota_per_unit,
                form_schema: serde_json::from_str(&b.form_schema).unwrap_or(Value::Null),
            });
        }
        Ok(out)
    }

    /// 单个绑定的实时库存（stock_check 的公共核）：实时查
    /// /api/products 并回写本地库存；商品级绑定（sku_id = 0）只回写
    /// 货源产品库存、不写 SKU。
    async fn stock_check_binding(
        &self,
        b: &ProductSourceBinding,
        cache: &mut HashMap<i32, HashMap<String, (i32, Decimal, Decimal)>>,
    ) -> Result<Option<StockCheckVO>> {
        let Some(p) = self.repo().find_product(b.upstream_product_id).await? else {
            return Ok(None);
        };
        let mut stock = if p.status == UP_INVALID { 0 } else { p.stock };
        let mut status = p.status;
        if !cache.contains_key(&p.source_id) {
            if let Ok(map) = self.fetch_upstream_products(p.source_id).await {
                cache.insert(p.source_id, map);
            }
        }
        if let Some(map) = cache.get(&p.source_id) {
            match map.get(&p.upstream_product_id) {
                Some((s, _, _)) => {
                    stock = *s;
                    status = stock_status(stock);
                }
                None => {
                    stock = 0;
                    status = UP_INVALID;
                }
            }
            let _ = self.repo().update_product_stock(p.id, stock, status, self.now()).await;

        }
        Ok(Some(StockCheckVO {
            sku_id: b.sku_id,
            binding_id: b.id,
            stock,
            status,
        }))
    }

    /// 下单前实时库存校验（付款前实时查 /api/products，并回写本地库存）。
    pub async fn stock_check(&self, sku_ids: &[i32]) -> Result<Vec<StockCheckVO>> {
        let mut out = Vec::new();

        for sku_id in sku_ids {
            let Some(b) = self.repo().list_bindings_by_sku(*sku_id).await? else {
                continue;
            };
            let stock = self.checkout_capacity(&b, true).await?;
            out.push(StockCheckVO { sku_id: b.sku_id, binding_id: b.id, stock, status: stock_status(stock) });
        }
        Ok(out)
    }

    /// 按绑定 ID 查实时库存（2026-12-09 双层改造）：商品级绑定 sku_id
    /// 恒 0，只能按 binding_id 查；停用/不存在的绑定跳过（与 sku 路径
    /// 只认启用绑定同口径）。
    pub async fn stock_check_bindings(&self, binding_ids: &[i32]) -> Result<Vec<StockCheckVO>> {
        let mut out = Vec::new();

        for id in binding_ids {
            let Some(b) = self.repo().find_binding(*id).await? else {
                continue;
            };
            if b.enabled != 1 {
                continue;
            }
            let stock = self.checkout_capacity(&b, true).await?;
            out.push(StockCheckVO { sku_id: b.sku_id, binding_id: b.id, stock, status: stock_status(stock) });
        }
        Ok(out)
    }

    // ———————————————————— 订单：校验 / 预登记 / 采购 ————————————————————

    /// 取某绑定的买家表单：优先按 binding_id 精确匹配（商品级绑定
    /// sku_id 恒 0、同单多商品时只能靠 binding_id 区分）；旧客户端未带
    /// binding_id 时回落按 sku_id 匹配（SKU 级绑定口径不变）。
    fn form_for<'a>(forms: &'a [UpstreamFormInput], b: &ProductSourceBinding) -> Option<&'a Value> {
        forms
            .iter()
            .find(|f| f.binding_id > 0 && f.binding_id == b.id)
            .or_else(|| {
                forms
                    .iter()
                    .find(|f| f.binding_id == 0 && f.sku_id == b.sku_id)
            })
            .map(|f| &f.values)
    }

    /// 建单前校验：命中绑定的订单行做表单合法性 + stock 型实时库存。
    /// 入参为 (product_id, sku_id, qty)：绑定经统一解析（SKU 级优先、
    /// 商品级兜底），无绑定行逐行跳过、行为不变。
    pub async fn validate_order_items(
        &self,
        items: &[(i32, i32, i32)],
        card_presale: Option<(i32,bool)>,
        gift: bool,
        forms: &[UpstreamFormInput],
    ) -> Result<()> {
        for (product_id, sku_id, qty) in items {
            let Some(b) = self.resolve_binding(*product_id, *sku_id).await? else {
                if card_presale.is_some() {return Err(Error::biz(400,"请先绑定预售卡密货源"));}
                continue;
            };
            if card_presale.is_some() && (b.enabled!=1 || b.fulfillment_type!=FULFILL_STOCK) {
                return Err(Error::biz(400,"卡密预售只支持已启用的库存型货源"));
            }
            if b.enabled != 1 {
                return Err(Error::biz(400, MSG_SPEC_DISABLED));
            }
            if *sku_id>0 && self.repos.catalog.product_manage.find_sku(*sku_id).await?.is_none_or(|s|s.product_id!=*product_id || s.is_enabled==0) {
                return Err(Error::biz(400,MSG_SPEC_DISABLED));
            }
            let stock = self.checkout_capacity(&b, true).await?;
            if stock < *qty { return Err(Error::biz(400, MSG_STOCK_NOT_ENOUGH)); }
            if b.fulfillment_type == FULFILL_BUFF {
                let schema_json: Value =
                    serde_json::from_str(&b.form_schema).unwrap_or(Value::Null);
                let (fields, multi) = parse_form_schema(&schema_json);
                if fields.is_empty() {
                    return Err(Error::biz(500, MSG_FORM_SCHEMA_INVALID));
                }
                // 礼物由领取人填写，禁止将买家的表单预交给供应商。
                if gift { continue; }
                let required = b.fulfillment_mode != MODE_LINK;
                match Self::form_for(forms, &b) {
                    Some(v) => {
                        let rows = form_rows(v, multi);
                        if rows.is_empty() && required {
                            return Err(Error::biz(400, MSG_FORM_REQUIRED));
                        }
                        for row in &rows {
                            validate_form_row(&fields, row)
                                .map_err(|e| Error::biz(400, e))?;
                        }
                    }
                    None if required => {
                        return Err(Error::biz(400, MSG_FORM_REQUIRED));
                    }
                    _ => {}
                }
            }
        }
        Ok(())
    }

    /// 建单事务内预登记采购日志（awaiting_payment），与订单同事务提交。
    pub async fn prepare_logs_in_tx(
        &self,
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        order_id: i32,
        order_sn: &str,
        user_id: i32,
        items: &[(i32, i32, i32, i32)],
        card_presale: Option<(i32,bool)>,
        gift: bool,
        forms: &[UpstreamFormInput],
    ) -> Result<()> {
        for (item_id, product_id, sku_id, qty) in items {
            let Some(b) = self.resolve_binding(*product_id, *sku_id).await? else {
                if card_presale.is_some() {return Err(Error::biz(400,"请先绑定预售卡密货源"));}
                continue;
            };
            if card_presale.is_some() && (b.enabled!=1 || b.fulfillment_type!=FULFILL_STOCK) {
                return Err(Error::biz(400,"卡密预售只支持已启用的库存型货源"));
            }
            let schema:Value=serde_json::from_str(&b.form_schema).unwrap_or_default();
            let mut form_values = if gift || b.fulfillment_mode == MODE_LINK && !uses_mode(&schema,"before") { Value::Null }
                else { Self::form_for(forms, &b).cloned().unwrap_or(Value::Null) };
            if schema["fixedQuantity"]==true {
                if let Some(obj)=form_values.as_object_mut() {
                    let (fields,_)=parse_form_schema(&schema);
                    obj.retain(|key,_|fields.iter().any(|f| f.key==*key));
                }
            }
            let mut selected = None;
            for candidate in self.chain(*product_id, *sku_id).await? {
                if let Some(p) = self.supply(&candidate).await? {
                    if p.enabled == 1 && p.status != UP_INVALID && (p.stock >= *qty || matches!(card_presale,Some((_,true)))) {
                        selected = Some((candidate, p));
                        break;
                    }
                }
            }
            let (b,p) = selected.ok_or_else(|| Error::biz(400, MSG_STOCK_NOT_ENOUGH))?;
            let mode=if gift && b.fulfillment_type==FULFILL_BUFF { MODE_LINK } else if b.fulfillment_type==FULFILL_BUFF && form_values.is_object() {MODE_IMMEDIATE} else {&b.fulfillment_mode};
            let quota_total = if b.fulfillment_type == FULFILL_BUFF
                && mode == MODE_LINK
            {
                Decimal::from(*qty) * b.quota_per_unit
            } else {
                Decimal::ZERO
            };
            let log_id = self.repo()
                .insert_log_in_tx(
                    tx,
                    order_id,
                    order_sn,
                    *item_id,
                    user_id,
                    b.id,
                    &b,
                    p.source_id,
                    &p.upstream_product_id,
                    &b.fulfillment_type,
                    mode,
                    *qty,
                    &form_values.to_string(),
                    quota_total,
                    self.now(),
                )
                .await?;
            if let Some((sale,restock))=card_presale {
                self.repo().reserve_card_in_tx(tx,*product_id,sale,restock,log_id).await?;
            }
        }
        Ok(())
    }

    /// 支付成功后触发采购（由订单支付成功钩子调用；幂等：条件抢占 + 唯一键）。
    pub async fn on_order_paid(&self, order_id: i32) {
        // 分单后以子单为准（与 shop-member 钩子同口径）。
        let mut targets = vec![order_id];
        if let Ok(children) = self.repos.trade.order_admin.find_children(order_id).await {
            if !children.is_empty() {
                targets = children.iter().map(|c| c.order_id).collect();
            }
        }
        for oid in targets {
            if let Err(e) = self.repo().activate_presales(Some(oid)).await {
                tracing::warn!("卡密预售待调度 order={oid}: {e}");
            }
            let logs = match self.repo().list_logs_by_order(oid).await {
                Ok(v) => v,
                Err(e) => {
                    tracing::warn!("上游采购日志读取失败 order={oid}: {e}");
                    continue;
                }
            };
            for log in logs {
                if log.status != LOG_AWAITING_PAYMENT {
                    continue;
                }
                if let Err(e) = self.process_log(log.id).await {
                    tracing::warn!("上游采购处理失败 log={}: {e}", log.id);
                }
            }
        }
    }

    /// 执行一条采购日志（支付后钩子 / 管理端重试 / 链接生成共用）。
    pub async fn process_log(&self, log_id: i32) -> Result<()> {
        let log = self
            .repo()
            .find_log(log_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_LOG_NOT_FOUND))?;
        let binding = self
            .repo()
            .order_binding(&log)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_BINDING_NOT_FOUND))?;
        if binding.fulfillment_type == FULFILL_BUFF && log.fulfillment_mode == MODE_LINK {
            return self.setup_link_log(&log, &binding).await;
        }
        if binding.fulfillment_type == FULFILL_BUFF {
            return self.submit_buff_log(&log, &binding).await;
        }
        self.buy_stock_log(&log, &binding).await
    }

    async fn buy_stock_log(&self, log: &UpstreamOrderLog, binding: &ProductSourceBinding) -> Result<()> {
        let repo = self.repo();
        let waiting = matches!(log.status.as_str(), "wait_stock"|"wait_admin"|"wait_date");
        if !waiting && !matches!(log.status.as_str(),LOG_AWAITING_PAYMENT|LOG_PENDING_PURCHASE|LOG_FAILED) {
            return Ok(());
        }
        let mut chain = self.chain(binding.product_id, binding.sku_id).await?;
        if waiting && !chain.iter().any(|b| b.id==binding.id) {return Err(Error::biz(409,"预售货源已变更，请核对绑定"));}
        if waiting && self.capacity(binding,true).await? < log.quantity {
            return Err(Error::biz(409,"库存不足，仍在等待补货"));
        }
        if !repo.claim_card(log.id,&log.status,self.now()).await? {
            return if waiting {Err(Error::biz(409,"订单已处理或当前不可发卡"))} else {Ok(())};
        }
        // 优先尝试下单时已选的来源。只在整行明确未发货时继续，超时/结果未知绝不换源。
        chain.sort_by_key(|b| b.id != binding.id);
        for b in chain {
            if b.sku_id != binding.sku_id || b.fulfillment_type != FULFILL_STOCK { continue; }
            let Some(p) = self.supply(&b).await? else { continue };
            if p.enabled != 1 || p.status == UP_INVALID || p.stock < log.quantity { continue; }
            if !repo.route_log(log.id, b.id, &p).await? { return Ok(()); }
            if p.id < 0 {
                if !repo.deliver_local(log, -p.id, self.now()).await? { continue; }
                self.refresh_local_group(-p.id).await;
                self.maybe_mark_shipped(log.local_order_id).await;
                return Ok(());
            }
            let mut routed = log.clone();
            routed.source_id = p.source_id;
            routed.binding_id = b.id;
            routed.upstream_product_id = p.upstream_product_id;
            if self.try_buy(&routed).await? {
                if let Some(done) = repo.find_log(log.id).await? {
                    if done.status == LOG_COMPLETED {
                        let _ = repo.consume_stock(p.id, log.quantity, self.now()).await;
                        let _ = self.refresh_chain(b.product_id, b.sku_id).await;
                    }
                }
                return Ok(());
            }
        }
        if waiting {
            repo.unclaim_presale(log.id).await?;
            return Err(Error::biz(409,"库存不足，仍在等待补货"));
        }
        self.fail_log(log.id, LOG_FAILED, MSG_STOCK_NOT_ENOUGH, false).await;
        let _ = self.refresh_chain(binding.product_id, binding.sku_id).await;
        Ok(())
    }

    /// false 仅表示上游明确拒绝采购且未发货。
    async fn try_buy(&self, log: &UpstreamOrderLog) -> Result<bool> {
        let repo = self.repo();
        let source = repo
            .find_source(log.source_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_SOURCE_NOT_FOUND))?;
        let client = match self.client_for(&source) {
            Ok(c) => c,
            Err(e) => {
                self.fail_log(log.id, LOG_PENDING_PURCHASE, &err_text(&e), false).await;
                return Err(e);
            }
        };
        let resp = client
            .post_json(
                "/api/buy",
                serde_json::json!({
                    "product_id": log.upstream_product_id,
                    "quantity": log.quantity,
                    "currency": "usdt",
                }),
            )
            .await;
        match resp {
            Ok(v) => {
                let items: Vec<String> = v
                    .get("items")
                    .and_then(Value::as_array)
                    .map(|arr| arr.iter().filter_map(|i| i.as_str().map(str::to_string)).collect())
                    .unwrap_or_default();
                if items.len() != log.quantity as usize {
                    self.fail_log(log.id, LOG_MANUAL, "采购返回数量异常，请核实上游订单", false).await;
                    return Ok(true);
                }
                let order_group = json_path_str(&v, "order.order_group");
                let cost = dec_f64(&v, "order.total_price");
                let (enc, nonce) = if items.is_empty() {
                    (String::new(), String::new())
                } else {
                    vault::encrypt(&items.join("\n"))
                        .map_err(|e| Error::biz(500, format!("交付内容加密失败（{e}）")))?
                };
                repo.update_log_result(
                    log.id,
                    LOG_COMPLETED,
                    Some(cost),
                    None,
                    order_group.as_deref(),
                    None,
                    Some((&enc, &nonce)),
                    None,
                    None,
                    None,
                    false,
                    self.now(),
                )
                .await?;
                // 刷新余额快照（不阻断）。
                if let Ok((balance, rate)) = self.fetch_balance(&source).await {
                    let _ = repo
                        .update_source_balance(
                            source.id,
                            dec(&balance, "balance_vnd"),
                            dec(&balance, "balance_usdt"),
                            rate,
                            None,
                            self.now(),
                        )
                        .await;
                }
                self.maybe_mark_shipped(log.local_order_id).await;
                Ok(true)
            }
            Err(e) => {
                let msg = e.message.clone();
                let lower = msg.to_lowercase();
                if matches!(e.http, 200 | 400 | 409 | 422) && (
                    lower.contains("out of stock") || lower.contains("insufficient stock") ||
                    lower.contains("not enough stock") || lower.contains("out_of_stock") ||
                    msg.contains("库存不足") || msg.contains("售罄") || msg.contains("缺货")) {
                    // 库存兜底：采购失败 + 规格回写售罄。
                    if let Ok(Some(p)) = repo.find_product_by_upstream_id(log.source_id, &log.upstream_product_id).await {
                        let _ = repo.update_product_stock(p.id, 0, UP_OUT_OF_STOCK, self.now()).await;
                    }
                    return Ok(false);
                } else if e.http > 0 && e.http < 500 && (lower.contains("balance") || msg.contains("余额")) {
                    // 余额不足挂起，充值后重试。
                    self.fail_log(log.id, LOG_PENDING_PURCHASE, &msg, false).await;
                } else if e.http == 0 || e.http >= 500 {
                    // 结果未知：先按上游订单对账，找不到转人工，绝不盲目重买。
                    match self.reconcile_buy(&client, log).await {
                        Ok(true) => {}
                        _ => {
                            let note = format!("采购结果未知，转人工核对：{msg}");
                            self.fail_log(log.id, LOG_MANUAL, &note, false).await;
                        }
                    }
                } else {
                    self.fail_log(log.id, LOG_FAILED, &msg, false).await;
                }
                Ok(true)
            }
        }
    }

    async fn reconcile_buy(&self, client: &ShopBotClient, log: &UpstreamOrderLog) -> Result<bool> {
        let resp = client
            .get_json("/api/orders?page=1&limit=20")
            .await
            .map_err(|e| Error::biz(502, e.to_string()))?;
        let upstream = self
            .repo()
            .find_product_by_upstream_id(log.source_id, &log.upstream_product_id)
            .await?;
        let Some(upstream) = upstream else { return Ok(false) };
        let orders = resp.get("orders").and_then(Value::as_array).cloned().unwrap_or_default();
        for o in orders {
            let name = o.get("product_name").and_then(Value::as_str).unwrap_or("");
            let qty = o.get("quantity").and_then(Value::as_i64).unwrap_or(0) as i32;
            let created = o.get("created_at").and_then(Value::as_str).unwrap_or("");
            let recent = chrono::DateTime::parse_from_rfc3339(created)
                .map(|t| (chrono::Utc::now() - t.with_timezone(&chrono::Utc)).num_seconds() < 900)
                .unwrap_or(false);
            if name == upstream.name && qty == log.quantity && recent {
                let items: Vec<String> = o
                    .get("items")
                    .and_then(Value::as_array)
                    .map(|arr| arr.iter().filter_map(|i| i.as_str().map(str::to_string)).collect())
                    .unwrap_or_default();
                let group = o.get("order_group").and_then(Value::as_str);
                let (enc, nonce) = if items.is_empty() {
                    (String::new(), String::new())
                } else {
                    vault::encrypt(&items.join("\n")).map_err(|e| Error::biz(500, e.to_string()))?
                };
                self.repo()
                    .update_log_result(
                        log.id,
                        LOG_COMPLETED,
                        None,
                        None,
                        group,
                        None,
                        Some((&enc, &nonce)),
                        None,
                        None,
                        None,
                        false,
                        self.now(),
                    )
                    .await?;
                self.maybe_mark_shipped(log.local_order_id).await;
                return Ok(true);
            }
        }
        Ok(false)
    }

    /// 订单的货源条目全部完成时，整单走虚拟发货（复用卡密发货口径）。
    async fn maybe_mark_shipped(&self, order_id: i32) {
        let Ok(order) = self.repos.trade.order.find_by_id(order_id).await else {
            return;
        };
        let Some(order) = order else { return };
        let Ok(logs) = self.repo().list_logs_by_order(order_id).await else {
            return;
        };
        if logs.is_empty() || logs.iter().any(|l| l.status != LOG_COMPLETED) {
            return;
        }
        let Ok(items) = self.repos.trade.order.find_items(order_id).await else { return };
        for item in &items {
            if logs.iter().any(|log| log.order_item_id == item.item_id) { continue; }
            if item.product_type != 3 || !self.repos.catalog.e_card.find_by_order_item_id(item.item_id)
                .await.is_ok_and(|cards| cards.len() >= item.quantity as usize
                    || cards.iter().any(|c| c.link_url.is_some())) { return; }
        }
        if !items.is_empty() && order.shipping_status == 0 {
            let _ = self.repos.trade.order.mark_card_shipped(order_id, self.now() as i32).await;
        }
    }

    // ———————————————————— Buff：组单提交与轮询 ————————————————————

    /// 对一组表单行执行 check → order，返回 (batch_id, orders_text)。
    async fn buff_submit_rows(
        &self,
        log: &UpstreamOrderLog,
        original: &ProductSourceBinding,
        rows: &[Value],
        allow_switch: bool,
    ) -> Result<(String, ProductSourceBinding)> {
        // 已有批次固定来源。首次提交仅在未发起 order 前切换，保留原表单及额度。
        let mut candidates = vec![original.clone()];
        if allow_switch {
            for b in self.chain(original.product_id, original.sku_id).await? {
                if b.id != original.id && b.sku_id == original.sku_id
                    && b.fulfillment_type == FULFILL_BUFF && b.fulfillment_mode == original.fulfillment_mode
                    && b.form_schema == original.form_schema && b.submit_template == original.submit_template && b.quota_per_unit == original.quota_per_unit
                    && b.quota_field == original.quota_field {
                    candidates.push(b);
                }
            }
        }
        for binding in candidates {
            let Some(upstream) = self.supply(&binding).await? else { continue };
            if upstream.enabled != 1 || (allow_switch && (upstream.status == UP_INVALID || upstream.stock < log.quantity)) {
                continue;
            }
            if let Some(batch) = self.buff_try_source(log, &binding, &upstream, rows).await? {
                return Ok((batch, binding));
            }
        }
        Err(Error::biz(400, MSG_BUFF_NOT_FUNDABLE))
    }

    async fn buff_try_source(
        &self, log: &UpstreamOrderLog, binding: &ProductSourceBinding, upstream: &UpstreamProduct, rows: &[Value],
    ) -> Result<Option<String>> {
        let template: Value = serde_json::from_str(&binding.submit_template)
            .map_err(|_| Error::biz(500, MSG_FORM_SCHEMA_INVALID))?;
        let mapping: Value = serde_json::from_str(&binding.result_mapping).unwrap_or(Value::Null);
        let target_param = template
            .get("targetParam")
            .and_then(Value::as_str)
            .unwrap_or("orders_text")
            .to_string();
        let orders_text = assemble_orders_text(&template, rows);
        let source = self
            .repo()
            .find_source(upstream.source_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_SOURCE_NOT_FOUND))?;
        let client = self.client_for(&source)?;
        let check = client
            .post_json("/api/buff/check", serde_json::json!({ target_param.clone(): orders_text }))
            .await
            .map_err(|e| Error::biz(502, e.to_string()))?;
        if check.get("fundable").and_then(Value::as_bool) == Some(false) {
            return Ok(None);
        }
        if binding.id != log.binding_id {
            self.repo().route_buff(log.id, binding, upstream).await?;
        }
        let order = client
            .post_json("/api/buff/order", serde_json::json!({ target_param: orders_text }))
            .await
            .map_err(|e| Error::biz(502, format!("ORDER_UNCONFIRMED: {e}")))?;
        let batch_path = mapping.get("batchIdPath").and_then(Value::as_str).unwrap_or("batch_id");
        let batch_id = json_path_str(&order, batch_path)
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| Error::biz(502, MSG_BUFF_NO_BATCH))?;
        Ok(Some(batch_id))
    }

    async fn submit_buff_log(
        &self,
        log: &UpstreamOrderLog,
        binding: &ProductSourceBinding,
    ) -> Result<()> {
        let repo = self.repo();
        if !log.batch_id.is_empty() {
            // 已提交过：只查状态，绝不重复提交。
            return self.poll_buff_log(log, binding).await;
        }
        let claimed = repo
            .claim_log_status(
                log.id,
                &[LOG_AWAITING_PAYMENT, LOG_PENDING_PURCHASE, LOG_FAILED],
                LOG_PURCHASING,
                self.now(),
            )
            .await?;
        if !claimed {
            return Ok(());
        }
        self.run_buff(log,binding).await
    }

    pub async fn correct_form(&self, id: i32, shop: Option<i32>, admin: i32, dto: &Value) -> Result<()> {
        let mut log = self.repo().find_log(id).await?.ok_or_else(|| Error::biz(404, MSG_LOG_NOT_FOUND))?;
        let binding = self.repo().order_binding(&log).await?.ok_or_else(|| Error::biz(404, MSG_BINDING_NOT_FOUND))?;
        let schema:Value=serde_json::from_str(&binding.form_schema).unwrap_or_default();
        let (fields,multi)=parse_form_schema(&schema);
        let old:Value=serde_json::from_str(&log.form_values).unwrap_or_default();
        if !old.is_object() || log.fulfillment_type!=FULFILL_BUFF || !log.batch_id.is_empty() {
            return Err(Error::biz(409, MSG_RETRY_FORBIDDEN));
        }
        if multi || schema["fixedQuantity"]!=true || fields.is_empty() || old != dto["previous"] {
            return Err(Error::biz(409,"填写记录已变化或不支持修改"));
        }
        let mut values=serde_json::json!({});
        for f in fields {
            let v=dto["values"][&f.key].as_str().unwrap_or("").trim();
            if v.is_empty() || v.len()>2048 || v.contains(['\n','\r']) {return Err(Error::biz(400,"请核对填写内容"));}
            values[&f.key]=Value::from(v);
        }
        values["_original"]=old.get("_original").unwrap_or(&old).clone();
        values["_via"]=old["_via"].clone();
        values["_time"]=old["_time"].clone();
        values["_operator"]=Value::from(admin);
        values["_editedAt"]=Value::from(self.now());
        self.repo().claim_form(id,shop,None,&log.form_values,&values,self.now()).await?;
        log.form_values=values.to_string();
        self.send_claimed_form(&log,&binding).await
    }

    async fn send_claimed_form(&self,log:&UpstreamOrderLog,binding:&ProductSourceBinding)->Result<()> {
        self.run_buff(log,binding).await?;
        if let Some(result)=self.repo().find_log(log.id).await? {
            if !matches!(result.status.as_str(),LOG_PROCESSING|LOG_COMPLETED) {
                return Err(Error::biz(409,"提交未完成，请在填写记录中核对最新状态"));
            }
        }
        Ok(())
    }

    async fn run_buff(&self,log:&UpstreamOrderLog,binding:&ProductSourceBinding)->Result<()> {
        let repo=self.repo();
        let schema_json: Value = serde_json::from_str(&binding.form_schema).unwrap_or(Value::Null);
        let (fields, multi) = parse_form_schema(&schema_json);
        let values: Value = serde_json::from_str(&log.form_values).unwrap_or(Value::Null);
        let mut rows = form_rows(&values, multi);
        if schema_json["fixedQuantity"] == true {
            for row in &mut rows {
                row["quantity"] = Value::String((binding.quota_per_unit * Decimal::from(log.quantity)).to_string());
            }
        }
        if rows.is_empty() {
            self.fail_log(log.id, LOG_FAILED, MSG_FORM_REQUIRED, false).await;
            return Ok(());
        }
        for row in &rows {
            if let Err(e) = validate_form_row(&fields, row) {
                self.fail_log(log.id, LOG_FAILED, &e, false).await;
                return Ok(());
            }
        }
        match self.buff_submit_rows(log, binding, &rows, true).await {
            Ok((batch_id, routed)) => {
                let template = serde_json::from_str(&routed.submit_template).unwrap_or(Value::Null);
                let orders_text = assemble_orders_text(&template, &rows);
                repo.update_log_result(
                    log.id,
                    LOG_PROCESSING,
                    None,
                    Some(&batch_id),
                    None,
                    Some(&orders_text),
                    None,
                    None,
                    None,
                    None,
                    false,
                    self.now(),
                )
                .await?;
                if let Some(fresh) = repo.find_log(log.id).await? {
                    let _ = self.poll_buff_log(&fresh, &routed).await;
                }
                Ok(())
            }
            Err(e) => {
                let text = err_text(&e);
                let status = if text.starts_with("ORDER_UNCONFIRMED") || text == MSG_BUFF_NO_BATCH { LOG_MANUAL } else if text.contains("fundable") || text.contains("余额") {
                    LOG_PENDING_PURCHASE
                } else {
                    LOG_FAILED
                };
                self.fail_log(log.id, status, &text, false).await;
                Ok(())
            }
        }
    }

    /// 轮询一条 immediate buff 日志的上游状态并回写。
    async fn poll_buff_log(&self, log: &UpstreamOrderLog, binding: &ProductSourceBinding) -> Result<()> {
        let repo = self.repo();
        if log.batch_id.is_empty() {
            return Ok(());
        }
        let mapping: Value = serde_json::from_str(&binding.result_mapping).unwrap_or(Value::Null);
        let timeout = mapping.get("pollTimeoutSecs").and_then(Value::as_i64).unwrap_or(600);
        if timeout > 0 && self.now().saturating_sub(log.update_time) > timeout {
            self.fail_log(log.id, LOG_MANUAL, "Upstream processing timeout", false).await;
            return Ok(());
        }
        let source = repo
            .find_source(log.source_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_SOURCE_NOT_FOUND))?;
        let client = self.client_for(&source)?;
        let resp = client
            .get_json(&format!("/api/buff/status?batch_id={}", log.batch_id))
            .await
            .map_err(|e| Error::biz(502, e.to_string()))?;
        if resp.get("is_done").and_then(Value::as_bool) != Some(true) {
            return Ok(());
        }
        let lines = resp.get("orders").and_then(Value::as_array).cloned().unwrap_or_default();
        let mut any_manual = false;
        let mut any_failed = false;
        for line in &lines {
            let st = line.get("status").and_then(Value::as_str).unwrap_or("");
            match map_upstream_status(&mapping, st).as_str() {
                LOG_MANUAL => any_manual = true,
                LOG_FAILED => any_failed = true,
                _ => {}
            }
        }
        if any_manual {
            self.fail_log(log.id, LOG_MANUAL, "Upstream flagged needs_check", false).await;
        } else if any_failed {
            self.fail_log(log.id, LOG_FAILED, "Upstream processing failed", false).await;
        } else {
            let schema_json: Value =
                serde_json::from_str(&binding.form_schema).unwrap_or(Value::Null);
            let (_, multi) = parse_form_schema(&schema_json);
            let values: Value = serde_json::from_str(&log.form_values).unwrap_or(Value::Null);
            let rows = form_rows(&values, multi);
            let display = mapping.get("displayTemplate").and_then(Value::as_str).unwrap_or("");
            let result_text = rows
                .first()
                .map(|r| assemble_line(display, r))
                .unwrap_or_default();
            repo.update_log_result(
                log.id,
                LOG_COMPLETED,
                None,
                None,
                None,
                None,
                None,
                Some(&result_text),
                None,
                None,
                false,
                self.now(),
            )
            .await?;
            self.maybe_mark_shipped(log.local_order_id).await;
        }
        Ok(())
    }

    // ———————————————————— Buff 履约链接模式（方案 3.4） ————————————————————

    fn new_token() -> String {
        format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple())
    }

    async fn fulfill_origin(&self) -> Result<String> {
        let domain = self.repos.catalog.short_url.find_config_val("pcDomain").await?.unwrap_or_default();
        let base = domain.trim().trim_end_matches('/');
        let origin = if base.contains("://") { base.to_string() } else { format!("https://{base}") };
        let parsed = reqwest::Url::parse(&origin).map_err(|_| Error::biz(400, "请配置商城域名"))?;
        if !matches!(parsed.scheme(), "http" | "https") || !parsed.has_host() {
            return Err(Error::biz(400, "商城域名无效"));
        }
        Ok(parsed.origin().ascii_serialization())
    }

    async fn notify_link(&self, oid: i32, user: i32, token: &str, channel: &str) -> Result<()> {
        let order = self.repos.trade.order.find_by_id(oid).await?
            .filter(|o| o.user_id == user).ok_or_else(|| Error::biz(404, MSG_ORDER_NOT_FOUND))?;
        let path = format!("/fulfill/{token}");
        let url = match self.fulfill_origin().await {
            Ok(origin) => format!("{origin}{path}"),
            Err(_) if channel == "inbox" => path.clone(),
            Err(e) => return Err(e),
        };
        let title = "请填写订单履约信息";
        let text = format!("订单 {} 已付款，请打开链接填写信息，勿转发给他人：{url}", order.order_sn);
        match channel {
            "email" => {
                let buyer = self.repos.member.user.find_by_id(user).await?
                    .filter(|u| u.email_validated == 1 && !u.email.is_empty())
                    .ok_or_else(|| Error::biz(400, "买家未绑定已验证邮箱"))?;
                let html = format!(r#"<p>订单已付款，请<a href="{url}">填写履约信息</a>。链接仅供本人使用，请勿转发。</p>"#);
                crate::system::notify::send_email(&self.repos, &buyer.email, title, &html).await?;
            }
            "inbox" => {
                self.repos.member.user_message.insert_user_message(user, title, &text, 1, Some(&path)).await?;
            }
            "chat" => {
                let im = &self.repos.im.im_message;
                let shop = order.shop_id;
                let now = self.now() as i32;
                let cid = match im.find_conversation_by_user_shop(user, shop).await? {
                    Some(c) => c.id,
                    None => im.insert_conversation(user, shop, Some(""), 0, now, 0).await?,
                };
                let content = serde_json::json!({"messageType":"text","content":text});
                let id = im.insert_message(&nextrade_infrastructure::db::repo::im::im_message::NewMessage {
                    conversation_id: Some(cid), content: Some(content.to_string()), message_type: "text".into(),
                    msg_type: 2, user_id: Some(user), servant_id: Some(0), send_time: now, shop_id: shop, user_from: None,
                }).await?;
                im.touch_conversation(cid, now).await?;
                let event = serde_json::json!({"type":"message","data":[{"id":id,"conversationId":cid,
                    "content":content,"messageType":"text","type":2,"userId":user,"servantId":0,"shopId":shop,"sendTime":now}]});
                nextrade_security::ws_registry::send_to_user(
                    &nextrade_security::ws_registry::user_key(false, &user.to_string()), &event.to_string());
            }
            _ => return Err(Error::biz(400, "未知通知渠道")),
        }
        Ok(())
    }

    async fn setup_link_log(&self, log: &UpstreamOrderLog, binding: &ProductSourceBinding) -> Result<()> {
        let repo = self.repo();
        if repo.find_link_by_log(log.id).await?.is_some() {
            return Ok(()); // 已生成，幂等。
        }
        let claimed = repo
            .claim_log_status(
                log.id,
                &[LOG_AWAITING_PAYMENT, LOG_PENDING_PURCHASE, LOG_FAILED],
                LOG_PURCHASING,
                self.now(),
            )
            .await?;
        if !claimed {
            return Ok(());
        }
        let token = Self::new_token();
        let expires = if binding.link_valid_days > 0 {
            self.now() + i64::from(binding.link_valid_days) * 86_400
        } else {
            0
        };
        let (enc, nonce) = vault::encrypt(&token)
            .map_err(|e| Error::biz(500, format!("链接令牌加密失败（{e}）")))?;
        repo.insert_link(log.id, log.local_order_id, log.user_id, &sha256_hex(&token), &enc, &nonce, expires, self.now())
            .await?;
        repo.update_log_result(log.id, LOG_PROCESSING, None, None, None, None, None, None, None, None, false, self.now())
            .await?;
        let schema: Value = serde_json::from_str(&binding.form_schema).unwrap_or_default();
        if uses_mode(&schema,"link") && !self.delivery_sealed(log.local_order_id).await? {
            if let Some(channels) = schema["channels"].as_array() {
                let svc = Self::new(self.repos.clone());
                let order_id = log.local_order_id;
                let user = log.user_id;
                let channels = channels.clone();
                let log_id = log.id;
                tokio::spawn(async move {
                    for channel in channels {
                        let Some(name) = channel.as_str() else {continue};
                        if svc.notify_link(order_id, user, &token, name).await.is_err() {
                            tracing::warn!("履约链接通知失败 log={log_id}, channel={name}");
                        }
                    }
                });
            }
        }
        // 结算时已填的表单 → 预置首笔提交（占额度）。
        let values: Value = serde_json::from_str(&log.form_values).unwrap_or(Value::Null);
        if values.is_object() {
            let schema_json: Value =
                serde_json::from_str(&binding.form_schema).unwrap_or(Value::Null);
            let (fields, multi) = parse_form_schema(&schema_json);
            let rows = form_rows(&values, multi);
            if !rows.is_empty()
                && rows.iter().all(|r| validate_form_row(&fields, r).is_ok())
            {
                if let Some(link) = repo.find_link_by_log(log.id).await? {
                    if let Err(e) = self.submit_link_rows(&link, log, binding, &rows).await {
                        tracing::warn!("履约链接预置提交失败 log={}: {e}", log.id);
                    }
                }
            }
        }
        Ok(())
    }

    /// 链接页一笔提交：额度校验 → check → order → 逐行落 submission。
    async fn submit_link_rows(
        &self,
        link: &UpstreamFulfillmentLink,
        log: &UpstreamOrderLog,
        binding: &ProductSourceBinding,
        rows: &[Value],
    ) -> Result<()> {
        let repo = self.repo();
        let schema_json: Value = serde_json::from_str(&binding.form_schema).unwrap_or(Value::Null);
        let (fields, _) = parse_form_schema(&schema_json);
        let mut fixed;
        let rows = if schema_json["fixedQuantity"] == true {
            fixed = rows.to_vec();
            for row in &mut fixed {
                if !row.is_object() { return Err(Error::biz(400, MSG_FORM_REQUIRED)); }
                row["quantity"] = Value::String(binding.quota_per_unit.to_string());
            }
            fixed.as_slice()
        } else { rows };
        for row in rows {
            validate_form_row(&fields, row).map_err(|e| Error::biz(400, e))?;
        }
        let need: Decimal = rows.iter().map(|r| quota_of_row(r, &binding.quota_field)).sum();
        let mut tx = repo.lock_link(link, self.now()).await?;
        let used = repo.quota_used_by_link(link.id).await?;
        if need <= Decimal::ZERO || used + need > log.quota_total {
            return Err(Error::biz(400, MSG_QUOTA_NOT_ENOUGH));
        }
        let fresh = repo.find_log(log.id).await?.ok_or_else(|| Error::biz(404, MSG_LOG_NOT_FOUND))?;
        let active = repo.order_binding(&fresh).await?.ok_or_else(|| Error::biz(404, MSG_BINDING_NOT_FOUND))?;
        let (batch_id, routed) = self.buff_submit_rows(&fresh, &active, rows, used.is_zero()).await?;
        let template: Value = serde_json::from_str(&routed.submit_template).unwrap_or(Value::Null);
        let now = self.now();
        for (idx, row) in rows.iter().enumerate() {
            repo.insert_submission(
                &mut tx, link.id,
                log.id,
                (idx + 1) as i32,
                &row.to_string(),
                &assemble_orders_text(&template, std::slice::from_ref(row)),
                quota_of_row(row, &binding.quota_field),
                &batch_id,
                now,
            )
            .await?;
        }
        tx.commit().await.map_err(|e| Error::Database(e.to_string()))
    }

    async fn load_link(
        &self,
        token: &str,
    ) -> Result<(UpstreamFulfillmentLink, UpstreamOrderLog, ProductSourceBinding)> {
        let repo = self.repo();
        let link = repo
            .find_link_by_token_hash(&sha256_hex(token))
            .await?
            .ok_or_else(|| Error::biz(404, MSG_LINK_INVALID))?;
        if link.status == LINK_REVOKED {
            return Err(Error::biz(400, MSG_LINK_REVOKED));
        }
        if link.expires_at > 0 && link.expires_at < self.now() {
            return Err(Error::biz(400, MSG_LINK_EXPIRED));
        }
        let log = repo
            .find_log(link.order_log_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_LOG_NOT_FOUND))?;
        let binding = repo
            .order_binding(&log)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_BINDING_NOT_FOUND))?;
        Ok((link, log, binding))
    }

    pub async fn fulfill_page(&self, token: &str) -> Result<FulfillPageVO> {
        let (link, log, binding) = self.load_link(token).await?;
        let product_name = self
            .repos
            .catalog
            .product
            .find_by_id(binding.product_id)
            .await
            .ok()
            .flatten()
            .map(|p| p.product_name)
            .unwrap_or_default();
        let used = if log.fulfillment_mode != MODE_LINK {
            log.quota_total
        } else {
            self.repo().quota_used_by_link(link.id).await?
        };
        let remaining = (log.quota_total - used).max(Decimal::ZERO);
        let mut submissions = Vec::new();
        for s in self.repo().list_submissions_by_link(link.id).await? {
            submissions.push(SubmissionVO {
                id: s.id,
                values: serde_json::from_str(&s.form_values).unwrap_or(Value::Null),
                quota_used: s.quota_used,
                status: s.status.clone(),
                submitted_at: s.submitted_at,
                started_at: s.started_at,
                finished_at: s.finished_at,
                result_text: s.result_text.clone(),
                error_zh: s.error_zh.clone(),
            });
        }
        let progress_pct = if log.quota_total > Decimal::ZERO {
            (used * Decimal::from(100) / log.quota_total).min(Decimal::from(100))
        } else {
            Decimal::ZERO
        };
        Ok(FulfillPageVO {
            product_name,
            form_schema: serde_json::from_str(&binding.form_schema).unwrap_or(Value::Null),
            quota: QuotaVO { total: log.quota_total, used, remaining, progress_pct },
            submissions,
            expires_at: link.expires_at,
            closed: log.fulfillment_mode != MODE_LINK || link.status != LINK_ACTIVE || remaining <= Decimal::ZERO,
        })
    }

    pub async fn fulfill_submit(&self, token: &str, values: &Value) -> Result<()> {
        let (link, log, binding) = self.load_link(token).await?;
        if link.status != LINK_ACTIVE {
            return Err(Error::biz(400, MSG_LINK_REVOKED));
        }
        let schema_json: Value = serde_json::from_str(&binding.form_schema).unwrap_or(Value::Null);
        let (_, multi) = parse_form_schema(&schema_json);
        let rows = form_rows(values, multi);
        if rows.is_empty() {
            return Err(Error::biz(400, MSG_FORM_REQUIRED));
        }
        if log.fulfillment_mode!=MODE_LINK {return Err(Error::biz(409,"已经提交过此订单"));}
        if schema_json["fixedQuantity"]==true && schema_json["modes"].is_array() && !multi {
            let (fields,_)=parse_form_schema(&schema_json);
            let mut clean=serde_json::json!({});
            for field in &fields {
                clean[&field.key]=values[&field.key].clone();
            }
            validate_form_row(&fields,&clean).map_err(|e|Error::biz(400,e))?;
            clean["_via"]=Value::from(if uses_mode(&schema_json,"after") {"付款后"} else {"履约链接"});
            clean["_time"]=Value::from(self.now());
            self.repo().claim_form(log.id,None,Some(link.id),&log.form_values,&clean,self.now()).await?;
            let mut log=log;
            log.form_values=clean.to_string();
            return self.send_claimed_form(&log,&binding).await;
        }
        self.submit_link_rows(&link, &log, &binding, &rows).await
    }

    /// 后台重置履约链接（旧链接立即失效，返回新链接路径）。
    pub async fn reset_link(&self, log_id: i32) -> Result<String> {
        let repo = self.repo();
        let link = repo
            .find_link_by_log(log_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_LINK_INVALID))?;
        let log = repo.find_log(log_id).await?.ok_or_else(|| Error::biz(404, MSG_LOG_NOT_FOUND))?;
        let binding = repo.order_binding(&log).await?;
        let days = binding.map(|b| b.link_valid_days).unwrap_or(0);
        let expires = if days > 0 { self.now() + i64::from(days) * 86_400 } else { 0 };
        let token = Self::new_token();
        let (enc, nonce) = vault::encrypt(&token).map_err(|e| Error::biz(500, e.to_string()))?;
        repo.update_link_token(link.id, &sha256_hex(&token), &enc, &nonce, LINK_ACTIVE, expires, self.now())
            .await?;
        Ok(format!("/fulfill/{token}"))
    }

    /// 后台作废履约链接。
    pub async fn revoke_link(&self, log_id: i32) -> Result<()> {
        let repo = self.repo();
        let link = repo
            .find_link_by_log(log_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_LINK_INVALID))?;
        repo.update_link_token(
            link.id,
            &link.token_hash,
            &link.token_enc,
            &link.token_nonce,
            LINK_REVOKED,
            link.expires_at,
            self.now(),
        )
        .await
    }

    /// 轮询入口（调度器调用）：immediate buff 日志 + 链接提交 + 链接日志收尾。
    async fn poll_presales(&self) -> Result<()> {
        self.repo().activate_presales(None).await?;
        for id in self.repo().next_presales(self.now()).await? {
            if let Err(e) = self.process_log(id).await { tracing::debug!("等待预售发卡 log={id}: {e}"); }
        }
        Ok(())
    }

    pub async fn poll_pending(&self) {
        if let Err(e) = self.poll_presales().await { tracing::warn!("预售发卡调度异常: {e}"); }
        let repo = self.repo();
        if let Ok(logs) = repo.list_logs_by_statuses(&[LOG_PROCESSING], 100).await {
            for log in logs {
                let Ok(Some(binding)) = repo.order_binding(&log).await else {
                    continue;
                };
                if binding.fulfillment_type == FULFILL_BUFF
                    && log.fulfillment_mode == MODE_IMMEDIATE
                    && !log.batch_id.is_empty()
                {
                    if let Err(e) = self.poll_buff_log(&log, &binding).await {
                        tracing::warn!("buff 轮询失败 log={}: {e}", log.id);
                    }
                }
                if binding.fulfillment_type == FULFILL_BUFF
                    && log.fulfillment_mode == MODE_LINK
                    && log.quota_total > Decimal::ZERO
                {
                    if let Ok(Some(link)) = repo.find_link_by_log(log.id).await {
                        let used = repo.quota_used_by_link(link.id).await.unwrap_or_default();
                        let subs = repo.list_submissions_by_link(link.id).await.unwrap_or_default();
                        let any_processing =
                            subs.iter().any(|s| s.status == LOG_PROCESSING || s.status == LOG_MANUAL);
                        if used >= log.quota_total && !any_processing {
                            let _ = repo
                                .update_log_result(log.id, LOG_COMPLETED, None, None, None, None, None, None, None, None, false, self.now())
                                .await;
                            self.maybe_mark_shipped(log.local_order_id).await;
                        }
                    }
                }
            }
        }
        self.poll_link_submissions().await;
    }

    /// 轮询链接模式在途提交并逐行回写（时间线）。
    async fn poll_link_submissions(&self) {
        let repo = self.repo();
        let pending = repo.list_processing_submissions(200).await.unwrap_or_default();
        let mut batches = std::collections::HashSet::new();
        for s in &pending {
            if !s.batch_id.is_empty() {
                batches.insert((s.order_log_id, s.batch_id.clone()));
            }
        }
        for (log_id, batch_id) in batches {
            let subs = repo.list_submissions_by_batch(&batch_id, log_id).await.unwrap_or_default();
            let Ok(Some(log)) = repo.find_log(log_id).await else { continue };
            let Ok(Some(binding)) = repo.order_binding(&log).await else { continue };
            let Ok(Some(source)) = repo.find_source(log.source_id).await else { continue };
            let Ok(client) = self.client_for(&source) else { continue };
            let Ok(resp) = client.get_json(&format!("/api/buff/status?batch_id={batch_id}")).await
            else {
                continue;
            };
            let done = resp.get("is_done").and_then(Value::as_bool) == Some(true);
            if !done {
                for s in &subs {
                    if s.status == LOG_PROCESSING && s.started_at == 0 {
                        let _ = repo.update_submission_started(s.id, self.now()).await;
                    }
                }
                continue;
            }
            let lines = resp.get("orders").and_then(Value::as_array).cloned().unwrap_or_default();
            let mapping: Value =
                serde_json::from_str(&binding.result_mapping).unwrap_or(Value::Null);
            let display = mapping.get("displayTemplate").and_then(Value::as_str).unwrap_or("").to_string();
            for s in subs.iter().filter(|s| s.status == LOG_PROCESSING) {
                let line = lines.get(s.line_no.saturating_sub(1) as usize);
                let st = line.and_then(|l| l.get("status")).and_then(Value::as_str).unwrap_or("");
                let mapped = map_upstream_status(&mapping, st);
                if mapped == LOG_PROCESSING {
                    continue;
                }
                let row: Value = serde_json::from_str(&s.form_values).unwrap_or(Value::Null);
                let (result, err_en, err_zh) = match mapped.as_str() {
                    LOG_COMPLETED => (
                        Some(assemble_line(&display, &row)),
                        None,
                        None,
                    ),
                    LOG_FAILED => (
                        None,
                        Some("Upstream processing failed"),
                        Some("上游处理失败，额度已退回"),
                    ),
                    _ => (
                        None,
                        Some("Upstream flagged needs_check"),
                        Some("上游标记需人工核对"),
                    ),
                };
                let _ = repo
                    .update_submission_status(
                        s.id,
                        &mapped,
                        result.as_deref(),
                        err_en,
                        err_zh,
                        self.now(),
                    )
                    .await;
            }
        }
    }

    // ———————————————————— 前台：订单交付 ————————————————————

    async fn delivery_sealed(&self, id:i32) -> Result<bool> {
        sqlx::query_scalar(r#"SELECT EXISTS(SELECT 1 FROM "order" o JOIN order_digital_access d
            ON d.order_id=COALESCE(NULLIF(o.parent_order_id,0),o.order_id)
            WHERE o.order_id=$1 AND d.mode<>'opened')"#)
            .bind(id).fetch_one(&self.repos.pool).await.map_err(|e|Error::Database(e.to_string()))
    }

    pub async fn delivery_for_order(&self, user_id: i32, order_id: i32) -> Result<Vec<DeliveryVO>> {
        if self.delivery_sealed(order_id).await? { return Ok(Vec::new()); }
        self.delivery_contents(user_id,order_id).await
    }

    pub(crate) async fn delivery_contents(&self, user_id:i32, order_id:i32) -> Result<Vec<DeliveryVO>> {
        let order = self
            .repos
            .trade
            .order
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_ORDER_NOT_FOUND))?;
        if order.user_id != user_id {
            return Err(Error::biz(403, MSG_ORDER_FORBIDDEN));
        }
        let mut targets = vec![order_id];
        if let Ok(children) = self.repos.trade.order_admin.find_children(order_id).await {
            if !children.is_empty() {
                targets = children.iter().map(|c| c.order_id).collect();
            }
        }
        let mut out = Vec::new();
        let origin = self.fulfill_origin().await.unwrap_or_default();
        for oid in targets {
            for log in self.repo().list_logs_by_order(oid).await? {
                let items = if log.status == LOG_COMPLETED && !log.items_enc.is_empty() {
                    vault::decrypt(&log.items_enc, &log.items_nonce)
                        .map(|text| text.lines().map(str::to_string).collect::<Vec<_>>())
                        .unwrap_or_default()
                } else {
                    Vec::new()
                };
                let fulfill_url = if log.fulfillment_mode == MODE_LINK {
                    match self.repo().find_link_by_log(log.id).await {
                        Ok(Some(link)) if link.status == LINK_ACTIVE => vault::decrypt(
                            &link.token_enc,
                            &link.token_nonce,
                        )
                        .map(|t| format!("{origin}/fulfill/{t}"))
                        .unwrap_or_default(),
                        _ => String::new(),
                    }
                } else {
                    String::new()
                };
                out.push(DeliveryVO {
                    order_item_id: log.order_item_id,
                    binding_id: log.binding_id,
                    status: log.status.clone(),
                    items,
                    result_text: log.result_text.clone(),
                    error_zh: log.error_zh.clone(),
                    after_payment: if log.fulfillment_mode == MODE_LINK {
                        self.repo().order_binding(&log).await?.and_then(|b| serde_json::from_str::<Value>(&b.form_schema).ok())
                            .is_some_and(|schema| uses_mode(&schema,"after"))
                    } else { false },
                    fulfill_url,
                });
            }
        }
        Ok(out)
    }

    // ———————————————————— 管理面：采购日志 ————————————————————

    pub async fn list_order_logs(&self, q: &OrderLogQuery) -> Result<PageResult<OrderLogVO>> {
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20).min(200),
        };
        let (limit, offset) = page.limit_offset();
        let (total, rows) = self.repo().list_logs_admin(q, limit, offset).await?;
        let list = rows
            .iter()
            .map(|log| OrderLogVO {
                source_id: log.source_id,
                id: log.id,
                local_order_id: log.local_order_id,
                local_order_sn: log.local_order_sn.clone(),
                upstream_product_id: log.upstream_product_id.clone(),
                quantity: log.quantity,
                cost_amount: log.cost_amount,
                currency: log.currency.clone(),
                status: log.status.clone(),
                batch_id: log.batch_id.clone(),
                error_zh: log.error_zh.clone(),
                error_en: log.error_en.clone(),
                add_time: log.add_time,
            })
            .collect();
        Ok(PageResult::new(total, list, &page))
    }

    /// 管理端重试：待采购/采购失败可重走；人工核对与已提交 buff 不可自动重试。
    pub async fn retry_order_log(&self, id: i32) -> Result<()> {
        let log = self
            .repo()
            .find_log(id)
            .await?
            .ok_or_else(|| Error::biz(404, MSG_LOG_NOT_FOUND))?;
        match log.status.as_str() {
            "wait_admin" | LOG_PENDING_PURCHASE | LOG_FAILED => self.process_log(id).await,
            LOG_PROCESSING => {
                if let Some(binding) = self.repo().order_binding(&log).await? {
                    if log.fulfillment_mode == MODE_LINK {
                        self.poll_link_submissions().await;
                        Ok(())
                    } else {
                        self.poll_buff_log(&log, &binding).await
                    }
                } else {
                    Ok(())
                }
            }
            _ => Err(Error::biz(400, MSG_RETRY_FORBIDDEN)),
        }
    }
}

#[cfg(test)]
mod binding_tests;
