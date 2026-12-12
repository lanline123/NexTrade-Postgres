//! SEO 域（content::seo）仓储：`category` / `product` / `article` / `brand`。
//!
//! 列名严格对齐权威 schema `java/database/pure.sql`
//! （`python tools/schema_parser.py --table <表名>` 核对）：
//! - `category`：`category_id` / `category_name` / `seo_identification` / `is_show`
//! - `product`：`product_id` / `product_sn` / `product_name` / `seo_identification` /
//!   `last_update` / `pic_url` / `product_status` / `is_delete` / `brand_id`
//! - `article`：`article_id` / `article_title` / `add_time` / `is_show`
//! - `brand`：`brand_id` / `brand_name` / `is_show`
//!
//! 查询统一使用运行时 `sqlx::query_as`（**不使用 `query!` 宏**，本机无
//! `DATABASE_URL`），并按 Java 的 `select(...)` 投影只取必要列
//! （不 `SELECT *`，避免为站点地图接口拉取 `product` 的 81 列 / `content` 大字段）。
//!
//! **排序口径**：Java 侧这些 `selectList` 都**没有 ORDER BY**（InnoDB 按主键
//! 顺序返回）。这里显式写成 `ORDER BY <主键> ASC` 使结果确定，语义与 InnoDB
//! 的实际返回一致（与 `repo/pc.rs` 同口径）；站点地图输出顺序不影响前端。
//!
//! 本仓储只做「查」，所有写入（SEO 标识批量生成）依赖未迁移的翻译服务，
//! 见 `crates/services/src/seo.rs` 的模块说明——**不提供伪造的写入方法**。

use sqlx::PgPool;
use nextrade_core::{Error, Result};

// ——————————————————————————————————————————————
// 行投影（对应 Java `LambdaQueryWrapper#select(...)`）
// ——————————————————————————————————————————————

/// `getSitemapProducts` 的行投影（Java `select(productSn, productName,
/// seoIdentification, lastUpdate, picUrl)`）。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SitemapProductRow {
    /// `product.product_sn`
    pub product_sn: String,
    /// `product.product_name`
    pub product_name: String,
    /// `product.seo_identification`（可为 NULL）
    pub seo_identification: Option<String>,
    /// `product.last_update`（秒级时间戳，Java 侧 `Long` 原样回传）
    pub last_update: i32,
    /// `product.pic_url`
    pub pic_url: String,
}

/// `getSitemapCategories` 的行投影（Java `select(categoryId, categoryName,
/// seoIdentification)`）。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SitemapCategoryRow {
    /// `category.category_id`
    pub category_id: i32,
    /// `category.category_name`
    pub category_name: String,
    /// `category.seo_identification`（可为 NULL）
    pub seo_identification: Option<String>,
}

/// `getSitemapArticles` 的行投影（Java `select(articleId, articleTitle, addTime)`）。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SitemapArticleRow {
    /// `article.article_id`
    pub article_id: i32,
    /// `article.article_title`
    pub article_title: String,
    /// `article.add_time`（秒级时间戳）
    pub add_time: i32,
}

/// `getSitemapBrands` 第二步的行投影（Java `select(brandId, brandName)`）。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SitemapBrandRow {
    /// `brand.brand_id`
    pub brand_id: i32,
    /// `brand.brand_name`
    pub brand_name: String,
}

// ——————————————————————————————————————————————
// 仓储
// ——————————————————————————————————————————————


/// 内容排查候选行（商品/分类/文章统一投影）。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SeoIssueCandidateRow {
    pub object_id: i32,
    pub name: String,
    pub image: Option<String>,
    pub sn: Option<String>,
    pub seo_identification: Option<String>,
    pub seo_title: Option<String>,
    pub keywords: Option<String>,
    pub description: Option<String>,
    /// 同类型可索引范围内有效标题是否重复（EXISTS 判定）
    pub duplicate_title: bool,
}

/// SEO 域仓储。
#[derive(Clone)]
pub struct SeoRepository {
    pool: PgPool,
}

impl SeoRepository {
    /// 构造仓储。
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 暴露连接池（供服务层做事务编排）。
    #[must_use]
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    // ————————————————————— category —————————————————————

