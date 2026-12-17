//! SEO 域服务（content::seo）：站点地图出参、分类 SEO 链接反查、SEO 标识批量生成。
//!
//! 对应原 Java：
//! - `nextrade-adminapi` → `com.nextrade.adminapi.controller.setting.SeoController`
//!   （`@RequestMapping("/adminapi/setting/seo")`，3 个端点）
//! - `nextrade-api` → `com.nextrade.api.controller.sys.SeoController`
//!   （`@RequestMapping("/api/sys/seo")`，5 个端点）
//! - `com.nextrade.service.seo.impl.SeoServiceImpl`（全部 7 个方法）
//! - `com.nextrade.common.utils.SeoIdentificationUtil`（链接解析 / 英文格式化，
//!   已移植到 `nextrade_core::models::content::seo`）
//!
//! # 可完整迁移的链路（DB-only，行为逐条对齐 Java）
//!
//! | 服务方法 | Java | 说明 |
//! |----------|------|------|
//! | [`SeoService::get_category_id_by_seo_link`] | `getCategoryIdBySeoLink` | 解析链接 → 按 `seo_identification` 查分类 |
//! | [`SeoService::sitemap_products`] | `getSitemapProducts` | `product_status = 1 AND is_delete = 0` |
//! | [`SeoService::sitemap_categories`] | `getSitemapCategories` | `is_show = 1` |
//! | [`SeoService::sitemap_articles`] | `getSitemapArticles` | `is_show = 1` + 秒→毫秒换算 |
//! | [`SeoService::sitemap_brands`] | `getSitemapBrands` | 先取有上架商品的品牌，再取 `is_show = 1` |
//!
//! # SEO 标识翻译生成（SEO-6 接线，原版有）
//!
//! 三端点接既有翻译座位 [`crate::content::translate::translate_text`]
//! （`langType` 口径：1 火山 / 2 百炼，`langOn` 关时明确报错）：
//! - `GET  /adminapi/setting/seo/translateToSeoIdentification`（中文→英文并格式化）
//! - `POST /adminapi/setting/seo/batchUpdateCategoryLink`
//! - `POST /adminapi/setting/seo/batchUpdateProductLink`
//!
//! 批量口径（与 Java `@Async` 静默吞错的差异，有意为之）：同步执行并
//! 返回汇总（total/updated/skipped/failed）；逐条翻译失败只记 failed
//! 不中断整批（Java 吞错继续的等价面），但汇总如实回给调用方，不再
//! 静默。标识与已有/同批冲突时加 `-2`/`-3` 后缀去重（分类反查
//! LIMIT 1，重复标识会歧义）；回写仅当标识仍为空，防覆盖人工填写。
//! 名称本身已是英文/数字（无 CJK）时直接格式化，不耗翻译调用。
//!
//! # 未迁移依赖
//!
//! 1. **Redis 缓存清理**：Java 分类批量后清 `seo_link_category::getCatFloor*`；
//!    本构建分类楼层不走该缓存键（见下 Redis 兜底论证），无等价清理对象。
//!
//! 2. **Redis 兜底查询**：Java `getCategoryIdBySeoLink` 在库内查不到分类时，会再查
//!    `redisCache.getCacheObject(SEO_LINK_CATEGORY + seoIdentification)`
//!    （即 `seo_link_category::<seoIdentification>`）并用其值回表
//!    `categoryMapper.selectById(...)`。本构建服务层未注入 Redis
//!    （`SeoService::new` 只接 `Arc<Repositories>`），故省略该兜底。
//!    **影响评估**：全仓库 grep 显示 `seo_link_category::*` 只有**删除**
//!    （`CategoryServiceImpl`：`seo_link_category::<categoryId>`、
//!    `seo_link_category::getCatFloor`），**没有任何写入点**，该兜底实际永不命中，
//!    省略与 Java 行为等价（详见 `uncertain_points`）。
//!
//! 3. **`SeoResponseAdvice`**：Java 侧曾用于给响应体回填 `seoLink`，当前实现是
//!    直通 no-op（`beforeBodyWrite` 直接 `return body`），故本切片不做响应改写。

use std::sync::Arc;

use nextrade_core::models::content::seo::{
    article_last_update_millis, compute_seo_issues, display_length,
    extract_seo_identification_from_link, format_english_text, html_contains_text,
    non_blank, normalize_object_seo, normalize_pc_origin, resolve_seo_tdk,
    valid_object_type, ObjectSeoQuery, ObjectSeoVO, SaveObjectSeoDTO, SeoArticleVO,
    SeoBrandVO, SeoCategoryVO, SeoIndexingCheckItem, SeoIndexingCheckVO,
    SeoIndexingCounts, SeoIndexingVO, SeoIssueQuery, SeoIssueVO, SeoPreviewParam,
    SeoPreviewVO, SeoProductVO, SeoRecheckVO, SeoSaveTemplatesParam,
    SeoTemplateSettingsVO, SeoTemplates, SEO_CHECK_KEYS, SEO_ISSUE_TYPES,
    SEO_OBJECT_TYPES, SEO_TEMPLATE_TYPES,
};
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::content::seo::SeoRepository;
use nextrade_infrastructure::db::Repositories;

/// 通用业务失败码（Java `SERVICE_DATA_ERROR`，也是 `GlobalException` 的默认码）。
pub const SERVICE_DATA_ERROR: i32 = 1001;

/// Java `SeoServiceImpl.MAX_BATCH_TRANSLATE_SIZE`：批量翻译单批条数
/// （我方逐条调用翻译座位，分批仅作进度日志粒度）。
pub const MAX_BATCH_TRANSLATE_SIZE: usize = 50;

/// 批量生成汇总（同步返回，替代 Java `@Async` 静默成功）。
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoBatchResult {
    /// 待生成总数（标识为空且名称非空）。
    pub total: u32,
    /// 成功回写数。
    pub updated: u32,
    /// 跳过数（翻译结果格式化为空/回写时已被人工填写）。
    pub skipped: u32,
    /// 失败数（逐条翻译/回写失败，不中断整批）。
    pub failed: u32,
    /// 首个失败原因（无失败为空串，便于运营排查配置）。
    pub first_error: String,
}

/// 标识去重：与已有/同批冲突时加 `-2`/`-3`… 后缀（纯函数）。
#[must_use]
pub fn dedupe_slug(base: &str, taken: &std::collections::HashSet<String>) -> String {
    if !taken.contains(base) {
        return base.to_string();
    }
    let mut n = 2u32;
    loop {
        let candidate = format!("{base}-{n}");
        if !taken.contains(&candidate) {
            return candidate;
        }
        n += 1;
    }
}

/// 保存路径自动生成标识的对象类型（商品/分类共用座位）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SeoSlugKind {
    Product,
    Category,
}

