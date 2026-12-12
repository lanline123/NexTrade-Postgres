//! SEO 域（content::seo）DTO / VO 与纯函数。
//!
//! 对应原 Java：
//! - `com.nextrade.bean.vo.seo.SeoProductVO` → [`SeoProductVO`]
//! - `com.nextrade.bean.vo.seo.SeoCategoryVO` → [`SeoCategoryVO`]
//! - `com.nextrade.bean.vo.seo.SeoArticleVO` → [`SeoArticleVO`]
//! - `com.nextrade.bean.vo.seo.SeoBrandVO` → [`SeoBrandVO`]
//! - `com.nextrade.common.utils.SeoIdentificationUtil#extractSeoIdentificationFromLink`
//!   → [`extract_seo_identification_from_link`]
//! - `com.nextrade.common.utils.SeoIdentificationUtil#formatEnglishText`
//!   → [`format_english_text`]
//! - `com.nextrade.common.utils.StrUtil#isNotBlank`（hutool）→ [`non_blank`]
//! - `SeoServiceImpl#getSitemapArticles` 里的时间戳换算 → [`article_last_update_millis`]
//!
//! JSON 字段名保持 camelCase（与原接口逐字符一致，`#[serde(rename_all = "camelCase")]`）。
//! 本域 **完全不涉及金额字段**，故无 `rust_decimal::Decimal`。
//!
//! 出参包装：原 Java 控制器的 `String` / `List<VO>` / `Integer` 返回值都会经
//! `GlobalResponseAdvice` 包成 `AjaxResult`（`String` 分支走
//! `JSON.toJSONString(AjaxResult.success(body))`），因此 Rust 侧统一用
//! `ok(...)` 返回 `ApiResult<T>`。

use serde::{Deserialize, Serialize};

// ——————————————————————————————————————————————
// 常量
// ——————————————————————————————————————————————

/// 分类 SEO 链接前缀（Java `SeoIdentificationUtil` 中硬编码的 `"/category/"`）。
pub const CATEGORY_LINK_PREFIX: &str = "/category/";

/// 「秒级 / 毫秒级时间戳」分界（Java `getSitemapArticles` 中的字面量
/// `10000000000L`）。
pub const MILLIS_THRESHOLD: i64 = 10_000_000_000;

// ——————————————————————————————————————————————
// 出参 VO（`com.nextrade.bean.vo.seo.*`）
// ——————————————————————————————————————————————

/// SEO 站点地图-商品，对应 Java `SeoProductVO`。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoProductVO {
    /// 商品编号（`product.product_sn`）
    pub product_sn: String,
    /// 商品名称（`product.product_name`）
    pub product_name: String,
    /// SEO 友好链接；`seo_identification` 为空白时为 `null`
    pub seo_link: Option<String>,
    /// 最后更新时间戳（Java 原样回传 `product.last_update`，**未做秒→毫秒换算**）
    pub last_update: Option<i64>,
    /// 商品主图 URL（`product.pic_url`）
    pub pic_url: String,
}

/// SEO 站点地图-分类，对应 Java `SeoCategoryVO`。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoCategoryVO {
    /// 分类 ID（Java 侧为**字符串**：`String.valueOf(categoryId)`）
    pub id: String,
    /// 分类名称
    pub category_name: String,
    /// SEO 友好链接；空白时为 `null`
    pub seo_link: Option<String>,
    /// Java 固定写 `null`（分类表无更新时间列）
    pub last_update: Option<i64>,
}

/// SEO 站点地图-文章，对应 Java `SeoArticleVO`。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoArticleVO {
    /// 文章 ID（Java 侧为**字符串**：`String.valueOf(articleId)`）
    pub id: String,
    /// 文章标题
    pub article_title: String,
    /// 最后更新时间戳（毫秒）：`add_time`（秒）经 [`article_last_update_millis`] 换算
    pub last_update: Option<i64>,
}

/// SEO 站点地图-品牌，对应 Java `SeoBrandVO`。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoBrandVO {
    /// 品牌 ID（Java 侧为**字符串**：`String.valueOf(brandId)`）
    pub id: String,
    /// 品牌名称
    pub brand_name: String,
    /// Java 固定写 `null`（品牌无 seo_identification 列）
    pub seo_link: Option<String>,
    /// Java 固定写 `null`
    pub last_update: Option<i64>,
}

// ——————————————————————————————————————————————
// 入参查询 DTO
// ——————————————————————————————————————————————

/// `GET /api/sys/seo/getCategoryIdBySeoLink?seoLink=` 的查询参数
/// （Java `@RequestParam(value = "seoLink") String seoLink`）。
///
/// 字段声明为 `Option`：Java 侧缺参由 `MissingServletRequestParameterException`
/// 兜底，本实现交给服务层给出同码业务错误 1001（文案对齐
/// `SeoIdentificationUtil` 的「SEO链接不能为空」）。
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoLinkQuery {
    /// 商品分类 SEO 链接（如 `/category/phones` 或 `phones`）
    pub seo_link: Option<String>,
}

/// `GET /adminapi/setting/seo/translateToSeoIdentification?chineseText=` 的查询参数
/// （Java `@RequestParam(value = "chineseText") String chineseText`）。
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslateSeoQuery {
    /// 待翻译的中文文本
    pub chinese_text: Option<String>,
}

// ——————————————————————————————————————————————
// 纯函数（可单测）
// ——————————————————————————————————————————————

/// 从 SEO 链接中提取 `seoIdentification`。
///
/// 对应 Java `SeoIdentificationUtil#extractSeoIdentificationFromLink`：
/// 1. `null` / 空串 → `GlobalException("SEO链接不能为空")`（本函数返回 `None`，
///    由调用方转成业务错误 1001）；
/// 2. 以 `"/category/"` 开头 → 去掉该前缀（仅去一次，`startsWith` 语义）；
/// 3. 按 `"/"` 分割，取**最后一段**（`String.split` 会丢弃尾部空串）。
///
/// ⚠️ 与 Java 的差异（**不伪造业务规则**，只把 500 变成可解释的业务错误）：
/// 对「去前缀后不含任何非空段」的输入（如 `"/"`、`"///"`），Java 的
/// `split("/")` 返回空数组，`parts[parts.length - 1]` 抛
/// `ArrayIndexOutOfBoundsException`（HTTP 500）；本实现返回空串，
/// 最终由 `seo_identification = ''` 查询未命中给出 1001
/// 「未找到对应的商品分类」。
#[must_use]
pub fn extract_seo_identification_from_link(seo_link: Option<&str>) -> Option<String> {
    let link = seo_link?;
    if link.is_empty() {
        return None;
    }
    let stripped = link.strip_prefix(CATEGORY_LINK_PREFIX).unwrap_or(link);
    // Java `split("/")` 丢弃尾部空串后取最后一项
    // ⟺ 取「最后一个非空段」（全为空段时 Java 抛异常，这里退化为空串）。
    let last = stripped.split('/').rev().find(|seg| !seg.is_empty());
    Some(last.unwrap_or("").to_string())
}

