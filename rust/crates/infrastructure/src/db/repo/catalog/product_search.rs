//! 商品关键词联想仓储（`catalog/product_search`）。
//!
//! 对应原 Java `ProductSearchServiceImpl#searchGuess` 中的：
//!
//! ```java
//! queryWrapper.select(productName, keywords, productId);
//! queryWrapper.eq(Product::getIsDelete, 0);
//! queryWrapper.and(w -> { for (kw : keywordsArr) w.like(Product::getProductName, kw); });
//! productMapper.selectList(queryWrapper);
//! ```
//!
//! 即：`is_delete = 0` 且 `product_name ILIKE %词元1% AND ... AND %词元n%`。
//! 全部 SQL 为运行时 `sqlx::query_as` / `QueryBuilder`（禁止 `query!` 宏）。
//!
//! # 搜索热词聚合【我方新增】
//!
//! `search_keyword_stat`（迁移 097）记录/热词查询与新品词频查询。
//! 迁移未跑的客户实例表不存在：对 `undefined_table`（42P01）容错——
//! 记录静默忽略、热词返回空，避免接口 500；其它数据库错误照常上抛。

use sqlx::PgPool;
use sqlx::{Postgres, QueryBuilder};

use nextrade_core::models::catalog::product_search::count_keyword_tokens;
use nextrade_core::{Error, Result};

/// 联想候选商品投影（Java 只 select `product_name, keywords, product_id`）。
#[derive(Debug, Clone, Default, sqlx::FromRow)]
pub struct GuessProductRow {
    pub product_id: i32,
    pub product_name: String,
    pub keywords: Option<String>,
}

#[derive(Clone)]
pub struct ProductSearchRepository {
    pool: PgPool,
}

impl ProductSearchRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 按商品名多词元 AND 模糊匹配（Java `searchGuess` 的商品查询，无 LIMIT）。
    pub async fn find_by_name_tokens(&self, tokens: &[String]) -> Result<Vec<GuessProductRow>> {
        if tokens.is_empty() {
            return Ok(Vec::new());
        }
        // 渠道可见性（我方新增，论坛帖 507800）：搜索联想是线上口径，
        // 排除「仅 POS 线下」（sale_channel = 2）。
        let mut qb = QueryBuilder::<Postgres>::new(
            "SELECT product_id, product_name, keywords FROM product WHERE is_delete = 0 AND sale_channel <> 2",
        );
        for token in tokens {
            qb.push(" AND product_name ILIKE ");
            qb.push_bind(format!("%{token}%"));
        }
        qb.push(" ORDER BY product_id ASC");
        qb.build_query_as::<GuessProductRow>()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 记录一次搜索词【我方新增】：upsert 计数 +1 并刷新最近搜索时间。
    ///
    /// 调用方（服务层）已归一化；表不存在（迁移 097 未跑）时静默忽略。
    pub async fn record_keyword(&self, keyword: &str) -> Result<()> {
        let result = sqlx::query(
            "INSERT INTO search_keyword_stat (keyword, search_count, last_searched_at) \
             VALUES ($1, 1, EXTRACT(EPOCH FROM now())::bigint) \
             ON CONFLICT (keyword) DO UPDATE SET \
                 search_count = search_keyword_stat.search_count + 1, \
                 last_searched_at = EXTRACT(EPOCH FROM now())::bigint",
        )
        .bind(keyword)
        .execute(&self.pool)
        .await;
        match result {
            Ok(_) => Ok(()),
            Err(e) if is_undefined_table(&e) => Ok(()),
            Err(e) => Err(map_err(e)),
        }
    }

    /// 全站热词【我方新增】：按搜索次数、最近搜索时间降序取前 `limit`。
    ///
    /// 表不存在（迁移 097 未跑）时返回空列表。
    pub async fn hot_keywords(&self, limit: i64) -> Result<Vec<String>> {
        let result = sqlx::query_scalar::<_, String>(
            "SELECT keyword FROM search_keyword_stat \
             WHERE search_count > 0 \
             ORDER BY search_count DESC, last_searched_at DESC, keyword ASC \
             LIMIT $1",
        )
        .bind(limit.max(0))
        .fetch_all(&self.pool)
        .await;
        match result {
            Ok(words) => Ok(words),
            Err(e) if is_undefined_table(&e) => Ok(Vec::new()),
            Err(e) => Err(map_err(e)),
        }
    }

    /// 新品词【我方新增】：`is_new = 1`、未删除、线上渠道商品的
    /// `keywords` 拆词后按含词商品数取词频前 `limit`。
    ///
    /// 扫描上限 1000 个新品（`product_id` 降序近似最新），拆词计数在
    /// Rust 侧纯函数 [`count_keyword_tokens`] 完成。
    pub async fn new_product_keywords(&self, limit: usize) -> Result<Vec<String>> {
        let result = sqlx::query_scalar::<_, Option<String>>(
            "SELECT keywords FROM product \
             WHERE is_new = 1 AND is_delete = 0 AND sale_channel <> 2 \
               AND keywords IS NOT NULL AND keywords <> '' \
             ORDER BY product_id DESC LIMIT 1000",
        )
        .fetch_all(&self.pool)
        .await;
        match result {
            Ok(list) => Ok(count_keyword_tokens(&list, limit)),
            Err(e) if is_undefined_table(&e) => Ok(Vec::new()),
            Err(e) => Err(map_err(e)),
        }
    }
}

/// 是否为 PostgreSQL `undefined_table`（42P01）：迁移未跑时容错判定。
fn is_undefined_table(e: &sqlx::Error) -> bool {
    matches!(
        e,
        sqlx::Error::Database(db) if db.code().as_deref() == Some("42P01")
    )
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => Error::NotFound("商品不存在".into()),
        other => Error::Database(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_query_binds_each_token() {
        let mut qb = QueryBuilder::<Postgres>::new(
            "SELECT product_id, product_name, keywords FROM product WHERE is_delete = 0",
        );
        for token in ["苹果", "手机"] {
            qb.push(" AND product_name ILIKE ");
            qb.push_bind(format!("%{token}%"));
        }
        let sql = qb.sql().to_string();
        qb.build();
        assert!(sql.contains("is_delete = 0"));
        assert_eq!(sql.matches("product_name ILIKE $").count(), 2);
        assert!(!sql.contains("苹果"), "ILIKE 值必须走绑定参数");
    }

    #[test]
    fn undefined_table_tolerance_only_matches_42p01() {
        // 非数据库错误不容错，照常上抛（42P01 本体需真实 PG 错误构造，
        // 由 is_undefined_table 的 code 比对保证，此处守住不误吞）。
        assert!(!is_undefined_table(&sqlx::Error::RowNotFound));
        assert!(!is_undefined_table(&sqlx::Error::PoolClosed));
    }
}