/// 保存时标识为空 → 按名称自动生成 SEO 标识（原版有）。
///
/// 复用批量生成的同一链：含 CJK 先走翻译座位
/// [`crate::content::translate::translate_text`]，再
/// `format_english_text` + [`dedupe_slug`] 对全表已占用标识唯一化。
/// `own_slug` 为更新对象自身原标识：显式清空后重生成时不与自己
/// 冲突（生成结果与原标识相同则原样保留）。
///
/// **失败不阻断保存**：名称为空、翻译失败（未配置/langOn 关闭）、
/// 格式化为空、已占用集查询失败一律返回 `None`，标识留空，
/// 后续可由 `batchUpdateProductLink`/`batchUpdateCategoryLink`
/// 批量补齐。人工已填标识的调用方不得调用本函数（不覆盖人工值；
/// 改名亦不自动改标识，canonical 301 归一）。
pub async fn auto_seo_slug(
    repos: &Repositories,
    kind: SeoSlugKind,
    name: &str,
    own_slug: Option<&str>,
) -> Option<String> {
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    let english = if needs_translation(name) {
        match crate::content::translate::translate_text(repos, "en", name).await {
            Ok(v) => v,
            Err(e) => {
                tracing::warn!("保存时自动生成SEO标识翻译失败，留空待批量: name={name} err={e}");
                return None;
            }
        }
    } else {
        name.to_string()
    };
    let base = format_english_text(&english);
    if base.is_empty() {
        return None;
    }
    let repo = &repos.content.seo;
    let taken_rows = match kind {
        SeoSlugKind::Product => repo.existing_product_seo_slugs().await,
        SeoSlugKind::Category => repo.existing_category_seo_slugs().await,
    };
    let mut taken: std::collections::HashSet<String> = match taken_rows {
        Ok(rows) => rows.into_iter().collect(),
        Err(e) => {
            tracing::warn!("保存时自动生成SEO标识查已占用集失败，留空待批量: err={e}");
            return None;
        }
    };
    if let Some(own) = own_slug.map(str::trim).filter(|s| !s.is_empty()) {
        taken.remove(own);
    }
    Some(dedupe_slug(&base, &taken))
}

/// 已有标识的唯一化副本（商品复制用）：源标识已被源商品占用，
/// 副本须落 `-2`/`-3` 后缀，不得与源商品同标识（反查歧义）。
/// 查询失败返回 `None`（副本标识留空待批量，宁缺勿重）。
pub async fn unique_product_seo_slug(repos: &Repositories, base: &str) -> Option<String> {
    let base = base.trim();
    if base.is_empty() {
        return None;
    }
    match repos.content.seo.existing_product_seo_slugs().await {
        Ok(rows) => {
            let taken: std::collections::HashSet<String> = rows.into_iter().collect();
            Some(dedupe_slug(base, &taken))
        }
        Err(e) => {
            tracing::warn!("商品复制唯一化SEO标识失败，副本标识留空待批量: err={e}");
            None
        }
    }
}

/// 名称是否含 CJK（不含则可直接格式化为标识，免翻译调用）。
#[must_use]
pub fn needs_translation(name: &str) -> bool {
    name.chars().any(|c| ('\u{4e00}'..='\u{9fff}').contains(&c))
}

/// Java 里分类 SEO 链接缓存的键前缀（`Constants.SEO_LINK_CATEGORY`）。
///
/// 保留常量用于对照；本构建未注入 Redis（见模块头「未迁移依赖」第 2 条）。
#[allow(dead_code)]
const SEO_LINK_CATEGORY_CACHE_PREFIX: &str = "seo_link_category::";

/// `translateToSeoIdentification` 的入参校验（对应 Java 的必填
/// `@RequestParam(value = "chineseText")`）。
///
/// Java 缺参由 `MissingServletRequestParameterException` 兜底为 1001；
/// 本实现同样给出 1001，并额外拒绝空白串（Java 能进方法体，但翻译空白无意义）。
///
/// # Errors
/// 业务码 1001「chineseText 不能为空」。
pub fn validate_chinese_text(chinese_text: Option<&str>) -> Result<&str> {
    chinese_text
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "chineseText 不能为空"))
}

#[derive(Debug, Clone, Copy)]
enum BatchKind {
    Category,
    Product,
}

/// SEO 域服务。
pub struct SeoService {
    repos: Arc<Repositories>,
}

impl SeoService {
    /// 构造服务。
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 本片仓储。
    fn repo(&self) -> &SeoRepository {
        &self.repos.content.seo
    }

    // ——————————————————————————————————————————————
    // GET /adminapi/setting/seo/translateToSeoIdentification
    // ——————————————————————————————————————————————

    /// 中文转英文并格式化为 SEO 标识。
    ///
    /// 对应 Java `SeoController#translateToEnglish` →
    /// `TranslationsService#getTranslations("en", chineseText)` +
    /// `SeoIdentificationUtil#formatEnglishText`。
    ///
    /// 接翻译座位（langType 火山/百炼）；名称无 CJK 时直接格式化。
    /// **不会**退化成「对中文直接跑格式化」（那样会把中文全部删空）。
    ///
    /// # Errors
    /// - 业务码 1001：`chineseText` 缺失/空白；
    /// - 翻译座位错误（未配置凭据/langOn 关闭）原样透出；
    /// - 业务码 1001：翻译结果格式化为空。
    pub async fn translate_to_seo_identification(
        &self,
        chinese_text: Option<&str>,
    ) -> Result<String> {
        let text = validate_chinese_text(chinese_text)?;
        let english = if needs_translation(text) {
            crate::content::translate::translate_text(&self.repos, "en", text).await?
        } else {
            text.to_string()
        };
        let seo = format_english_text(&english);
        if seo.is_empty() {
            return Err(Error::biz(
                SERVICE_DATA_ERROR,
                "翻译结果格式化为空，无法生成 SEO 标识",
            ));
        }
        Ok(seo)
    }

    // ——————————————————————————————————————————————
    // POST /adminapi/setting/seo/batchUpdateCategoryLink
    // ——————————————————————————————————————————————

    /// 商品类目链接批量更新（同步，返回汇总）。
    ///
    /// 对应 Java `SeoController#batchUpdateCategoryLink` →
    /// `SeoServiceImpl#generateAndUpdateCategorySeoIdentification`：
    /// 查标识为空的分类 → 逐条翻译（"en"，无 CJK 直接格式化）→
    /// 去重后仅空回写。逐条失败记 failed 不中断（见模块头口径）。
    pub async fn batch_update_category_link(&self) -> Result<SeoBatchResult> {
        let rows = self.repo().find_categories_missing_seo().await?;
        let taken: std::collections::HashSet<String> = self
            .repo()
            .existing_category_seo_slugs()
            .await?
            .into_iter()
            .collect();
        let result = self
            .run_batch(rows, taken, BatchKind::Category)
            .await;
        tracing::info!(
            "批量生成分类SEO标识完成 total={} updated={} skipped={} failed={}",
            result.total, result.updated, result.skipped, result.failed
        );
        Ok(result)
    }

    // ——————————————————————————————————————————————
    // POST /adminapi/setting/seo/batchUpdateProductLink
    // ——————————————————————————————————————————————

