//! 商品关键词联想（`catalog/product_search`）DTO / VO / 纯函数。
//!
//! 对应原 Java：
//! - `com.nextrade.api.controller.search.SearchGuessController#getSearchGuessList`
//!   （`@RequestMapping("/api/search/searchGuess")` + `GET /index`）
//! - `com.nextrade.service.product.impl.ProductSearchServiceImpl#searchGuess`
//! - `com.nextrade.bean.vo.product.KeywordSearchListVO`
//!
//! # 算法（逐条对照 Java）
//!
//! 1. `keyword == null` → 空列表；
//! 2. `trim()`；若匹配 `^[0-9]$`（单个数字）→ 视为空；
//! 3. 空 → 空列表；
//! 4. `StringUtils.cutForSearch(keyword)` 分词后用空格连接 → 按空格拆成多个
//!    `ILIKE` 条件（AND）查 `product`：`is_delete = 0`；
//! 5. 对命中的每个商品：把 `keywords` 字段按空格拆分，与原始 keyword 做双向包含
//!    匹配（`keyword.contains(val) || val.contains(keyword)`），按关键词累计
//!    **去重后的商品数**；
//! 6. 按计数降序取前 10 个，`type = "search"`。
//!
//! # 偏差
//!
//! Java `cutForSearch` 用 HanLP 分词器（`TokenizerEngine`）做中文分词；
//! 本工作区无分词依赖。近似实现：按空白切分；空白内部的中文/英文整串作为一个
//! 词元（Java 会把中文长词再切分成多个子词，联想候选可能更多）。
//! 该偏差只影响「多词/中文长句」的召回宽度，单关键词行为一致。
//!
//! # 搜索热词聚合【我方新增】
//!
//! 原版无搜索行为聚合。本文件后半部分为我方新增：
//! `search_keyword_stat` 聚合表（迁移 097，只存词与计数、不绑用户）
//! 的 DTO/VO 与纯函数——记录归一化、推荐词三来源
//! （personal 历史联想 → hot 全站热词 → new 新品词）去重合并、
//! 新品 `keywords` 拆词计数。接口为
//! `POST /api/search/searchGuess/record` 与
//! `POST /api/search/searchGuess/recommend`（optional_auth）。

use serde::{Deserialize, Serialize};

/// 关键词联想查询参数（`GET /api/search/searchGuess/index?keyword=`）。
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct KeywordSearchQuery {
    pub keyword: Option<String>,
}

/// 关键词联想项（对应 Java `KeywordSearchListVO`）。
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct KeywordSearchListVO {
    /// 类型：Java 固定 `"search"`
    pub r#type: Option<String>,
    /// 联想关键词
    pub keyword: Option<String>,
    /// 匹配数量（去重后的商品数）
    pub count: Option<i32>,
}

/// 关键词归一化（Java `searchGuess` 前置判断）：
/// `None` / 空白 / 单个数字 → `None`（直接返回空列表）。
#[must_use]
pub fn normalize_guess_keyword(raw: Option<&str>) -> Option<String> {
    let keyword = raw?.trim();
    if keyword.is_empty() {
        return None;
    }
    // Java：`keyword.matches("^[0-9]$")` → 置空
    if keyword.chars().count() == 1 && keyword.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some(keyword.to_string())
}

