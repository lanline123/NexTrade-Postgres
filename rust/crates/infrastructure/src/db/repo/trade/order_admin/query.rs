//! TD-003 拆分：order_admin 仓储子模块 —— 订单与明细的分页、计数与按条件查询。

use nextrade_core::entities::{
    Order, OrderItem,
};
use nextrade_core::models::trade::order_admin::OrderListQuery;
use nextrade_core::Result;
use super::{Bind, ProxyOrderExtRow, map_err, OrderAdminRepository};
use super::filter::{build_filter, order_by_clause};

/// 把 `Bind` 列表按顺序绑定到查询上（宏展开以便同时适配不同返回行类型）。
macro_rules! bind_all {
    ($q:expr, $binds:expr) => {{
        let mut q = $q;
        for b in $binds.iter() {
            q = match b {
                Bind::I32(v) => q.bind(*v),
                Bind::I64(v) => q.bind(*v),
                Bind::Str(v) => q.bind(v.as_str()),
                Bind::Decimal(v) => q.bind(*v),
                Bind::Null => q.bind(Option::<i32>::None),
            };
        }
        q
    }};
}

impl OrderAdminRepository {
    /// 按订单ID查询。
    pub async fn find_order(&self, order_id: i32) -> Result<Option<Order>> {
        sqlx::query_as::<_, Order>("SELECT \"order_id\", \"order_sn\", \"user_id\", \"parent_order_id\", \"parent_order_sn\", \"order_status\", \"shipping_status\", \"pay_status\", \"add_time\", \"consignee\", \"address\", \"region_ids\", \"region_names\", \"address_data\", \"mobile\", \"email\", \"buyer_note\", \"admin_note\", \"shipping_method\", \"logistics_id\", \"logistics_provider\", \"logistics_name\", \"shipping_type_id\", \"shipping_type_name\", \"tracking_no\", \"shipping_time\", \"received_time\", \"pay_type_id\", \"pay_time\", \"use_points\", \"is_need_commisson\", \"distribution_status\", \"referrer_user_id\", \"is_del\", \"shop_id\", \"is_store_splited\", \"is_valid\", \"comment_status\", \"total_amount\", \"paid_amount\", \"unpaid_amount\", \"unrefund_amount\", \"product_amount\", \"coupon_amount\", \"points_amount\", \"discount_amount\", \"balance\", \"credit_amount\", \"is_credit_order\", \"online_paid_amount\", \"offline_paid_amount\", \"service_fee\", \"shipping_fee\", \"invoice_fee\", \"order_extension\", \"order_source\", \"invoice_data\", \"out_trade_no\", \"is_settlement\", \"is_exchange_order\", \"order_type\", \"is_cycle_order\", \"is_card_order\", \"is_presale\", \"presale_type\", \"mark\", \"vendor_id\", \"cancel_remark\", \"cash_amount\", \"cash_change_amount\", \"round_off_dime_amount\", \"round_off_cents_amount\", \"pos_user_id\", \"device_code\", \"discount_change_price\", \"tax_rate\", \"tax_rate_amount\", \"change_price_data\"::text AS \"change_price_data\", \"gift_card_amount\", \"delivery_date\"::text AS \"delivery_date\", \"delivery_time_slot\", \"period_index\", \"time_index\", \"table_id\", \"table_no\", \"table_area_name\", \"dining_count\" FROM \"order\" WHERE order_id = $1 LIMIT 1")
            .bind(order_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 代客跨店分成记录（我方新增，`proxy_order_ext`；含两店名称子查询）。
    /// 无记录返回 None（同店单 / 普通单常态）。
    pub async fn find_proxy_order_ext(
        &self,
        order_id: i32,
    ) -> Result<Option<ProxyOrderExtRow>> {
        let row = sqlx::query_as::<_, ProxyOrderExtRow>("SELECT e.proxy_shop_id, (SELECT shop_title FROM shop WHERE shop_id = e.proxy_shop_id) AS proxy_shop_title, e.fulfill_shop_id, (SELECT shop_title FROM shop WHERE shop_id = e.fulfill_shop_id) AS fulfill_shop_title, e.platform_rate, e.proxy_rate, e.fulfill_rate, e.split_base, e.platform_amount, e.proxy_amount, e.fulfill_amount, e.split_status, e.hall_status, e.hall_deadline, e.accept_time, e.assign_type, e.reassign_count FROM proxy_order_ext e WHERE e.order_id = $1 LIMIT 1")
            .bind(order_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(row)
    }

    /// 子订单数量（对应 Java `detail` 中 `parent_order_id = id` 的 count，
    /// 用于判断失效父单是否已被拆单）。
    pub async fn count_children(&self, parent_order_id: i32) -> Result<i64> {
        let row: (i64,) =
            sqlx::query_as("SELECT COUNT(*) FROM \"order\" WHERE parent_order_id = $1")
                .bind(parent_order_id)
                .fetch_one(&self.pool)
                .await
                .map_err(map_err)?;
        Ok(row.0)
    }

    /// 订单分页（对应 Java `OrderServiceImpl#list` + `buildQueryWrapper`）。
    ///
    /// `platform_view` 对应 Java 的「非店铺/非供应商视角」
    /// （`getShopId() <= 0 && getVendorId() <= 0`）；平台视角会额外排除
    /// 未支付的拆单子单与已失效父单。
    pub async fn paginate_orders(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
    ) -> Result<(u64, Vec<Order>)> {
        let (where_sql, binds) = build_filter(q, platform_view)?;
        let (limit, offset) = (q.page_size(), (q.page_no() - 1) * q.page_size());

        let total_sql = crate::db::to_pg_placeholders(&format!("SELECT COUNT(*) FROM \"order\"{where_sql}"));
        let total: (i64,) = bind_all!(sqlx::query_as::<_, (i64,)>(&total_sql), binds)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;

        let rows_sql = crate::db::to_pg_placeholders(&format!(
            "SELECT \"order_id\", \"order_sn\", \"user_id\", \"parent_order_id\", \"parent_order_sn\", \"order_status\", \"shipping_status\", \"pay_status\", \"add_time\", \"consignee\", \"address\", \"region_ids\", \"region_names\", \"address_data\", \"mobile\", \"email\", \"buyer_note\", \"admin_note\", \"shipping_method\", \"logistics_id\", \"logistics_provider\", \"logistics_name\", \"shipping_type_id\", \"shipping_type_name\", \"tracking_no\", \"shipping_time\", \"received_time\", \"pay_type_id\", \"pay_time\", \"use_points\", \"is_need_commisson\", \"distribution_status\", \"referrer_user_id\", \"is_del\", \"shop_id\", \"is_store_splited\", \"is_valid\", \"comment_status\", \"total_amount\", \"paid_amount\", \"unpaid_amount\", \"unrefund_amount\", \"product_amount\", \"coupon_amount\", \"points_amount\", \"discount_amount\", \"balance\", \"credit_amount\", \"is_credit_order\", \"online_paid_amount\", \"offline_paid_amount\", \"service_fee\", \"shipping_fee\", \"invoice_fee\", \"order_extension\", \"order_source\", \"invoice_data\", \"out_trade_no\", \"is_settlement\", \"is_exchange_order\", \"order_type\", \"is_cycle_order\", \"is_card_order\", \"is_presale\", \"presale_type\", \"mark\", \"vendor_id\", \"cancel_remark\", \"cash_amount\", \"cash_change_amount\", \"round_off_dime_amount\", \"round_off_cents_amount\", \"pos_user_id\", \"device_code\", \"discount_change_price\", \"tax_rate\", \"tax_rate_amount\", \"change_price_data\"::text AS \"change_price_data\", \"gift_card_amount\", \"delivery_date\"::text AS \"delivery_date\", \"delivery_time_slot\", \"period_index\", \"time_index\", \"table_id\", \"table_no\", \"table_area_name\", \"dining_count\" FROM \"order\"{where_sql}{} LIMIT ? OFFSET ?",
            order_by_clause(q)
        ));
        let rows = bind_all!(sqlx::query_as::<_, Order>(&rows_sql), binds)
            .bind(limit as i64)
            .bind(offset as i64)
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;

        Ok((total.0.max(0) as u64, rows))
    }

    /// 批量查询订单明细（列表页按当前页 orderId 一次取回，消除 N+1）。
    pub async fn find_items_by_order_ids(&self, order_ids: &[i32]) -> Result<Vec<OrderItem>> {
        if order_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; order_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT \"item_id\", \"order_id\", \"order_sn\", \"user_id\", \"price\", \"quantity\", \"product_id\", \"product_name\", \"product_sn\", \"pic_thumb\", \"sku_id\", \"sku_data\", \"delivery_quantity\", \"product_type\", \"is_gift\", \"shop_id\", \"is_pin\", \"prepay_price\", \"commission\", \"origin_price\", \"promotion_data\", \"is_seckill\", \"extra_sku_data\", \"suppliers_id\", \"card_group_name\", \"vendor_product_id\", \"vendor_product_sku_id\", \"vendor_id\", \"vendor_product_supply_price\", \"change_price_data\"::text AS \"change_price_data\", \"admin_change_pre_price\", \"gift_card_id\", \"delivery_service_fee\", \"server_service_fee\", \"is_wholesale_line\", \"wholesale_grade_id\", \"wholesale_base_price\", \"cost_price\" FROM order_item WHERE order_id IN ({placeholders}) ORDER BY order_id ASC, item_id ASC"
        ));
        let mut q = sqlx::query_as::<_, OrderItem>(&sql);
        for id in order_ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

    /// 查询单个订单的明细。
    pub async fn find_items(&self, order_id: i32) -> Result<Vec<OrderItem>> {
        sqlx::query_as::<_, OrderItem>(
            "SELECT \"item_id\", \"order_id\", \"order_sn\", \"user_id\", \"price\", \"quantity\", \"product_id\", \"product_name\", \"product_sn\", \"pic_thumb\", \"sku_id\", \"sku_data\", \"delivery_quantity\", \"product_type\", \"is_gift\", \"shop_id\", \"is_pin\", \"prepay_price\", \"commission\", \"origin_price\", \"promotion_data\", \"is_seckill\", \"extra_sku_data\", \"suppliers_id\", \"card_group_name\", \"vendor_product_id\", \"vendor_product_sku_id\", \"vendor_id\", \"vendor_product_supply_price\", \"change_price_data\"::text AS \"change_price_data\", \"admin_change_pre_price\", \"gift_card_id\", \"delivery_service_fee\", \"server_service_fee\", \"is_wholesale_line\", \"wholesale_grade_id\", \"wholesale_base_price\", \"cost_price\" FROM order_item WHERE order_id = $1 ORDER BY item_id ASC",
        )
        .bind(order_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 删除订单的商品明细数量（发货拆单时 Java 会删除原订单明细，这里只统计）。
    pub async fn count_items(&self, order_id: i32) -> Result<i64> {
        let row: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM order_item WHERE order_id = $1")
            .bind(order_id)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(row.0)
    }

    // ————————————————————— 发货 —————————————————————

    /// 按订单号查询（批量发货导入 / 换单号唯一性校验）。
    pub async fn find_order_by_sn(&self, order_sn: &str) -> Result<Option<Order>> {
        sqlx::query_as::<_, Order>("SELECT * FROM \"order\" WHERE order_sn = $1 LIMIT 1")
            .bind(order_sn)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 子订单列表（`parent_order_id = ?`，Java `lambdaQuery().eq(parentOrderId, id)`）。
    pub async fn find_children(&self, parent_order_id: i32) -> Result<Vec<Order>> {
        sqlx::query_as::<_, Order>(
            "SELECT \"order_id\", \"order_sn\", \"user_id\", \"parent_order_id\", \"parent_order_sn\", \"order_status\", \"shipping_status\", \"pay_status\", \"add_time\", \"consignee\", \"address\", \"region_ids\", \"region_names\", \"address_data\", \"mobile\", \"email\", \"buyer_note\", \"admin_note\", \"shipping_method\", \"logistics_id\", \"logistics_provider\", \"logistics_name\", \"shipping_type_id\", \"shipping_type_name\", \"tracking_no\", \"shipping_time\", \"received_time\", \"pay_type_id\", \"pay_time\", \"use_points\", \"is_need_commisson\", \"distribution_status\", \"referrer_user_id\", \"is_del\", \"shop_id\", \"is_store_splited\", \"is_valid\", \"comment_status\", \"total_amount\", \"paid_amount\", \"unpaid_amount\", \"unrefund_amount\", \"product_amount\", \"coupon_amount\", \"points_amount\", \"discount_amount\", \"balance\", \"credit_amount\", \"is_credit_order\", \"online_paid_amount\", \"offline_paid_amount\", \"service_fee\", \"shipping_fee\", \"invoice_fee\", \"order_extension\", \"order_source\", \"invoice_data\", \"out_trade_no\", \"is_settlement\", \"is_exchange_order\", \"order_type\", \"is_cycle_order\", \"is_card_order\", \"is_presale\", \"presale_type\", \"mark\", \"vendor_id\", \"cancel_remark\", \"cash_amount\", \"cash_change_amount\", \"round_off_dime_amount\", \"round_off_cents_amount\", \"pos_user_id\", \"device_code\", \"discount_change_price\", \"tax_rate\", \"tax_rate_amount\", \"change_price_data\"::text AS \"change_price_data\", \"gift_card_amount\", \"delivery_date\"::text AS \"delivery_date\", \"delivery_time_slot\", \"period_index\", \"time_index\", \"table_id\", \"table_no\", \"table_area_name\", \"dining_count\" FROM \"order\" WHERE parent_order_id = $1 ORDER BY order_id ASC",
        )
        .bind(parent_order_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 子订单 ID 列表（`parentDetail` 的 `subOrderIds`）。
    pub async fn find_sub_order_ids(&self, parent_order_id: i32) -> Result<Vec<i32>> {
        let rows: Vec<(i32,)> =
            sqlx::query_as("SELECT order_id FROM \"order\" WHERE parent_order_id = $1 ORDER BY order_id ASC")
                .bind(parent_order_id)
                .fetch_all(&self.pool)
                .await
                .map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 批量取订单支付方式（`paylog.pay_code`，导出用）。
    pub async fn find_pay_codes(&self, order_ids: &[i32]) -> Result<Vec<(i32, String)>> {
        if order_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; order_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT order_id, pay_code FROM paylog WHERE order_id IN ({placeholders}) ORDER BY paylog_id ASC"
        ));
        let mut q = sqlx::query_as::<_, (i32, String)>(&sql);
        for id in order_ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

    /// 拆单日志（`order_split_log`，取最新一条：`(parent_order_id, parent_order_data)`）。
    pub async fn find_order_split_log(
        &self,
        order_id: i32,
    ) -> Result<Option<(i32, Option<String>)>> {
        let row: Option<(i32, Option<String>)> = sqlx::query_as(
            "SELECT parent_order_id, parent_order_data FROM order_split_log \
             WHERE order_id = $1 ORDER BY log_id DESC LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row)
    }

    /// 按订单状态聚合数量（\"statusCount\" 的单条 GROUP BY 版本）。
    pub async fn status_counts(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
    ) -> Result<Vec<(i32, i64)>> {
        let mut plain = q.clone();
        plain.order_status = None;
        let (where_sql, binds) = build_filter(&plain, platform_view)?;
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT order_status, COUNT(*) FROM \"order\"{where_sql} GROUP BY order_status"
        ));
        let rows: Vec<(i32, i64)> = bind_all!(sqlx::query_as::<_, (i32, i64)>(&sql), binds)
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(rows)
    }

    /// 复用列表筛选条件，按指定 `order_status`（`-2` = 已删除）计数。
    pub async fn count_with_status_filter(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
        order_status: Option<&str>,
    ) -> Result<i64> {
        let mut copy = q.clone();
        copy.order_status = order_status.map(str::to_string);
        let (where_sql, binds) = build_filter(&copy, platform_view)?;
        let sql = crate::db::to_pg_placeholders(&format!("SELECT COUNT(*) FROM \"order\"{where_sql}"));
        let row: (i64,) = bind_all!(sqlx::query_as::<_, (i64,)>(&sql), binds)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(row.0.max(0))
    }

    /// 指定页/页大小的订单分页（`orderExport` 分批导出用，不受 BasePage 100 限制）。
    pub async fn paginate_orders_with(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
        page: u64,
        size: u64,
    ) -> Result<(u64, Vec<Order>)> {
        let (where_sql, binds) = build_filter(q, platform_view)?;
        let limit = size.max(1);
        let offset = page.saturating_sub(1) * limit;
        let count_binds = binds.clone();
        let total_sql = crate::db::to_pg_placeholders(&format!("SELECT COUNT(*) FROM \"order\"{where_sql}"));
        let total: (i64,) = bind_all!(sqlx::query_as::<_, (i64,)>(&total_sql), count_binds)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        let rows_sql = crate::db::to_pg_placeholders(&format!(
            "SELECT \"order_id\", \"order_sn\", \"user_id\", \"parent_order_id\", \"parent_order_sn\", \"order_status\", \"shipping_status\", \"pay_status\", \"add_time\", \"consignee\", \"address\", \"region_ids\", \"region_names\", \"address_data\", \"mobile\", \"email\", \"buyer_note\", \"admin_note\", \"shipping_method\", \"logistics_id\", \"logistics_provider\", \"logistics_name\", \"shipping_type_id\", \"shipping_type_name\", \"tracking_no\", \"shipping_time\", \"received_time\", \"pay_type_id\", \"pay_time\", \"use_points\", \"is_need_commisson\", \"distribution_status\", \"referrer_user_id\", \"is_del\", \"shop_id\", \"is_store_splited\", \"is_valid\", \"comment_status\", \"total_amount\", \"paid_amount\", \"unpaid_amount\", \"unrefund_amount\", \"product_amount\", \"coupon_amount\", \"points_amount\", \"discount_amount\", \"balance\", \"credit_amount\", \"is_credit_order\", \"online_paid_amount\", \"offline_paid_amount\", \"service_fee\", \"shipping_fee\", \"invoice_fee\", \"order_extension\", \"order_source\", \"invoice_data\", \"out_trade_no\", \"is_settlement\", \"is_exchange_order\", \"order_type\", \"is_cycle_order\", \"is_card_order\", \"is_presale\", \"presale_type\", \"mark\", \"vendor_id\", \"cancel_remark\", \"cash_amount\", \"cash_change_amount\", \"round_off_dime_amount\", \"round_off_cents_amount\", \"pos_user_id\", \"device_code\", \"discount_change_price\", \"tax_rate\", \"tax_rate_amount\", \"change_price_data\"::text AS \"change_price_data\", \"gift_card_amount\", \"delivery_date\"::text AS \"delivery_date\", \"delivery_time_slot\", \"period_index\", \"time_index\", \"table_id\", \"table_no\", \"table_area_name\", \"dining_count\" FROM \"order\"{where_sql}{} LIMIT ? OFFSET ?",
            order_by_clause(q)
        ));
        let rows = bind_all!(sqlx::query_as::<_, Order>(&rows_sql), binds)
            .bind(limit as i64)
            .bind(offset as i64)
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;
        Ok((total.0.max(0) as u64, rows))
    }

    /// 查询订单店铺金额明细（`order_amount_detail`）。
    pub async fn find_amount_details(
        &self,
        order_id: i32,
    ) -> Result<Vec<nextrade_core::entities::OrderAmountDetail>> {
        sqlx::query_as::<_, nextrade_core::entities::OrderAmountDetail>(
            "SELECT * FROM order_amount_detail WHERE order_id = $1 ORDER BY order_discount_detail_id ASC",
        )
        .bind(order_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 查询订单优惠券明细（拆单时按子单店铺复制）。
    pub async fn find_coupon_details(
        &self,
        order_id: i32,
    ) -> Result<Vec<nextrade_core::entities::OrderCouponDetail>> {
        sqlx::query_as::<_, nextrade_core::entities::OrderCouponDetail>(
            "SELECT * FROM order_coupon_detail WHERE order_id = $1 ORDER BY order_coupon_detail_id ASC",
        )
        .bind(order_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

}