    /// 商品链接批量更新（同步，返回汇总）。口径同分类批量。
    pub async fn batch_update_product_link(&self) -> Result<SeoBatchResult> {
        let rows = self.repo().find_products_missing_seo().await?;
        let taken: std::collections::HashSet<String> = self
            .repo()
            .existing_product_seo_slugs()
            .await?
            .into_iter()
            .collect();
        let result = self.run_batch(rows, taken, BatchKind::Product).await;
        tracing::info!(
            "批量生成商品SEO标识完成 total={} updated={} skipped={} failed={}",
            result.total, result.updated, result.skipped, result.failed
        );
        Ok(result)
    }

    /// 批量生成共用链：逐条翻译→格式化→去重→仅空回写。
    async fn run_batch(
        &self,
        rows: Vec<(i32, String)>,
        mut taken: std::collections::HashSet<String>,
        kind: BatchKind,
    ) -> SeoBatchResult {
        let mut result = SeoBatchResult {
            total: u32::try_from(rows.len()).unwrap_or(u32::MAX),
            ..Default::default()
        };
        for batch in rows.chunks(MAX_BATCH_TRANSLATE_SIZE) {
            for (id, name) in batch {
                let english = if needs_translation(name) {
                    match crate::content::translate::translate_text(&self.repos, "en", name).await {
                        Ok(v) => v,
                        Err(e) => {
                            result.failed += 1;
                            if result.first_error.is_empty() {
                                result.first_error = e.to_string();
                            }
                            continue;
                        }
                    }
                } else {
                    name.clone()
                };
                let base = format_english_text(&english);
                if base.is_empty() {
                    result.skipped += 1;
                    continue;
                }
                let slug = dedupe_slug(&base, &taken);
                let written = match kind {
                    BatchKind::Category => self.repo().update_category_seo(*id, &slug).await,
                    BatchKind::Product => self.repo().update_product_seo(*id, &slug).await,
                };
                match written {
                    Ok(0) => result.skipped += 1,
                    Ok(_) => {
                        taken.insert(slug);
                        result.updated += 1;
                    }
                    Err(e) => {
                        result.failed += 1;
                        if result.first_error.is_empty() {
                            result.first_error = e.to_string();
                        }
                    }
                }
            }
        }
        result
    }

    // ——————————————————————————————————————————————
    // GET /api/sys/seo/getCategoryIdBySeoLink
    // ——————————————————————————————————————————————

