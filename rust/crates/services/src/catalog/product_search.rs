//! 商品关键词联想服务（`catalog/product_search`，1 个前台接口）。
//!
//! 对应原 Java `ProductSearchServiceImpl#searchGuess(String keyword)`（295-363 行），
//! 供 `SearchGuessController#getSearchGuessList`（`GET /api/search/searchGuess/index`）
//! 使用。
//!
//! 流程见 [`nextrade_core::models::catalog::product_search`] 模块头；
//! 本层只做「归一化 → 查商品 → 组装联想」。
//!
//! # 偏差
//!
//! - 中文分词：Java 用 HanLP `TokenizerEngine`；本工作区无分词依赖，按空白切分
//!   （近似实现，见模型层模块头）。
//! - 无 ES 参与（Java 该接口为纯 MySQL 查询，无偏差）。
//! - 商品名/关键词未做 `translatePackage` 翻译（同其它已迁移特性）。
//!
//! # 搜索热词聚合【我方新增】
//!
//! [`ProductSearchService::record_search`] 记录搜索词聚合计数；
//! [`ProductSearchService::recommend`] 三来源推荐：personal（逐历史词
//! 复用联想链）→ hot（全站热词，badge 热）→ new（新品词，badge 新品），
//! 去重合并在 core 纯函数。历史只由前端随请求传入，不落库绑用户。

use std::sync::Arc;

use nextrade_core::models::catalog::product_search::{
    build_guess_suggestions, clamp_recommend_limit, cut_for_search, merge_recommend_words,
    normalize_guess_keyword, normalize_record_keyword, KeywordSearchListVO, RecommendWord,
};
use nextrade_core::Result;
use nextrade_infrastructure::db::Repositories;

pub struct ProductSearchService {
    repos: Arc<Repositories>,
}

impl ProductSearchService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 搜索关键词联想（`GET /api/search/searchGuess/index?keyword=`）。
    ///
    /// 对应 Java `searchGuess`：
    /// `null` / 空白 / 单数字 → 空列表；否则按商品名多词元 AND 查商品，
    /// 再按 `keywords` 双向包含统计，取计数 Top 10。
    pub async fn search_guess(&self, keyword: Option<&str>) -> Result<Vec<KeywordSearchListVO>> {
        let Some(keyword) = normalize_guess_keyword(keyword) else {
            return Ok(Vec::new());
        };
        let tokens = cut_for_search(&keyword);
        if tokens.is_empty() {
            return Ok(Vec::new());
        }
        let products = self
            .repos.catalog.product_search
            .find_by_name_tokens(&tokens)
            .await?;
        let rows: Vec<(i32, String, Option<String>)> = products
            .into_iter()
            .map(|p| (p.product_id, p.product_name, p.keywords))
            .collect();
        Ok(build_guess_suggestions(&rows, &keyword))
    }

    /// 记录一次搜索词【我方新增】（`POST /api/search/searchGuess/record`）。
    ///
    /// 归一化（trim、1–30 字、纯单数字拒绝）不通过时静默不记录；
    /// 表不存在时仓储层容错忽略。两种情况接口都返回 `ok(true)`，
    /// 不让记录失败打断用户搜索。
    pub async fn record_search(&self, keyword: Option<&str>) -> Result<()> {
        let Some(keyword) = normalize_record_keyword(keyword) else {
            return Ok(());
        };
        self.repos
            .catalog
            .product_search
            .record_keyword(&keyword)
            .await
    }

    /// 猜你想搜推荐【我方新增】（`POST /api/search/searchGuess/recommend`）。
    ///
    /// 顺序 personal → hot → new，全局大小写不敏感去重并排除历史本身，
    /// `limit` 钳 1–24（合并细节见 core `merge_recommend_words`）。
    /// personal 逐历史词复用联想链（`find_by_name_tokens` +
    /// `build_guess_suggestions`），历史最多取前 10 条参与联想
    /// （与前端 historyCount 上限对齐，防请求放大查询）；
    /// hot/new 多取 `history.len()` 条补偿去重/排除的损耗。
    pub async fn recommend(
        &self,
        history: Vec<String>,
        limit: i64,
        use_personal: bool,
        use_hot: bool,
        use_new: bool,
    ) -> Result<Vec<RecommendWord>> {
        let limit = clamp_recommend_limit(limit);
        // 历史封顶 50 条参与排除/补偿计算，防超大请求放大（前端上限 10）。
        let history: Vec<String> = history.into_iter().take(50).collect();
        let repo = &self.repos.catalog.product_search;

        let mut personal: Vec<String> = Vec::new();
        if use_personal {
            for word in history.iter().take(10) {
                if personal.len() >= limit {
                    break;
                }
                let Some(keyword) = normalize_guess_keyword(Some(word)) else {
                    continue;
                };
                let tokens = cut_for_search(&keyword);
                if tokens.is_empty() {
                    continue;
                }
                let products = repo.find_by_name_tokens(&tokens).await?;
                let rows: Vec<(i32, String, Option<String>)> = products
                    .into_iter()
                    .map(|p| (p.product_id, p.product_name, p.keywords))
                    .collect();
                for suggestion in build_guess_suggestions(&rows, &keyword) {
                    if let Some(word) = suggestion.keyword {
                        personal.push(word);
                    }
                }
            }
        }

        // personal 已填满时不再查 hot/new（合并结果不会再变）。
        let filled =
            merge_recommend_words(&history, personal.clone(), Vec::new(), Vec::new(), limit).len()
                >= limit;
        let fetch = (limit + history.len()) as i64;
        let hot = if use_hot && !filled {
            repo.hot_keywords(fetch).await?
        } else {
            Vec::new()
        };
        let new = if use_new && !filled {
            repo.new_product_keywords(fetch as usize).await?
        } else {
            Vec::new()
        };

        Ok(merge_recommend_words(&history, personal, hot, new, limit))
    }
}