    /// 按 `seo_identification` 查分类 ID（对应 Java
    /// `SeoServiceImpl#getCategoryIdBySeoLink`：
    /// `eq(Category::getSeoIdentification, seoIdentification).last("LIMIT 1")`）。
    ///
    /// 返回 `None` ⇔ Java 的 `selectOne(...) == null`（随后 Java 会走
    /// Redis 兜底查询，该兜底未迁移，见服务层）。
    pub async fn find_category_id_by_seo_identification(
        &self,
        seo_identification: &str,
    ) -> Result<Option<i32>> {
        let row: Option<(i32,)> = sqlx::query_as(
            "SELECT category_id FROM category WHERE seo_identification = $1 LIMIT 1",
        )
        .bind(seo_identification)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.map(|(category_id,)| category_id))
    }

    /// 站点地图-分类（对应 Java `getSitemapCategories`：
    /// `eq(Category::getIsShow, 1)` + 投影三列）。
    pub async fn find_sitemap_categories(&self) -> Result<Vec<SitemapCategoryRow>> {
        sqlx::query_as::<_, SitemapCategoryRow>(
            "SELECT category_id, category_name, seo_identification FROM category WHERE is_show = 1 ORDER BY category_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// `seo_identification` 为 NULL 或空串且名称非空的分类（SEO 批量生成）。
    pub async fn find_categories_missing_seo(&self) -> Result<Vec<(i32, String)>> {
        sqlx::query_as(
            "SELECT category_id, category_name FROM category \
             WHERE (seo_identification IS NULL OR seo_identification = '') \
               AND category_name IS NOT NULL AND category_name <> '' \
             ORDER BY category_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 已占用的分类 SEO 标识集（批量生成去重，避免反查 LIMIT 1 歧义）。
    pub async fn existing_category_seo_slugs(&self) -> Result<Vec<String>> {
        sqlx::query_scalar(
            "SELECT seo_identification FROM category \
             WHERE seo_identification IS NOT NULL AND seo_identification <> ''",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 已占用的商品 SEO 标识集（批量生成去重）。
    pub async fn existing_product_seo_slugs(&self) -> Result<Vec<String>> {
        sqlx::query_scalar(
            "SELECT seo_identification FROM product \
             WHERE seo_identification IS NOT NULL AND seo_identification <> ''",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 回写分类 SEO 标识（仅当仍为空，防并发覆盖人工填写）。
    pub async fn update_category_seo(&self, category_id: i32, seo: &str) -> Result<u64> {
        let res = sqlx::query(
            "UPDATE category SET seo_identification = $1 WHERE category_id = $2 \
             AND (seo_identification IS NULL OR seo_identification = '')",
        )
            .bind(seo)
            .bind(category_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(res.rows_affected())
    }

    /// `seo_identification` 为 NULL 或空串且名称非空的商品（SEO 批量生成）。
    pub async fn find_products_missing_seo(&self) -> Result<Vec<(i32, String)>> {
        sqlx::query_as(
            "SELECT product_id, product_name FROM product \
             WHERE (seo_identification IS NULL OR seo_identification = '') \
               AND product_name IS NOT NULL AND product_name <> '' \
             ORDER BY product_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 回写商品 SEO 标识（仅当仍为空，防并发覆盖人工填写）。
    pub async fn update_product_seo(&self, product_id: i32, seo: &str) -> Result<u64> {
        let res = sqlx::query(
            "UPDATE product SET seo_identification = $1 WHERE product_id = $2 \
             AND (seo_identification IS NULL OR seo_identification = '')",
        )
            .bind(seo)
            .bind(product_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(res.rows_affected())
    }

    // ————————————————————— product —————————————————————

    /// 站点地图-商品（对应 Java \"getSitemapProducts\"：
    /// `eq(Product::getProductStatus, 1).eq(Product::getIsDelete, 0)`
    /// + 投影五列）。
    pub async fn find_sitemap_products(&self) -> Result<Vec<SitemapProductRow>> {
        sqlx::query_as::<_, SitemapProductRow>(
            "SELECT product_sn, product_name, seo_identification, last_update, pic_url FROM product WHERE product_status = 1 AND is_delete = 0 ORDER BY product_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 有「上架且未删除」商品关联的品牌 ID（对应 Java \"getSitemapBrands\" 第一步：
    /// `eq(productStatus, 1).eq(isDelete, 0).isNotNull(brandId).ne(brandId, 0)`
    /// + `select(brandId).groupBy(brandId)` + `distinct()`）。
    ///
    /// \"brand_id\" 在 schema 中为 `NOT NULL`，Java 仍显式加了 \"isNotNull\"，
    /// 此处逐字保留（若有 \"NULL\" 也不会被 `brand_id <> 0` 意外命中）。
    /// Java 侧 `selectList(...).map(...).distinct()` 与 `GROUP BY` 等价，这里
    /// 只发 `GROUP BY` 查询并直接得到去重结果。
    pub async fn find_active_brand_ids(&self) -> Result<Vec<i32>> {
        let rows: Vec<(i32,)> = sqlx::query_as(
            "SELECT brand_id FROM product WHERE product_status = 1 AND is_delete = 0 AND brand_id IS NOT NULL AND brand_id <> 0 GROUP BY brand_id ORDER BY brand_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(rows.into_iter().map(|(brand_id,)| brand_id).collect())
    }

    // ————————————————————— article —————————————————————

    /// 站点地图-文章（对应 Java `getSitemapArticles`：
    /// `eq(Article::getIsShow, 1)` + 投影三列）。
    ///
    /// `is_show` 在 schema 中可为 `NULL`，SQL 的 `is_show = 1` 与 Java
    /// MyBatis-Plus 生成的 `is_show = 1` 一致（`NULL` 行不命中）。
    pub async fn find_sitemap_articles(&self) -> Result<Vec<SitemapArticleRow>> {
        sqlx::query_as::<_, SitemapArticleRow>(
            "SELECT article_id, article_title, add_time FROM article WHERE is_show = 1 ORDER BY article_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    // ————————————————————— brand —————————————————————

    /// 按品牌 ID 批量取「显示中」品牌（对应 Java \"getSitemapBrands\" 第二步：
    /// `in(Brand::getBrandId, activeBrandIds).eq(Brand::getIsShow, 1)`
    /// + `select(brandId, brandName)`）。
    ///
    /// \"ids\" 为空时 Java 不会下发 SQL（服务层已提前返回空表），这里同样返回空表。
    pub async fn find_shown_brands_by_ids(&self, ids: &[i32]) -> Result<Vec<SitemapBrandRow>> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = std::iter::repeat_n("?", ids.len())
            .collect::<Vec<_>>()
            .join(",");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT brand_id, brand_name FROM brand WHERE brand_id IN ({placeholders}) AND is_show = 1 ORDER BY brand_id ASC"
        ));
        let mut q = sqlx::query_as::<_, SitemapBrandRow>(&sql);
        for id in ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }
    // ————————————————— 收录检查 / 内容排查（v6.0.1） —————————————————

    /// 批量读 config 值（`biz_code → biz_val`，缺行不入 map）。
    pub async fn find_config_vals(
        &self,
        codes: &[&str],
    ) -> Result<std::collections::HashMap<String, String>> {
        if codes.is_empty() {
            return Ok(std::collections::HashMap::new());
        }
        let ph = vec!["?"; codes.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT biz_code, biz_val FROM config WHERE is_del = 0 AND biz_code IN ({ph})"
        ));
        let mut q = sqlx::query_as::<_, (String, Option<String>)>(&sql);
        for code in codes {
            q = q.bind(*code);
        }
        Ok(q.fetch_all(&self.pool)
            .await
            .map_err(map_err)?
            .into_iter()
            .filter_map(|(k, v)| v.map(|v| (k, v)))
            .collect())
    }

    /// 可索引计数：商品（上架未删）/ 分类（显示）/ 文章（显示）/
    /// 品牌（显示且有上架商品，与 sitemap 口径一致）。
    pub async fn indexable_counts(&self) -> Result<(i64, i64, i64, i64)> {
        let row: (i64, i64, i64, i64) = sqlx::query_as(
            "SELECT \
             (SELECT COUNT(*) FROM product WHERE product_status = 1 AND is_delete = 0), \
             (SELECT COUNT(*) FROM category WHERE is_show = 1), \
             (SELECT COUNT(*) FROM article WHERE is_show = 1), \
             (SELECT COUNT(*) FROM brand b WHERE b.is_show = 1 AND EXISTS \
               (SELECT 1 FROM product p WHERE p.brand_id = b.brand_id \
                AND p.product_status = 1 AND p.is_delete = 0))",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row)
    }

    /// 内容排查候选行：SQL 谓词为精确问题判定的**超集**（too_long 用
    /// char_length > 上限/2 粗筛，显示长度在服务层精确计算），服务层
    /// 再算 issues 并按 issue_type 过滤分页。`keyword` 按名称/SN 模糊。
    ///
    /// 范围 = 可索引对象（与 sitemap 一致）：商品上架未删、分类/文章显示。
    pub async fn issue_candidates(
        &self,
        object_type: &str,
        slug_required: bool,
        keyword: Option<&str>,
    ) -> Result<Vec<SeoIssueCandidateRow>> {
        let kw = keyword.map(str::trim).filter(|s| !s.is_empty());
        let like = kw.map(|k| format!("%{k}%"));
        // 各类型: (表, id列, 名称列, 图片列, sn列, slug列, seo_title列,
        //          keywords列, 描述列, 范围谓词, 有效标题表达式)
        let (table, id, name, image, sn, slug, seo_title, keywords, desc, scope, title_expr) =
            match object_type {
                "category" => (
                    "category", "category_id", "category_name", "NULLIF(category_pic, '')",
                    "NULL::text", "seo_identification", "NULLIF(seo_title, '')",
                    "NULLIF(keywords, '')", "NULLIF(category_desc, '')", "is_show = 1",
                    "COALESCE(NULLIF(btrim(seo_title), ''), btrim(category_name))",
                ),
                "article" => (
                    "article", "article_id", "article_title", "NULLIF(article_thumb, '')",
                    "NULLIF(article_sn, '')", "NULL::text", "NULL::text",
                    "NULLIF(keywords, '')", "NULLIF(description, '')", "is_show = 1",
                    "btrim(article_title)",
                ),
                _ => (
                    "product", "product_id", "product_name",
                    "COALESCE(NULLIF(pic_thumb, ''), NULLIF(pic_url, ''))",
                    "NULLIF(product_sn, '')", "seo_identification", "NULL::text",
                    "NULLIF(keywords, '')", "NULLIF(product_brief, '')",
                    "product_status = 1 AND is_delete = 0", "btrim(product_name)",
                ),
            };
        let slug_pred = if slug_required && object_type != "article" {
            " OR seo_identification IS NULL OR btrim(seo_identification) = ''"
        } else {
            ""
        };
        let kw_pred = if like.is_some() {
            if object_type == "product" {
                " AND (product_name ILIKE ? OR product_sn ILIKE ?)"
            } else {
                // 名称列占位，见下方 format 替换
                " AND __NAME__ ILIKE ?"
            }
        } else {
            ""
        };
        let sql = format!(
            "SELECT {id} AS object_id, {name} AS name, {image} AS image, {sn} AS sn, \
             {slug} AS seo_identification, {seo_title} AS seo_title, \
             {keywords} AS keywords, {desc} AS description, \
             EXISTS (SELECT 1 FROM {table} dup WHERE dup.{scope} \
               AND dup.{id} <> {table}.{id} \
               AND {dup_title} = {title_expr} AND {title_expr} <> '') AS duplicate_title \
             FROM {table} WHERE {scope}{kw_pred} AND ( \
               btrim({name}) = '' \
               OR char_length({title_expr}) > 30 \
               OR {desc} IS NULL OR btrim({desc}) = '' \
               OR char_length(COALESCE({desc}, '')) > 80 \
               OR {keywords} IS NULL OR btrim({keywords}) = ''{slug_pred} \
               OR EXISTS (SELECT 1 FROM {table} dup2 WHERE dup2.{scope} \
                    AND dup2.{id} <> {table}.{id} \
                    AND {dup_title2} = {title_expr} AND {title_expr} <> '') \
             ) ORDER BY {id} DESC",
            dup_title = title_expr.replace(&format!("btrim({name})"), &format!("btrim(dup.{name})"))
                .replace("btrim(seo_title)", "btrim(dup.seo_title)"),
            dup_title2 = title_expr.replace(&format!("btrim({name})"), &format!("btrim(dup2.{name})"))
                .replace("btrim(seo_title)", "btrim(dup2.seo_title)"),
        );
        let sql = sql.replace("__NAME__", name);
        let sql = crate::db::to_pg_placeholders(&sql);
        let mut q = sqlx::query_as::<_, SeoIssueCandidateRow>(&sql);
        if let Some(like) = &like {
            q = q.bind(like.clone());
            if object_type == "product" {
                q = q.bind(like.clone());
            }
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

}

/// SQL 错误 → `nextrade_core::Error`。
fn map_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}