    /// 商品分类 `seoLink` 转商品分类 ID。
    ///
    /// 对应 Java `SeoServiceImpl#getCategoryIdBySeoLink`：
    /// 1. `SeoIdentificationUtil#extractSeoIdentificationFromLink` 解析链接
    ///    （空 → `GlobalException("SEO链接不能为空")`）；
    /// 2. 按 `seo_identification` 查分类（`LIMIT 1`）；
    /// 3. 查不到 → Java 再查 Redis 兜底（本构建未迁移，见模块头），
    ///    最终抛 `GlobalException("未找到对应的商品分类")`。
    ///
    /// # Errors
    /// - 业务码 1001「SEO链接不能为空」；
    /// - 业务码 1001「未找到对应的商品分类」（含 Redis 兜底未迁移的情形）。
    pub async fn get_category_id_by_seo_link(&self, seo_link: Option<&str>) -> Result<i32> {
        let seo_identification = extract_seo_identification_from_link(seo_link)
            .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "SEO链接不能为空"))?;

        if let Some(category_id) = self
            .repo()
            .find_category_id_by_seo_identification(&seo_identification)
            .await?
        {
            return Ok(category_id);
        }

        // 与 Java 的差异：Java 在此处还会查 `seo_link_category::<seoIdentification>`
        // 缓存并用其值回表。全仓库 grep 确认该键从未被写入（只有删除），
        // 故本构建省略该兜底（见模块头「未迁移依赖」第 2 条），直接给出业务错误。
        Err(Error::biz(SERVICE_DATA_ERROR, "未找到对应的商品分类"))
    }

    // ——————————————————————————————————————————————
    // GET /api/sys/seo/products
    // ——————————————————————————————————————————————

    /// 站点地图-商品列表（已上架且未删除）。
    ///
    /// 对应 Java `SeoServiceImpl#getSitemapProducts`：
    /// `product_status = 1 AND is_delete = 0`，投影
    /// `productSn / productName / seoIdentification / lastUpdate / picUrl`；
    /// `seoLink` 用 `StrUtil.isNotBlank(seoIdentification) ? ... : null`。
    ///
    /// ⚠️ Java 对商品**原样回传** `last_update`（秒级时间戳，未做秒→毫秒换算，
    /// 与文章列表不同）；本实现逐字对齐，不「顺手修正」。
    pub async fn sitemap_products(&self) -> Result<Vec<SeoProductVO>> {
        let rows = self.repo().find_sitemap_products().await?;
        Ok(rows
            .into_iter()
            .map(|r| SeoProductVO {
                product_sn: r.product_sn,
                product_name: r.product_name,
                seo_link: non_blank(r.seo_identification.as_deref()),
                last_update: Some(i64::from(r.last_update)),
                pic_url: r.pic_url,
            })
            .collect())
    }

    // ——————————————————————————————————————————————
    // GET /api/sys/seo/categories
    // ——————————————————————————————————————————————

    /// 站点地图-分类列表（`is_show = 1`，扁平化）。
    ///
    /// 对应 Java `SeoServiceImpl#getSitemapCategories`：
    /// `is_show = 1`，投影 `categoryId / categoryName / seoIdentification`；
    /// `id` 为**字符串**（`String.valueOf(categoryId)`），`lastUpdate` 固定 `null`。
    pub async fn sitemap_categories(&self) -> Result<Vec<SeoCategoryVO>> {
        let rows = self.repo().find_sitemap_categories().await?;
        Ok(rows
            .into_iter()
            .map(|r| SeoCategoryVO {
                id: r.category_id.to_string(),
                category_name: r.category_name,
                seo_link: non_blank(r.seo_identification.as_deref()),
                last_update: None,
            })
            .collect())
    }

    // ——————————————————————————————————————————————
    // GET /api/sys/seo/articles
    // ——————————————————————————————————————————————

    /// 站点地图-文章列表（`is_show = 1`）。
    ///
    /// 对应 Java `SeoServiceImpl#getSitemapArticles`：
    /// `is_show = 1`，投影 `articleId / articleTitle / addTime`；
    /// `id` 为**字符串**，`lastUpdate` 按
    /// [`article_last_update_millis`] 从秒换算为毫秒（`addTime <= 0` → `null`）。
    pub async fn sitemap_articles(&self) -> Result<Vec<SeoArticleVO>> {
        let rows = self.repo().find_sitemap_articles().await?;
        Ok(rows
            .into_iter()
            .map(|r| SeoArticleVO {
                id: r.article_id.to_string(),
                article_title: r.article_title,
                last_update: article_last_update_millis(r.add_time),
            })
            .collect())
    }

    // ——————————————————————————————————————————————
    // GET /api/sys/seo/brands
    // ——————————————————————————————————————————————

    /// 站点地图-品牌列表（有上架商品关联的品牌）。
    ///
    /// 对应 Java `SeoServiceImpl#getSitemapBrands`：
    /// 1. 取「`product_status = 1 AND is_delete = 0` 且 `brand_id` 非 NULL 且 `<> 0`」
    ///    的商品品牌 ID（去重）；
    /// 2. 为空 → **直接返回空列表**（Java `Collections.emptyList()`，不发第二条 SQL）；
    /// 3. 否则按 `brand_id IN (...) AND is_show = 1` 取品牌；
    /// 4. `id` 为**字符串**，`seoLink` 与 `lastUpdate` 固定 `null`
    ///    （`brand` 表没有 `seo_identification` 列）。
    pub async fn sitemap_brands(&self) -> Result<Vec<SeoBrandVO>> {
        let brand_ids = self.repo().find_active_brand_ids().await?;
        if brand_ids.is_empty() {
            return Ok(Vec::new());
        }
        let rows = self.repo().find_shown_brands_by_ids(&brand_ids).await?;
        Ok(rows
            .into_iter()
            .map(|r| SeoBrandVO {
                id: r.brand_id.to_string(),
                brand_name: r.brand_name,
                seo_link: None,
                last_update: None,
            })
            .collect())
    }

    // ——————————————————————————————————————————————
    // 收录检查 / 内容排查（原版有 · v6.0.1）
    // GET  /adminapi/setting/seo/indexing
    // POST /adminapi/setting/seo/indexing/check
    // GET  /adminapi/setting/seo/issues
    // ——————————————————————————————————————————————
    //
    // 与 v6 的差异（如实记录）：v6 有整套 SEO 配置/模板渲染/seo_issue
    // 落表 + 异步重算 + 检查结果落 config；NexTrade 无对应配置域，故
    // ① 检查目标取既有 pcDomain、标题/描述取 shopTitle/shopDesc、
    //    站长验证取 opsCodeSettings 六平台验证码；
    // ② robots/sitemap 为 pc-semi Next 路由（robots.ts/sitemap.ts）
    //    实时生成，无 v6 的生成时间标记，robots 项改判 Sitemap 声明；
    // ③ sitemap 条数受 pc-semi 分页上限约束，不与 DB 计数硬比对，
    //    只判可达 + urlset + 条数 > 0，DB 可索引计数在概览里对照；
    // ④ 内容问题落 seo_issue 表（SEO-3，迁移 0XX）：全量重算同步执行
    //    （v6 异步+Redis 进度轮询），首次读列表/概览时按
    //    seoIssueInitialized 标记懒初始化全量初算（v6 启动初算的对位）；
    //    问题类型在 v6 三类外补 no_title/duplicate_title/no_keywords；
    // ⑤ 检查结果不落库，页面当场展示（v6 存 seoIndexingCheck）。

    /// 读 SEO 相关 config（缺行 → 空串）。
    async fn seo_config(&self) -> Result<std::collections::HashMap<String, String>> {
        self.repo()
            .find_config_vals(&[
                "pcDomain", "h5Domain", "shopTitle", "shopDesc", "autoRedirect",
                "seoProductEnable", "seoCategoryEnable", "opsCodeSettings",
            ])
            .await
    }

    // ————————————————— TDK 模板域（原版有 · v6.0.1） —————————————————

    /// 模板域 config 键（v6 同名：seoSiteName/seoShareImage/seoTemplates）。
    async fn template_config(&self) -> Result<std::collections::HashMap<String, String>> {
        self.repo()
            .find_config_vals(&[
                "seoSiteName", "seoShareImage", "seoTemplates", "shopName",
                "shopTitleSuffix", "shopTitle", "shopDesc", "shopKeywords",
            ])
            .await
    }

    fn settings_from_config(
        cfg: &std::collections::HashMap<String, String>,
    ) -> SeoTemplateSettingsVO {
        let get = |k: &str| cfg.get(k).map(|v| v.trim().to_string()).unwrap_or_default();
        // siteName 空回落商城名称（v6：seoSiteName → shopName；
        // 我方存量标题后缀 shopTitleSuffix 一并作回落，迁移种子同口径）
        let site_name = [get("seoSiteName"), get("shopName"), get("shopTitleSuffix")]
            .into_iter()
            .find(|v| !v.is_empty())
            .unwrap_or_default();
        SeoTemplateSettingsVO {
            site_name,
            share_image: get("seoShareImage"),
            shop_title: get("shopTitle"),
            shop_desc: get("shopDesc"),
            shop_keywords: get("shopKeywords"),
            templates: SeoTemplates::from_config(cfg.get("seoTemplates").map(String::as_str)),
        }
    }

    /// 模板设置读（admin 编辑面 / PC 消费共用）。
    pub async fn template_settings(&self) -> Result<SeoTemplateSettingsVO> {
        Ok(Self::settings_from_config(&self.template_config().await?))
    }

    /// 模板设置保存（校验同 v6 双阈值输入上限：siteName ≤60、
    /// 模板标题 ≤150 / 描述 ≤400 字符）。
    pub async fn save_template_settings(
        &self,
        param: &SeoSaveTemplatesParam,
    ) -> Result<SeoTemplateSettingsVO> {
        let site_name = param.site_name.trim();
        if site_name.chars().count() > 60 {
            return Err(Error::biz(SERVICE_DATA_ERROR, "网站名称不能超过 60 个字符"));
        }
        for ty in SEO_TEMPLATE_TYPES {
            let tpl = param.templates.get(ty);
            if tpl.title.chars().count() > 150 || tpl.description.chars().count() > 400 {
                return Err(Error::biz(
                    SERVICE_DATA_ERROR,
                    "模板标题不能超过 150 个字符、描述不能超过 400 个字符",
                ));
            }
        }
        let templates_json = serde_json::to_string(&param.templates)
            .map_err(|e| Error::biz(SERVICE_DATA_ERROR, format!("模板序列化失败: {e}")))?;
        self.repo()
            .upsert_config_vals(&[
                ("seoSiteName".to_string(), site_name.to_string()),
                (
                    "seoShareImage".to_string(),
                    param.share_image.trim().to_string(),
                ),
                ("seoTemplates".to_string(), templates_json),
            ])
            .await?;
        self.template_settings().await
    }

    /// 模板预览（编辑中模板 + 草稿变量，后端渲染同店面口径）。
    pub async fn preview_template(&self, param: &SeoPreviewParam) -> Result<SeoPreviewVO> {
        let settings = self.template_settings().await?;
        let object_type = if SEO_TEMPLATE_TYPES.contains(&param.object_type.as_str()) {
            param.object_type.as_str()
        } else {
            "other"
        };
        let site_name = param
            .site_name
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .unwrap_or(&settings.site_name)
            .to_string();
        let mut templates = settings.templates.clone();
        if let Some(tpl) = &param.template {
            match object_type {
                "product" => templates.product = tpl.clone(),
                "category" => templates.category = tpl.clone(),
                "article" => templates.article = tpl.clone(),
                "shop" => templates.shop = tpl.clone(),
                _ => templates.other = tpl.clone(),
            }
        }
        let mut vars = param.variables.clone();
        vars.entry("siteName".to_string())
            .or_insert_with(|| site_name.clone());
        let body = vars
            .get("productDesc")
            .or_else(|| vars.get("articleDesc"))
            .cloned();
        let tdk = resolve_seo_tdk(
            object_type,
            &templates,
            &vars,
            param.custom_title.as_deref(),
            param.custom_description.as_deref(),
            body.as_deref(),
            &settings.shop_desc,
            &site_name,
        );
        Ok(SeoPreviewVO {
            title_length: display_length(&tdk.title),
            description_length: display_length(&tdk.description),
            title: tdk.title,
            description: tdk.description,
            title_source: tdk.title_source,
            description_source: tdk.description_source,
            site_name,
        })
    }

    /// 收录概览：sitemap/robots 地址 + 可索引计数 + 问题对象数（读落表）。
    pub async fn indexing(&self) -> Result<SeoIndexingVO> {
        let cfg = self.seo_config().await?;
        self.ensure_issues_initialized(&cfg).await?;
        let origin = normalize_pc_origin(cfg.get("pcDomain").map(String::as_str))
            .unwrap_or_default();
        let (product, category, article, brand) = self.repo().indexable_counts().await?;
        let (ip, ic, ia) = self.repo().stored_issue_object_counts().await?;
        Ok(SeoIndexingVO {
            sitemap_url: if origin.is_empty() { String::new() } else { format!("{origin}/sitemap.xml") },
            robots_url: if origin.is_empty() { String::new() } else { format!("{origin}/robots.txt") },
            pc_domain: origin,
            counts: SeoIndexingCounts { product, category, article, brand },
            issue_counts: SeoIndexingCounts { product: ip, category: ic, article: ia, brand: 0 },
        })
    }

    /// 内容排查列表（读 seo_issue 落表分页；objectType 非法回落 product，
    /// 同 v6；issueType 非法按全部处理）。
    pub async fn issues(&self, q: &SeoIssueQuery) -> Result<PageResult<SeoIssueVO>> {
        let cfg = self.seo_config().await?;
        self.ensure_issues_initialized(&cfg).await?;
        let object_type = match q.object_type.as_deref().map(str::trim) {
            Some(t @ ("category" | "article")) => t,
            _ => "product",
        };
        let issue_type = q
            .issue_type
            .as_deref()
            .map(str::trim)
            .filter(|t| SEO_ISSUE_TYPES.contains(t));
        let origin = normalize_pc_origin(cfg.get("pcDomain").map(String::as_str))
            .unwrap_or_default();
        let page = PageQuery {
            page: q.page.unwrap_or(1).max(1),
            page_size: q.size.unwrap_or(15).clamp(1, 100),
        };
        let (limit, offset) = page.limit_offset();
        let (total, page_rows) = self
            .repo()
            .stored_issue_page(object_type, issue_type, q.keyword.as_deref(), limit, offset)
            .await?;
        let ids: Vec<i32> = page_rows.iter().map(|(id, _)| *id).collect();
        let display = self.repo().issue_display_rows(object_type, &ids).await?;
        let mut by_id: std::collections::HashMap<i32, _> =
            display.into_iter().map(|r| (r.object_id, r)).collect();
        let mut rows = Vec::with_capacity(page_rows.len());
        for (object_id, issues) in page_rows {
            // 对象已被物理删除但标记未重算时跳过展示（重算即清）
            let Some(c) = by_id.remove(&object_id) else { continue };
            let title = effective_title(c.seo_title.as_deref(), &c.name);
            let mut row = SeoIssueVO {
                object_type: object_type.to_string(),
                object_id: c.object_id,
                name: c.name,
                image: c.image,
                sn: c.sn,
                issues,
                seo_identification: c.seo_identification,
                url: String::new(),
                seo_title: c.seo_title,
                seo_description: c.seo_description,
                title_length: display_length(&title),
                description_length: c
                    .description
                    .as_deref()
                    .map(|d| display_length(d.trim()))
                    .unwrap_or(0),
                title,
                keywords: c.keywords,
                description: c.description,
            };
            row.url = issue_url(&origin, object_type, &row);
            rows.push(row);
        }
        Ok(PageResult::new(
            u64::try_from(total).unwrap_or(0),
            rows,
            &page,
        ))
    }

    /// 内容检查全量重算（v6 issues/recheck 的同步对位）：三类型候选 →
    /// 精确 compute → seo_issue 整体替换，幂等。
    pub async fn issues_recheck(&self) -> Result<SeoRecheckVO> {
        let cfg = self.seo_config().await?;
        self.recheck_all(&cfg).await
    }

    /// 首次使用懒初始化（v6 启动初算对位）：无 seoIssueInitialized
    /// 标记时全量初算一次并落标记；并发首访可能重复重算，结果幂等。
    async fn ensure_issues_initialized(
        &self,
        cfg: &std::collections::HashMap<String, String>,
    ) -> Result<()> {
        let marker = self
            .repo()
            .find_config_vals(&["seoIssueInitialized"])
            .await?;
        if marker.get("seoIssueInitialized").map(|v| v.trim()) == Some("1") {
            return Ok(());
        }
        self.recheck_all(cfg).await?;
        Ok(())
    }

    async fn recheck_all(
        &self,
        cfg: &std::collections::HashMap<String, String>,
    ) -> Result<SeoRecheckVO> {
        let now = nextrade_common::utils::now_seconds();
        let mut rows: Vec<(String, i32, String)> = Vec::new();
        let mut counts = SeoIndexingCounts::default();
        for object_type in SEO_OBJECT_TYPES {
            let slug_required = slug_required(cfg, object_type);
            let candidates = self.repo().issue_candidates(object_type, slug_required).await?;
            let mut objects = 0i64;
            for c in candidates {
                let issues = candidate_issues(&c, slug_required);
                if issues.is_empty() {
                    continue;
                }
                objects += 1;
                for issue in issues {
                    rows.push((object_type.to_string(), c.object_id, issue));
                }
            }
            match object_type {
                "product" => counts.product = objects,
                "category" => counts.category = objects,
                _ => counts.article = objects,
            }
        }
        let total_issues = i64::try_from(rows.len()).unwrap_or(i64::MAX);
        self.repo().replace_all_issues(&rows, now).await?;
        self.repo()
            .upsert_config_val("seoIssueInitialized", "1", now)
            .await?;
        Ok(SeoRecheckVO { issue_counts: counts, total_issues, checked_at: now })
    }

    /// 单对象问题标记刷新（对象保存后）：不在可索引范围即清标记。
    async fn refresh_object_issues(
        &self,
        cfg: &std::collections::HashMap<String, String>,
        object_type: &str,
        object_id: i32,
    ) -> Result<Vec<String>> {
        let slug_required = slug_required(cfg, object_type);
        let issues = match self.repo().issue_candidate_one(object_type, object_id).await? {
            Some(c) => candidate_issues(&c, slug_required),
            None => Vec::new(),
        };
        self.repo()
            .replace_object_issues(
                object_type,
                object_id,
                &issues,
                nextrade_common::utils::now_seconds(),
            )
            .await?;
        Ok(issues)
    }

    // ————————————————— 对象级 SEO（v6 objectSeo/saveObjectSeo） —————————————————

    /// 读对象 SEO 字段（抽屉打开时取数；platform_only 同 issues）。
    pub async fn object_seo(&self, q: &ObjectSeoQuery) -> Result<ObjectSeoVO> {
        let (object_type, object_id) =
            validate_object_ref(q.object_type.as_deref(), q.object_id)?;
        let row = self
            .repo()
            .find_object_seo(object_type, object_id)
            .await?
            .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "对象不存在"))?;
        let cfg = self.seo_config().await?;
        let issues = self.current_object_issues(&cfg, object_type, object_id).await?;
        Ok(object_seo_vo(object_type, row, issues))
    }

    /// 写对象 SEO 字段并刷新该对象问题标记（标题变更连带刷新同题
    /// 同伴的 duplicate_title 标记）。保存直接生效（v6 同口径）。
    pub async fn save_object_seo(&self, dto: &SaveObjectSeoDTO) -> Result<ObjectSeoVO> {
        let (object_type, object_id) =
            validate_object_ref(dto.object_type.as_deref(), dto.object_id)?;
        let normalized = normalize_object_seo(
            object_type,
            dto.seo_title.as_deref(),
            dto.seo_description.as_deref(),
            dto.seo_identification.as_deref(),
        )
        .map_err(|msg| Error::biz(SERVICE_DATA_ERROR, msg))?;
        let before = self
            .repo()
            .find_object_seo(object_type, object_id)
            .await?
            .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "对象不存在"))?;
        if let Some(slug) = normalized.seo_identification.as_deref() {
            if self
                .repo()
                .seo_identification_taken(object_type, slug, object_id)
                .await?
            {
                return Err(Error::biz(SERVICE_DATA_ERROR, "SEO标识已被占用"));
            }
        }
        let old_title = effective_title(before.seo_title.as_deref(), &before.name);
        let affected = self
            .repo()
            .update_object_seo(
                object_type,
                object_id,
                normalized.seo_title.as_deref(),
                normalized.seo_description.as_deref(),
                normalized.seo_identification.as_deref(),
            )
            .await?;
        if affected == 0 {
            return Err(Error::biz(SERVICE_DATA_ERROR, "对象不存在"));
        }
        let cfg = self.seo_config().await?;
        let issues = self.refresh_object_issues(&cfg, object_type, object_id).await?;
        // 标题变更影响同题对象的 duplicate_title：旧题/新题同伴一并刷新
        let new_title = effective_title(normalized.seo_title.as_deref(), &before.name);
        if new_title != old_title {
            let mut peers = self
                .repo()
                .ids_by_effective_title(object_type, &old_title, object_id)
                .await?;
            peers.extend(
                self.repo()
                    .ids_by_effective_title(object_type, &new_title, object_id)
                    .await?,
            );
            peers.sort_unstable();
            peers.dedup();
            for peer in peers {
                self.refresh_object_issues(&cfg, object_type, peer).await?;
            }
        }
        let row = self
            .repo()
            .find_object_seo(object_type, object_id)
            .await?
            .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "对象不存在"))?;
        Ok(object_seo_vo(object_type, row, issues))
    }

    /// 对象当前问题标记（按可索引范围现算口径展示，不写表；
    /// 落表同步由 save/recheck 负责）。
    async fn current_object_issues(
        &self,
        cfg: &std::collections::HashMap<String, String>,
        object_type: &str,
        object_id: i32,
    ) -> Result<Vec<String>> {
        let slug_required = slug_required(cfg, object_type);
        Ok(match self.repo().issue_candidate_one(object_type, object_id).await? {
            Some(c) => candidate_issues(&c, slug_required),
            None => Vec::new(),
        })
    }

    /// 收录检查（同步，单项超时 5 秒，不跟随跳转；v6 六项）。
    pub async fn indexing_check(&self) -> Result<SeoIndexingCheckVO> {
        let cfg = self.seo_config().await?;
        let checked_at = chrono::FixedOffset::east_opt(8 * 3600)
            .map(|tz| chrono::Utc::now().with_timezone(&tz).format("%Y-%m-%d %H:%M:%S").to_string())
            .unwrap_or_default();
        let Some(base) = normalize_pc_origin(cfg.get("pcDomain").map(String::as_str)) else {
            return Ok(SeoIndexingCheckVO {
                checked_at,
                reachable: false,
                static_deploy: false,
                items: SEO_CHECK_KEYS.iter()
                    .map(|k| SeoIndexingCheckItem::fail(k, "请先在全局设置 / 域名设置里填写 PC 端域名"))
                    .collect(),
            });
        };
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| Error::Internal(format!("收录检查 HTTP 客户端创建失败: {e}")))?;
        let home = fetch_page(&client, &format!("{base}/"), DESKTOP_UA).await;
        if let Some(err) = &home.error {
            let _ = err;
            return Ok(SeoIndexingCheckVO {
                checked_at,
                reachable: false,
                static_deploy: false,
                items: SEO_CHECK_KEYS.iter()
                    .map(|k| SeoIndexingCheckItem::fail(k, UNREACHABLE_MSG))
                    .collect(),
            });
        }
        let ssr = check_ssr(&cfg, &home);
        let static_deploy = ssr.status == "fail";
        let items = vec![
            check_robots(&client, &base).await,
            check_sitemap(&client, &base).await,
            ssr,
            check_not_found(&client, &base).await,
            check_verification(&cfg, &home),
            self.check_mobile_redirect(&client, &base, &cfg).await,
        ];
        Ok(SeoIndexingCheckVO { checked_at, reachable: true, static_deploy, items })
    }

    async fn check_mobile_redirect(
        &self,
        client: &reqwest::Client,
        base: &str,
        cfg: &std::collections::HashMap<String, String>,
    ) -> SeoIndexingCheckItem {
        if cfg.get("autoRedirect").map(|v| v.trim()) != Some("1") {
            return SeoIndexingCheckItem::unchecked("mobileRedirect", "");
        }
        let products = match self.sitemap_products().await {
            Ok(p) => p,
            Err(_) => return SeoIndexingCheckItem::unchecked("mobileRedirect", "商品查询失败，无法检查"),
        };
        let Some(product) = products.last() else {
            return SeoIndexingCheckItem::unchecked("mobileRedirect", "没有在售商品，无法检查");
        };
        let path = format!("/item/{}", product.product_sn);
        let f = fetch_page(client, &format!("{base}{path}"), MOBILE_UA).await;
        if let Some(err) = f.error {
            return SeoIndexingCheckItem::fail("mobileRedirect", format!("请求失败：{err}"));
        }
        let expected = format!("pages/product/index?sn={}", product.product_sn);
        if (301..=308).contains(&f.status) {
            return match &f.location {
                Some(loc) if loc.contains(&expected) => {
                    SeoIndexingCheckItem::new("mobileRedirect", "pass", format!("{} → {loc}", f.status))
                }
                loc => SeoIndexingCheckItem::fail(
                    "mobileRedirect",
                    format!("{} → {}，不是商品的 H5 页", f.status, loc.as_deref().unwrap_or("")),
                ),
            };
        }
        if f.status == 200 {
            return SeoIndexingCheckItem::fail("mobileRedirect", "服务端没有跳转，靠浏览器脚本");
        }
        SeoIndexingCheckItem::fail("mobileRedirect", format!("返回 {}，服务端没有跳转", f.status))
    }
}