/// 近似 `StringUtils.cutForSearch`：按空白切分为词元（无分词库，见模块头偏差）。
#[must_use]
pub fn cut_for_search(keyword: &str) -> Vec<String> {
    keyword
        .split_whitespace()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

/// 由命中商品构建联想列表（Java `searchGuess` 第 5-6 步）：
/// - `keywords` 按空格拆分，与原始 keyword 双向包含才计入；
/// - 同一关键词按商品去重计数；
/// - 按计数降序（同计数按关键词字典序，保证确定性）取前 10。
#[must_use]
pub fn build_guess_suggestions(
    products: &[(i32, String, Option<String>)],
    keyword: &str,
) -> Vec<KeywordSearchListVO> {
    use std::collections::{BTreeMap, BTreeSet};

    let mut hits: BTreeMap<String, BTreeSet<i32>> = BTreeMap::new();
    for (product_id, _name, keywords) in products {
        let Some(keywords) = keywords.as_deref() else {
            continue;
        };
        for val in keywords.split(' ') {
            let val = val.trim();
            if val.is_empty() {
                continue;
            }
            if keyword.contains(val) || val.contains(keyword) {
                hits.entry(val.to_string()).or_default().insert(*product_id);
            }
        }
    }

    let mut counts: Vec<(String, i32)> = hits
        .into_iter()
        .map(|(k, ids)| (k, ids.len() as i32))
        .collect();
    counts.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    counts
        .into_iter()
        .take(10)
        .map(|(keyword, count)| KeywordSearchListVO {
            r#type: Some("search".to_string()),
            keyword: Some(keyword),
            count: Some(count),
        })
        .collect()
}

// ---------------------------------------------------------------------------
// 搜索热词聚合【我方新增】
// ---------------------------------------------------------------------------

/// 记录搜索词请求（`POST /api/search/searchGuess/record`）。
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RecordSearchKeywordDTO {
    pub keyword: Option<String>,
}

/// 猜你想搜推荐请求（`POST /api/search/searchGuess/recommend`）。
///
/// 缺省口径：`history` 缺省空；`limit` 缺省 12（服务层钳 1–24）；
/// `usePersonal` / `useHot` / `useNew` 缺省均为 `true`（三来源全开），
/// 显式传 `false` 才关闭对应来源。
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RecommendSearchWordsDTO {
    /// 本地搜索历史（前端 localStorage，前端自带，不落库绑用户）
    pub history: Vec<String>,
    pub limit: Option<i64>,
    pub use_personal: Option<bool>,
    pub use_hot: Option<bool>,
    pub use_new: Option<bool>,
}

impl Default for RecommendSearchWordsDTO {
    fn default() -> Self {
        Self {
            history: Vec::new(),
            limit: None,
            use_personal: None,
            use_hot: None,
            use_new: None,
        }
    }
}

/// 推荐词项（与前端 `SearchGuessWord { text, badge? }` 同形，多带 `source`）。
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct RecommendWord {
    pub text: String,
    /// 角标：hot 来源 `"热"`、new 来源 `"新品"`、personal 来源无角标（省略字段）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub badge: Option<String>,
    /// 来源：`"personal"` | `"hot"` | `"new"`
    pub source: String,
}

/// 推荐词来源标识（`RecommendWord.source` 取值）。
pub const RECOMMEND_SOURCE_PERSONAL: &str = "personal";
pub const RECOMMEND_SOURCE_HOT: &str = "hot";
pub const RECOMMEND_SOURCE_NEW: &str = "new";

/// 推荐条数钳制：1–24（与前端 guessWords 上限 24 对齐）。
#[must_use]
pub fn clamp_recommend_limit(limit: i64) -> usize {
    limit.clamp(1, 24) as usize
}

/// 记录搜索词归一化【我方新增】：trim 后 1–30 字、纯单个数字拒绝。
///
/// 与联想归一化同口径（空白/单数字拒绝），另加 30 字上限
/// （与前端 guessWords 单词上限对齐），超长整词拒绝而非截断，
/// 避免截断词污染热词聚合。返回 `None` 时服务层静默不记录。
#[must_use]
pub fn normalize_record_keyword(raw: Option<&str>) -> Option<String> {
    let keyword = normalize_guess_keyword(raw)?;
    if keyword.chars().count() > 30 {
        return None;
    }
    Some(keyword)
}

/// 三来源推荐词去重合并【我方新增，纯函数】：
///
/// - 顺序：personal（无角标）→ hot（badge `"热"`）→ new（badge `"新品"`）；
/// - 全局去重大小写不敏感（trim 后 `to_lowercase` 为键），先到者保留
///   其原文与来源/角标；
/// - 排除 `history` 本身（同样大小写不敏感）；
/// - 空词、超 30 字的词跳过；结果截到 `limit`（调用方先钳 1–24）。
#[must_use]
pub fn merge_recommend_words(
    history: &[String],
    personal: Vec<String>,
    hot: Vec<String>,
    new: Vec<String>,
    limit: usize,
) -> Vec<RecommendWord> {
    use std::collections::HashSet;

    let mut seen: HashSet<String> = history
        .iter()
        .map(|h| h.trim().to_lowercase())
        .filter(|h| !h.is_empty())
        .collect();
    let mut out: Vec<RecommendWord> = Vec::new();
    let sources: [(Vec<String>, Option<&str>, &str); 3] = [
        (personal, None, RECOMMEND_SOURCE_PERSONAL),
        (hot, Some("热"), RECOMMEND_SOURCE_HOT),
        (new, Some("新品"), RECOMMEND_SOURCE_NEW),
    ];
    for (words, badge, source) in sources {
        for word in words {
            if out.len() >= limit {
                return out;
            }
            let text = word.trim();
            if text.is_empty() || text.chars().count() > 30 {
                continue;
            }
            if !seen.insert(text.to_lowercase()) {
                continue;
            }
            out.push(RecommendWord {
                text: text.to_string(),
                badge: badge.map(str::to_string),
                source: source.to_string(),
            });
        }
    }
    out
}

/// 新品 `keywords` 拆词计数【我方新增，纯函数】：
///
/// - 按空白与 `,，、;；` 拆词；同一商品内同词只计一次
///   （计「含该词的商品数」，同联想口径）；
/// - 大小写不敏感合并，保留首次出现的原文写法；
/// - 空词、纯单个数字、超 30 字的词跳过；
/// - 按计数降序（同计数按词字典序，保证确定性）取前 `limit`。
#[must_use]
pub fn count_keyword_tokens(keywords_list: &[Option<String>], limit: usize) -> Vec<String> {
    use std::collections::{BTreeMap, HashSet};

    // key: 小写词 -> (首次原文, 商品计数)
    let mut counts: BTreeMap<String, (String, usize)> = BTreeMap::new();
    for keywords in keywords_list {
        let Some(keywords) = keywords.as_deref() else {
            continue;
        };
        let mut per_product: HashSet<String> = HashSet::new();
        for token in keywords.split(|c: char| {
            c.is_whitespace() || matches!(c, ',' | '，' | '、' | ';' | '；')
        }) {
            let token = token.trim();
            if token.is_empty() || token.chars().count() > 30 {
                continue;
            }
            if token.chars().count() == 1 && token.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            let key = token.to_lowercase();
            if !per_product.insert(key.clone()) {
                continue;
            }
            counts
                .entry(key)
                .and_modify(|(_, n)| *n += 1)
                .or_insert_with(|| (token.to_string(), 1));
        }
    }
    let mut ranked: Vec<(String, usize)> = counts.into_values().collect();
    ranked.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    ranked.into_iter().take(limit).map(|(word, _)| word).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_handles_null_blank_and_single_digit() {
        assert!(normalize_guess_keyword(None).is_none());
        assert!(normalize_guess_keyword(Some("   ")).is_none());
        // Java：单个 0-9 数字视为无意义
        assert!(normalize_guess_keyword(Some("5")).is_none());
        assert!(normalize_guess_keyword(Some(" 7 ")).is_none());
        // 多字符/多数字照常
        assert_eq!(
            normalize_guess_keyword(Some(" 手机 ")),
            Some("手机".to_string())
        );
        assert_eq!(normalize_guess_keyword(Some("12")), Some("12".to_string()));
    }

    #[test]
    fn cut_for_search_splits_whitespace_tokens() {
        assert_eq!(cut_for_search("苹果 手机"), vec!["苹果", "手机"]);
        assert_eq!(cut_for_search("  苹果   "), vec!["苹果"]);
        assert!(cut_for_search("   ").is_empty());
    }

    #[test]
    fn suggestions_count_distinct_products_and_sort_desc() {
        let products = vec![
            (1, "苹果手机".to_string(), Some("苹果 手机 5G".to_string())),
            (2, "苹果平板".to_string(), Some("苹果 平板".to_string())),
            (3, "华为手机".to_string(), Some("华为 手机".to_string())),
        ];
        let out = build_guess_suggestions(&products, "苹果手机");
        // 「手机」命中 2 个商品（1、3），「苹果」命中 2 个（1、2）；
        // 同计数按关键词字典序 → 苹果 在 手机 前？按 Unicode：苹(0x82F9) < 手(0x624B)? 手=0x624B < 苹=0x82F9 → 手机 在前
        assert_eq!(out.len(), 2);
        let mobile = out
            .iter()
            .find(|s| s.keyword.as_deref() == Some("手机"))
            .unwrap();
        assert_eq!(mobile.count, Some(2));
        let apple = out
            .iter()
            .find(|s| s.keyword.as_deref() == Some("苹果"))
            .unwrap();
        assert_eq!(apple.count, Some(2));
        assert!(out.iter().all(|s| s.r#type.as_deref() == Some("search")));
    }

    #[test]
    fn suggestions_take_top_ten_and_ignore_blank_tokens() {
        let mut products = Vec::new();
        for i in 0..15 {
            products.push((i, format!("商品{i}"), Some(format!("关键词{i} 额外"))));
        }
        let out = build_guess_suggestions(&products, "关键词");
        assert_eq!(out.len(), 10);
        assert!(out.iter().all(|s| s.count == Some(1)));
        // 空 keywords / 无语义 token 不产生候选
        let out = build_guess_suggestions(&[(1, "A".into(), None)], "A");
        assert!(out.is_empty());
    }

    #[test]
    fn record_keyword_normalize_bounds() {
        assert!(normalize_record_keyword(None).is_none());
        assert!(normalize_record_keyword(Some("   ")).is_none());
        assert!(normalize_record_keyword(Some("5")).is_none());
        assert_eq!(
            normalize_record_keyword(Some(" 无线耳机 ")),
            Some("无线耳机".to_string())
        );
        // 30 字收、31 字整词拒绝（不截断）
        assert!(normalize_record_keyword(Some(&"词".repeat(30))).is_some());
        assert!(normalize_record_keyword(Some(&"词".repeat(31))).is_none());
    }

    #[test]
    fn recommend_limit_clamps_1_to_24() {
        assert_eq!(clamp_recommend_limit(-3), 1);
        assert_eq!(clamp_recommend_limit(0), 1);
        assert_eq!(clamp_recommend_limit(12), 12);
        assert_eq!(clamp_recommend_limit(100), 24);
    }

    #[test]
    fn merge_orders_sources_badges_and_dedups_case_insensitive() {
        let history = vec!["耳机".to_string(), "Phone".to_string()];
        let out = merge_recommend_words(
            &history,
            // 耳机=历史本身排除；PHONE 与历史大小写不敏感排除
            vec!["耳机".into(), "PHONE".into(), "耳机套".into()],
            // 耳机套与 personal 重复，先到保留 personal 无角标
            vec!["耳机套".into(), "充电宝".into()],
            vec!["充电宝".into(), "保温杯".into()],
            12,
        );
        assert_eq!(
            out,
            vec![
                RecommendWord {
                    text: "耳机套".into(),
                    badge: None,
                    source: "personal".into(),
                },
                RecommendWord {
                    text: "充电宝".into(),
                    badge: Some("热".into()),
                    source: "hot".into(),
                },
                RecommendWord {
                    text: "保温杯".into(),
                    badge: Some("新品".into()),
                    source: "new".into(),
                },
            ]
        );
    }

    #[test]
    fn merge_respects_limit_and_skips_blank_or_overlong() {
        let out = merge_recommend_words(
            &[],
            vec!["  ".into(), "词".repeat(31)],
            vec!["甲".into(), "乙".into(), "丙".into()],
            vec!["丁".into()],
            2,
        );
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].text, "甲");
        assert_eq!(out[1].text, "乙");
    }

    #[test]
    fn count_keyword_tokens_ranks_by_product_frequency() {
        let list = vec![
            Some("无线 耳机，降噪".to_string()),
            Some("无线 音箱 5".to_string()),
            Some("无线 无线 WIRELESS".to_string()),
            Some("wireless 耳机".to_string()),
            None,
            Some("".to_string()),
        ];
        let out = count_keyword_tokens(&list, 10);
        // 无线 3 个商品居首；耳机/wireless(大小写合并保留首现 WIRELESS) 各 2；
        // 单数字 5 被跳过；同商品重复词只计一次
        assert_eq!(out[0], "无线");
        assert!(out.contains(&"耳机".to_string()));
        assert!(out.contains(&"WIRELESS".to_string()));
        assert!(!out.contains(&"5".to_string()));
        assert_eq!(count_keyword_tokens(&list, 1), vec!["无线".to_string()]);
    }

    #[test]
    fn recommend_dto_defaults_and_camel_case() {
        let dto: RecommendSearchWordsDTO =
            serde_json::from_str(r#"{"history":["耳机"],"useHot":false}"#).unwrap();
        assert_eq!(dto.history, vec!["耳机".to_string()]);
        assert_eq!(dto.limit, None);
        assert_eq!(dto.use_personal, None);
        assert_eq!(dto.use_hot, Some(false));
        assert_eq!(dto.use_new, None);
        let dto: RecommendSearchWordsDTO = serde_json::from_str("{}").unwrap();
        assert!(dto.history.is_empty());
        // personal 无角标时序列化省略 badge 字段（前端 badge? 可选）
        let word = RecommendWord {
            text: "耳机套".into(),
            badge: None,
            source: "personal".into(),
        };
        assert_eq!(
            serde_json::to_string(&word).unwrap(),
            r#"{"text":"耳机套","source":"personal"}"#
        );
    }
}