/// Java `\s`（**未开启** `UNICODE_CHARACTER_CLASS`）的等价判定：
/// `[ \t\n\x0B\f\r]`。注意不包含 U+00A0 等 Unicode 空白
/// （Rust 的 `char::is_whitespace` 会包含，直接用会产生多余中划线）。
const fn is_java_whitespace(ch: char) -> bool {
    matches!(ch, ' ' | '\t' | '\n' | '\u{000B}' | '\u{000C}' | '\r')
}

/// 格式化英文文本为 SEO 标识。
///
/// 对应 Java `SeoIdentificationUtil#formatEnglishText`：
/// 1. 转小写（`toLowerCase`）；
/// 2. `replaceAll("\\s+", "-")`：每段**连续空白**替换为**一个**中划线；
/// 3. `replaceAll("[^a-z0-9-]", "")`：删除所有非「小写字母 / 数字 / 中划线」的字符。
///
/// 空串 / `null`（Rust 侧 `""`）→ 空串（Java 显式返回 `""`）。
///
/// ⚠️ 与 Java 的细微差异：Java `String.toLowerCase()` 使用**默认 Locale**
/// （土耳其语等 Locale 下 `I` → `ı`），本实现使用 `str::to_lowercase()` 的
/// Unicode 默认映射。中文/英文数据下两者一致。
///
/// 注：本函数是 Java 批量更新链路（`generateAndUpdateCategorySeoIdentification` /
/// `generateAndUpdateProductSeoIdentification`）与 `translateToSeoIdentification`
/// 的格式化步骤；这两条链路因翻译服务未迁移而暂不可用（见服务层），
/// 此处按原文逐字符移植，待翻译服务迁移后可直接复用。
#[must_use]
pub fn format_english_text(english_text: &str) -> String {
    if english_text.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(english_text.len());
    let mut pending_dash = false;
    for ch in english_text.to_lowercase().chars() {
        if is_java_whitespace(ch) {
            pending_dash = true;
            continue;
        }
        if pending_dash {
            out.push('-');
            pending_dash = false;
        }
        if ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-' {
            out.push(ch);
        }
    }
    // 尾部空白产生的挂起中划线同样会被 Java 的 replaceAll 写入（"a " → "a-"），保留
    if pending_dash {
        out.push('-');
    }
    out
}

/// hutool `StrUtil.isNotBlank` 的等价实现：
/// `null` / 空串 / 全空白（`Character.isWhitespace` 口径）→ `None`，
/// 否则返回**原字符串**（不做 trim，与 Java 一致）。
///
/// 用于 `SeoProductVO.seoLink` / `SeoCategoryVO.seoLink`：
/// Java 写的是 `StrUtil.isNotBlank(x) ? x : null`。
#[must_use]
pub fn non_blank(value: Option<&str>) -> Option<String> {
    let v = value?;
    if v.trim().is_empty() {
        None
    } else {
        Some(v.to_string())
    }
}

/// `getSitemapArticles` 的 `lastUpdate` 换算，对应 Java：
///
/// ```text
/// Long lastUpdate = null;
/// if (a.getAddTime() != null && a.getAddTime() > 0) {
///     lastUpdate = a.getAddTime() < 10000000000L ? a.getAddTime() * 1000 : a.getAddTime();
/// }
/// ```
///
/// ⚠️ `article.add_time` 在权威 schema 中是 `int unsigned`（Rust 实体 `i32`），
/// 取值范围恒 `< 10_000_000_000`，因此 `else` 分支在现有表结构下不可达
/// —— 这里仍按 Java 逐字保留，避免表结构变更（改 `bigint` 存毫秒）后行为漂移。
#[must_use]
pub fn article_last_update_millis(add_time: i32) -> Option<i64> {
    if add_time <= 0 {
        return None;
    }
    let v = i64::from(add_time);
    Some(if v < MILLIS_THRESHOLD { v * 1000 } else { v })
}

// ——————————————————————————————————————————————
// 收录检查 / 内容排查（原版有 · v6.0.1，SeoIndexingService / SeoIssueService）
// ——————————————————————————————————————————————
//
// v6 口径：收录检查六项（robots/sitemap/ssr/notFound/verification/
// mobileRedirect，status = pass/fail/unchecked）；内容排查问题标记
// too_long / no_description / no_slug（标题显示长度 > 60 或描述 > 160，
// 中文按 2）。NexTrade 无 v6 的 TDK 模板渲染，故在此基础上按任务口径补
// no_title / duplicate_title / no_keywords（缺 TDK）。SEO-3 起商品/文章
// 补 seo_title/seo_description 列、分类补 seo_description（迁移
// 0XX_seo_object_issue），有效标题 = seo_title 或名称，有效描述 =
// seo_description 或 product_brief / category_desc / article.description，
// 关键词取 keywords 列；问题标记落 seo_issue 表（对象×问题类型唯一），
// 全量重算（issues/recheck）与对象保存（saveObjectSeo）单点刷新写表，
// 列表与概览问题数读表（与 v6 落表口径一致；v6 异步重算+进度轮询，
// NexTrade 同步重算，差异见服务层注释）。

/// 标题显示长度上限（v6 `SeoDefaults.TITLE_MAX`，内容检查 too_long 阈值）。
pub const SEO_TITLE_MAX: usize = 60;
/// 描述显示长度上限（v6 `SeoDefaults.DESCRIPTION_MAX`，内容检查 too_long 阈值）。
pub const SEO_DESCRIPTION_MAX: usize = 160;
/// SEO 标题输入上限（字符数，v6 列长 varchar(150) + 后端硬校验）。
pub const SEO_TITLE_INPUT_MAX: usize = 150;
/// SEO 描述输入上限（字符数，v6 列长 varchar(400) + 后端硬校验）。
pub const SEO_DESCRIPTION_INPUT_MAX: usize = 400;
/// SEO 标识输入上限（字符数，v6 slug ≤80；存量列 varchar(512) 不收窄）。
pub const SEO_IDENTIFICATION_INPUT_MAX: usize = 80;

