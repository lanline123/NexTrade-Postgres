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
    pub seo_description: Option<String>,
    pub keywords: Option<String>,
    /// 有效描述（seo_description 或对象描述字段）
    pub description: Option<String>,
    /// 同类型可索引范围内有效标题是否重复（EXISTS 判定）
    pub duplicate_title: bool,
}

/// 对象级 SEO 行（objectSeo 读 / saveObjectSeo 写后回读）。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct ObjectSeoRow {
    pub object_id: i32,
    pub name: String,
    pub sn: Option<String>,
    pub seo_title: Option<String>,
    pub seo_description: Option<String>,
    pub seo_identification: Option<String>,
    pub keywords: Option<String>,
    /// 对象自有描述字段（product_brief / category_desc / article.description）
    pub description: Option<String>,
}

/// 对象类型 → 表/列映射（内容检查与对象级 SEO 共用）。
/// `desc_fallback` 为对象自有描述列；有效描述 =
/// `COALESCE(NULLIF(btrim(seo_description),''), NULLIF(btrim(<fallback>),''))`，
/// 有效标题 = `COALESCE(NULLIF(btrim(seo_title),''), btrim(<name>))`。
struct ObjectColumns {
    table: &'static str,
    id: &'static str,
    name: &'static str,
    image: &'static str,
    sn: &'static str,
    slug: &'static str,
    keywords: &'static str,
    desc_fallback: &'static str,
    scope_cols: &'static [&'static str],
}

fn object_columns(object_type: &str) -> ObjectColumns {
    match object_type {
        "category" => ObjectColumns {
            table: "category",
            id: "category_id",
            name: "category_name",
            image: "NULLIF(category_pic, '')",
            sn: "NULL::text",
            slug: "seo_identification",
            keywords: "NULLIF(keywords, '')",
            desc_fallback: "category_desc",
            scope_cols: &["is_show = 1"],
        },
        "article" => ObjectColumns {
            table: "article",
            id: "article_id",
            name: "article_title",
            image: "NULLIF(article_thumb, '')",
            sn: "NULLIF(article_sn, '')",
            slug: "NULL::text",
            keywords: "NULLIF(keywords, '')",
            desc_fallback: "description",
            scope_cols: &["is_show = 1"],
        },
        _ => ObjectColumns {
            table: "product",
            id: "product_id",
            name: "product_name",
            image: "COALESCE(NULLIF(pic_thumb, ''), NULLIF(pic_url, ''))",
            sn: "NULLIF(product_sn, '')",
            slug: "seo_identification",
            keywords: "NULLIF(keywords, '')",
            desc_fallback: "product_brief",
            scope_cols: &["product_status = 1", "is_delete = 0"],
        },
    }
}

impl ObjectColumns {
    /// 有效标题表达式（`prefix` 为表别名前缀，如 `dup.`，空串为本表）。
    fn title_expr(&self, prefix: &str) -> String {
        format!(
            "COALESCE(NULLIF(btrim({prefix}seo_title), ''), btrim({prefix}{}))",
            self.name
        )
    }
    /// 可索引范围谓词（`prefix` 为表别名前缀，逐列加前缀防 dup 子查询
    /// 未限定列误绑外层表）。
    fn scope_expr(&self, prefix: &str) -> String {
        self.scope_cols
            .iter()
            .map(|col| format!("{prefix}{col}"))
            .collect::<Vec<_>>()
            .join(" AND ")
    }
    /// 有效描述表达式。
    fn desc_expr(&self) -> String {
        format!(
            "COALESCE(NULLIF(btrim(seo_description), ''), NULLIF(btrim({}), ''))",
            self.desc_fallback
        )
    }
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