/// 该类型 SEO 链接开关是否开启（no_slug 判定；文章无 slug 恒 false）。
fn slug_required(cfg: &std::collections::HashMap<String, String>, object_type: &str) -> bool {
    match object_type {
        "product" => cfg.get("seoProductEnable").is_some_and(|v| v.trim() == "1"),
        "category" => cfg.get("seoCategoryEnable").is_some_and(|v| v.trim() == "1"),
        _ => false,
    }
}

/// 有效标题 = seo_title（trim 非空）或名称。
fn effective_title(seo_title: Option<&str>, name: &str) -> String {
    seo_title
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| name.trim())
        .to_string()
}

/// 候选行 → 问题标记（有效标题/描述口径与落表一致）。
fn candidate_issues(
    c: &nextrade_infrastructure::db::repo::content::seo::SeoIssueCandidateRow,
    slug_required: bool,
) -> Vec<String> {
    let title = effective_title(c.seo_title.as_deref(), &c.name);
    compute_seo_issues(
        &title,
        c.description.as_deref(),
        c.keywords.as_deref(),
        c.seo_identification.as_deref(),
        slug_required,
        c.duplicate_title,
    )
}

/// 对象引用校验（类型白名单 + ID 正数），文案对齐后台提示口径。
fn validate_object_ref(
    object_type: Option<&str>,
    object_id: Option<i32>,
) -> Result<(&'static str, i32)> {
    let object_type = valid_object_type(object_type)
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "对象类型不正确"))?;
    let object_id = object_id
        .filter(|id| *id > 0)
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "对象ID不正确"))?;
    Ok((object_type, object_id))
}