/// 内容检查 / 对象级 SEO 的对象类型白名单（v6 同三类）。
pub const SEO_OBJECT_TYPES: [&str; 3] = ["product", "category", "article"];

pub const ISSUE_NO_TITLE: &str = "no_title";
pub const ISSUE_DUPLICATE_TITLE: &str = "duplicate_title";
pub const ISSUE_TOO_LONG: &str = "too_long";
pub const ISSUE_NO_DESCRIPTION: &str = "no_description";
pub const ISSUE_NO_KEYWORDS: &str = "no_keywords";
pub const ISSUE_NO_SLUG: &str = "no_slug";

/// 全部问题类型（筛选白名单）。
pub const SEO_ISSUE_TYPES: [&str; 6] = [
    ISSUE_NO_TITLE,
    ISSUE_DUPLICATE_TITLE,
    ISSUE_TOO_LONG,
    ISSUE_NO_DESCRIPTION,
    ISSUE_NO_KEYWORDS,
    ISSUE_NO_SLUG,
];

/// 收录检查六项 key（v6 顺序）。
pub const SEO_CHECK_KEYS: [&str; 6] = [
    "robots",
    "sitemap",
    "ssr",
    "notFound",
    "verification",
    "mobileRedirect",
];

/// 显示长度：宽字符（CJK 等）按 2、其余按 1（v6
/// `SeoTemplateRenderer.displayLength` 口径的近似：以 Unicode 宽字符
/// 区间判定，覆盖汉字/假名/谚文/全角符号）。
#[must_use]
pub fn display_length(text: &str) -> usize {
    text.chars().map(|c| if is_wide(c) { 2 } else { 1 }).sum()
}

fn is_wide(c: char) -> bool {
    let cp = c as u32;
    matches!(cp,
        0x1100..=0x115F | 0x2E80..=0x303E | 0x3041..=0x33FF | 0x3400..=0x4DBF
        | 0x4E00..=0x9FFF | 0xA000..=0xA4CF | 0xAC00..=0xD7A3 | 0xF900..=0xFAFF
        | 0xFE30..=0xFE6F | 0xFF00..=0xFF60 | 0xFFE0..=0xFFE6
        | 0x20000..=0x2FFFD | 0x30000..=0x3FFFD)
}

/// 内容排查入参（v6 `SeoIssuePageQuery` + keyword/page/size）。
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeoIssueQuery {
    /// product / category / article（空或非法回落 product，同 v6）
    pub object_type: Option<String>,
    /// 空为全部，或 [`SEO_ISSUE_TYPES`] 之一（非法值按全部处理）
    pub issue_type: Option<String>,
    pub keyword: Option<String>,
    pub page: Option<u64>,
    #[serde(alias = "pageSize")]
    pub size: Option<u64>,
}

/// 内容排查列表项（v6 `SeoIssueVO` 字段 + keywords/description 供后台定位）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoIssueVO {
    pub object_type: String,
    pub object_id: i32,
    pub name: String,
    pub image: Option<String>,
    pub sn: Option<String>,
    pub issues: Vec<String>,
    pub seo_identification: Option<String>,
    pub url: String,
    pub seo_title: Option<String>,
    /// 自填 SEO 描述（空 = 回落对象描述字段）
    pub seo_description: Option<String>,
    /// 店面实际输出标题（seo_title 或名称）
    pub title: String,
    pub title_length: usize,
    pub description_length: usize,
    pub keywords: Option<String>,
    /// 有效描述（seo_description 或对象描述字段）
    pub description: Option<String>,
}

/// 对象级 SEO 查询入参（v6 `GET setting/seo/objectSeo`）。
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ObjectSeoQuery {
    /// product / category / article
    pub object_type: Option<String>,
    pub object_id: Option<i32>,
}

/// 对象级 SEO 保存入参（v6 `POST setting/seo/saveObjectSeo`）。
///
/// 三个可写字段均为「传什么存什么」：缺省/空串 = 清空（回落名称/描述），
/// 与 v6 抽屉整表提交口径一致。文章无 slug，传非空 `seoIdentification`
/// 由校验拒绝（不静默丢弃）。
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SaveObjectSeoDTO {
    pub object_type: Option<String>,
    pub object_id: Option<i32>,
    pub seo_title: Option<String>,
    pub seo_description: Option<String>,
    pub seo_identification: Option<String>,
}

/// 对象级 SEO 视图（v6 `SeoObjectVO` 子集 + 有效标题/描述与当前问题标记）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectSeoVO {
    pub object_type: String,
    pub object_id: i32,
    pub name: String,
    pub sn: Option<String>,
    pub seo_title: Option<String>,
    pub seo_description: Option<String>,
    /// 文章恒 null（无 slug 列）
    pub seo_identification: Option<String>,
    pub keywords: Option<String>,
    /// 对象自有描述字段（product_brief / category_desc / article.description）
    pub description: Option<String>,
    /// 有效标题（seo_title 或名称）
    pub title: String,
    pub title_length: usize,
    /// 有效描述显示长度（seo_description 或对象描述字段）
    pub description_length: usize,
    /// 当前问题标记（落表口径；对象不在可索引范围时为空）
    pub issues: Vec<String>,
}

/// 内容检查全量重算结果（`POST setting/seo/issues/recheck`）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoRecheckVO {
    /// 各类型有问题对象数
    pub issue_counts: SeoIndexingCounts,
    /// 问题标记总行数（对象×问题类型）
    pub total_issues: i64,
    /// 重算完成时间（epoch 秒）
    pub checked_at: i64,
}

/// 校验对象类型（对象级端点严格口径：非法直接报错，不回落 product；
/// 列表端点回落口径见 [`SeoIssueQuery`]）。
#[must_use]
pub fn valid_object_type(raw: Option<&str>) -> Option<&'static str> {
    match raw.map(str::trim) {
        Some("product") => Some("product"),
        Some("category") => Some("category"),
        Some("article") => Some("article"),
        _ => None,
    }
}

/// SEO 标识格式校验（v6 slug 规则 `^[a-z0-9]+(-[a-z0-9]+)*$`，≤80 字符）。
/// 空串视为合法（清空标识）；存量超长/异形标识只在改动时经此校验拦截。
#[must_use]
pub fn is_valid_seo_identification(value: &str) -> bool {
    let v = value.trim();
    if v.is_empty() {
        return true;
    }
    v.chars().count() <= SEO_IDENTIFICATION_INPUT_MAX
        && !v.starts_with('-')
        && !v.ends_with('-')
        && !v.contains("--")
        && v.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// 规范化后的对象 SEO 写入值（trim 后空串 → `None` 清空）。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NormalizedObjectSeo {
    pub seo_title: Option<String>,
    pub seo_description: Option<String>,
    pub seo_identification: Option<String>,
}

