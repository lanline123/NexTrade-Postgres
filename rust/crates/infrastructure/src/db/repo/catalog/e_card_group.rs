//! 电子卡券组域仓储：对应原 Java `ECardGroupMapper` + `ProductMapper` 的只读查询。
//!
//! 列名严格对齐权威 schema（`python tools/schema_parser.py --table e_card_group`）：
//! `group_id` / `group_name` / `shop_id` / `remark` / `is_use` / `add_time` /
//! `up_time`。
//!
//! 另读 `product` 表两列组合（`card_group_id` / `is_delete` /
//! `product_status`）判断「分组是否被上架商品占用」——这是 Java
//! `ECardGroupServiceImpl#del` 与 `#updateField` 的同一段查询：
//! ```text
//! eq(Product::getCardGroupId, id)
//! .eq(Product::getIsDelete, 0)      // DeleteType.NOT_DELETE
//! .eq(Product::getProductStatus, 1) // ProductStatus.ON_SALE
//! ```
//!
//! 查询统一使用运行时 `sqlx::query_as` / `sqlx::query` / `QueryBuilder`
//! （**不使用** `query!` / `query_as!` 宏：本机无 `DATABASE_URL`）。

use sqlx::{Postgres,PgPool, QueryBuilder};

use nextrade_core::entities::ECardGroup;
use nextrade_core::models::catalog::e_card_group::ECardGroupListQuery;
use nextrade_core::types::PageQuery;
use nextrade_core::{Error, Result};

/// `e_card_group` 固定 SELECT 列清单（顺序与实体字段一致）。
/// 不同版本库的时间列为 integer 或 bigint，显式统一 SQLx 返回类型。
const GROUP_SELECT: &str = "SELECT group_id, group_name, shop_id, remark, is_use::integer AS is_use, add_time::bigint AS add_time, up_time::bigint AS up_time, link_url FROM e_card_group";

/// 「上架商品占用分组」计数 SQL（Java `del` / `updateField` 的同一段条件）。
const BOUND_ON_SALE_PRODUCT_COUNT_SQL: &str =
    "SELECT COUNT(*) FROM product WHERE card_group_id = $1 AND is_delete = 0 AND product_status = 1";

/// 新增电子卡券组时待写入的字段。
///
/// `group_id` 由库自增；`is_use` 由服务层传入，未指定时为 0。
#[derive(Debug, Clone, Default)]
pub struct ECardGroupInsert {
    pub link_url: Option<String>,
    /// 分组名称
    pub group_name: String,
    /// 店铺 ID（服务层用请求头解析值）
    pub shop_id: i32,
    /// 备注
    pub remark: Option<String>,
    /// 0:不使用 1:使用
    pub is_use: i32,
    /// 添加时间（秒级时间戳）
    pub add_time: i32,
    /// 更新时间（秒级时间戳）
    pub up_time: i32,
}

/// 电子卡券组域仓储（持有连接池）。
#[derive(Clone)]
pub struct ECardGroupRepository {
    pool: PgPool,
}

