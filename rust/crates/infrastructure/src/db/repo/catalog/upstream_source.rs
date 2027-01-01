//! Shop Bot 上游货源仓储（catalog::upstream_source，我方新增）。
//!
//! 表（`rust/deploy/pg/2026-12-09_upstream_source.sql`）：
//! `upstream_source` / `upstream_product` / `product_source_binding` /
//! `upstream_order_log` / `upstream_fulfillment_link` /
//! `upstream_fulfillment_submission`。另读写既有 `product_sku`
//! （绑定创建/同步规格库存）。
//!
//! SQL 一律运行时 `sqlx::query` / `query_as`，`$n` 占位；JSON 列读出
//! 一律 `::text`，写入一律 `$n::jsonb`（与全仓 jsonb 口径一致）。

use sqlx::{PgPool, Postgres, QueryBuilder};

use nextrade_core::models::catalog::upstream_source::{
    OrderLogQuery, ProductSourceBinding, UpstreamFulfillmentLink, UpstreamFulfillmentSubmission, UpstreamOrderLog,
    UpstreamProduct, UpstreamSource,
};
use nextrade_core::{Error, Result};

const SOURCE_COLS: &str = "id, name, source_type, base_url, api_key_enc, api_key_nonce, enabled, sync_interval_mins, balance_alert_threshold, balance_vnd, balance_usdt, rate_vnd, last_sync_time, add_time, update_time";
const PRODUCT_COLS: &str = "id, source_id, upstream_product_id, name, name_zh, name_zh_source, description, description_zh, desc_zh_source, price_vnd, price_usdt, stock, status, enabled, last_synced_at, add_time, update_time";
// 初始建库脚本的时间列为 integer，增量迁移为 bigint。统一按 i64 回读。
const BINDING_COLS: &str = "id, product_id, sku_id, upstream_product_id, display_name, sale_price, sort, enabled, fulfillment_type, fulfillment_mode, quota_field, quota_per_unit, link_valid_days, form_schema::text AS form_schema, submit_template::text AS submit_template, result_mapping::text AS result_mapping, add_time::bigint AS add_time, update_time::bigint AS update_time";
const LOG_COLS: &str = "id, local_order_id, local_order_sn, order_item_id, user_id, binding_id, source_id, upstream_product_id, fulfillment_type, fulfillment_mode, quantity, currency, cost_amount, status, form_values::text AS form_values, orders_text, batch_id, upstream_order_group, items_enc, items_nonce, result_text, error_en, error_zh, quota_total, retry_count, add_time, update_time";
const LINK_COLS: &str = "id, order_log_id, order_id, user_id, token_hash, token_enc, token_nonce, status, expires_at, add_time, update_time";
const SUB_COLS: &str = "id, link_id, order_log_id, line_no, form_values::text AS form_values, orders_text, quota_used, batch_id, status, result_text, error_en, error_zh, submitted_at, started_at, finished_at";

/// 上游货源仓储。
#[derive(Clone)]
pub struct UpstreamSourceRepository {
    pool: PgPool,
}