fn object_seo_vo(
    object_type: &str,
    row: nextrade_infrastructure::db::repo::content::seo::ObjectSeoRow,
    issues: Vec<String>,
) -> ObjectSeoVO {
    let title = effective_title(row.seo_title.as_deref(), &row.name);
    let description_length = row
        .seo_description
        .as_deref()
        .map(str::trim)
        .filter(|d| !d.is_empty())
        .or_else(|| row.description.as_deref().map(str::trim).filter(|d| !d.is_empty()))
        .map(display_length)
        .unwrap_or(0);
    ObjectSeoVO {
        object_type: object_type.to_string(),
        object_id: row.object_id,
        name: row.name,
        sn: row.sn,
        seo_title: row.seo_title,
        seo_description: row.seo_description,
        seo_identification: row.seo_identification,
        keywords: row.keywords,
        description: row.description,
        title_length: display_length(&title),
        description_length,
        title,
        issues,
    }
}

const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 TigshopSeoCheck/1.0";
const MOBILE_UA: &str = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 TigshopSeoCheck/1.0";
const UNREACHABLE_MSG: &str = "无法访问店面，可能是服务器访问不到自己的公网域名";
/// 单页读取上限（防超大响应拖垮检查）。
const MAX_FETCH_BYTES: usize = 2 * 1024 * 1024;