impl ECardGroupRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 暴露连接池（供服务层事务编排；本域当前无多语句事务）。
    #[must_use]
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    // ————————————————————— 查询 —————————————————————

    /// 按主键查询（对应 Java `getById` / `getCount(id) > 0`）。
    pub async fn find_by_id(&self, group_id: i32) -> Result<Option<ECardGroup>> {
        sqlx::query_as::<_, ECardGroup>(&format!("{GROUP_SELECT} WHERE group_id = $1 LIMIT 1"))
            .bind(group_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    pub async fn available_counts(&self, ids: &[i32]) -> Result<Vec<(i32, i64)>> {
        sqlx::query_as("SELECT g.group_id, CASE WHEN g.link_url IS NOT NULL THEN 999999::bigint
                ELSE (SELECT COUNT(*) FROM e_card c WHERE c.group_id = g.group_id AND c.is_use = 0) END
            FROM e_card_group g WHERE g.group_id = ANY($1) AND g.is_use = 1")
            .bind(ids).fetch_all(&self.pool).await.map_err(map_err)
    }

    pub async fn require_code_group(&self, group_id: i32) -> Result<()> {
        let group = self.find_by_id(group_id).await?
            .ok_or_else(|| Error::Validation("电子卡券组不存在".into()))?;
        if group.link_url.is_some() {
            return Err(Error::Validation("固定内容分组不支持添加或导入卡密".into()));
        }
        Ok(())
    }

    /// 统计同名分组数量（对应 Java `checkCardGroupUnique`）。
    ///
    /// ⚠️ Java 的查询**不带 `shop_id`**（`lambdaQuery().eq(groupName, ...)`），
    /// 即分组名平台内全局唯一 —— 本实现保持原样。
    pub async fn count_by_group_name(&self, group_name: &str) -> Result<i64> {
        let row: (i64,) =
            sqlx::query_as("SELECT COUNT(*) FROM e_card_group WHERE group_name = $1")
                .bind(group_name)
                .fetch_one(&self.pool)
                .await
                .map_err(map_err)?;
        Ok(row.0)
    }

    /// 统计绑定了该分组的上架商品数量（Java `del` / `updateField` 的前置校验）。
    ///
    /// 条件与 Java 完全一致：`card_group_id = ? AND is_delete = 0
    /// AND product_status = 1`。
    pub async fn count_on_sale_products_bound(&self, group_id: i32) -> Result<i64> {
        let row: (i64,) = sqlx::query_as(BOUND_ON_SALE_PRODUCT_COUNT_SQL)
            .bind(group_id)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(row.0)
    }

    pub async fn inventory(&self, q: &ECardGroupListQuery, shop_id: i32) -> Result<serde_json::Value> {
        let (limit, offset) = q.page_query().limit_offset();
        sqlx::query_scalar(include_str!("e_card_inventory.sql"))
            .bind(shop_id)
            .bind(q.effective_keyword().unwrap_or(""))
            .bind(q.stock_filter.as_deref().unwrap_or("all"))
            .bind(q.sort_field.as_deref().unwrap_or("groupId"))
            .bind(limit as i64)
            .bind(offset as i64)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 分组分页（对应 Java `ECardGroupServiceImpl#list`）。
    ///
    /// - `shop_id = ?`：**恒定**归属过滤（Java `eq(shopId, getShopId())`）
    /// - `group_name ILIKE %keyword%`：仅当 keyword 非空
    /// - ORDER BY 由 [`ECardGroupListQuery::order_clause`] 生成
    pub async fn paginate(
        &self,
        q: &ECardGroupListQuery,
        shop_id: i32,
        page: &PageQuery,
    ) -> Result<(u64, Vec<ECardGroup>)> {
        let (limit, offset) = page.limit_offset();

        let mut count_qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("SELECT COUNT(*) FROM e_card_group WHERE 1 = 1");
        Self::push_filters(&mut count_qb, q, shop_id);
        let total: (i64,) = count_qb
            .build_query_as()
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;

        let mut row_qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new(format!("{GROUP_SELECT} WHERE 1 = 1"));
        Self::push_filters(&mut row_qb, q, shop_id);
        // ORDER BY 列名来自 models 白名单（未知回退主键），方向二选一，
        // LIMIT/OFFSET 为 u64 字面量，均无注入面。
        row_qb.push(q.order_clause());
        row_qb.push(format!(" LIMIT {limit} OFFSET {offset}"));

        let rows: Vec<ECardGroup> = row_qb
            .build_query_as()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok((u64::try_from(total.0).unwrap_or(0), rows))
    }

    /// 追加 `list` 的 WHERE 片段（count 与取行共用，保证条件一致）。
    fn push_filters(qb: &mut QueryBuilder<'_, Postgres>, q: &ECardGroupListQuery, shop_id: i32) {
        // 归属过滤恒定存在（Java `eq(ECardGroup::getShopId, getShopId())`）
        qb.push(" AND shop_id = ");
        qb.push_bind(shop_id);
        if let Some(keyword) = q.effective_keyword() {
            qb.push(" AND group_name ILIKE ");
            qb.push_bind(format!("%{keyword}%"));
        }
    }

    // ————————————————————— 写操作 —————————————————————

    /// 新增分组，返回自增主键（对应 Java `save`）。
    pub async fn insert(&self, row: &ECardGroupInsert) -> Result<i32> {
        let res: i32 = sqlx::query_scalar(
            "INSERT INTO e_card_group (group_name, shop_id, remark, is_use, add_time, up_time, link_url) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING group_id",
        )
        .bind(&row.group_name)
        .bind(row.shop_id)
        .bind(&row.remark)
        .bind(row.is_use)
        .bind(row.add_time)
        .bind(row.up_time)
        .bind(&row.link_url)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res)
    }

    /// 更新分组（对应 Java `updateById` 的 NOT_NULL 语义）。
    ///
    /// - `group_name` / `up_time` 总是写入（DTO `groupName @NotNull`、Java 显式
    ///   设置 `upTime`）
    /// - `remark` 仅 DTO 传了才写（`None` ⇒ 保留原值）
    /// - `shop_id` / `is_use` 不在 DTO 里 ⇒ 保留原值
    pub async fn update(
        &self,
        group_id: i32,
        group_name: &str,
        remark: Option<&str>,
        up_time: i32,
        link_url: Option<&str>,
        sync_history: bool,
    ) -> Result<u64> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        // 发货对同一组持有共享锁。先更新分组再同步快照，避免漏掉并发发出的旧链接。
        let res = sqlx::query(
            "UPDATE e_card_group SET group_name=$2, remark=COALESCE($3,remark),
             up_time=$4, link_url=COALESCE($5,link_url)
             WHERE group_id=$1 AND ($5::text IS NULL OR link_url IS NOT NULL)"
        )
        .bind(group_id).bind(group_name).bind(remark).bind(up_time).bind(link_url)
        .execute(&mut *tx).await.map_err(map_err)?;
        if res.rows_affected() == 0 {
            return Err(Error::Validation("分组不存在或卡券类型不匹配".into()));
        }
        if sync_history {
            let url = link_url.ok_or_else(|| Error::Validation("请填写要同步的发放内容".into()))?;
            sqlx::query("UPDATE e_card_link_delivery SET link_url=$2
                         WHERE group_id=$1 AND link_url <> $2")
                .bind(group_id).bind(url).execute(&mut *tx).await
                .map_err(|err| match err.as_database_error().and_then(|db| db.code()).as_deref() {
                    Some("42P01" | "42703") => Error::biz_msg(
                        "历史订单同步所需的表或字段缺失，分组未保存。请联系管理员检查数据库迁移 098。",
                    ),
                    Some("42501") => Error::biz_msg(
                        "历史订单同步缺少数据库权限，分组未保存。请联系管理员检查权限。",
                    ),
                    _ => map_err(err),
                })?;
        }
        tx.commit().await.map_err(map_err)?;
        Ok(res.rows_affected())
    }

    /// 单字段更新（对应 Java `BaseServiceImpl#updateField`）。
    ///
    /// `column` **必须**来自
    /// [`nextrade_core::models::catalog::e_card_group::E_CARD_GROUP_FIELDS`]
    /// （服务层负责），此处仅调试断言。
    pub async fn update_field(&self, group_id: i32, column: &str, val: &str) -> Result<u64> {
        debug_assert!(
            nextrade_core::models::catalog::e_card_group::E_CARD_GROUP_FIELDS.contains(&column),
            "update_field 列名未经过白名单映射: {column}"
        );
        let sql = format!("UPDATE e_card_group SET {column} = $1 WHERE group_id = $2");
        let res = sqlx::query(&sql)
            .bind(crate::db::FieldVal::new(&column, val))
            .bind(group_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(res.rows_affected())
    }

    /// 按主键硬删除（对应 Java `removeById`；表无删除标记列）。
    pub async fn delete(&self, group_id: i32) -> Result<bool> {
        let res = sqlx::query("DELETE FROM e_card_group WHERE group_id = $1")
            .bind(group_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(res.rows_affected() > 0)
    }

    /// 批量删除（对应 Java `removeByIds`）。返回实际删除行数。
    ///
    /// ⚠️ Java `BaseServiceImpl#batch` **不做**「分组被上架商品占用」校验
    /// （该校验只在 `del` / `updateField` 里）；本实现保持原样。
    pub async fn delete_batch(&self, ids: &[i32]) -> Result<u64> {
        if ids.is_empty() {
            return Ok(0);
        }
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("DELETE FROM e_card_group WHERE group_id IN (");
        let mut sep = qb.separated(", ");
        for id in ids {
            sep.push_bind(*id);
        }
        sep.push_unseparated(")");
        drop(sep);
        let res = qb.build().execute(&self.pool).await.map_err(map_err)?;
        Ok(res.rows_affected())
    }

    /// 批量插入电子卡券（Java `eCardService.saveBatch(eCards)`）。
    pub async fn insert_e_cards(&self, group_id: i32, cards: &[(String, String)], now: i32) -> Result<usize> {
        if cards.is_empty() {
            return Ok(0);
        }
        let mut count = 0;
        for chunk in cards.chunks(500) {
            let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(
                "INSERT INTO e_card (group_id, card_number, card_pwd, is_use, order_id, order_item_id, add_time) ",
            );
            qb.push_values(chunk, |mut b, (num, pwd)| {
                b.push_bind(group_id)
                    .push_bind(num)
                    .push_bind(pwd)
                    .push_bind(0)
                    .push_bind(0)
                    .push_bind(0)
                    .push_bind(now);
            });
            let res = qb.build().execute(&self.pool).await.map_err(map_err)?;
            count += res.rows_affected() as usize;
        }
        Ok(count)
    }
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => {
            Error::NotFound(nextrade_core::models::catalog::e_card_group::GROUP_NOT_EXISTS.into())
        }
        other => Error::Database(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use nextrade_core::models::catalog::e_card_group::GROUP_COLUMNS;

    #[test]
    fn select_list_covers_entity_columns() {
        assert_eq!(
            GROUP_COLUMNS,
            [
                "group_id",
                "group_name",
                "shop_id",
                "remark",
                "is_use",
                "add_time",
                "up_time",
                "link_url",
            ]
        );
        let selected = GROUP_SELECT
            .trim_start_matches("SELECT ")
            .split(" FROM ")
            .next()
            .unwrap();
        let columns: Vec<_> = selected.split(", ")
            .map(|expr| expr.rsplit(" AS ").next().unwrap())
            .collect();
        assert_eq!(columns, GROUP_COLUMNS);
    }

    #[tokio::test]
    #[ignore = "requires TEST_DATABASE_URL (PostgreSQL)"]
    async fn fixed_content_sync_only_updates_selected_group_when_requested() {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .max_connections(1)
            .connect(&std::env::var("TEST_DATABASE_URL").unwrap())
            .await
            .unwrap();
        sqlx::raw_sql(
            "CREATE TEMP TABLE e_card_group (
                group_id integer PRIMARY KEY, group_name varchar(255), shop_id integer,
                remark text, is_use smallint, add_time integer, up_time integer, link_url text
             );
             CREATE TEMP TABLE e_card_link_delivery (
                order_item_id integer PRIMARY KEY, group_id integer, link_url text NOT NULL
             );
             INSERT INTO e_card_group VALUES (1, 'group', 1, NULL, 1, 0, 0, 'old');
             INSERT INTO e_card_link_delivery VALUES (1, 1, 'old'), (2, 1, 'older'), (3, 2, 'other');",
        )
        .execute(&pool)
        .await
        .unwrap();
        let repo = ECardGroupRepository::new(pool.clone());
        let content = "订阅链接：示例\n使用说明";
        for sync in [false, true] {
            assert_eq!(repo.find_by_id(1).await.unwrap().unwrap().is_use, 1);
            repo.update(1, "group", Some(""), 1, Some(content), sync)
                .await
                .unwrap();
            let group = repo.find_by_id(1).await.unwrap().unwrap();
            assert_eq!(group.link_url.as_deref(), Some(content));
            let snapshots: Vec<String> = sqlx::query_scalar(
                "SELECT link_url FROM e_card_link_delivery ORDER BY order_item_id",
            )
            .fetch_all(&pool)
            .await
            .unwrap();
            let expected = if sync {
                [content, content, "other"]
            } else {
                ["old", "older", "other"]
            };
            assert_eq!(snapshots, expected);
        }

        sqlx::query("ALTER TABLE pg_temp.e_card_link_delivery DROP COLUMN link_url")
            .execute(&pool)
            .await
            .unwrap();
        let error = repo.update(1, "changed", None, 2, Some("new"), true)
            .await
            .unwrap_err();
        assert!(error.client_message().contains("迁移 098"));
        let group = repo.find_by_id(1).await.unwrap().unwrap();
        assert_eq!(group.group_name, "group");
        assert_eq!(group.link_url.as_deref(), Some(content));
    }

    #[tokio::test]
    #[ignore = "requires TEST_DATABASE_URL (PostgreSQL)"]
    async fn picker_lists_mixed_timestamp_widths_and_scoped_stock() {
        let pool = sqlx::postgres::PgPoolOptions::new().max_connections(1)
            .connect(&std::env::var("TEST_DATABASE_URL").unwrap()).await.unwrap();
        sqlx::raw_sql(
            "CREATE TEMP TABLE e_card_group (
                group_id int PRIMARY KEY, group_name text, shop_id int, remark text,
                is_use smallint, add_time bigint, up_time integer, link_url text
             );
             CREATE TEMP TABLE e_card (group_id int, is_use smallint);
             INSERT INTO e_card_group VALUES
               (1,'codes',7,NULL,1,1700000000,0,NULL),
               (2,'link',7,NULL,1,NULL,0,'private'),
               (3,'off',7,NULL,0,NULL,0,NULL),
               (4,'other shop',8,NULL,1,0,0,NULL);
             INSERT INTO e_card VALUES (1,0),(1,1),(1,0),(3,0),(4,0);"
        ).execute(&pool).await.unwrap();
        let repo = ECardGroupRepository::new(pool);
        let q = ECardGroupListQuery { size: Some(100), ..Default::default() };
        let (total, rows) = repo.paginate(&q, 7, &q.page_query()).await.unwrap();
        assert_eq!(total, 3);
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[2].add_time, Some(1700000000));
        let ids = rows.iter().map(|g| g.group_id).collect::<Vec<_>>();
        let mut counts = repo.available_counts(&ids).await.unwrap();
        counts.sort_unstable();
        assert_eq!(counts, [(1, 2), (2, 999999)]);
    }


    #[test]
    fn insert_defaults_are_zeroed() {
        let row = ECardGroupInsert::default();
        assert_eq!(row.is_use, 0);
        assert_eq!(row.add_time, 0);
        assert_eq!(row.up_time, 0);
        assert!(row.group_name.is_empty());
        assert_eq!(row.remark, None);
    }

    #[test]
    fn bound_product_query_targets_product_table() {
        // 静态守卫：占用校验必须查 product 的 card_group_id/is_delete/product_status
        // （改 SQL 时若误删条件，这里会提示重新核对 Java）
        assert_eq!(
            BOUND_ON_SALE_PRODUCT_COUNT_SQL,
            "SELECT COUNT(*) FROM product WHERE card_group_id = $1 AND is_delete = 0 AND product_status = 1"
        );
    }
}