impl UpstreamSourceRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    // ———————————————————— 货源配置 ————————————————————

    pub async fn list_sources(&self) -> Result<Vec<UpstreamSource>> {
        sqlx::query_as::<_, UpstreamSource>(&format!(
            "SELECT {SOURCE_COLS} FROM upstream_source ORDER BY id ASC"
        ))
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn find_source(&self, id: i32) -> Result<Option<UpstreamSource>> {
        sqlx::query_as::<_, UpstreamSource>(&format!(
            "SELECT {SOURCE_COLS} FROM upstream_source WHERE id = $1"
        ))
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn insert_source(
        &self,
        name: &str,
        base_url: &str,
        api_key_enc: &str,
        api_key_nonce: &str,
        enabled: i16,
        sync_interval_mins: i32,
        balance_alert_threshold: rust_decimal::Decimal,
        now: i64,
    ) -> Result<i32> {
        let row: (i32,) = sqlx::query_as(
            "INSERT INTO upstream_source (name, source_type, base_url, api_key_enc, api_key_nonce, enabled, sync_interval_mins, balance_alert_threshold, add_time, update_time)
             VALUES ($1, 'shop_bot', $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id",
        )
        .bind(name)
        .bind(base_url)
        .bind(api_key_enc)
        .bind(api_key_nonce)
        .bind(enabled)
        .bind(sync_interval_mins)
        .bind(balance_alert_threshold)
        .bind(now)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    /// 更新货源配置；`key` 为 None 时不动密钥列。
    #[allow(clippy::too_many_arguments)]
    pub async fn update_source(
        &self,
        id: i32,
        name: &str,
        base_url: &str,
        key: Option<(&str, &str)>,
        enabled: i16,
        sync_interval_mins: i32,
        balance_alert_threshold: rust_decimal::Decimal,
        now: i64,
    ) -> Result<()> {
        if let Some((enc, nonce)) = key {
            sqlx::query(
                "UPDATE upstream_source SET name=$1, base_url=$2, api_key_enc=$3, api_key_nonce=$4, enabled=$5, sync_interval_mins=$6, balance_alert_threshold=$7, update_time=$8 WHERE id=$9",
            )
            .bind(name).bind(base_url).bind(enc).bind(nonce).bind(enabled)
            .bind(sync_interval_mins).bind(balance_alert_threshold).bind(now).bind(id)
            .execute(&self.pool).await.map_err(map_err)?;
        } else {
            sqlx::query(
                "UPDATE upstream_source SET name=$1, base_url=$2, enabled=$3, sync_interval_mins=$4, balance_alert_threshold=$5, update_time=$6 WHERE id=$7",
            )
            .bind(name).bind(base_url).bind(enabled)
            .bind(sync_interval_mins).bind(balance_alert_threshold).bind(now).bind(id)
            .execute(&self.pool).await.map_err(map_err)?;
        }
        Ok(())
    }

    pub async fn delete_source(&self, id: i32) -> Result<()> {
        sqlx::query("DELETE FROM upstream_product WHERE source_id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        sqlx::query("DELETE FROM upstream_source WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    pub async fn update_source_balance(
        &self,
        id: i32,
        balance_vnd: rust_decimal::Decimal,
        balance_usdt: rust_decimal::Decimal,
        rate_vnd: rust_decimal::Decimal,
        last_sync_time: Option<i64>,
        now: i64,
    ) -> Result<()> {
        if let Some(t) = last_sync_time {
            sqlx::query("UPDATE upstream_source SET balance_vnd=$1, balance_usdt=$2, rate_vnd=$3, last_sync_time=$4, update_time=$5 WHERE id=$6")
                .bind(balance_vnd).bind(balance_usdt).bind(rate_vnd).bind(t).bind(now).bind(id)
                .execute(&self.pool).await.map_err(map_err)?;
        } else {
            sqlx::query("UPDATE upstream_source SET balance_vnd=$1, balance_usdt=$2, rate_vnd=$3, update_time=$4 WHERE id=$5")
                .bind(balance_vnd).bind(balance_usdt).bind(rate_vnd).bind(now).bind(id)
                .execute(&self.pool).await.map_err(map_err)?;
        }
        Ok(())
    }

    pub async fn count_products(&self, source_id: i32) -> Result<i64> {
        let row: (i64,) =
            sqlx::query_as("SELECT COUNT(*) FROM upstream_product WHERE source_id = $1")
                .bind(source_id)
                .fetch_one(&self.pool)
                .await
                .map_err(map_err)?;
        Ok(row.0)
    }

    // ———————————————————— 货源产品 ————————————————————

    pub async fn find_product(&self, id: i32) -> Result<Option<UpstreamProduct>> {
        sqlx::query_as::<_, UpstreamProduct>(&format!(
            "SELECT {PRODUCT_COLS} FROM upstream_product WHERE id = $1"
        ))
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn find_product_by_upstream_id(
        &self,
        source_id: i32,
        upstream_product_id: &str,
    ) -> Result<Option<UpstreamProduct>> {
        sqlx::query_as::<_, UpstreamProduct>(&format!(
            "SELECT {PRODUCT_COLS} FROM upstream_product WHERE source_id = $1 AND upstream_product_id = $2"
        ))
        .bind(source_id)
        .bind(upstream_product_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 同步 upsert：人工译文（*_zh_source=2）永不覆盖；机翻列只在原文
    /// 变化时由服务层决定是否重写（此处按入参直写，服务层负责传对值）。
    #[allow(clippy::too_many_arguments)]
    pub async fn upsert_product(
        &self,
        source_id: i32,
        upstream_product_id: &str,
        name: &str,
        name_zh: &str,
        name_zh_source: i16,
        description: &str,
        description_zh: &str,
        desc_zh_source: i16,
        price_vnd: rust_decimal::Decimal,
        price_usdt: rust_decimal::Decimal,
        stock: i32,
        status: i16,
        now: i64,
    ) -> Result<i32> {
        let row: (i32,) = sqlx::query_as(
            "INSERT INTO upstream_product (source_id, upstream_product_id, name, name_zh, name_zh_source, description, description_zh, desc_zh_source, price_vnd, price_usdt, stock, status, enabled, last_synced_at, add_time, update_time)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,1,$13,$13,$13)
             ON CONFLICT (source_id, upstream_product_id) DO UPDATE SET
               name = EXCLUDED.name,
               name_zh = CASE WHEN upstream_product.name_zh_source = 2 THEN upstream_product.name_zh ELSE EXCLUDED.name_zh END,
               name_zh_source = CASE WHEN upstream_product.name_zh_source = 2 THEN 2 ELSE EXCLUDED.name_zh_source END,
               description = EXCLUDED.description,
               description_zh = CASE WHEN upstream_product.desc_zh_source = 2 THEN upstream_product.description_zh ELSE EXCLUDED.description_zh END,
               desc_zh_source = CASE WHEN upstream_product.desc_zh_source = 2 THEN 2 ELSE EXCLUDED.desc_zh_source END,
               price_vnd = EXCLUDED.price_vnd, price_usdt = EXCLUDED.price_usdt,
               stock = EXCLUDED.stock, status = EXCLUDED.status,
               last_synced_at = EXCLUDED.last_synced_at, update_time = EXCLUDED.update_time
             RETURNING id",
        )
        .bind(source_id).bind(upstream_product_id).bind(name).bind(name_zh).bind(name_zh_source)
        .bind(description).bind(description_zh).bind(desc_zh_source)
        .bind(price_vnd).bind(price_usdt).bind(stock).bind(status).bind(now)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    /// 本次同步未出现的产品 → 失效（三态之失效；无货不走这里）。
    pub async fn mark_products_invalid(
        &self,
        source_id: i32,
        seen_upstream_ids: &[String],
        now: i64,
    ) -> Result<u64> {
        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(
            "UPDATE upstream_product SET status = 3, stock = 0, update_time = ",
        );
        qb.push_bind(now);
        qb.push(" WHERE source_id = ");
        qb.push_bind(source_id);
        qb.push(" AND status <> 3 AND upstream_product_id NOT IN (");
        let mut sep = qb.separated(", ");
        for id in seen_upstream_ids {
            sep.push_bind(id.clone());
        }
        sep.push_unseparated(")");
        let res = qb
            .build()
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(res.rows_affected())
    }

    pub async fn list_products(
        &self,
        source_id: Option<i32>,
        keyword: Option<&str>,
        status: Option<i16>,
        limit: i64,
        offset: i64,
    ) -> Result<(u64, Vec<UpstreamProduct>)> {
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("SELECT COUNT(*) FROM upstream_product WHERE 1=1");
        push_product_filters(&mut qb, source_id, keyword, status);
        let total: (i64,) = qb
            .build_query_as()
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;

        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(format!(
            "SELECT {PRODUCT_COLS} FROM upstream_product WHERE 1=1"
        ));
        push_product_filters(&mut qb, source_id, keyword, status);
        qb.push(" ORDER BY id ASC LIMIT ");
        qb.push_bind(limit.max(1));
        qb.push(" OFFSET ");
        qb.push_bind(offset.max(0));
        let rows = qb
            .build_query_as::<UpstreamProduct>()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok((total.0.max(0) as u64, rows))
    }

    /// 同步/实时查后回写库存与三态。
    pub async fn consume_stock(&self, id: i32, qty: i32, now: i64) -> Result<()> {
        sqlx::query("UPDATE upstream_product SET stock=GREATEST(stock-$2,0),
            status=CASE WHEN stock <= $2 THEN 2 ELSE status END, update_time=$3 WHERE id=$1 AND status<>3")
            .bind(id).bind(qty).bind(now).execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    pub async fn update_product_stock(
        &self,
        id: i32,
        stock: i32,
        status: i16,
        now: i64,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE upstream_product SET stock=$1, status=$2, last_synced_at=$3, update_time=$3 WHERE id=$4",
        )
        .bind(stock)
        .bind(status)
        .bind(now)
        .bind(id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    pub async fn toggle_product(&self, id: i32, enabled: i16, now: i64) -> Result<()> {
        sqlx::query("UPDATE upstream_product SET enabled=$1, update_time=$2 WHERE id=$3")
            .bind(enabled)
            .bind(now)
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 人工修订译文（标来源=2，后续同步不覆盖）。
    pub async fn update_product_zh(
        &self,
        id: i32,
        name_zh: Option<&str>,
        description_zh: Option<&str>,
        now: i64,
    ) -> Result<()> {
        if let Some(v) = name_zh {
            sqlx::query("UPDATE upstream_product SET name_zh=$1, name_zh_source=2, update_time=$2 WHERE id=$3")
                .bind(v).bind(now).bind(id).execute(&self.pool).await.map_err(map_err)?;
        }
        if let Some(v) = description_zh {
            sqlx::query("UPDATE upstream_product SET description_zh=$1, desc_zh_source=2, update_time=$2 WHERE id=$3")
                .bind(v).bind(now).bind(id).execute(&self.pool).await.map_err(map_err)?;
        }
        Ok(())
    }

    pub async fn count_bindings_for_product(&self, upstream_product_ref: i32) -> Result<i64> {
        let row: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM product_source_binding WHERE upstream_product_id = $1",
        )
        .bind(upstream_product_ref)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    // ———————————————————— 规格绑定 + SKU ————————————————————


    /// Only expose order-line data in the authenticated shop. The binding is the
    /// order snapshot, so later template edits never reinterpret a submission.
    pub async fn form_records(&self, shop: Option<i32>, before: i32) -> Result<Vec<serde_json::Value>> {
        sqlx::query_scalar(r#"
          SELECT jsonb_build_object(
            'logId',l.id,'id',l.local_order_sn,'uid',l.user_id,
            'buyer',COALESCE(NULLIF(u.nickname,''),u.username,''),
            'productId',i.product_id,'product',i.product_name,'skuData',i.sku_data,
            'skuId',i.sku_id,'quantity',l.quantity,'snapshot',l.binding_snapshot,
            'values',l.form_values,'state',l.status,'time',l.add_time,
            'error',COALESCE(NULLIF(l.error_zh,''),l.error_en),
            'editable',l.fulfillment_mode='immediate' AND l.status IN ('failed','pending_purchase')
              AND l.batch_id='' AND o.pay_status=2 AND o.order_status IN (1,2) AND o.is_del=0,
            'submissions',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'values',s.form_values,
              'state',s.status,'time',s.submitted_at,'error',s.error_zh,'text',s.orders_text) ORDER BY s.id DESC)
              FROM upstream_fulfillment_submission s WHERE s.order_log_id=l.id),'[]'::jsonb))
          FROM upstream_order_log l JOIN order_item i ON i.item_id=l.order_item_id AND i.order_id=l.local_order_id
          JOIN "order" o ON o.order_id=l.local_order_id LEFT JOIN "user" u ON u.user_id=l.user_id
          WHERE l.fulfillment_type='buff' AND ($1::int IS NULL OR ($1>0 AND o.shop_id=$1))
            AND ($2=0 OR l.id<$2) AND (jsonb_typeof(l.form_values)='object'
              OR EXISTS(SELECT 1 FROM upstream_fulfillment_submission s WHERE s.order_log_id=l.id))
          ORDER BY l.id DESC LIMIT 100"#)
            .bind(shop).bind(before).fetch_all(&self.pool).await.map_err(map_err)
    }

    /// Compare-and-set protects the original values and prevents concurrent
    /// retries or two open tabs from purchasing the same line twice.
    pub async fn claim_form(&self, id: i32, shop: Option<i32>, link: Option<i32>,
        old: &str, values: &serde_json::Value, now: i64) -> Result<()> {
        let changed = sqlx::query(r#"
          UPDATE upstream_order_log l SET form_values=$5::jsonb, status='purchasing',
            fulfillment_mode='immediate', update_time=$6, error_en='',error_zh=''
          FROM "order" o WHERE o.order_id=l.local_order_id AND o.is_del=0 AND o.pay_status=2
            AND o.order_status IN (1,2) AND ($2::int IS NULL OR ($2>0 AND o.shop_id=$2))
            AND l.id=$1 AND l.fulfillment_type='buff' AND l.batch_id='' AND l.form_values=$4::jsonb
            AND (($3::int IS NULL AND l.fulfillment_mode='immediate' AND l.status IN ('pending_purchase','failed'))
              OR ($3 IS NOT NULL AND l.fulfillment_mode='link' AND l.status='processing'
                AND EXISTS(SELECT 1 FROM upstream_fulfillment_link k WHERE k.id=$3 AND k.order_log_id=l.id
                  AND k.status=1 AND (k.expires_at=0 OR k.expires_at>$6))
                AND NOT EXISTS(SELECT 1 FROM upstream_fulfillment_submission s WHERE s.order_log_id=l.id)))"#)
            .bind(id).bind(shop).bind(link).bind(old).bind(values).bind(now)
            .execute(&self.pool).await.map_err(map_err)?;
        if changed.rows_affected()!=1 {return Err(Error::biz(409,"订单已变更或不可提交，请刷新记录"));}
        Ok(())
    }

    pub async fn templates(&self, shop: i32) -> Result<Vec<serde_json::Value>> {
        sqlx::query_scalar("SELECT config || jsonb_build_object('id',id,'name',name)
            FROM upstream_form_template WHERE shop_id=$1 ORDER BY id DESC")
            .bind(shop).fetch_all(&self.pool).await.map_err(map_err)
    }

    pub async fn save_template(&self, shop: i32, config: serde_json::Value) -> Result<i32> {
        let name = config["name"].as_str().unwrap_or("").trim();
        let id = config["id"].as_i64().unwrap_or_default();
        let fields = config["labels"].as_array().ok_or_else(|| Error::biz(400, "请添加字段"))?;
        if name.is_empty() || name.chars().count()>80 || fields.is_empty() || fields.len()>10 ||
            fields.iter().any(|f| f.as_str().unwrap_or("").trim().is_empty()) {
            return Err(Error::biz(400, "请填写模板名称和 1 至 10 个字段"));
        }
        let valid_mode = |v:&serde_json::Value| matches!(v.as_str(),Some("before"|"after"|"link"));
        let modes=config["modes"].as_array();
        let link=modes.map_or(config["timing"]=="link",|v| v.iter().any(|k|k=="link"));
        let channels=config["channels"].as_array();
        if !valid_mode(&config["timing"]) || modes.is_some_and(|v| v.is_empty() || v.len()>3 ||
            v.iter().any(|k|!valid_mode(k)) || v.first()!=Some(&config["timing"])) ||
            config["quota"].as_i64().is_none_or(|q|q<=0) || config["days"].as_u64().is_none_or(|n|n>36500) ||
            channels.is_none_or(|v| (link && v.is_empty()) || v.len()>3 ||
              v.iter().any(|k| !matches!(k.as_str(),Some("inbox"|"chat"|"email")))) {
            return Err(Error::biz(400,"请核对填写方式、发送渠道、额度和有效期"));
        }
        if let Some(parts)=config.get("parts") {
            let parts=parts.as_array().ok_or_else(|| Error::biz(400,"拼接格式有误"))?;
            if parts.len()>100 || !parts.iter().any(|p|p.is_number()) || parts.iter().any(|p|{
                if let Some(n)=p.as_u64(){return n>=fields.len() as u64;}
                p.as_str().is_none_or(|s|s.len()>240 || s.contains(['{','}','\n','\r']))
            }) {return Err(Error::biz(400,"请核对上游提交字段及分隔符"));}
        }
        let query = if id > 0 {
            "UPDATE upstream_form_template SET name=$2, config=$3 WHERE shop_id=$1 AND id=$4 RETURNING id"
        } else {
            "INSERT INTO upstream_form_template(shop_id,name,config) VALUES ($1,$2,$3) RETURNING id"
        };
        let q = sqlx::query_scalar(query).bind(shop).bind(name).bind(&config);
        let q = if id>0 { q.bind(id) } else { q };
        q.fetch_one(&self.pool).await.map_err(map_err)
    }

    pub async fn delete_template(&self, shop: i32, id: i32) -> Result<()> {
        sqlx::query("DELETE FROM upstream_form_template WHERE shop_id=$1 AND id=$2")
            .bind(shop).bind(id).execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    // 绑定引用采用带符号的内部键：正数为上游产品，负数为本店卡券组。
    pub async fn local_supply(&self, product_id: i32, group_id: i32) -> Result<Option<UpstreamProduct>> {
        let row: Option<(String, i64)> = sqlx::query_as(
            "SELECT g.group_name, g.stock FROM e_card_group_stock g
             JOIN product p ON p.product_id=$1 AND p.shop_id=g.shop_id AND p.product_type=3
             WHERE g.group_id=$2")
            .bind(product_id).bind(group_id).fetch_optional(&self.pool).await.map_err(map_err)?;
        Ok(row.map(|(name, count)| UpstreamProduct {
            id: -group_id, name, upstream_product_id: group_id.to_string(),
            stock: count as i32, enabled: 1, status: if count > 0 { 1 } else { 2 },
            ..Default::default()
        }))
    }

    pub async fn has_delivery_log(&self, item_id: i32) -> Result<bool> {
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM upstream_order_log WHERE order_item_id=$1)")
            .bind(item_id).fetch_one(&self.pool).await.map_err(map_err)
    }

    pub async fn route_buff(&self, id: i32, b: &ProductSourceBinding, p: &UpstreamProduct) -> Result<()> {
        let changed = sqlx::query("UPDATE upstream_order_log SET binding_id=$2, source_id=$3,
            upstream_product_id=$4, binding_snapshot=$5 WHERE id=$1 AND status IN ('purchasing','processing')")
            .bind(id).bind(b.id).bind(p.source_id).bind(&p.upstream_product_id)
            .bind(sqlx::types::Json(b)).execute(&self.pool).await.map_err(map_err)?;
        if changed.rows_affected() != 1 { return Err(Error::biz(409, "履约状态已改变")); }
        Ok(())
    }

    pub async fn route_log(&self, log_id: i32, binding: i32, p: &UpstreamProduct) -> Result<bool> {
        let changed = sqlx::query("UPDATE upstream_order_log SET binding_id=$2, source_id=$3,
            upstream_product_id=$4 WHERE id=$1 AND status='purchasing'")
            .bind(log_id).bind(binding).bind(p.source_id).bind(&p.upstream_product_id)
            .execute(&self.pool).await.map_err(map_err)?;
        Ok(changed.rows_affected() == 1)
    }

    // 本地卡券和履约完成必须一起提交。整行库存不足时完全不取卡，允许改走下一来源。

    /// A slot is reserved at checkout (including unpaid orders) until cancellation or fulfillment.
    pub async fn restock_available(&self, pid: i32) -> Result<Option<i32>> {
        sqlx::query_scalar(r#"SELECT GREATEST(0, ps.restock_limit - COALESCE((
            SELECT SUM(l.quantity) FROM upstream_order_log l JOIN "order" o ON o.order_id=l.local_order_id
            WHERE l.presale_product_id=p.product_id AND l.release_policy IN ('wait_stock','wait_admin')
            AND l.status <> 'completed' AND o.order_status<>3 AND o.pay_status<>3),0))::int
            FROM product p JOIN product_presale ps ON ps.product_id=p.product_id
            WHERE p.product_id=$1 AND p.product_type=3 AND p.sale_mode IN (1,2)
            AND ps.sale_mode=p.sale_mode AND ps.delivery_type=3 AND ps.status=1"#)
            .bind(pid).fetch_optional(&self.pool).await.map_err(map_err)
    }

    pub async fn reserve_card_in_tx(&self, tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        pid: i32, mode: i32, restock: bool, log: i32) -> Result<()> {
        // Serialize quota checks. A second statement sees reservations committed while waiting.
        let limit: Option<i32> = sqlx::query_scalar("SELECT ps.restock_limit FROM product_presale ps
            JOIN product p ON p.product_id=ps.product_id WHERE ps.product_id=$1 AND ps.status=1
            AND ps.sale_mode=$2 AND p.sale_mode=$2 AND p.product_type=3 AND (ps.delivery_type=3)=$3
            FOR UPDATE OF ps").bind(pid).bind(mode).bind(restock)
            .fetch_optional(&mut **tx).await.map_err(map_err)?;
        let limit = limit.ok_or_else(|| Error::biz(409,"预售规则已变化，请重新下单"))?;
        let n = sqlx::query("UPDATE upstream_order_log l SET presale_product_id=$1,
            release_policy=CASE WHEN ps.delivery_type<>3 THEN 'wait_date'
                WHEN ps.restock_mode=2 THEN 'wait_admin' ELSE 'wait_stock' END,
            release_at=CASE WHEN ps.delivery_type=2 THEN ps.delivery_date ELSE 0 END,
            release_after=CASE WHEN ps.delivery_type=1 THEN ps.delivery_relative_days::bigint*86400
                + ps.delivery_relative_hours::bigint*3600 ELSE 0 END
            FROM product_presale ps WHERE ps.product_id=$1 AND l.id=$2 AND l.fulfillment_type='stock'")
            .bind(pid).bind(log).execute(&mut **tx).await.map_err(map_err)?;
        if n.rows_affected()!=1 {return Err(Error::biz(409,"卡密预售需要库存型货源"));}
        if restock {
            let used: i64 = sqlx::query_scalar(r#"SELECT COALESCE(SUM(l.quantity),0)::bigint FROM upstream_order_log l
                JOIN "order" o ON o.order_id=l.local_order_id WHERE l.presale_product_id=$1
                AND l.release_policy IN ('wait_stock','wait_admin') AND l.status<>'completed' AND o.order_status<>3 AND o.pay_status<>3"#)
                .bind(pid).fetch_one(&mut **tx).await.map_err(map_err)?;
            if used>i64::from(limit) { return Err(Error::biz(409,"剩余预售名额不足，请调整数量")); }
        }
        Ok(())
    }

    pub async fn activate_presales(&self, order: Option<i32>) -> Result<()> {
        sqlx::query(r#"UPDATE upstream_order_log l SET status=l.release_policy
            FROM "order" o WHERE o.order_id=l.local_order_id AND o.pay_status=2 AND o.order_status=1
            AND o.is_del=0 AND o.unpaid_amount=0 AND l.status='awaiting_payment'
            AND l.release_policy IS NOT NULL AND ($1::int IS NULL OR o.order_id=$1)"#)
            .bind(order).execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    pub async fn next_presales(&self, now: i64) -> Result<Vec<i32>> {
        sqlx::query_scalar(r#"SELECT id FROM (
            SELECT l.id,l.status,o.pay_time,ROW_NUMBER() OVER (PARTITION BY l.presale_product_id, i.sku_id, l.release_policy
                ORDER BY o.pay_time,l.id) AS seq
            FROM upstream_order_log l JOIN "order" o ON o.order_id=l.local_order_id
            JOIN order_item i ON i.item_id=l.order_item_id
            WHERE l.presale_product_id IS NOT NULL AND o.pay_status=2 AND o.order_status=1 AND o.is_del=0
            AND o.unpaid_amount=0 AND l.status IN ('wait_date','wait_stock','purchasing')
            AND l.release_at<=$1 AND o.pay_time::bigint+l.release_after<=$1
        ) q WHERE seq=1 AND status IN ('wait_date','wait_stock') ORDER BY pay_time,id"#)
            .bind(now).fetch_all(&self.pool).await.map_err(map_err)
    }

    /// The paid/active check and the exclusive claim are one database operation.
    pub async fn claim_card(&self, id: i32, expected: &str, now: i64) -> Result<bool> {
        let n = sqlx::query(r#"UPDATE upstream_order_log l SET status='purchasing',update_time=$3
            FROM "order" o WHERE o.order_id=l.local_order_id AND l.id=$1 AND l.status=$2
            AND (l.release_policy IS NULL OR (o.pay_status=2 AND o.order_status=1 AND o.is_del=0
              AND o.unpaid_amount=0 AND l.status<>'awaiting_payment' AND l.release_at<=$3
              AND o.pay_time::bigint+l.release_after<=$3))"#)
            .bind(id).bind(expected).bind(now).execute(&self.pool).await.map_err(map_err)?;
        Ok(n.rows_affected()==1)
    }

    pub async fn unclaim_presale(&self, id:i32) -> Result<()> {
        sqlx::query("UPDATE upstream_order_log SET status=release_policy WHERE id=$1
            AND status='purchasing' AND release_policy IS NOT NULL")
            .bind(id).execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    pub async fn reserved_items(&self, order:i32) -> Result<Vec<i32>> {
        sqlx::query_scalar("SELECT order_item_id FROM upstream_order_log WHERE local_order_id=$1
            AND release_policy IN ('wait_stock','wait_admin')").bind(order)
            .fetch_all(&self.pool).await.map_err(map_err)
    }

    pub async fn deliver_local(&self, log: &UpstreamOrderLog, group_id: i32, now: i64) -> Result<bool> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        // Local allocation and cancellation serialize on the same order row.
        if matches!(log.status.as_str(),"wait_stock"|"wait_admin"|"wait_date") {
            let paid: Option<i32> = sqlx::query_scalar(r#"SELECT order_id FROM "order"
                WHERE order_id=$1 AND pay_status=2 AND order_status=1 AND unpaid_amount=0 AND is_del=0 FOR UPDATE"#)
                .bind(log.local_order_id).fetch_optional(&mut *tx).await.map_err(map_err)?;
            if paid.is_none() {return Ok(false);}
        }
        if super::e_card::ECardRepository::allocate_in_tx(
            &mut tx, group_id, log.local_order_id, log.order_item_id, log.quantity,
        ).await?.is_none() {
            return Ok(false);
        }
        let result = sqlx::query("UPDATE upstream_order_log SET status='completed',update_time=$2
            WHERE id=$1 AND status='purchasing'")
            .bind(log.id).bind(now).execute(&mut *tx).await.map_err(map_err)?;
        if result.rows_affected() != 1 { return Err(Error::biz(409, "履约状态已改变")); }
        tx.commit().await.map_err(map_err)?;
        Ok(true)
    }

    pub async fn refresh_supply_stock(&self, product_id: i32, sku_id: i32, stock: i32) -> Result<()> {
        if sku_id > 0 {
            self.update_sku_stock(sku_id, stock).await?;
        } else {
            sqlx::query("UPDATE product_sku s SET sku_stock=$2 WHERE s.product_id=$1 AND s.is_enabled=1
                AND NOT EXISTS (SELECT 1 FROM product_source_binding b
                WHERE b.product_id=$1 AND b.sku_id=s.sku_id AND b.enabled=1)")
                .bind(product_id).bind(stock).execute(&self.pool).await.map_err(map_err)?;
        }
        self.summarize_supply_stock(product_id, stock).await
    }

    /// 共用同一组货源的规格只计算一次库存，独立库存按规格累加。
    pub async fn summarize_supply_stock(&self, product_id: i32, stock: i32) -> Result<()> {
        sqlx::query("UPDATE product SET product_stock=COALESCE((SELECT LEAST(SUM(available),2147483647)::integer
            FROM (SELECT MAX(s.sku_stock) AS available FROM product_sku s
              LEFT JOIN LATERAL (SELECT array_agg(DISTINCT b.upstream_product_id ORDER BY b.upstream_product_id) AS ids
                FROM product_source_binding b WHERE b.enabled=1 AND b.product_id=s.product_id AND
                b.sku_id=CASE WHEN EXISTS(SELECT 1 FROM product_source_binding x WHERE x.product_id=s.product_id AND x.sku_id=s.sku_id AND x.enabled=1) THEN s.sku_id ELSE 0 END) src ON true
              WHERE s.product_id=$1 AND s.is_enabled=1 GROUP BY src.ids, CASE WHEN src.ids IS NULL THEN s.sku_id END) shared_stock),$2)
            WHERE product_id=$1")
            .bind(product_id).bind(stock).execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    pub async fn list_bindings_by_product(
        &self,
        product_id: i32,
    ) -> Result<Vec<ProductSourceBinding>> {
        sqlx::query_as::<_, ProductSourceBinding>(&format!(
            "SELECT {BINDING_COLS} FROM product_source_binding WHERE product_id = $1 ORDER BY sort ASC, id ASC"
        ))
        .bind(product_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn list_bindings_by_sku(&self, sku_id: i32) -> Result<Option<ProductSourceBinding>> {
        sqlx::query_as::<_, ProductSourceBinding>(&format!(
            "SELECT {BINDING_COLS} FROM product_source_binding WHERE sku_id = $1 AND enabled = 1 ORDER BY sort, id LIMIT 1"
        ))
        .bind(sku_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按 (商品, SKU) 精确查启用中的绑定（2026-12-09 双层改造）：
    /// 同一层级按优先级取第一条。
    pub async fn list_bindings_by_product_sku(
        &self,
        product_id: i32,
        sku_id: i32,
    ) -> Result<Option<ProductSourceBinding>> {
        sqlx::query_as::<_, ProductSourceBinding>(&format!(
            "SELECT {BINDING_COLS} FROM product_source_binding WHERE product_id = $1 AND sku_id = $2 AND enabled = 1 ORDER BY sort, id LIMIT 1"
        ))
        .bind(product_id)
        .bind(sku_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 只取绑定校验需要的字段，避免依赖整行商品的列和类型。
    pub async fn product_card_group(&self, product_id: i32) -> Result<Option<i32>> {
        sqlx::query_scalar("SELECT card_group_id::integer FROM product WHERE product_id = $1")
            .bind(product_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// SKU 归属与 SKU 级卡券组（2026-12-09 双层改造）：返回
    /// (product_id, card_group_id)；SKU 不存在返回 None。供绑定保存校验
    /// 与「有效卡券组」解析使用。
    pub async fn find_sku_owner(&self, sku_id: i32) -> Result<Option<(i32, i32)>> {
        sqlx::query_as::<_, (i32, i32)>(
            "SELECT product_id, card_group_id FROM product_sku WHERE sku_id = $1",
        )
        .bind(sku_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn find_binding(&self, id: i32) -> Result<Option<ProductSourceBinding>> {
        sqlx::query_as::<_, ProductSourceBinding>(&format!(
            "SELECT {BINDING_COLS} FROM product_source_binding WHERE id = $1"
        ))
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn local_targets(&self, group: i32) -> Result<Vec<(i32, i32)>> {
        sqlx::query_as("SELECT DISTINCT product_id,sku_id FROM product_source_binding
            WHERE upstream_product_id=$1 AND enabled=1")
            .bind(-group).fetch_all(&self.pool).await.map_err(map_err)
    }

    pub async fn list_all_bindings(&self) -> Result<Vec<ProductSourceBinding>> {
        sqlx::query_as::<_, ProductSourceBinding>(&format!(
            "SELECT {BINDING_COLS} FROM product_source_binding ORDER BY id ASC"
        ))
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn insert_binding(
        &self,
        product_id: i32,
        sku_id: i32,
        upstream_product_ref: i32,
        display_name: &str,
        sale_price: rust_decimal::Decimal,
        sort: i32,
        enabled: i16,
        fulfillment_type: &str,
        fulfillment_mode: &str,
        quota_field: &str,
        quota_per_unit: rust_decimal::Decimal,
        link_valid_days: i32,
        form_schema: &str,
        submit_template: &str,
        result_mapping: &str,
        now: i64,
    ) -> Result<i32> {
        let row: (i32,) = sqlx::query_as(
            "INSERT INTO product_source_binding (product_id, sku_id, upstream_product_id, display_name, sale_price, sort, enabled, fulfillment_type, fulfillment_mode, quota_field, quota_per_unit, link_valid_days, form_schema, submit_template, result_mapping, add_time, update_time)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16,$16) RETURNING id",
        )
        .bind(product_id).bind(sku_id).bind(upstream_product_ref).bind(display_name)
        .bind(sale_price).bind(sort).bind(enabled).bind(fulfillment_type).bind(fulfillment_mode)
        .bind(quota_field).bind(quota_per_unit).bind(link_valid_days)
        .bind(form_schema).bind(submit_template).bind(result_mapping).bind(now)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn update_binding(
        &self,
        id: i32,
        display_name: &str,
        sale_price: rust_decimal::Decimal,
        sort: i32,
        enabled: i16,
        fulfillment_type: &str,
        fulfillment_mode: &str,
        quota_field: &str,
        quota_per_unit: rust_decimal::Decimal,
        link_valid_days: i32,
        form_schema: &str,
        submit_template: &str,
        result_mapping: &str,
        now: i64,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE product_source_binding SET display_name=$1, sale_price=$2, sort=$3, enabled=$4, fulfillment_type=$5, fulfillment_mode=$6, quota_field=$7, quota_per_unit=$8, link_valid_days=$9, form_schema=$10::jsonb, submit_template=$11::jsonb, result_mapping=$12::jsonb, update_time=$13 WHERE id=$14",
        )
        .bind(display_name).bind(sale_price).bind(sort).bind(enabled).bind(fulfillment_type)
        .bind(fulfillment_mode).bind(quota_field).bind(quota_per_unit).bind(link_valid_days)
        .bind(form_schema).bind(submit_template).bind(result_mapping).bind(now).bind(id)
        .execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    pub async fn delete_binding(&self, id: i32) -> Result<()> {
        sqlx::query("DELETE FROM product_source_binding WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 绑定建 SKU（与 product_manage 的 INSERT 口径一致）。
    pub async fn insert_sku(
        &self,
        product_id: i32,
        sku_value: &str,
        sku_stock: i32,
        sku_price: rust_decimal::Decimal,
        cost_price: rust_decimal::Decimal,
    ) -> Result<i32> {
        let row: (i32,) = sqlx::query_as(
            "INSERT INTO product_sku (product_id, sku_value, sku_data, sku_sn, sku_stock, sku_tsn, sku_price, is_enabled, market_price, cost_price, delivery_service_fee_type, delivery_service_fee_value, server_service_fee_type, server_service_fee_value, vendor_product_sku_id)
             VALUES ($1, $2, NULL, '', $3, '', $4, 1, $4, $5, 0, 0, 0, 0, NULL) RETURNING sku_id",
        )
        .bind(product_id).bind(sku_value).bind(sku_stock).bind(sku_price).bind(cost_price)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    pub async fn update_sku(
        &self,
        sku_id: i32,
        sku_value: &str,
        sku_price: rust_decimal::Decimal,
        enabled: i16,
    ) -> Result<()> {
        sqlx::query("UPDATE product_sku SET sku_value=$1, sku_price=$2, market_price=$2, is_enabled=$3 WHERE sku_id=$4")
            .bind(sku_value).bind(sku_price).bind(enabled).bind(sku_id)
            .execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    /// 同步回写 SKU 库存（上游 stock 即规格库存；失效置 0）。
    pub async fn update_sku_stock(&self, sku_id: i32, stock: i32) -> Result<()> {
        sqlx::query("UPDATE product_sku SET sku_stock=$1 WHERE sku_id=$2")
            .bind(stock)
            .bind(sku_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    pub async fn disable_sku(&self, sku_id: i32) -> Result<()> {
        sqlx::query("UPDATE product_sku SET is_enabled=0 WHERE sku_id=$1")
            .bind(sku_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    // ———————————————————— 采购/履约日志 ————————————————————

    /// 建单同事务预登记（awaiting_payment）。
    #[allow(clippy::too_many_arguments)]
    pub async fn insert_log_in_tx(
        &self,
        tx: &mut sqlx::Transaction<'_, Postgres>,
        local_order_id: i32,
        local_order_sn: &str,
        order_item_id: i32,
        user_id: i32,
        binding_id: i32,
        binding: &ProductSourceBinding,
        source_id: i32,
        upstream_product_id: &str,
        fulfillment_type: &str,
        fulfillment_mode: &str,
        quantity: i32,
        form_values: &str,
        quota_total: rust_decimal::Decimal,
        now: i64,
    ) -> Result<i32> {
        let row: Option<(i32,)> = sqlx::query_as(
            "INSERT INTO upstream_order_log (local_order_id, local_order_sn, order_item_id, user_id, binding_id, source_id, upstream_product_id, fulfillment_type, fulfillment_mode, quantity, currency, status, form_values, quota_total, add_time, update_time, binding_snapshot)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'usdt','awaiting_payment',$11::jsonb,$12,$13,$13,$14)
             ON CONFLICT (local_order_id, order_item_id) DO NOTHING RETURNING id",
        )
        .bind(local_order_id).bind(local_order_sn).bind(order_item_id).bind(user_id)
        .bind(binding_id).bind(source_id).bind(upstream_product_id).bind(fulfillment_type)
        .bind(fulfillment_mode).bind(quantity).bind(form_values).bind(quota_total).bind(now).bind(sqlx::types::Json(binding))
        .fetch_optional(&mut **tx)
        .await
        .map_err(map_err)?;
        Ok(row.map(|r| r.0).unwrap_or(0))
    }

    pub async fn order_binding(&self, log: &UpstreamOrderLog) -> Result<Option<ProductSourceBinding>> {
        let snapshot: Option<sqlx::types::Json<ProductSourceBinding>> =
            sqlx::query_scalar("SELECT binding_snapshot FROM upstream_order_log WHERE id=$1")
                .bind(log.id).fetch_one(&self.pool).await.map_err(map_err)?;
        if let Some(b) = snapshot { return Ok(Some(b.0)); }
        self.find_binding(log.binding_id).await
    }

    pub async fn find_log(&self, id: i32) -> Result<Option<UpstreamOrderLog>> {
        sqlx::query_as::<_, UpstreamOrderLog>(&format!(
            "SELECT {LOG_COLS} FROM upstream_order_log WHERE id = $1"
        ))
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn find_log_by_order_item(
        &self,
        order_id: i32,
        order_item_id: i32,
    ) -> Result<Option<UpstreamOrderLog>> {
        sqlx::query_as::<_, UpstreamOrderLog>(&format!(
            "SELECT {LOG_COLS} FROM upstream_order_log WHERE local_order_id = $1 AND order_item_id = $2"
        ))
        .bind(order_id)
        .bind(order_item_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn list_logs_by_order(&self, order_id: i32) -> Result<Vec<UpstreamOrderLog>> {
        sqlx::query_as::<_, UpstreamOrderLog>(&format!(
            "SELECT {LOG_COLS} FROM upstream_order_log WHERE local_order_id = $1 ORDER BY id ASC"
        ))
        .bind(order_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 支付成功后待处理的日志（awaiting_payment 且订单已付时由钩子领取）。
    pub async fn list_logs_by_order_and_status(
        &self,
        order_id: i32,
        status: &str,
    ) -> Result<Vec<UpstreamOrderLog>> {
        sqlx::query_as::<_, UpstreamOrderLog>(&format!(
            "SELECT {LOG_COLS} FROM upstream_order_log WHERE local_order_id = $1 AND status = $2 ORDER BY id ASC"
        ))
        .bind(order_id)
        .bind(status)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn list_logs_by_statuses(
        &self,
        statuses: &[&str],
        limit: i64,
    ) -> Result<Vec<UpstreamOrderLog>> {
        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(format!(
            "SELECT {LOG_COLS} FROM upstream_order_log WHERE status IN ("
        ));
        let mut sep = qb.separated(", ");
        for s in statuses {
            sep.push_bind(*s);
        }
        sep.push_unseparated(") ORDER BY id ASC LIMIT ");
        qb.push_bind(limit.max(1));
        qb.build_query_as::<UpstreamOrderLog>()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)
    }

    pub async fn list_logs_admin(
        &self,
        query: &OrderLogQuery,
        limit: i64,
        offset: i64,
    ) -> Result<(u64, Vec<UpstreamOrderLog>)> {
        let apply_filters = |qb: &mut QueryBuilder<'_, Postgres>| {
            if let Some(status) = query.status.as_deref().filter(|s| !s.is_empty()) {
                qb.push(" AND status = ").push_bind(status.to_owned());
            }
            if let Some(id) = query.source_id.filter(|id| *id > 0) {
                qb.push(" AND source_id = ").push_bind(id);
            }
            if let Some(keyword) = query.keyword.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                qb.push(" AND (strpos(lower(local_order_sn), lower(")
                    .push_bind(keyword.to_owned())
                    .push(")) > 0 OR strpos(lower(batch_id), lower(")
                    .push_bind(keyword.to_owned())
                    .push(")) > 0)");
            }
        };
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("SELECT COUNT(*) FROM upstream_order_log WHERE 1=1");
        apply_filters(&mut qb);
        let total: (i64,) = qb
            .build_query_as()
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(format!(
            "SELECT {LOG_COLS} FROM upstream_order_log WHERE 1=1"
        ));
        apply_filters(&mut qb);
        qb.push(" ORDER BY id DESC LIMIT ");
        qb.push_bind(limit.max(1));
        qb.push(" OFFSET ");
        qb.push_bind(offset.max(0));
        let rows = qb
            .build_query_as::<UpstreamOrderLog>()
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok((total.0.max(0) as u64, rows))
    }

    /// 条件领取：仅当状态在 `from` 内才置为 `to`（防重复采购/重复提交）。
    pub async fn claim_log_status(
        &self,
        id: i32,
        from: &[&str],
        to: &str,
        now: i64,
    ) -> Result<bool> {
        let mut qb: QueryBuilder<'_, Postgres> = QueryBuilder::new(
            "UPDATE upstream_order_log SET status = ",
        );
        qb.push_bind(to);
        qb.push(", update_time = ");
        qb.push_bind(now);
        qb.push(" WHERE id = ");
        qb.push_bind(id);
        qb.push(" AND status IN (");
        let mut sep = qb.separated(", ");
        for s in from {
            sep.push_bind(*s);
        }
        sep.push_unseparated(")");
        let res = qb.build().execute(&self.pool).await.map_err(map_err)?;
        Ok(res.rows_affected() > 0)
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn update_log_result(
        &self,
        id: i32,
        status: &str,
        cost_amount: Option<rust_decimal::Decimal>,
        batch_id: Option<&str>,
        upstream_order_group: Option<&str>,
        orders_text: Option<&str>,
        items: Option<(&str, &str)>,
        result_text: Option<&str>,
        error_en: Option<&str>,
        error_zh: Option<&str>,
        inc_retry: bool,
        now: i64,
    ) -> Result<()> {
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("UPDATE upstream_order_log SET status = ");
        qb.push_bind(status.to_string());
        qb.push(", update_time = ");
        qb.push_bind(now);
        if let Some(v) = cost_amount {
            qb.push(", cost_amount = ");
            qb.push_bind(v);
        }
        if let Some(v) = batch_id {
            qb.push(", batch_id = ");
            qb.push_bind(v.to_string());
        }
        if let Some(v) = upstream_order_group {
            qb.push(", upstream_order_group = ");
            qb.push_bind(v.to_string());
        }
        if let Some(v) = orders_text {
            qb.push(", orders_text = ");
            qb.push_bind(v.to_string());
        }
        if let Some((enc, nonce)) = items {
            qb.push(", items_enc = ");
            qb.push_bind(enc.to_string());
            qb.push(", items_nonce = ");
            qb.push_bind(nonce.to_string());
        }
        if let Some(v) = result_text {
            qb.push(", result_text = ");
            qb.push_bind(v.to_string());
        }
        if let Some(v) = error_en {
            qb.push(", error_en = ");
            qb.push_bind(v.to_string());
        }
        if let Some(v) = error_zh {
            qb.push(", error_zh = ");
            qb.push_bind(v.to_string());
        }
        if inc_retry {
            qb.push(", retry_count = retry_count + 1");
        }
        qb.push(" WHERE id = ");
        qb.push_bind(id);
        qb.build().execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    // ———————————————————— 履约链接 + 提交 ————————————————————

    #[allow(clippy::too_many_arguments)]
    pub async fn insert_link(
        &self,
        order_log_id: i32,
        order_id: i32,
        user_id: i32,
        token_hash: &str,
        token_enc: &str,
        token_nonce: &str,
        expires_at: i64,
        now: i64,
    ) -> Result<i32> {
        let row: (i32,) = sqlx::query_as(
            "INSERT INTO upstream_fulfillment_link (order_log_id, order_id, user_id, token_hash, token_enc, token_nonce, status, expires_at, add_time, update_time)
             VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8,$8)
             ON CONFLICT (order_log_id) DO UPDATE SET update_time = EXCLUDED.update_time
             RETURNING id",
        )
        .bind(order_log_id).bind(order_id).bind(user_id).bind(token_hash)
        .bind(token_enc).bind(token_nonce).bind(expires_at).bind(now)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    pub async fn find_link_by_token_hash(
        &self,
        token_hash: &str,
    ) -> Result<Option<UpstreamFulfillmentLink>> {
        sqlx::query_as::<_, UpstreamFulfillmentLink>(&format!(
            "SELECT {LINK_COLS} FROM upstream_fulfillment_link WHERE token_hash = $1"
        ))
        .bind(token_hash)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn find_link_by_log(
        &self,
        order_log_id: i32,
    ) -> Result<Option<UpstreamFulfillmentLink>> {
        sqlx::query_as::<_, UpstreamFulfillmentLink>(&format!(
            "SELECT {LINK_COLS} FROM upstream_fulfillment_link WHERE order_log_id = $1"
        ))
        .bind(order_log_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 重置/作废链接：换 token（重置）或置 status=2（作废）。
    pub async fn update_link_token(
        &self,
        id: i32,
        token_hash: &str,
        token_enc: &str,
        token_nonce: &str,
        status: i16,
        expires_at: i64,
        now: i64,
    ) -> Result<()> {
        sqlx::query("UPDATE upstream_fulfillment_link SET token_hash=$1, token_enc=$2, token_nonce=$3, status=$4, expires_at=$5, update_time=$6 WHERE id=$7")
            .bind(token_hash).bind(token_enc).bind(token_nonce).bind(status).bind(expires_at).bind(now).bind(id)
            .execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    // 同一链接提交串行化，锁定后再次核对令牌，防止并发重置和超额提交。
    pub async fn lock_link(&self, link: &UpstreamFulfillmentLink, now: i64) -> Result<sqlx::Transaction<'static, Postgres>> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        let row: Option<i32> = sqlx::query_scalar("SELECT id FROM upstream_fulfillment_link
            WHERE id=$1 AND token_hash=$2 AND status=1 AND (expires_at=0 OR expires_at>=$3)
            FOR UPDATE SKIP LOCKED")
            .bind(link.id).bind(&link.token_hash).bind(now)
            .fetch_optional(&mut *tx).await.map_err(map_err)?;
        if row.is_none() { return Err(Error::biz(409, "链接已失效或正在提交，请刷新后重试")); }
        Ok(tx)
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn insert_submission(
        &self,
        tx: &mut sqlx::Transaction<'_, Postgres>,
        link_id: i32,
        order_log_id: i32,
        line_no: i32,
        form_values: &str,
        orders_text: &str,
        quota_used: rust_decimal::Decimal,
        batch_id: &str,
        now: i64,
    ) -> Result<i32> {
        let row: (i32,) = sqlx::query_as(
            "INSERT INTO upstream_fulfillment_submission (link_id, order_log_id, line_no, form_values, orders_text, quota_used, batch_id, status, submitted_at, started_at)
             VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,'processing',$8,$8) RETURNING id",
        )
        .bind(link_id).bind(order_log_id).bind(line_no).bind(form_values)
        .bind(orders_text).bind(quota_used).bind(batch_id).bind(now)
        .fetch_one(&mut **tx)
        .await
        .map_err(map_err)?;
        Ok(row.0)
    }

    pub async fn list_submissions_by_link(
        &self,
        link_id: i32,
    ) -> Result<Vec<UpstreamFulfillmentSubmission>> {
        sqlx::query_as::<_, UpstreamFulfillmentSubmission>(&format!(
            "SELECT {SUB_COLS} FROM upstream_fulfillment_submission WHERE link_id = $1 ORDER BY id ASC"
        ))
        .bind(link_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn list_submissions_by_batch(
        &self,
        batch_id: &str,
        log_id: i32,
    ) -> Result<Vec<UpstreamFulfillmentSubmission>> {
        sqlx::query_as::<_, UpstreamFulfillmentSubmission>(&format!(
            "SELECT {SUB_COLS} FROM upstream_fulfillment_submission WHERE batch_id = $1 AND order_log_id=$2 ORDER BY line_no ASC"
        ))
        .bind(batch_id).bind(log_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn list_processing_submissions(
        &self,
        limit: i64,
    ) -> Result<Vec<UpstreamFulfillmentSubmission>> {
        sqlx::query_as::<_, UpstreamFulfillmentSubmission>(&format!(
            "SELECT {SUB_COLS} FROM upstream_fulfillment_submission WHERE status = 'processing' ORDER BY id ASC LIMIT $1"
        ))
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    pub async fn update_submission_status(
        &self,
        id: i32,
        status: &str,
        result_text: Option<&str>,
        error_en: Option<&str>,
        error_zh: Option<&str>,
        finished_at: i64,
    ) -> Result<()> {
        let mut qb: QueryBuilder<'_, Postgres> =
            QueryBuilder::new("UPDATE upstream_fulfillment_submission SET status = ");
        qb.push_bind(status.to_string());
        if let Some(v) = result_text {
            qb.push(", result_text = ");
            qb.push_bind(v.to_string());
        }
        if let Some(v) = error_en {
            qb.push(", error_en = ");
            qb.push_bind(v.to_string());
        }
        if let Some(v) = error_zh {
            qb.push(", error_zh = ");
            qb.push_bind(v.to_string());
        }
        if finished_at > 0 {
            qb.push(", finished_at = ");
            qb.push_bind(finished_at);
        }
        qb.push(" WHERE id = ");
        qb.push_bind(id);
        qb.build().execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    /// 标记提交开始处理时间（时间线「工作开始」）。
    pub async fn update_submission_started(&self, id: i32, now: i64) -> Result<()> {
        sqlx::query(
            "UPDATE upstream_fulfillment_submission SET started_at=$1 WHERE id=$2 AND started_at=0",
        )
        .bind(now)
        .bind(id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 已占额度：processing/completed/manual 的提交计入（failed 退回）。
    pub async fn quota_used_by_link(&self, link_id: i32) -> Result<rust_decimal::Decimal> {
        let row: (Option<rust_decimal::Decimal>,) = sqlx::query_as(
            "SELECT SUM(quota_used) FROM upstream_fulfillment_submission WHERE link_id = $1 AND status IN ('processing','completed','manual')",
        )
        .bind(link_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0.unwrap_or_default())
    }
}

fn push_product_filters(
    qb: &mut QueryBuilder<'_, Postgres>,
    source_id: Option<i32>,
    keyword: Option<&str>,
    status: Option<i16>,
) {
    if let Some(s) = source_id {
        qb.push(" AND source_id = ");
        qb.push_bind(s);
    }
    if let Some(kw) = keyword {
        if !kw.trim().is_empty() {
            qb.push(" AND (name ILIKE ");
            qb.push_bind(format!("%{}%", kw.trim()));
            qb.push(" OR name_zh ILIKE ");
            qb.push_bind(format!("%{}%", kw.trim()));
            qb.push(" OR upstream_product_id = ");
            qb.push_bind(kw.trim().to_string());
            qb.push(")");
        }
    }
    if let Some(s) = status {
        qb.push(" AND status = ");
        qb.push_bind(s);
    }
}

fn map_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}