struct FetchedPage {
    status: u16,
    body: String,
    location: Option<String>,
    error: Option<String>,
}

async fn fetch_page(client: &reqwest::Client, url: &str, ua: &str) -> FetchedPage {
    let resp = match client.get(url)
        .header(reqwest::header::USER_AGENT, ua)
        .header(reqwest::header::ACCEPT, "text/html,application/xml,text/plain,*/*")
        .send().await
    {
        Ok(r) => r,
        Err(e) => return FetchedPage { status: 0, body: String::new(), location: None, error: Some(e.to_string()) },
    };
    let status = resp.status().as_u16();
    let location = resp.headers().get(reqwest::header::LOCATION)
        .and_then(|v| v.to_str().ok()).map(str::to_string);
    let mut resp = resp;
    let mut buf: Vec<u8> = Vec::new();
    loop {
        match resp.chunk().await {
            Ok(Some(chunk)) => {
                buf.extend_from_slice(&chunk);
                if buf.len() >= MAX_FETCH_BYTES { break; }
            }
            Ok(None) => break,
            Err(e) => return FetchedPage { status, body: String::new(), location, error: Some(e.to_string()) },
        }
    }
    FetchedPage { status, body: String::from_utf8_lossy(&buf).into_owned(), location, error: None }
}

async fn check_robots(client: &reqwest::Client, base: &str) -> SeoIndexingCheckItem {
    let f = fetch_page(client, &format!("{base}/robots.txt"), DESKTOP_UA).await;
    if let Some(err) = f.error {
        return SeoIndexingCheckItem::fail("robots", format!("robots.txt 请求失败：{err}"));
    }
    if f.status != 200 {
        return SeoIndexingCheckItem::fail("robots", format!("robots.txt 返回 {}，请确认 PC 站点已部署且 /robots.txt 可达", f.status));
    }
    // pc-semi robots.ts 输出 Sitemap 声明；无声明说明拿到的不是本站 robots
    if !f.body.lines().any(|l| l.trim_start().to_ascii_lowercase().starts_with("sitemap:")) {
        return SeoIndexingCheckItem::fail("robots", "robots.txt 缺少 Sitemap 声明（可能是静态文件或 SPA 兜底页）");
    }
    SeoIndexingCheckItem::pass("robots")
}

async fn check_sitemap(client: &reqwest::Client, base: &str) -> SeoIndexingCheckItem {
    let f = fetch_page(client, &format!("{base}/sitemap.xml"), DESKTOP_UA).await;
    if let Some(err) = f.error {
        return SeoIndexingCheckItem::fail("sitemap", format!("sitemap.xml 请求失败：{err}"));
    }
    if f.status != 200 {
        return SeoIndexingCheckItem::fail("sitemap", format!("sitemap.xml 返回 {}，请确认 PC 站点已部署且 /sitemap.xml 可达", f.status));
    }
    if !f.body.contains("<urlset") && !f.body.contains("<sitemapindex") {
        return SeoIndexingCheckItem::fail("sitemap", "sitemap.xml 内容不是站点地图");
    }
    let count = f.body.matches("<loc>").count();
    if count == 0 {
        return SeoIndexingCheckItem::fail("sitemap", "sitemap.xml 没有任何 URL 条目");
    }
    SeoIndexingCheckItem::new("sitemap", "pass", format!("共 {count} 条"))
}

fn check_ssr(cfg: &std::collections::HashMap<String, String>, home: &FetchedPage) -> SeoIndexingCheckItem {
    if home.status != 200 {
        return SeoIndexingCheckItem::fail("ssr", format!("首页返回 {}", home.status));
    }
    let site_name = cfg.get("shopTitle").map(|v| v.trim()).unwrap_or("");
    let shop_desc = cfg.get("shopDesc").map(|v| v.trim()).unwrap_or("");
    let has_name = site_name.is_empty() || html_contains_text(&home.body, site_name);
    let has_desc = shop_desc.is_empty() || html_contains_text(&home.body, shop_desc);
    let has_title = home.body.to_ascii_lowercase().contains("<title");
    if has_name && has_desc && has_title {
        return SeoIndexingCheckItem::pass("ssr");
    }
    SeoIndexingCheckItem::fail("ssr", "首屏 HTML 没有网站名称/描述或标题（疑似静态壳部署）")
}