#[cfg(test)]
mod tests {
    use nextrade_core::models::catalog::product_search::{
        build_guess_suggestions, clamp_recommend_limit, cut_for_search, merge_recommend_words,
        normalize_guess_keyword, normalize_record_keyword,
    };

    /// 服务层入口的三段前置判断（与 Java `searchGuess` 前 10 行一一对应）：
    /// 归一化失败 / 无词元时不应触达数据库。
    #[test]
    fn entry_short_circuits_without_query() {
        assert!(normalize_guess_keyword(None).is_none());
        assert!(normalize_guess_keyword(Some(" ")).is_none());
        assert!(normalize_guess_keyword(Some("3")).is_none());
        let keyword = normalize_guess_keyword(Some(" 手机 ")).unwrap();
        assert_eq!(cut_for_search(&keyword), vec!["手机"]);
    }

    #[test]
    fn end_to_end_suggestion_shape_matches_java() {
        let products = vec![
            (1, "苹果手机".to_string(), Some("苹果 手机".to_string())),
            (2, "苹果耳机".to_string(), Some("苹果 耳机".to_string())),
        ];
        let out = build_guess_suggestions(&products, "苹果手机");
        // 命中「苹果」2 个商品、「手机」1 个
        assert_eq!(out[0].keyword.as_deref(), Some("苹果"));
        assert_eq!(out[0].count, Some(2));
        assert_eq!(out[0].r#type.as_deref(), Some("search"));
        assert_eq!(out[1].keyword.as_deref(), Some("手机"));
        assert_eq!(out[1].count, Some(1));
    }

    /// record 入口前置判断：归一化不通过不触达数据库（静默不记录）。
    #[test]
    fn record_short_circuits_on_invalid_keyword() {
        assert!(normalize_record_keyword(None).is_none());
        assert!(normalize_record_keyword(Some(" ")).is_none());
        assert!(normalize_record_keyword(Some("8")).is_none());
        assert!(normalize_record_keyword(Some(&"词".repeat(31))).is_none());
        assert_eq!(
            normalize_record_keyword(Some(" 充电宝 ")),
            Some("充电宝".to_string())
        );
    }

    /// recommend 合并口径（服务层组装顺序）：personal 排除历史本身、
    /// hot/new 依次补位带角标，limit 钳制后截断。
    #[test]
    fn recommend_merge_order_and_clamp() {
        let history = vec!["耳机".to_string()];
        let out = merge_recommend_words(
            &history,
            vec!["耳机".into(), "耳机套".into()],
            vec!["充电宝".into()],
            vec!["保温杯".into()],
            clamp_recommend_limit(100),
        );
        let texts: Vec<(&str, Option<&str>, &str)> = out
            .iter()
            .map(|w| (w.text.as_str(), w.badge.as_deref(), w.source.as_str()))
            .collect();
        assert_eq!(
            texts,
            vec![
                ("耳机套", None, "personal"),
                ("充电宝", Some("热"), "hot"),
                ("保温杯", Some("新品"), "new"),
            ]
        );
    }
}