    /// 保存 config 值（事务内先删后插，同 deposit_setting 口径；
    /// TDK 模板域 seoSiteName/seoShareImage/seoTemplates 落此）。
    pub async fn upsert_config_vals(&self, pairs: &[(String, String)]) -> Result<()> {
        if pairs.is_empty() {
            return Ok(());
        }
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        let now = nextrade_common::utils::now_seconds();
        for (code, value) in pairs {
            sqlx::query("DELETE FROM config WHERE biz_code = $1")
                .bind(code)
                .execute(&mut *tx)
                .await
                .map_err(map_err)?;
            sqlx::query(
                "INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name, \
                 update_time, update_by_id, update_by_name, is_del) \
                 VALUES ($1, $2, $3, 0, 'system', $4, 0, 'system', 0)",
            )
            .bind(code)
            .bind(value)
            .bind(now)
            .bind(now)
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
        }
        tx.commit().await.map_err(map_err)?;
        Ok(())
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
    /// 再算 issues 落 seo_issue 表。范围 = 可索引对象（与 sitemap
    /// 一致）：商品上架未删、分类/文章显示。
    pub async fn issue_candidates(
        &self,
        object_type: &str,
        slug_required: bool,
    ) -> Result<Vec<SeoIssueCandidateRow>> {
        let c = object_columns(object_type);
        let slug_pred = if slug_required && object_type != "article" {
            " OR seo_identification IS NULL OR btrim(seo_identification) = ''"
        } else {
            ""
        };
        let sql = format!(
            "SELECT {id} AS object_id, {name} AS name, {image} AS image, {sn} AS sn, \
             {slug} AS seo_identification, NULLIF(seo_title, '') AS seo_title, \
             NULLIF(seo_description, '') AS seo_description, \
             {keywords} AS keywords, {desc} AS description, \
             EXISTS (SELECT 1 FROM {table} dup WHERE {dup_scope} \
               AND dup.{id} <> {table}.{id} \
               AND {dup_title} = {title} AND {title} <> '') AS duplicate_title \
             FROM {table} WHERE {scope} AND ( \
               {title} = '' \
               OR char_length({title}) > 30 \
               OR {desc} IS NULL \
               OR char_length(COALESCE({desc}, '')) > 80 \
               OR {keywords} IS NULL{slug_pred} \
               OR EXISTS (SELECT 1 FROM {table} dup2 WHERE {dup2_scope} \
                    AND dup2.{id} <> {table}.{id} \
                    AND {dup2_title} = {title} AND {title} <> '') \
             ) ORDER BY {id} DESC",
            id = c.id,
            name = c.name,
            image = c.image,
            sn = c.sn,
            slug = c.slug,
            keywords = c.keywords,
            desc = c.desc_expr(),
            table = c.table,
            scope = c.scope_expr(""),
            title = c.title_expr(""),
            dup_title = c.title_expr("dup."),
            dup2_title = c.title_expr("dup2."),
            dup_scope = c.scope_expr("dup."),
            dup2_scope = c.scope_expr("dup2."),
        );
        sqlx::query_as::<_, SeoIssueCandidateRow>(&sql)
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 单对象候选行（对象保存后单点刷新用）：不限问题谓词，只限可索引
    /// 范围；返回 `None` = 对象不存在或不在可索引范围（刷新即清标记）。
    pub async fn issue_candidate_one(
        &self,
        object_type: &str,
        object_id: i32,
    ) -> Result<Option<SeoIssueCandidateRow>> {
        let c = object_columns(object_type);
        let sql = format!(
            "SELECT {id} AS object_id, {name} AS name, {image} AS image, {sn} AS sn, \
             {slug} AS seo_identification, NULLIF(seo_title, '') AS seo_title, \
             NULLIF(seo_description, '') AS seo_description, \
             {keywords} AS keywords, {desc} AS description, \
             EXISTS (SELECT 1 FROM {table} dup WHERE {dup_scope} \
               AND dup.{id} <> {table}.{id} \
               AND {dup_title} = {title} AND {title} <> '') AS duplicate_title \
             FROM {table} WHERE {scope} AND {id} = $1",
            id = c.id,
            name = c.name,
            image = c.image,
            sn = c.sn,
            slug = c.slug,
            keywords = c.keywords,
            desc = c.desc_expr(),
            table = c.table,
            scope = c.scope_expr(""),
            title = c.title_expr(""),
            dup_title = c.title_expr("dup."),
            dup_scope = c.scope_expr("dup."),
        );
        sqlx::query_as::<_, SeoIssueCandidateRow>(&sql)
            .bind(object_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 同类型可索引范围内有效标题相同的其他对象 ID（标题变更后刷新
    /// duplicate_title 同伴标记用，封顶 200 防异常数据放大）。
    pub async fn ids_by_effective_title(
        &self,
        object_type: &str,
        title: &str,
        exclude_id: i32,
    ) -> Result<Vec<i32>> {
        let c = object_columns(object_type);
        let sql = format!(
            "SELECT {id} FROM {table} WHERE {scope} AND {id} <> $1 \
             AND {title} = $2 AND $2 <> '' ORDER BY {id} LIMIT 200",
            id = c.id,
            table = c.table,
            scope = c.scope_expr(""),
            title = c.title_expr(""),
        );
        let rows: Vec<(i32,)> = sqlx::query_as(&sql)
            .bind(exclude_id)
            .bind(title.trim())
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(rows.into_iter().map(|(id,)| id).collect())
    }

    // ————————————————— 对象级 SEO（v6 objectSeo/saveObjectSeo） —————————————————

    /// 读对象 SEO 字段（不限可索引范围，抽屉直改口径）。
    pub async fn find_object_seo(
        &self,
        object_type: &str,
        object_id: i32,
    ) -> Result<Option<ObjectSeoRow>> {
        let c = object_columns(object_type);
        let sql = format!(
            "SELECT {id} AS object_id, {name} AS name, {sn} AS sn, \
             NULLIF(seo_title, '') AS seo_title, \
             NULLIF(seo_description, '') AS seo_description, \
             {slug} AS seo_identification, {keywords} AS keywords, \
             NULLIF({desc_fallback}, '') AS description \
             FROM {table} WHERE {id} = $1",
            id = c.id,
            name = c.name,
            sn = c.sn,
            slug = c.slug,
            keywords = c.keywords,
            desc_fallback = c.desc_fallback,
            table = c.table,
        );
        sqlx::query_as::<_, ObjectSeoRow>(&sql)
            .bind(object_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// SEO 标识是否已被同类型其他对象占用（存量无唯一索引，服务层判重；
    /// 大小写敏感与反查口径一致，标识写入已校验小写）。
    pub async fn seo_identification_taken(
        &self,
        object_type: &str,
        slug: &str,
        exclude_id: i32,
    ) -> Result<bool> {
        if object_type == "article" {
            return Ok(false);
        }
        let c = object_columns(object_type);
        let sql = format!(
            "SELECT EXISTS (SELECT 1 FROM {table} \
             WHERE seo_identification = $1 AND {id} <> $2)",
            table = c.table,
            id = c.id,
        );
        let row: (bool,) = sqlx::query_as(&sql)
            .bind(slug)
            .bind(exclude_id)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(row.0)
    }

    /// 写对象 SEO 字段（`None` = 清空回落；文章无标识列不写 slug）。
    /// 返回受影响行数（0 = 对象不存在）。
    pub async fn update_object_seo(
        &self,
        object_type: &str,
        object_id: i32,
        seo_title: Option<&str>,
        seo_description: Option<&str>,
        seo_identification: Option<&str>,
    ) -> Result<u64> {
        let c = object_columns(object_type);
        let res = if object_type == "article" {
            sqlx::query(&format!(
                "UPDATE {table} SET seo_title = $1, seo_description = $2 WHERE {id} = $3",
                table = c.table,
                id = c.id,
            ))
            .bind(seo_title)
            .bind(seo_description)
            .bind(object_id)
            .execute(&self.pool)
            .await
        } else {
            sqlx::query(&format!(
                "UPDATE {table} SET seo_title = $1, seo_description = $2, \
                 seo_identification = $3 WHERE {id} = $4",
                table = c.table,
                id = c.id,
            ))
            .bind(seo_title)
            .bind(seo_description)
            .bind(seo_identification)
            .bind(object_id)
            .execute(&self.pool)
            .await
        }
        .map_err(map_err)?;
        Ok(res.rows_affected())
    }

    // ————————————————— 内容检查落表（seo_issue） —————————————————

    /// 单对象问题标记整体替换（删旧插新，事务原子；空集 = 清除）。
    pub async fn replace_object_issues(
        &self,
        object_type: &str,
        object_id: i32,
        issues: &[String],
        now: i64,
    ) -> Result<()> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        sqlx::query("DELETE FROM seo_issue WHERE object_type = $1 AND object_id = $2")
            .bind(object_type)
            .bind(object_id)
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
        for issue in issues {
            sqlx::query(
                "INSERT INTO seo_issue (object_type, object_id, issue_type, create_time, update_time) \
                 VALUES ($1, $2, $3, $4, $4) \
                 ON CONFLICT (object_type, object_id, issue_type) DO UPDATE SET update_time = EXCLUDED.update_time",
            )
            .bind(object_type)
            .bind(object_id)
            .bind(issue)
            .bind(now)
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
        }
        tx.commit().await.map_err(map_err)?;
        Ok(())
    }

    /// 全量问题标记整体替换（重算落表，事务原子、幂等：同输入同结果）。
    /// `rows` 为 (object_type, object_id, issue_type) 三元组。
    pub async fn replace_all_issues(
        &self,
        rows: &[(String, i32, String)],
        now: i64,
    ) -> Result<()> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        sqlx::query("DELETE FROM seo_issue")
            .execute(&mut *tx)
            .await
            .map_err(map_err)?;
        // 多行 VALUES 分块插入（200 行/块 = 1000 参数，远低于 PG 上限）
        for chunk in rows.chunks(200) {
            let mut sql = String::from(
                "INSERT INTO seo_issue (object_type, object_id, issue_type, create_time, update_time) VALUES ",
            );
            for i in 0..chunk.len() {
                if i > 0 {
                    sql.push_str(", ");
                }
                let base = i * 5;
                sql.push_str(&format!(
                    "(${}, ${}, ${}, ${}, ${})",
                    base + 1,
                    base + 2,
                    base + 3,
                    base + 4,
                    base + 5
                ));
            }
            sql.push_str(
                " ON CONFLICT (object_type, object_id, issue_type) DO UPDATE SET update_time = EXCLUDED.update_time",
            );
            let mut q = sqlx::query(&sql);
            for (object_type, object_id, issue_type) in chunk {
                q = q.bind(object_type).bind(object_id).bind(issue_type).bind(now).bind(now);
            }
            q.execute(&mut *tx).await.map_err(map_err)?;
        }
        tx.commit().await.map_err(map_err)?;
        Ok(())
    }

    /// 落表问题分页：返回 (有问题对象总数, 本页 (object_id, 全部问题标记))。
    /// `issue_type` 过滤含该问题的对象，标记仍返回该对象全部问题；
    /// `keyword` 按名称（商品另含编码）模糊，与旧实时口径一致。
    pub async fn stored_issue_page(
        &self,
        object_type: &str,
        issue_type: Option<&str>,
        keyword: Option<&str>,
        limit: i64,
        offset: i64,
    ) -> Result<(i64, Vec<(i32, Vec<String>)>)> {
        let c = object_columns(object_type);
        let like = keyword
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|k| format!("%{k}%"));
        // 过滤子集：seo_issue 行按类型/问题过滤后按对象聚合，
        // keyword 需联对象表按名称/编码匹配
        let kw_join = if like.is_some() {
            format!(" JOIN {table} o ON o.{id} = si.object_id", table = c.table, id = c.id)
        } else {
            String::new()
        };
        let kw_pred = if like.is_some() {
            if object_type == "product" {
                " AND (o.product_name ILIKE ? OR o.product_sn ILIKE ?)".to_string()
            } else {
                format!(" AND o.{} ILIKE ?", c.name)
            }
        } else {
            String::new()
        };
        let issue_pred = if issue_type.is_some() {
            " AND si.issue_type = ?"
        } else {
            ""
        };
        let filtered = format!(
            "SELECT si.object_id FROM seo_issue si{kw_join} \
             WHERE si.object_type = ?{issue_pred}{kw_pred} GROUP BY si.object_id"
        );
        let count_sql = crate::db::to_pg_placeholders(&format!(
            "SELECT COUNT(*) FROM ({filtered}) f"
        ));
        let mut q = sqlx::query_as::<_, (i64,)>(&count_sql).bind(object_type);
        if let Some(issue) = issue_type {
            q = q.bind(issue);
        }
        if let Some(like) = &like {
            q = q.bind(like.clone());
            if object_type == "product" {
                q = q.bind(like.clone());
            }
        }
        let total = q.fetch_one(&self.pool).await.map_err(map_err)?.0;

        let page_sql = crate::db::to_pg_placeholders(&format!(
            "SELECT f.object_id, \
             (SELECT array_agg(issue_type ORDER BY issue_type) FROM seo_issue \
              WHERE object_type = ? AND object_id = f.object_id) AS issues \
             FROM ({filtered}) f ORDER BY f.object_id DESC LIMIT ? OFFSET ?"
        ));
        let mut q = sqlx::query_as::<_, (i32, Vec<String>)>(&page_sql).bind(object_type);
        // filtered 子查询的参数在 SQL 文本中位于 array_agg 子查询之后，
        // 占位符按文本序编号：object_type(聚合) → filtered 内参数 → limit/offset
        q = q.bind(object_type);
        if let Some(issue) = issue_type {
            q = q.bind(issue);
        }
        if let Some(like) = &like {
            q = q.bind(like.clone());
            if object_type == "product" {
                q = q.bind(like.clone());
            }
        }
        let rows = q
            .bind(limit)
            .bind(offset)
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok((total, rows))
    }

    /// 按 ID 批量取问题对象展示行（落表分页的展示投影，不限可索引
    /// 范围——标记与对象状态的同步靠重算/单点刷新，列表如实展示）。
    pub async fn issue_display_rows(
        &self,
        object_type: &str,
        ids: &[i32],
    ) -> Result<Vec<SeoIssueCandidateRow>> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let c = object_columns(object_type);
        let placeholders = std::iter::repeat_n("?", ids.len()).collect::<Vec<_>>().join(",");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT {id} AS object_id, {name} AS name, {image} AS image, {sn} AS sn, \
             {slug} AS seo_identification, NULLIF(seo_title, '') AS seo_title, \
             NULLIF(seo_description, '') AS seo_description, \
             {keywords} AS keywords, {desc} AS description, \
             FALSE AS duplicate_title \
             FROM {table} WHERE {id} IN ({placeholders})",
            id = c.id,
            name = c.name,
            image = c.image,
            sn = c.sn,
            slug = c.slug,
            keywords = c.keywords,
            desc = c.desc_expr(),
            table = c.table,
        ));
        let mut q = sqlx::query_as::<_, SeoIssueCandidateRow>(&sql);
        for id in ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

    /// 各类型有问题对象数（读 seo_issue 落表，概览 issueCounts）。
    pub async fn stored_issue_object_counts(&self) -> Result<(i64, i64, i64)> {
        let row: (i64, i64, i64) = sqlx::query_as(
            "SELECT \
             (SELECT COUNT(DISTINCT object_id) FROM seo_issue WHERE object_type = 'product'), \
             (SELECT COUNT(DISTINCT object_id) FROM seo_issue WHERE object_type = 'category'), \
             (SELECT COUNT(DISTINCT object_id) FROM seo_issue WHERE object_type = 'article')",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row)
    }

    /// 写 config 单值（内容检查初始化标记 seoIssueInitialized 用；
    /// config 无 biz_code 唯一键，先更新后插入）。
    pub async fn upsert_config_val(&self, code: &str, value: &str, now: i64) -> Result<()> {
        let res = sqlx::query(
            "UPDATE config SET biz_val = $1, update_time = $2 WHERE biz_code = $3 AND is_del = 0",
        )
        .bind(value)
        .bind(now)
        .bind(code)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        if res.rows_affected() == 0 {
            sqlx::query(
                "INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name, \
                 update_time, update_by_id, update_by_name, is_del) \
                 VALUES ($1, $2, $3, 0, 'system', $3, 0, 'system', 0)",
            )
            .bind(code)
            .bind(value)
            .bind(now)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        }
        Ok(())
    }

}

/// SQL 错误 → `nextrade_core::Error`。
fn map_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}