/// 对象级 SEO 保存校验（纯函数）：长度上限（字符数）+ 标识格式 +
/// 文章无标识。返回规范化值或中文错误文案（服务层转业务码 1001）。
pub fn normalize_object_seo(
    object_type: &str,
    seo_title: Option<&str>,
    seo_description: Option<&str>,
    seo_identification: Option<&str>,
) -> Result<NormalizedObjectSeo, String> {
    let clean = |v: Option<&str>| {
        v.map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
    };
    let title = clean(seo_title);
    if title.as_deref().is_some_and(|t| t.chars().count() > SEO_TITLE_INPUT_MAX) {
        return Err(format!("SEO标题不能超过{SEO_TITLE_INPUT_MAX}个字符"));
    }
    let description = clean(seo_description);
    if description
        .as_deref()
        .is_some_and(|d| d.chars().count() > SEO_DESCRIPTION_INPUT_MAX)
    {
        return Err(format!("SEO描述不能超过{SEO_DESCRIPTION_INPUT_MAX}个字符"));
    }
    let identification = clean(seo_identification);
    if object_type == "article" && identification.is_some() {
        return Err("文章没有 SEO 标识".to_string());
    }
    if let Some(slug) = identification.as_deref() {
        if !is_valid_seo_identification(slug) {
            return Err("请输入正确的SEO标识（小写字母、数字与中划线）".to_string());
        }
    }
    Ok(NormalizedObjectSeo {
        seo_title: title,
        seo_description: description,
        seo_identification: identification,
    })
}

/// 计算单个对象的问题标记（纯函数）。
///
/// `slug_required`：该类型 SEO 链接开关已开启（商品 seoProductEnable /
/// 分类 seoCategoryEnable；文章无 slug 恒 false）。
/// `duplicate_title`：同类型可索引范围内有效标题重复（仓储 EXISTS 判定）。
#[must_use]
pub fn compute_seo_issues(
    title: &str,
    description: Option<&str>,
    keywords: Option<&str>,
    slug: Option<&str>,
    slug_required: bool,
    duplicate_title: bool,
) -> Vec<String> {
    let mut issues = Vec::new();
    let title = title.trim();
    if title.is_empty() {
        issues.push(ISSUE_NO_TITLE.to_string());
    } else if duplicate_title {
        issues.push(ISSUE_DUPLICATE_TITLE.to_string());
    }
    let desc = description.map(str::trim).filter(|s| !s.is_empty());
    if display_length(title) > SEO_TITLE_MAX
        || desc.is_some_and(|d| display_length(d) > SEO_DESCRIPTION_MAX)
    {
        issues.push(ISSUE_TOO_LONG.to_string());
    }
    if desc.is_none() {
        issues.push(ISSUE_NO_DESCRIPTION.to_string());
    }
    if keywords.map(str::trim).filter(|s| !s.is_empty()).is_none() {
        issues.push(ISSUE_NO_KEYWORDS.to_string());
    }
    if slug_required && slug.map(str::trim).filter(|s| !s.is_empty()).is_none() {
        issues.push(ISSUE_NO_SLUG.to_string());
    }
    issues
}

/// 收录检查单项（v6 `SeoIndexingCheckItem`）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoIndexingCheckItem {
    pub key: String,
    /// pass / fail / unchecked
    pub status: String,
    pub reason: String,
}

impl SeoIndexingCheckItem {
    #[must_use]
    pub fn new(key: &str, status: &str, reason: impl Into<String>) -> Self {
        Self { key: key.into(), status: status.into(), reason: reason.into() }
    }
    #[must_use]
    pub fn pass(key: &str) -> Self { Self::new(key, "pass", "") }
    #[must_use]
    pub fn fail(key: &str, reason: impl Into<String>) -> Self { Self::new(key, "fail", reason) }
    #[must_use]
    pub fn unchecked(key: &str, reason: impl Into<String>) -> Self {
        Self::new(key, "unchecked", reason)
    }
}

/// 收录检查结果（v6 `SeoIndexingCheckVO`）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoIndexingCheckVO {
    pub checked_at: String,
    pub reachable: bool,
    pub static_deploy: bool,
    pub items: Vec<SeoIndexingCheckItem>,
}

/// 收录概览（v6 `SeoIndexingVO` 的 NexTrade 子集：sitemap 地址 + 可索引
/// 计数 + robots 预览；移动适配表/百度规则无对应配置，不伪造）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoIndexingVO {
    pub pc_domain: String,
    pub sitemap_url: String,
    pub robots_url: String,
    pub counts: SeoIndexingCounts,
    /// 各类型内容问题对象数（读 seo_issue 落表，与 issues 列表一致）
    pub issue_counts: SeoIndexingCounts,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoIndexingCounts {
    pub product: i64,
    pub category: i64,
    pub article: i64,
    pub brand: i64,
}

/// 规范化 PC 域名为 origin：补协议（缺省 https）、去尾斜杠/路径；
/// 非 http(s)、含账号信息或无 host 返回 None（防 SSRF 误用：检查目标
/// 只能是管理员配置的店面域名本身）。
#[must_use]
pub fn normalize_pc_origin(raw: Option<&str>) -> Option<String> {
    let text = raw.map(str::trim).filter(|s| !s.is_empty())?;
    let with_scheme = if text.contains("://") {
        text.to_string()
    } else {
        format!("https://{text}")
    };
    let (scheme, rest) = with_scheme.split_once("://")?;
    let scheme = scheme.to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return None;
    }
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') || authority.contains(char::is_whitespace) {
        return None;
    }
    // host[:port] 基本形态校验（域名/IP/localhost 均可，端口须为数字）
    let host = match authority.rsplit_once(':') {
        Some((h, port)) if !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()) => h,
        _ => authority,
    };
    if host.is_empty()
        || !host.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '[' | ']' | ':'))
    {
        return None;
    }
    Some(format!("{scheme}://{authority}"))
}

/// HTML 文本包含判定（原文或常见转义形态，v6 SeoIndexingSupport）。
#[must_use]
pub fn html_contains_text(html: &str, text: &str) -> bool {
    let value = text.trim();
    if value.is_empty() {
        return false;
    }
    if html.contains(value) {
        return true;
    }
    let escaped = value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;");
    html.contains(&escaped) || html.contains(&value.replace('\'', "&#x27;"))
}



