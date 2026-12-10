//! TD-003 拆分：order_admin 仓储子模块 —— 物流公司、用户、店铺、商品等关联数据查询。

use nextrade_core::entities::{
    Shop, User,
};
use nextrade_core::Result;
use super::{map_err, OrderAdminRepository};

impl OrderAdminRepository {
    /// 物流公司名称（对应 Java `logisticsCompanyService.getById(id).getLogisticsName()`）。
    pub async fn find_company_name(&self, logistics_id: i32) -> Result<Option<String>> {
        let row: Option<(String,)> = sqlx::query_as(
            "SELECT logistics_name FROM logistics_company WHERE logistics_id = $1 LIMIT 1",
        )
        .bind(logistics_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.map(|r| r.0))
    }

    /// 物流公司编码 + 名称（快递鸟查询需要 `logistics_code`）。
    pub async fn find_company_code_name(
        &self,
        logistics_id: i32,
    ) -> Result<Option<(String, String)>> {
        let row: Option<(String, String)> = sqlx::query_as(
            "SELECT logistics_code, logistics_name FROM logistics_company WHERE logistics_id = $1 LIMIT 1",
        )
        .bind(logistics_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row)
    }

    /// 按物流公司名称精确匹配 ID（批量发货导入：Java `eq(logisticsName).last("LIMIT 1")`）。
    pub async fn find_logistics_company_id_by_name(&self, name: &str) -> Result<Option<i32>> {
        let row: Option<(i32,)> = sqlx::query_as(
            "SELECT logistics_id FROM logistics_company WHERE logistics_name = $1 LIMIT 1",
        )
        .bind(name)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.map(|r| r.0))
    }

    // ————————————————————— 售后占用数量 —————————————————————

    /// 仍在售（`product_status = 1`）的商品ID集合（对应 Java `hasAvailableRebuyItems`）。
    pub async fn on_sale_product_ids(&self, product_ids: &[i32]) -> Result<Vec<i32>> {
        if product_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; product_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT product_id FROM product WHERE product_status = 1 AND product_id IN ({placeholders})"
        ));
        let mut q = sqlx::query_as::<_, (i32,)>(&sql);
        for id in product_ids {
            q = q.bind(*id);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 批量查询拼团记录：`(order_id, groupon_promotion_record_id, join_status)`。
    ///
    /// 对应 Java `grouponPromotionRecordService`：同一订单存在多条时取第一条
    /// （Java `Collectors.toMap` 的 `(a, b) -> a` 语义）。
    pub async fn find_groupon_records(&self, order_ids: &[i32]) -> Result<Vec<(i32, i64, i32)>> {
        if order_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; order_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT order_id, groupon_promotion_record_id, join_status
               FROM groupon_promotion_record
              WHERE order_id IN ({placeholders})
              ORDER BY groupon_promotion_record_id ASC"
        ));
        let mut q = sqlx::query_as::<_, (i64, i64, i32)>(&sql);
        for id in order_ids {
            q = q.bind(*id);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        let mut out: Vec<(i32, i64, i32)> = Vec::new();
        for (order_id, rec_id, join_status) in rows {
            let oid = i32::try_from(order_id).unwrap_or(i32::MAX);
            if out.iter().any(|(id, _, _)| *id == oid) {
                continue; // 保留首条，与 Java toMap 冲突合并策略一致
            }
            out.push((oid, rec_id, join_status));
        }
        Ok(out)
    }

    /// 批量取用户（订单列表/详情的用户信息）。
    pub async fn find_users(&self, user_ids: &[i32]) -> Result<Vec<User>> {
        if user_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; user_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!("SELECT * FROM \"user\" WHERE user_id IN ({placeholders})"));
        let mut q = sqlx::query_as::<_, User>(&sql);
        for id in user_ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

    /// 批量取店铺。
    pub async fn find_shops(&self, shop_ids: &[i32]) -> Result<Vec<Shop>> {
        if shop_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; shop_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!("SELECT * FROM shop WHERE shop_id IN ({placeholders})"));
        let mut q = sqlx::query_as::<_, Shop>(&sql);
        for id in shop_ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

    /// 是否存在仍在售的商品（对应 Java `hasAvailableRebuyItems`：
    /// `product_status = 1` 即 Constants.YES）。
    pub async fn any_product_on_sale(&self, product_ids: &[i32]) -> Result<bool> {
        let on_sale = self.on_sale_product_ids(product_ids).await?;
        Ok(!on_sale.is_empty())
    }

    // ————————————————————— 管理端操作（wave3 扩展） —————————————————————

    /// 管理员导出列配置（`admin_user.order_export`，JSON 字符串数组）。
    pub async fn find_admin_order_export(&self, admin_id: i32) -> Result<Option<String>> {
        let row: Option<(Option<String>,)> =
            sqlx::query_as("SELECT order_export FROM admin_user WHERE admin_id = $1 LIMIT 1")
                .bind(admin_id)
                .fetch_optional(&self.pool)
                .await
                .map_err(map_err)?;
        Ok(row.and_then(|r| r.0))
    }

    /// 读取配置项原始值（`config.biz_code`，Java `ConfigService#getConfigVal`）。
    pub async fn find_config_val(&self, biz_code: &str) -> Result<Option<String>> {
        let row: Option<(Option<String>,)> =
            sqlx::query_as("SELECT biz_val FROM config WHERE biz_code = $1 AND is_del = 0 LIMIT 1")
                .bind(biz_code)
                .fetch_optional(&self.pool)
                .await
                .map_err(map_err)?;
        Ok(row.and_then(|r| r.0))
    }

    /// 电子面单日志（`orderPrintBill`，取最新一条）。
    pub async fn find_logistics_api_log(
        &self,
        order_id: i32,
    ) -> Result<Option<nextrade_core::entities::LogisticsApiLog>> {
        sqlx::query_as::<_, nextrade_core::entities::LogisticsApiLog>(
            "SELECT * FROM logistics_api_log WHERE order_id = $1 ORDER BY id DESC LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 批量取商品（`getAddProductInfo` / 导出重量）。
    pub async fn find_products(&self, product_ids: &[i32]) -> Result<Vec<nextrade_core::entities::Product>> {
        if product_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; product_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!("SELECT * FROM product WHERE product_id IN ({placeholders})"));
        let mut q = sqlx::query_as::<_, nextrade_core::entities::Product>(&sql);
        for id in product_ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

    /// 地区名（`modifyConsignee`：按 `region_ids` 回填 `region_names`）。
    pub async fn find_region_names(&self, region_ids: &[i32]) -> Result<Vec<String>> {
        if region_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; region_ids.len()].join(", ");
        let fields = region_ids
            .iter()
            .map(|v| v.to_string())
            .collect::<Vec<_>>()
            .join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT region_id, region_name FROM region WHERE region_id IN ({placeholders}) \
             ORDER BY array_position(ARRAY[{fields}], region_id)"
        ));
        let mut q = sqlx::query_as::<_, (i32, String)>(&sql);
        for id in region_ids {
            q = q.bind(*id);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.1).collect())
    }

}