async fn check_not_found(client: &reqwest::Client, base: &str) -> SeoIndexingCheckItem {
    let sn = format!("tigshop-seo-check-{:08x}", nextrade_common::utils::now_millis() & 0xffff_ffff);
    let f = fetch_page(client, &format!("{base}/item/{sn}"), DESKTOP_UA).await;
    if let Some(err) = f.error {
        return SeoIndexingCheckItem::fail("notFound", format!("请求失败：{err}"));
    }
    if f.status == 404 {
        return SeoIndexingCheckItem::pass("notFound");
    }
    SeoIndexingCheckItem::fail("notFound", if f.status == 200 {
        "返回 200（软 404）".to_string()
    } else {
        format!("返回 {}（应为 404）", f.status)
    })
}

fn check_verification(cfg: &std::collections::HashMap<String, String>, home: &FetchedPage) -> SeoIndexingCheckItem {
    let values = verification_values(cfg.get("opsCodeSettings").map(String::as_str));
    if values.is_empty() {
        return SeoIndexingCheckItem::unchecked("verification", "");
    }
    for value in &values {
        if !home.body.contains(value.as_str()) {
            return SeoIndexingCheckItem::fail("verification", "首屏 HTML 里没有验证 meta");
        }
    }
    SeoIndexingCheckItem::pass("verification")
}

/// opsCodeSettings JSON 里六平台验证码（非空值）。
fn verification_values(raw: Option<&str>) -> Vec<String> {
    let Some(raw) = raw.filter(|s| !s.trim().is_empty()) else { return Vec::new() };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(raw) else { return Vec::new() };
    ["verifyGoogle", "verifyBing", "verifyBaidu", "verify360", "verifySogou", "verifyShenma"]
        .iter()
        .filter_map(|k| v.get(k).and_then(|x| x.as_str()))
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// 问题对象店面地址（pcDomain 未配置时只给路径）。
fn issue_url(origin: &str, object_type: &str, row: &SeoIssueVO) -> String {
    let path = match object_type {
        "category" => match row.seo_identification.as_deref().filter(|s| !s.trim().is_empty()) {
            Some(slug) => format!("/category/{slug}"),
            None => format!("/search?cat={}", row.object_id),
        },
        "article" => format!("/article/news/list?articleId={}", row.object_id),
        _ => match row.sn.as_deref().filter(|s| !s.trim().is_empty()) {
            Some(sn) => format!("/item/{sn}"),
            None => format!("/product/{}", row.object_id),
        },
    };
    format!("{origin}{path}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn business_code_matches_java_global_exception_default() {
        // Java `GlobalException(String)` → `SERVICE_DATA_ERROR`
        assert_eq!(SERVICE_DATA_ERROR, 1001);
        assert_eq!(MAX_BATCH_TRANSLATE_SIZE, 50);
        assert_eq!(SEO_LINK_CATEGORY_CACHE_PREFIX, "seo_link_category::");
    }

    #[test]
    fn slug_dedupe_and_translation_gate() {
        let taken: std::collections::HashSet<String> =
            ["phones".to_string(), "phones-2".to_string()].into_iter().collect();
        assert_eq!(dedupe_slug("phones", &taken), "phones-3");
        assert_eq!(dedupe_slug("tablets", &taken), "tablets");
        assert!(needs_translation("手机"));
        assert!(needs_translation("iPhone 手机壳"));
        assert!(!needs_translation("Phone Case 15"));
        let r = SeoBatchResult::default();
        assert_eq!((r.total, r.updated, r.failed), (0, 0, 0));
    }

    #[test]
    fn chinese_text_validation_rejects_missing_and_blank() {
        assert_eq!(validate_chinese_text(Some("手机")).unwrap(), "手机");
        // 前后空白被裁剪（Java 不裁剪，但空白文本无法翻译，差异见模块头）
        assert_eq!(validate_chinese_text(Some("  手机 ")).unwrap(), "手机");
        for empty in [None, Some(""), Some(" "), Some("\t\n")] {
            let err = validate_chinese_text(empty).unwrap_err();
            assert_eq!(err.business_code(), SERVICE_DATA_ERROR);
            assert!(err.to_string().contains("chineseText"));
        }
    }

    #[test]
    fn verification_values_extracts_non_empty_codes() {
        let raw = r#"{"verifyGoogle":" g1 ","verifyBaidu":"","verify360":"v360"}"#;
        assert_eq!(verification_values(Some(raw)), vec!["g1".to_string(), "v360".to_string()]);
        assert!(verification_values(None).is_empty());
        assert!(verification_values(Some("not json")).is_empty());
    }

    #[test]
    fn issue_url_builds_storefront_paths() {
        let mut row = SeoIssueVO { object_id: 7, sn: Some("SN7".into()), ..Default::default() };
        assert_eq!(issue_url("https://x.cc", "product", &row), "https://x.cc/item/SN7");
        row.seo_identification = Some("phones".into());
        assert_eq!(issue_url("https://x.cc", "category", &row), "https://x.cc/category/phones");
        assert_eq!(issue_url("", "article", &row), "/article/news/list?articleId=7");
    }

    #[test]
    fn ssr_check_requires_name_desc_and_title() {
        let mut cfg = std::collections::HashMap::new();
        cfg.insert("shopTitle".to_string(), "万物新生".to_string());
        cfg.insert("shopDesc".to_string(), "动力电池".to_string());
        let ok = FetchedPage { status: 200, body: "<title>万物新生</title><meta content=\"动力电池\">".into(), location: None, error: None };
        assert_eq!(check_ssr(&cfg, &ok).status, "pass");
        let shell = FetchedPage { status: 200, body: "<div id=\"app\"></div>".into(), location: None, error: None };
        assert_eq!(check_ssr(&cfg, &shell).status, "fail");
    }
    #[test]
    fn object_ref_validation_rejects_bad_type_and_id() {
        assert_eq!(validate_object_ref(Some("product"), Some(3)).unwrap(), ("product", 3));
        for (ty, id) in [
            (None, Some(3)),
            (Some("shop"), Some(3)),
            (Some("product"), None),
            (Some("product"), Some(0)),
            (Some("article"), Some(-1)),
        ] {
            let err = validate_object_ref(ty, id).unwrap_err();
            assert_eq!(err.business_code(), SERVICE_DATA_ERROR);
        }
    }

    #[test]
    fn effective_title_prefers_seo_title_then_name() {
        assert_eq!(effective_title(Some(" SEO题 "), "商品名"), "SEO题");
        assert_eq!(effective_title(Some("  "), "商品名"), "商品名");
        assert_eq!(effective_title(None, " 商品名 "), "商品名");
    }

    #[test]
    fn slug_required_follows_link_switches() {
        let mut cfg = std::collections::HashMap::new();
        assert!(!slug_required(&cfg, "product"));
        cfg.insert("seoProductEnable".to_string(), "1".to_string());
        cfg.insert("seoCategoryEnable".to_string(), "0".to_string());
        assert!(slug_required(&cfg, "product"));
        assert!(!slug_required(&cfg, "category"));
        assert!(!slug_required(&cfg, "article"));
    }

}