// ——————————————————————————————————————————————
// TDK 模板域（原版有 · v6.0.1：SeoDefaults / SeoTemplateRenderer / SeoRenderer）
// ——————————————————————————————————————————————

/// 有模板的五类对象（v6 `SeoDefaults`；自定义页 page 复用 other）。
pub const SEO_TEMPLATE_TYPES: [&str; 5] = ["product", "category", "article", "shop", "other"];

/// 各类可用变量（存储英文键，admin 界面显示中文名；通用 `{siteName}` 另加）。
#[must_use]
pub fn seo_template_variables(object_type: &str) -> &'static [&'static str] {
    match object_type {
        "product" => &["productName", "productDesc", "brandName", "price", "categoryName", "shopName", "siteName"],
        "category" => &["categoryName", "categoryDesc", "siteName"],
        "article" => &["articleTitle", "articleDesc", "siteName"],
        "shop" => &["shopName", "shopDesc", "siteName"],
        _ => &["pageName", "siteName"],
    }
}

/// 单类 TDK 模板（空串 = 渲染时退回默认模板，同 v6）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeoTemplate {
    pub title: String,
    pub description: String,
}

/// 五类 TDK 模板（config `seoTemplates` JSON，同 v6 存储形态）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeoTemplates {
    pub product: SeoTemplate,
    pub category: SeoTemplate,
    pub article: SeoTemplate,
    pub shop: SeoTemplate,
    pub other: SeoTemplate,
}

impl SeoTemplates {
    #[must_use]
    pub fn get(&self, object_type: &str) -> &SeoTemplate {
        match object_type {
            "product" => &self.product,
            "category" => &self.category,
            "article" => &self.article,
            "shop" => &self.shop,
            _ => &self.other,
        }
    }

    /// 解析 config JSON；空/坏 JSON 回落全默认（不报错拖垮店面渲染）。
    #[must_use]
    pub fn from_config(raw: Option<&str>) -> Self {
        raw.map(str::trim)
            .filter(|v| !v.is_empty())
            .and_then(|v| serde_json::from_str(v).ok())
            .unwrap_or_default()
    }
}

/// 默认标题模板（v6：五类均为 `{名称变量} - {siteName}`）。
#[must_use]
pub fn default_seo_title_template(object_type: &str) -> &'static str {
    match object_type {
        "product" => "{productName} - {siteName}",
        "category" => "{categoryName} - {siteName}",
        "article" => "{articleTitle} - {siteName}",
        "shop" => "{shopName} - {siteName}",
        _ => "{pageName} - {siteName}",
    }
}

/// 默认描述模板（v6；other 为空 = 用首页描述兜底）。
#[must_use]
pub fn default_seo_description_template(object_type: &str) -> &'static str {
    match object_type {
        "product" => "{productDesc}",
        "category" => "{categoryDesc}",
        "article" => "{articleDesc}",
        "shop" => "{shopDesc}",
        _ => "",
    }
}

const SEO_CONNECTORS: &str = "-–—|_·•/\\,，、:：;；>»›~～+";

/// 模板渲染（对位 v6 `SeoTemplateRenderer`）：变量取不到/不认识时连同
/// 相邻连接符一并去掉，不留「 - 」空壳；夹普通文字只去变量本身；
/// 多空格合并、首尾连接符剥除。
#[must_use]
pub fn render_seo_template(
    template: &str,
    vars: &std::collections::HashMap<String, String>,
) -> String {
    // 切段：文本段 / 变量段（变量值 None = 取不到）
    #[derive(Clone)]
    enum Seg {
        Text(String),
        Var(Option<String>),
    }
    let mut segs: Vec<Seg> = Vec::new();
    let mut rest = template;
    loop {
        let Some(open) = rest.find('{') else {
            if !rest.is_empty() {
                segs.push(Seg::Text(rest.to_string()));
            }
            break;
        };
        let Some(close_rel) = rest[open..].find('}') else {
            segs.push(Seg::Text(rest.to_string()));
            break;
        };
        if open > 0 {
            segs.push(Seg::Text(rest[..open].to_string()));
        }
        let name = &rest[open + 1..open + close_rel];
        let value = vars
            .get(name)
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());
        segs.push(Seg::Var(value));
        rest = &rest[open + close_rel + 1..];
    }
    // 缺失变量：吞掉相邻连接符（前段尾部 / 后段头部的连接符与空白）
    let mut out = String::new();
    for i in 0..segs.len() {
        match &segs[i] {
            Seg::Var(Some(v)) => out.push_str(v),
            Seg::Var(None) => {}
            Seg::Text(t) => {
                let mut text = t.as_str();
                let prev_missing = i > 0 && matches!(&segs[i - 1], Seg::Var(None));
                let next_missing =
                    i + 1 < segs.len() && matches!(&segs[i + 1], Seg::Var(None));
                // 纯连接符段（如 " - "）夹缺失变量时只保留一份：
                // 中间缺失保留前一份连接符、吞掉后一份；首尾缺失整段吞掉。
                let pure_connector = !text.trim().is_empty()
                    && text
                        .chars()
                        .all(|c| c.is_whitespace() || SEO_CONNECTORS.contains(c));
                if pure_connector && (prev_missing || next_missing) {
                    let present_before =
                        segs[..i].iter().any(|s| matches!(s, Seg::Var(Some(_))));
                    let present_after =
                        segs[i + 1..].iter().any(|s| matches!(s, Seg::Var(Some(_))));
                    if !(next_missing && !prev_missing && present_before && present_after) {
                        continue;
                    }
                } else {
                    if prev_missing {
                        text = text.trim_start_matches(|c: char| {
                            c.is_whitespace() || SEO_CONNECTORS.contains(c)
                        });
                    }
                    if next_missing {
                        text = text.trim_end_matches(|c: char| {
                            c.is_whitespace() || SEO_CONNECTORS.contains(c)
                        });
                    }
                }
                out.push_str(text);
            }
        }
    }
    let collapsed = out.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed
        .trim_matches(|c: char| c.is_whitespace() || SEO_CONNECTORS.contains(c))
        .to_string()
}

/// TDK 解析结果（来源标记供预览/内容检查判定，同 v6 custom/template/fallback/none）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoTdk {
    pub title: String,
    pub description: String,
    pub title_source: String,
    pub description_source: String,
}

/// TDK 取值顺序（对位 v6 `SeoRenderer.render`）：对象自填 → 模板渲染 →
/// 描述兜底正文纯文本前 160 字 → 首页描述；标题模板渲染为空回落
/// 对象名称 → 网站名称。
#[must_use]
pub fn resolve_seo_tdk(
    object_type: &str,
    templates: &SeoTemplates,
    vars: &std::collections::HashMap<String, String>,
    custom_title: Option<&str>,
    custom_description: Option<&str>,
    body_text: Option<&str>,
    home_description: &str,
    site_name: &str,
) -> SeoTdk {
    let tpl = templates.get(object_type);
    let title_tpl = if tpl.title.trim().is_empty() {
        default_seo_title_template(object_type)
    } else {
        tpl.title.trim()
    };
    let desc_tpl = if tpl.description.trim().is_empty() {
        default_seo_description_template(object_type)
    } else {
        tpl.description.trim()
    };
    let (title, title_source) = match non_blank(custom_title) {
        Some(t) => (t.trim().to_string(), "custom"),
        None => {
            let rendered = render_seo_template(title_tpl, vars);
            if !rendered.is_empty() {
                (rendered, "template")
            } else {
                let name = ["productName", "categoryName", "articleTitle", "shopName", "pageName"]
                    .iter()
                    .find_map(|k| vars.get(*k).map(|v| v.trim()).filter(|v| !v.is_empty()));
                match name {
                    Some(n) => (n.to_string(), "fallback"),
                    None => (site_name.trim().to_string(), "fallback"),
                }
            }
        }
    };
    let (description, description_source) = match non_blank(custom_description) {
        Some(d) => (d.trim().to_string(), "custom"),
        None => {
            let rendered = render_seo_template(desc_tpl, vars);
            if !rendered.is_empty() {
                (rendered, "template")
            } else if let Some(body) = non_blank(body_text) {
                (
                    body.trim().chars().take(160).collect::<String>(),
                    "fallback",
                )
            } else if !home_description.trim().is_empty() {
                (home_description.trim().to_string(), "fallback")
            } else {
                (String::new(), "none")
            }
        }
    };
    SeoTdk {
        title,
        description,
        title_source: title_source.to_string(),
        description_source: description_source.to_string(),
    }
}

/// SEO 基础+模板设置出参（admin 编辑面与 PC 消费共用一份形状）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeoTemplateSettingsVO {
    /// 网站名称（config `seoSiteName`，空回落 shopName/shopTitleSuffix）
    pub site_name: String,
    /// 默认分享图（config `seoShareImage`，og:image 兜底）
    pub share_image: String,
    pub shop_title: String,
    pub shop_desc: String,
    pub shop_keywords: String,
    pub templates: SeoTemplates,
}

/// 保存入参（siteName/shareImage/五类模板）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeoSaveTemplatesParam {
    pub site_name: String,
    pub share_image: String,
    pub templates: SeoTemplates,
}

/// 预览入参（编辑中模板 + 草稿变量；同 v6 preview 口径子集：
/// 无对象查库，变量由 admin 以示例/草稿传入）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeoPreviewParam {
    pub object_type: String,
    pub site_name: Option<String>,
    pub template: Option<SeoTemplate>,
    pub variables: std::collections::HashMap<String, String>,
    pub custom_title: Option<String>,
    pub custom_description: Option<String>,
}

/// 预览出参（实际 TDK + 双长度 + 来源）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeoPreviewVO {
    pub title: String,
    pub description: String,
    pub title_length: usize,
    pub description_length: usize,
    pub title_source: String,
    pub description_source: String,
    pub site_name: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // ————— 链接解析 —————

    #[test]
    fn extract_link_handles_prefix_and_segments() {
        // 无前缀：整体即标识
        assert_eq!(
            extract_seo_identification_from_link(Some("phones")),
            Some("phones".into())
        );
        // 标准 /category/ 前缀
        assert_eq!(
            extract_seo_identification_from_link(Some("/category/phones")),
            Some("phones".into())
        );
        // 多级路径取最后一段
        assert_eq!(
            extract_seo_identification_from_link(Some("/category/a/b/c")),
            Some("c".into())
        );
        // 仅剥一次前缀（Java startsWith + substring）
        assert_eq!(
            extract_seo_identification_from_link(Some("/category/category/x")),
            Some("x".into())
        );
        // 尾部斜杠：Java split 丢弃尾部空串
        assert_eq!(
            extract_seo_identification_from_link(Some("/category/phones/")),
            Some("phones".into())
        );
        // 中间空段：取最后一个非空段
        assert_eq!(
            extract_seo_identification_from_link(Some("a//b")),
            Some("b".into())
        );
        // 首部斜杠保留（非 /category/ 前缀）
        assert_eq!(
            extract_seo_identification_from_link(Some("/phones")),
            Some("phones".into())
        );
    }

    #[test]
    fn extract_link_reports_empty_input_as_missing() {
        // Java：null / "" → GlobalException("SEO链接不能为空")
        assert_eq!(extract_seo_identification_from_link(None), None);
        assert_eq!(extract_seo_identification_from_link(Some("")), None);
    }

    #[test]
    fn extract_link_degenerate_slashes_degrade_to_empty() {
        // Java 此处抛 ArrayIndexOutOfBoundsException（500）；本实现返回空串，
        // 由查询未命中介入 1001（见函数文档）
        assert_eq!(
            extract_seo_identification_from_link(Some("/")),
            Some(String::new())
        );
        assert_eq!(
            extract_seo_identification_from_link(Some("///")),
            Some(String::new())
        );
    }

    // ————— 英文格式化 —————

    #[test]
    fn format_english_text_follows_java_pipeline() {
        assert_eq!(format_english_text("Hello World"), "hello-world");
        // 连续空白 → 单个中划线
        assert_eq!(format_english_text("Hello   World"), "hello-world");
        // 制表符 / 换行同属 Java \s
        assert_eq!(format_english_text("A\tB\nC"), "a-b-c");
        // 特殊字符被删除，字母数字与中划线保留
        assert_eq!(format_english_text("Sony WH-1000XM4!"), "sony-wh-1000xm4");
        assert_eq!(
            format_english_text("iPhone 15 Pro (2024)"),
            "iphone-15-pro-2024"
        );
        // 中文字符非 [a-z0-9-] → 全部删除
        assert_eq!(format_english_text("手机"), "");
        // 已经是小写 / 空串
        assert_eq!(format_english_text("abc-123"), "abc-123");
        assert_eq!(format_english_text(""), "");
        // 数字保留（含 Unicode 数字会被删除，与 Java [0-9] 口径一致）
        assert_eq!(format_english_text("5"), "5");
        assert_eq!(format_english_text("٣"), "");
        // U+00A0 不是 Java 的 \s：不会产生中划线，直接删除
        assert_eq!(format_english_text("a\u{00A0}b"), "ab");
        // 尾部空白：Java replaceAll 先写中划线，再被保留（"a " → "a-"）
        assert_eq!(format_english_text("a "), "a-");
    }

    // ————— 空白判定 —————

    #[test]
    fn non_blank_matches_hutool_is_not_blank() {
        assert_eq!(non_blank(None), None);
        assert_eq!(non_blank(Some("")), None);
        assert_eq!(non_blank(Some("   ")), None);
        assert_eq!(non_blank(Some("\t\n")), None);
        // 非空白：原样返回，不 trim
        assert_eq!(non_blank(Some(" phones ")), Some(" phones ".into()));
        assert_eq!(non_blank(Some("x")), Some("x".into()));
    }

    // ————— 文章时间戳 —————

    #[test]
    fn article_last_update_seconds_are_converted_to_millis() {
        assert_eq!(article_last_update_millis(0), None);
        assert_eq!(article_last_update_millis(-1), None);
        assert_eq!(
            article_last_update_millis(1_700_000_000),
            Some(1_700_000_000_000)
        );
        // i32 上限仍小于 10^10 → 恒走秒→毫秒分支
        assert_eq!(
            article_last_update_millis(i32::MAX),
            Some(i64::from(i32::MAX) * 1000)
        );
    }

    // ————— 出参 JSON 形状 —————

    #[test]
    fn vo_serializes_camel_case_and_keeps_nulls() {
        let product = SeoProductVO {
            product_sn: "SN1".into(),
            product_name: "手机".into(),
            seo_link: None,
            last_update: Some(1_700_000_000),
            pic_url: "p.png".into(),
        };
        let v = serde_json::to_value(&product).unwrap();
        assert_eq!(v["productSn"], json!("SN1"));
        assert_eq!(v["productName"], json!("手机"));
        assert_eq!(v["seoLink"], serde_json::Value::Null);
        assert_eq!(v["lastUpdate"], json!(1700000000));
        assert_eq!(v["picUrl"], json!("p.png"));

        let category = SeoCategoryVO {
            id: "3".into(),
            category_name: "分类".into(),
            seo_link: Some("phones".into()),
            last_update: None,
        };
        let v = serde_json::to_value(&category).unwrap();
        assert_eq!(v["id"], json!("3")); // Java 侧 id 为字符串
        assert_eq!(v["categoryName"], json!("分类"));
        assert_eq!(v["seoLink"], json!("phones"));
        assert_eq!(v["lastUpdate"], serde_json::Value::Null);

        let article = SeoArticleVO {
            id: "7".into(),
            article_title: "标题".into(),
            last_update: Some(1_700_000_000_000),
        };
        let v = serde_json::to_value(&article).unwrap();
        assert_eq!(v["articleTitle"], json!("标题"));
        assert_eq!(v["lastUpdate"], json!(1700000000000i64));

        let brand = SeoBrandVO {
            id: "9".into(),
            brand_name: "品牌".into(),
            seo_link: None,
            last_update: None,
        };
        let v = serde_json::to_value(&brand).unwrap();
        assert_eq!(v["brandName"], json!("品牌"));
        assert_eq!(v["seoLink"], serde_json::Value::Null);
    }

    // ————— 查询参数绑定（camelCase） —————

    #[test]
    fn query_dtos_bind_camel_case_names() {
        // `Query<T>` 走 serde，rename_all = camelCase 决定字段名
        let q: SeoLinkQuery = serde_json::from_value(json!({ "seoLink": "/category/x" })).unwrap();
        assert_eq!(q.seo_link.as_deref(), Some("/category/x"));
        let q: SeoLinkQuery = serde_json::from_value(json!({})).unwrap();
        assert_eq!(q.seo_link, None);

        let q: TranslateSeoQuery =
            serde_json::from_value(json!({ "chineseText": "手机" })).unwrap();
        assert_eq!(q.chinese_text.as_deref(), Some("手机"));
        let q: TranslateSeoQuery = serde_json::from_value(json!({})).unwrap();
        assert_eq!(q.chinese_text, None);
    }

    // ————— 收录检查 / 内容排查 —————

    #[test]
    fn display_length_counts_cjk_as_two() {
        assert_eq!(display_length(""), 0);
        assert_eq!(display_length("abc"), 3);
        assert_eq!(display_length("动力电池"), 8);
        assert_eq!(display_length("a电b"), 4);
    }

    #[test]
    fn compute_issues_covers_all_types() {
        let long_title = "电".repeat(31); // 显示长度 62 > 60
        let issues = compute_seo_issues(&long_title, None, Some(" "), None, true, true);
        assert_eq!(issues, vec!["duplicate_title", "too_long", "no_description", "no_keywords", "no_slug"]);
        assert_eq!(compute_seo_issues("  ", Some("描述"), Some("词"), Some("slug"), true, false), vec!["no_title"]);
        assert!(compute_seo_issues("正常标题", Some("正常描述"), Some("关键词"), None, false, false).is_empty());
        // 描述过长（81 个汉字 = 162 > 160）
        let long_desc = "描".repeat(81);
        assert_eq!(compute_seo_issues("标题", Some(&long_desc), Some("词"), Some("s"), true, false), vec!["too_long"]);
    }

    #[test]
    fn object_type_validation_is_strict() {
        assert_eq!(valid_object_type(Some("product")), Some("product"));
        assert_eq!(valid_object_type(Some(" category ")), Some("category"));
        assert_eq!(valid_object_type(Some("article")), Some("article"));
        // 对象级端点不回落：非法/缺省直接判无效（服务层报错）
        assert_eq!(valid_object_type(Some("shop")), None);
        assert_eq!(valid_object_type(Some("")), None);
        assert_eq!(valid_object_type(None), None);
    }

    #[test]
    fn seo_identification_format_matches_v6_slug_rule() {
        assert!(is_valid_seo_identification(""));
        assert!(is_valid_seo_identification("  "));
        assert!(is_valid_seo_identification("phones"));
        assert!(is_valid_seo_identification("power-battery-2024"));
        assert!(!is_valid_seo_identification("-phones"));
        assert!(!is_valid_seo_identification("phones-"));
        assert!(!is_valid_seo_identification("power--battery"));
        assert!(!is_valid_seo_identification("Phones"));
        assert!(!is_valid_seo_identification("power_battery"));
        assert!(!is_valid_seo_identification("手机"));
        assert!(!is_valid_seo_identification(&"a".repeat(81)));
        assert!(is_valid_seo_identification(&"a".repeat(80)));
    }

    #[test]
    fn normalize_object_seo_trims_clears_and_caps() {
        let v = normalize_object_seo("product", Some(" 标题 "), Some(""), Some(" slug-1 ")).unwrap();
        assert_eq!(v.seo_title.as_deref(), Some("标题"));
        assert_eq!(v.seo_description, None); // 空串 = 清空回落
        assert_eq!(v.seo_identification.as_deref(), Some("slug-1"));
        // 字符数上限（中文按 1 字符计，与列长口径一致）
        assert!(normalize_object_seo("product", Some(&"题".repeat(150)), None, None).is_ok());
        assert!(normalize_object_seo("product", Some(&"题".repeat(151)), None, None).is_err());
        assert!(normalize_object_seo("category", None, Some(&"描".repeat(400)), None).is_ok());
        assert!(normalize_object_seo("category", None, Some(&"描".repeat(401)), None).is_err());
        // 文章无标识：非空拒绝，空放行
        assert!(normalize_object_seo("article", Some("标题"), None, Some("slug")).is_err());
        assert!(normalize_object_seo("article", Some("标题"), None, Some(" ")).is_ok());
        // 标识异形拒绝
        assert!(normalize_object_seo("product", None, None, Some("Bad_Slug")).is_err());
    }

    #[test]
    fn object_seo_dtos_bind_camel_case() {
        let q: ObjectSeoQuery =
            serde_json::from_value(json!({ "objectType": "article", "objectId": 7 })).unwrap();
        assert_eq!(q.object_type.as_deref(), Some("article"));
        assert_eq!(q.object_id, Some(7));
        let dto: SaveObjectSeoDTO = serde_json::from_value(json!({
            "objectType": "product", "objectId": 3,
            "seoTitle": "标题", "seoDescription": "描述", "seoIdentification": "slug"
        }))
        .unwrap();
        assert_eq!(dto.seo_title.as_deref(), Some("标题"));
        assert_eq!(dto.seo_description.as_deref(), Some("描述"));
        assert_eq!(dto.seo_identification.as_deref(), Some("slug"));
        let v = serde_json::to_value(SeoRecheckVO {
            total_issues: 5,
            checked_at: 1_700_000_000,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(v["totalIssues"], json!(5));
        assert_eq!(v["checkedAt"], json!(1700000000));
    }

    #[test]
    fn normalize_origin_validates_scheme_and_host() {
        assert_eq!(normalize_pc_origin(Some("battery.recy.cc")).as_deref(), Some("https://battery.recy.cc"));
        assert_eq!(normalize_pc_origin(Some("https://battery.recy.cc/")).as_deref(), Some("https://battery.recy.cc"));
        assert_eq!(normalize_pc_origin(Some("http://127.0.0.1:3005/path")).as_deref(), Some("http://127.0.0.1:3005"));
        assert_eq!(normalize_pc_origin(Some("")), None);
        assert_eq!(normalize_pc_origin(None), None);
        assert_eq!(normalize_pc_origin(Some("ftp://example.com")), None);
        assert_eq!(normalize_pc_origin(Some("https://user:pass@example.com")), None);
        assert_eq!(normalize_pc_origin(Some("https://exa mple.com")), None);
    }

    #[test]
    fn html_contains_text_handles_escapes() {
        assert!(html_contains_text("<title>万物新生</title>", "万物新生"));
        assert!(html_contains_text("<title>A &amp; B</title>", "A & B"));
        assert!(!html_contains_text("<title>x</title>", "万物新生"));
        assert!(!html_contains_text("<title>x</title>", " "));
    }

    // ————— TDK 模板域 —————

    fn vars(pairs: &[(&str, &str)]) -> std::collections::HashMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn render_template_strips_missing_var_connectors() {
        let v = vars(&[("productName", "动力电池"), ("siteName", "万物新生")]);
        assert_eq!(render_seo_template("{productName} - {siteName}", &v), "动力电池 - 万物新生");
        // 品牌取不到：连同相邻连接符去掉，不留空壳
        assert_eq!(
            render_seo_template("{productName} - {brandName} - {siteName}", &v),
            "动力电池 - 万物新生"
        );
        assert_eq!(render_seo_template("{brandName}专卖", &v), "专卖");
        assert_eq!(render_seo_template("{unknown} - {siteName}", &v), "万物新生");
        assert_eq!(render_seo_template("", &v), "");
    }

    #[test]
    fn resolve_tdk_follows_v6_fallback_chain() {
        let templates = SeoTemplates::default();
        let v = vars(&[("productName", "电芯"), ("productDesc", "简介"), ("siteName", "万物新生")]);
        let tdk = resolve_seo_tdk("product", &templates, &v, None, None, None, "首页描述", "万物新生");
        assert_eq!(tdk.title, "电芯 - 万物新生");
        assert_eq!(tdk.description, "简介");
        assert_eq!(tdk.title_source, "template");
        // 自填优先
        let tdk = resolve_seo_tdk("product", &templates, &v, Some("自填题"), Some("自填描"), None, "首页描述", "万物新生");
        assert_eq!((tdk.title.as_str(), tdk.title_source.as_str()), ("自填题", "custom"));
        // other 描述默认空模板 → 首页描述兜底
        let v = vars(&[("pageName", "搜索"), ("siteName", "万物新生")]);
        let tdk = resolve_seo_tdk("other", &templates, &v, None, None, None, "首页描述", "万物新生");
        assert_eq!(tdk.title, "搜索 - 万物新生");
        assert_eq!((tdk.description.as_str(), tdk.description_source.as_str()), ("首页描述", "fallback"));
        // 全空 → 网站名称 / none
        let tdk = resolve_seo_tdk("other", &templates, &vars(&[]), None, None, None, "", "万物新生");
        assert_eq!(tdk.title, "万物新生");
        assert_eq!(tdk.description_source, "none");
    }

    #[test]
    fn templates_from_config_tolerates_bad_json() {
        assert_eq!(SeoTemplates::from_config(None), SeoTemplates::default());
        assert_eq!(SeoTemplates::from_config(Some("{bad")), SeoTemplates::default());
        let parsed = SeoTemplates::from_config(Some(
            r#"{"product":{"title":"{productName}好","description":""}}"#,
        ));
        assert_eq!(parsed.product.title, "{productName}好");
        assert_eq!(parsed.shop.title, "");
    }
}
