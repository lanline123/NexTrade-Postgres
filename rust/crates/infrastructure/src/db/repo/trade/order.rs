//! `order` / `order_item` 仓储，替代 `OrderMapper`。
//!
//! 注意：`ORDER` 是 MySQL 保留字，SQL 中必须使用反引号。

use sqlx::PgPool;
use nextrade_core::entities::{Order, OrderItem};
use nextrade_core::{Error, Result};

#[derive(Clone)]
pub struct OrderRepository {
    pool: PgPool,
}

impl OrderRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn reserve_gift_group(
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        item: &OrderItem,
    ) -> Result<(i32, String)> {
        let unavailable = || Error::InsufficientStock { product_id: item.product_id.to_string(), stock: 0 };
        if item.quantity <= 0 { return Err(unavailable()); }
        let (default_group, shop): (Option<i32>, i32) = sqlx::query_as(
            "SELECT gift_card_groups_id,shop_id FROM product WHERE product_id=$1
             AND product_type=$2 AND is_delete=0 FOR UPDATE")
            .bind(item.product_id).bind(item.product_type).fetch_optional(&mut **tx).await
            .map_err(map_err)?.ok_or_else(unavailable)?;
        let selected = if item.sku_id > 0 {
            sqlx::query_scalar::<_, i32>(
                "UPDATE product_sku SET sku_stock=sku_stock-$3 WHERE product_id=$1
                 AND sku_id=$2 AND is_enabled=1 AND sku_stock >= $3 RETURNING gift_card_groups_id")
                .bind(item.product_id).bind(item.sku_id).bind(item.quantity)
                .fetch_optional(&mut **tx).await.map_err(map_err)?.ok_or_else(unavailable)?
        } else {
            let changed = sqlx::query("UPDATE product SET product_stock=product_stock-$2
                WHERE product_id=$1 AND product_stock >= $2 AND NOT EXISTS
                (SELECT 1 FROM product_sku WHERE product_id=$1 AND is_enabled=1)")
                .bind(item.product_id).bind(item.quantity).execute(&mut **tx).await.map_err(map_err)?;
            if changed.rows_affected()!=1 {return Err(unavailable());}
            0
        };
        let group = if selected>0 {selected} else {default_group.unwrap_or_default()};
        let kind = if item.product_type == 7 {2_i32} else {1_i32};
        let name: String = sqlx::query_scalar("UPDATE gift_card_groups
            SET availability_stock=availability_stock-$1
            WHERE card_groups_id=$2 AND shop_id=$3 AND card_type=$4 AND status=1
            AND availability_stock >= $1 RETURNING card_group_name")
            .bind(item.quantity).bind(group).bind(shop).bind(kind)
            .fetch_optional(&mut **tx).await.map_err(map_err)?.ok_or_else(unavailable)?;
        Ok((group, name))
    }

    pub async fn restore_gift_group(&self, item_id: i32) -> Result<()> {
        // Cancellation is already claimed by the order status transition.
        sqlx::query("UPDATE gift_card_groups g SET availability_stock=COALESCE(g.availability_stock,0)+i.quantity
            FROM order_item i WHERE i.item_id=$1 AND i.gift_card_groups_id=g.card_groups_id
            AND i.gift_card_groups_id>0 AND i.product_type IN (7,8)")
            .bind(item_id).execute(&self.pool).await.map_err(map_err)?;
        Ok(())
    }

    /// 暴露连接池（供服务层执行扩展更新语句，如发货信息）。
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    /// 开启事务（供服务层把库存扣减与订单写入纳入同一事务）。
    pub async fn begin(
        &self,
    ) -> std::result::Result<sqlx::Transaction<'static, sqlx::Postgres>, sqlx::Error> {
        self.pool.begin().await
    }

    /// 写入发货信息（运单号/物流公司/发货时间）。
    pub async fn update_shipping(
        &self,
        order_id: i32,
        tracking_no: &str,
        logistics_name: &str,
        shipping_time: i32,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE \"order\" SET tracking_no = $1, logistics_name = $2, shipping_time = $3, shipping_status = 1 WHERE order_id = $4",
        )
        .bind(tracking_no)
        .bind(logistics_name)
        .bind(shipping_time)
        .bind(order_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 卡密订单下发卡券后自动置为“待收货”（无需物流发货）。
    pub async fn mark_card_shipped(&self, order_id: i32, shipping_time: i32) -> Result<()> {
        sqlx::query(
            "UPDATE \"order\" SET order_status = 2, shipping_status = 1, shipping_time = $1 WHERE order_id = $2",
        )
        .bind(shipping_time)
        .bind(order_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 按订单ID查询。
    pub async fn find_by_id(&self, order_id: i32) -> Result<Option<Order>> {
        sqlx::query_as::<_, Order>("SELECT \"order_id\", \"order_sn\", \"user_id\", \"parent_order_id\", \"parent_order_sn\", \"order_status\", \"shipping_status\", \"pay_status\", \"add_time\", \"consignee\", \"address\", \"region_ids\", \"region_names\", \"address_data\", \"mobile\", \"email\", \"buyer_note\", \"admin_note\", \"shipping_method\", \"logistics_id\", \"logistics_provider\", \"logistics_name\", \"shipping_type_id\", \"shipping_type_name\", \"tracking_no\", \"shipping_time\", \"received_time\", \"pay_type_id\", \"pay_time\", \"use_points\", \"is_need_commisson\", \"distribution_status\", \"referrer_user_id\", \"is_del\", \"shop_id\", \"is_store_splited\", \"is_valid\", \"comment_status\", \"total_amount\", \"paid_amount\", \"unpaid_amount\", \"unrefund_amount\", \"product_amount\", \"coupon_amount\", \"points_amount\", \"discount_amount\", \"balance\", \"credit_amount\", \"is_credit_order\", \"online_paid_amount\", \"offline_paid_amount\", \"service_fee\", \"shipping_fee\", \"invoice_fee\", \"order_extension\", \"order_source\", \"invoice_data\", \"out_trade_no\", \"is_settlement\", \"is_exchange_order\", \"order_type\", \"is_cycle_order\", \"is_card_order\", \"is_presale\", \"presale_type\", \"mark\", \"vendor_id\", \"cancel_remark\", \"cash_amount\", \"cash_change_amount\", \"round_off_dime_amount\", \"round_off_cents_amount\", \"pos_user_id\", \"device_code\", \"discount_change_price\", \"tax_rate\", \"tax_rate_amount\", \"change_price_data\"::text AS \"change_price_data\", \"gift_card_amount\", \"delivery_date\"::text AS \"delivery_date\", \"delivery_time_slot\", \"period_index\", \"time_index\", \"table_id\", \"table_no\", \"table_area_name\", \"dining_count\" FROM \"order\" WHERE order_id = $1 LIMIT 1")
            .bind(order_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 按订单编号查询。
    pub async fn find_by_sn(&self, order_sn: &str) -> Result<Option<Order>> {
        sqlx::query_as::<_, Order>("SELECT \"order_id\", \"order_sn\", \"user_id\", \"parent_order_id\", \"parent_order_sn\", \"order_status\", \"shipping_status\", \"pay_status\", \"add_time\", \"consignee\", \"address\", \"region_ids\", \"region_names\", \"address_data\", \"mobile\", \"email\", \"buyer_note\", \"admin_note\", \"shipping_method\", \"logistics_id\", \"logistics_provider\", \"logistics_name\", \"shipping_type_id\", \"shipping_type_name\", \"tracking_no\", \"shipping_time\", \"received_time\", \"pay_type_id\", \"pay_time\", \"use_points\", \"is_need_commisson\", \"distribution_status\", \"referrer_user_id\", \"is_del\", \"shop_id\", \"is_store_splited\", \"is_valid\", \"comment_status\", \"total_amount\", \"paid_amount\", \"unpaid_amount\", \"unrefund_amount\", \"product_amount\", \"coupon_amount\", \"points_amount\", \"discount_amount\", \"balance\", \"credit_amount\", \"is_credit_order\", \"online_paid_amount\", \"offline_paid_amount\", \"service_fee\", \"shipping_fee\", \"invoice_fee\", \"order_extension\", \"order_source\", \"invoice_data\", \"out_trade_no\", \"is_settlement\", \"is_exchange_order\", \"order_type\", \"is_cycle_order\", \"is_card_order\", \"is_presale\", \"presale_type\", \"mark\", \"vendor_id\", \"cancel_remark\", \"cash_amount\", \"cash_change_amount\", \"round_off_dime_amount\", \"round_off_cents_amount\", \"pos_user_id\", \"device_code\", \"discount_change_price\", \"tax_rate\", \"tax_rate_amount\", \"change_price_data\"::text AS \"change_price_data\", \"gift_card_amount\", \"delivery_date\"::text AS \"delivery_date\", \"delivery_time_slot\", \"period_index\", \"time_index\", \"table_id\", \"table_no\", \"table_area_name\", \"dining_count\" FROM \"order\" WHERE order_sn = $1 LIMIT 1")
            .bind(order_sn)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 订单编号是否已存在（下单防重）。
    pub async fn sn_exists(&self, order_sn: &str) -> Result<bool> {
        let row: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM \"order\" WHERE order_sn = $1",
        )
        .bind(order_sn)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(row.0 > 0)
    }

    /// 用户是否购买过指定商品（对应 Java `ProductServiceImpl#isBuy` 的判定：
    /// 该用户存在「已支付（pay_status=2）、未删（is_del=0）」且订单项包含
    /// 该商品的订单）。供付费内容（type=4）详情的 isBuy 计算与全文下发门控。
    pub async fn exists_paid_order_with_product(
        &self,
        user_id: i32,
        product_id: i32,
    ) -> Result<bool> {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM \"order\" o \
             JOIN \"order_item\" oi ON oi.order_id = o.order_id \
             WHERE o.user_id = $1 AND oi.product_id = $2 \
             AND o.pay_status = 2 AND o.is_del = 0)",
        )
        .bind(user_id)
        .bind(product_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(exists)
    }

    /// 插入订单（含明细，独立事务内执行）。
    ///
    /// 若调用方已有事务（如需把库存扣减一并纳入），请用 [`Self::insert_order_in_tx`]：
    /// 否则库存与订单不在同一事务，订单写失败时会泄漏已扣库存。
    pub async fn insert_order(&self, order: &Order, items: &[OrderItem]) -> Result<i32> {
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        let order_id = self.insert_order_in_tx(&mut tx, order, items).await?;
        tx.commit().await.map_err(map_err)?;
        Ok(order_id)
    }

    /// 在调用方给定的事务内插入订单（含明细），不负责提交。
    ///
    /// 与库存扣减共用同一事务，保证「扣库存 + 写订单」原子性：
    /// 任一步失败则整体回滚，不残留已扣库存。
    pub async fn insert_order_in_tx(
        &self,
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        order: &Order,
        items: &[OrderItem],
    ) -> Result<i32> {
        let result: i32 = sqlx::query_scalar(
            "INSERT INTO \"order\"
             (order_type, order_sn, user_id, order_status, shipping_status, pay_status,
              add_time, consignee, address, region_ids, region_names, mobile,
              buyer_note, shipping_method, shipping_type_id, pay_type_id, shop_id, is_valid, is_del,
              total_amount, paid_amount, unpaid_amount, product_amount, coupon_amount,
              shipping_fee, referrer_user_id, order_source, vendor_id, order_extension,
              email, use_points, points_amount, balance, is_presale, presale_type,
              discount_amount, tax_rate, tax_rate_amount, parent_order_id, parent_order_sn,
              is_store_splited, pos_user_id, admin_note, logistics_name, shipping_type_name,
              tracking_no, table_no, table_area_name, is_exchange_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
                     $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, $40, $41, $42,
                     $43, $44, $45, $46, $47, $48, $49) RETURNING order_id",
        )
        .bind(order.order_type.unwrap_or(0))
        .bind(&order.order_sn)
        .bind(order.user_id)
        .bind(order.order_status)
        .bind(order.shipping_status)
        .bind(order.pay_status)
        .bind(order.add_time)
        .bind(&order.consignee)
        .bind(&order.address)
        .bind(&order.region_ids)
        .bind(&order.region_names)
        .bind(&order.mobile)
        .bind(&order.buyer_note)
        .bind(order.shipping_method)
        .bind(order.shipping_type_id)
        .bind(order.pay_type_id)
        .bind(order.shop_id)
        .bind(order.is_valid)
        .bind(order.is_del)
        .bind(order.total_amount)
        .bind(order.paid_amount)
        .bind(order.unpaid_amount)
        .bind(order.product_amount)
        .bind(order.coupon_amount)
        .bind(order.shipping_fee)
        .bind(order.referrer_user_id)
        .bind(&order.order_source)
        .bind(order.vendor_id)
        .bind(&order.order_extension)
        .bind(&order.email)
        .bind(order.use_points)
        .bind(order.points_amount)
        .bind(order.balance)
        .bind(order.is_presale)
        .bind(order.presale_type)
        .bind(order.discount_amount)
        .bind(order.tax_rate)
        .bind(order.tax_rate_amount)
        // 该库 `parent_order_id` / `parent_order_sn` 均为非空列，主订单没有父单时写默认值。
        .bind(order.parent_order_id.unwrap_or(0))
        .bind(order.parent_order_sn.as_deref().unwrap_or(""))
        .bind(order.is_store_splited)
        .bind(order.pos_user_id)
        // PG 对齐后这些文本列 NOT NULL 且无默认值，必须显式写空串。
        .bind(&order.admin_note)
        .bind(&order.logistics_name)
        .bind(&order.shipping_type_name)
        .bind(&order.tracking_no)
        .bind("")
        .bind("")
        // 积分兑换单标记（我方修复）：此前 INSERT 无此列，建单结构体
        // 即使置位也落不进库，兑换单恒 NULL；None（拍卖/充值等直建
        // 路径）写 0。部分发货剩余子单克隆父单经此路继承标记。
        .bind(order.is_exchange_order.unwrap_or(0))
        .fetch_one(&mut **tx)
        .await
        .map_err(map_err)?;
        let order_id = result;

        for item in items {
            // Group and SKU are resolved under the same transaction as the order.
            // Never use a group ID from a storefront request.
            let (gift_group, group_name) = if matches!(item.product_type, 7 | 8) && item.is_gift == 0 {
                Self::reserve_gift_group(tx, item).await?
            } else {
                (0, item.card_group_name.clone())
            };
            sqlx::query(
                "INSERT INTO order_item
                 (order_id, order_sn, user_id, price, quantity, product_id,
                  product_name, product_sn, pic_thumb, sku_id, sku_data,
                  product_type, shop_id, origin_price, is_pin, promotion_data, card_group_name,
                  cost_price, vendor_id, vendor_product_supply_price, gift_card_groups_id)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)",
            )
            .bind(order_id)
            .bind(&item.order_sn)
            .bind(item.user_id)
            .bind(item.price)
            .bind(item.quantity)
            .bind(item.product_id)
            .bind(&item.product_name)
            .bind(&item.product_sn)
            .bind(&item.pic_thumb)
            .bind(item.sku_id)
            .bind(&item.sku_data)
            .bind(item.product_type)
            .bind(item.shop_id)
            .bind(item.origin_price)
            .bind(item.is_pin)
            .bind(&item.promotion_data)
            .bind(&group_name)
            .bind(item.cost_price.or(item.vendor_product_supply_price))
            .bind(item.vendor_id)
            .bind(item.vendor_product_supply_price)
            .bind(gift_group)
            .execute(&mut **tx)
            .await
            .map_err(map_err)?;
        }

        Ok(order_id)
    }

    /// 更新订单发票快照数据（随单申请发票后回写）
    pub async fn update_invoice_data_in_tx(
        &self,
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        order_id: i32,
        invoice_data: &str,
    ) -> Result<()> {
        sqlx::query("UPDATE \"order\" SET invoice_data = $1 WHERE order_id = $2")
            .bind(invoice_data)
            .bind(order_id)
            .execute(&mut **tx)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 更新订单发票快照数据（审核或开票后回写）
    pub async fn update_invoice_data(&self, order_id: i32, invoice_data: &str) -> Result<()> {
        sqlx::query("UPDATE \"order\" SET invoice_data = $1 WHERE order_id = $2")
            .bind(invoice_data)
            .bind(order_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 待付款且下单时间早于 cutoff 的订单 ID（定时取消用）。
    /// 拍卖订单（order_type=11）排除：其尾款期限与违约处理由拍卖逾期任务负责。
    pub async fn find_unpaid_before(
        &self,
        cutoff: i32,
        limit: u64,
    ) -> Result<Vec<i32>> {
        let rows: Vec<(i32,)> = sqlx::query_as(
            "SELECT order_id FROM \"order\"
             WHERE is_del = 0 AND pay_status IN (0, 1) AND order_status = 0
               AND (order_type IS NULL OR order_type <> 11)
               AND add_time > 0 AND add_time <= $1
             ORDER BY order_id ASC
             LIMIT $2",
        )
        .bind(cutoff)
        .bind(limit as i64)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 已发货且发货时间早于 cutoff 的订单 ID（自动收货用）。
    pub async fn find_shipped_before(
        &self,
        cutoff: i32,
        limit: u64,
    ) -> Result<Vec<i32>> {
        let rows: Vec<(i32,)> = sqlx::query_as(
            "SELECT order_id FROM \"order\"
             WHERE is_del = 0 AND order_status = 2
               AND shipping_time > 0 AND shipping_time <= $1
             ORDER BY order_id ASC
             LIMIT $2",
        )
        .bind(cutoff)
        .bind(limit as i64)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 自动确认收货：已发货 → 已完成（条件更新，幂等）。
    pub async fn mark_received(&self, order_id: i32, received_time: i32) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE \"order\" SET order_status = 5, received_time = $1
             WHERE order_id = $2 AND order_status = 2",
        )
        .bind(received_time)
        .bind(order_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 用户订单分页（状态过滤 + 评价状态过滤 + 待晒单过滤 + 关键词）。
    ///
    /// 语义对齐 Java `OrderServiceImpl#list(OrderListPageQuery)`：
    /// - `order_status`：`-1`/`None` 不过滤（调用方已归一），否则等值；
    /// - `comment_status`：`None` 不过滤；`0` = 待评价（`comment_status = 0`
    ///   **且** `order_status = 5 已完成`，见 Java `buildQueryWrapper`）；
    ///   `> 0` = 等值（已评价）；
    /// - `is_showed`：`None`/`-1` 不过滤；`>= 0` 时按 Java「待晒单」逻辑先取
    ///   `comment(user_id, is_showed)` 的 `order_id` 集合再过滤（子查询等价于
    ///   Java 先 `selectList` 再 `in(orderIds)`；无命中时子查询自然返回空集）。
    /// - `keyword`：订单号 / 收货人模糊匹配。
    pub async fn paginate(
        &self,
        user_id: Option<i32>,
        order_status: Option<i32>,
        comment_status: Option<i32>,
        is_showed: Option<i32>,
        keyword: Option<&str>,
        page: u64,
        page_size: u64,
        // 店铺小程序作用域（我方新增）：Some(shop_id) 时只保留含本店
        // 明细行的订单（按 order_item.shop_id 判归属，不用订单头
        // shop_id——跨店单头口径见拆单模型）；None 不过滤。
        shop_id: Option<i32>,
    ) -> Result<(u64, Vec<Order>)> {
        let offset = page.saturating_sub(1) * page_size;
        let kw = keyword.map(|s| format!("%{s}%"));
        let shop_sql = if shop_id.is_some() {
            " AND EXISTS (SELECT 1 FROM order_item oi WHERE oi.order_id = \"order\".order_id AND oi.shop_id = ?)"
        } else {
            ""
        };
        // 待晒单：Java 先查 comment 表（user_id + is_showed）得到 orderId 集合
        let show_sql = if is_showed.is_some() && user_id.is_some() {
            " AND order_id IN (SELECT order_id FROM \"comment\" WHERE user_id = $1 AND is_showed = $2)"
        } else {
            ""
        };
        let count_sql = crate::db::to_pg_placeholders(&format!(
            "SELECT COUNT(*) FROM \"order\"
             WHERE is_del = 0
               AND ($1 IS NULL OR user_id = $2)
               AND ($3 IS NULL OR order_status = $4)
               AND (
                     $5 IS NULL
                     OR ($6 = 0 AND comment_status = 0 AND order_status = 5)
                     OR ($7 > 0 AND comment_status = $8)
                   )
               AND ($9 IS NULL OR order_sn ILIKE $10 OR consignee ILIKE $11){shop_sql}{show_sql}"
        ));
        let mut cq = sqlx::query_as::<_, (i64,)>(&count_sql)
            .bind(user_id).bind(user_id)
            .bind(order_status).bind(order_status)
            .bind(comment_status).bind(comment_status).bind(comment_status).bind(comment_status)
            .bind(&kw).bind(&kw).bind(&kw);
        if shop_id.is_some() {
            cq = cq.bind(shop_id);
        }
        if !show_sql.is_empty() {
            cq = cq.bind(user_id).bind(is_showed);
        }
        let total: (i64,) = cq.fetch_one(&self.pool).await.map_err(map_err)?;

        let rows_sql = crate::db::to_pg_placeholders(&format!(
            "SELECT \"order_id\", \"order_sn\", \"user_id\", \"parent_order_id\", \"parent_order_sn\", \"order_status\", \"shipping_status\", \"pay_status\", \"add_time\", \"consignee\", \"address\", \"region_ids\", \"region_names\", \"address_data\", \"mobile\", \"email\", \"buyer_note\", \"admin_note\", \"shipping_method\", \"logistics_id\", \"logistics_provider\", \"logistics_name\", \"shipping_type_id\", \"shipping_type_name\", \"tracking_no\", \"shipping_time\", \"received_time\", \"pay_type_id\", \"pay_time\", \"use_points\", \"is_need_commisson\", \"distribution_status\", \"referrer_user_id\", \"is_del\", \"shop_id\", \"is_store_splited\", \"is_valid\", \"comment_status\", \"total_amount\", \"paid_amount\", \"unpaid_amount\", \"unrefund_amount\", \"product_amount\", \"coupon_amount\", \"points_amount\", \"discount_amount\", \"balance\", \"credit_amount\", \"is_credit_order\", \"online_paid_amount\", \"offline_paid_amount\", \"service_fee\", \"shipping_fee\", \"invoice_fee\", \"order_extension\", \"order_source\", \"invoice_data\", \"out_trade_no\", \"is_settlement\", \"is_exchange_order\", \"order_type\", \"is_cycle_order\", \"is_card_order\", \"is_presale\", \"presale_type\", \"mark\", \"vendor_id\", \"cancel_remark\", \"cash_amount\", \"cash_change_amount\", \"round_off_dime_amount\", \"round_off_cents_amount\", \"pos_user_id\", \"device_code\", \"discount_change_price\", \"tax_rate\", \"tax_rate_amount\", \"change_price_data\"::text AS \"change_price_data\", \"gift_card_amount\", \"delivery_date\"::text AS \"delivery_date\", \"delivery_time_slot\", \"period_index\", \"time_index\", \"table_id\", \"table_no\", \"table_area_name\", \"dining_count\" FROM \"order\"
             WHERE is_del = 0
               AND ($1 IS NULL OR user_id = $2)
               AND ($3 IS NULL OR order_status = $4)
               AND (
                     $5 IS NULL
                     OR ($6 = 0 AND comment_status = 0 AND order_status = 5)
                     OR ($7 > 0 AND comment_status = $8)
                   )
               AND ($9 IS NULL OR order_sn ILIKE $10 OR consignee ILIKE $11){shop_sql}{show_sql}
             ORDER BY order_id DESC
             LIMIT $12 OFFSET $13"
        ));
        let mut rq = sqlx::query_as::<_, Order>(&rows_sql)
            .bind(user_id).bind(user_id)
            .bind(order_status).bind(order_status)
            .bind(comment_status).bind(comment_status).bind(comment_status).bind(comment_status)
            .bind(&kw).bind(&kw).bind(&kw);
        if !show_sql.is_empty() {
            rq = rq.bind(user_id).bind(is_showed);
        }
        let mut rq = rq.bind(page_size as i64).bind(offset as i64);
        if shop_id.is_some() {
            rq = rq.bind(shop_id);
        }
        let rows = rq
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;

        Ok((total.0 as u64, rows))
    }

    /// 查询订单明细。
    pub async fn find_items(&self, order_id: i32) -> Result<Vec<OrderItem>> {
        sqlx::query_as::<_, OrderItem>(
            "SELECT \"item_id\", \"order_id\", \"order_sn\", \"user_id\", \"price\", \"quantity\", \"product_id\", \"product_name\", \"product_sn\", \"pic_thumb\", \"sku_id\", \"sku_data\", \"delivery_quantity\", \"product_type\", \"is_gift\", \"shop_id\", \"is_pin\", \"prepay_price\", \"commission\", \"origin_price\", \"promotion_data\", \"is_seckill\", \"extra_sku_data\", \"suppliers_id\", \"card_group_name\", \"vendor_product_id\", \"vendor_product_sku_id\", \"vendor_id\", \"vendor_product_supply_price\", \"change_price_data\"::text AS \"change_price_data\", \"admin_change_pre_price\", \"gift_card_id\", \"delivery_service_fee\", \"server_service_fee\", \"is_wholesale_line\", \"wholesale_grade_id\", \"wholesale_base_price\", \"cost_price\" FROM order_item WHERE order_id = $1 ORDER BY item_id ASC",
        )
        .bind(order_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 状态流转（原子条件更新，防并发重复流转）：
    /// 仅当当前状态在 `from_status` 集合内时更新为 `to_status`。
    pub async fn transition_status(
        &self,
        order_id: i32,
        from_statuses: &[i32],
        to_status: i32,
    ) -> Result<bool> {
        if from_statuses.is_empty() {
            return Err(Error::Validation("缺少源状态".into()));
        }
        let placeholders = vec!["?"; from_statuses.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "UPDATE \"order\" SET order_status = $1 WHERE order_id = $2 AND order_status IN ({placeholders})"
        ));
        let mut query = sqlx::query(&sql).bind(to_status).bind(order_id);
        for s in from_statuses {
            query = query.bind(s);
        }
        let affected = query
            .execute(&self.pool)
            .await
            .map_err(map_err)?
            .rows_affected();
        Ok(affected > 0)
    }

    /// 标记订单已支付（`pay_status=2`、`order_status=1` 待发货），返回是否更新成功。
    ///
    /// 状态值口径见 `java/database/pure.sql` 的 `order.order_status` 列注释
    /// （`1` = 已确定/待发货）。**不要改回 10**：库中不存在该状态。
    ///
    /// PR #8 INV-4：条件除 `pay_status <> 2` 外必须含 `order_status = 0`
    /// （待付款）——与取消的 `transition_status(UNPAID → CANCELED)` 争用
    /// 同一行同一状态列：订单已被取消（order_status=3）时支付回调不得
    /// 把它改写回已付/待发货（否则出现「已支付 + 库存已回补」终态）。
    /// 预售尾款路径已核对：定金到账只走 `settle_presale_deposit`（不动
    /// order_status/pay_status），尾款到账调本函数时订单仍为待付款，
    /// 本条件不误伤两段式预售。
    pub async fn mark_paid(&self, order_id: i32, pay_time: i32, paid_amount: rust_decimal::Decimal) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE \"order\" SET pay_status = 2, paid_amount = $1, pay_time = $2,
             unpaid_amount = 0, order_status = 1
             WHERE order_id = $3 AND pay_status <> 2 AND order_status = 0",
        )
        .bind(paid_amount)
        .bind(pay_time)
        .bind(order_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 记录订单使用的余额金额（`order.balance`）。
    pub async fn set_balance_amount(
        &self,
        order_id: i32,
        amount: rust_decimal::Decimal,
    ) -> Result<()> {
        sqlx::query("UPDATE \"order\" SET balance = $1 WHERE order_id = $2")
            .bind(amount)
            .bind(order_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 记录订单使用的礼品卡金额（`order.gift_card_amount`，单卡抵扣/兑换覆盖）。
    pub async fn set_gift_card_amount(
        &self,
        order_id: i32,
        amount: rust_decimal::Decimal,
    ) -> Result<()> {
        sqlx::query("UPDATE \"order\" SET gift_card_amount = $1 WHERE order_id = $2")
            .bind(amount)
            .bind(order_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 应用部分支付（余额抵扣等站内渠道）：
    /// 累加已付金额、扣减未付金额，不改变支付状态。
    ///
    /// 条件更新（`pay_status <> 2`）防止与全款支付回调并发冲突。
    /// 返回是否更新成功。
    pub async fn apply_partial_payment(
        &self,
        order_id: i32,
        amount: rust_decimal::Decimal,
    ) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE \"order\" SET
               paid_amount = paid_amount + $1,
               unpaid_amount = GREATEST(unpaid_amount - $2, 0)
             WHERE order_id = $3 AND pay_status <> 2",
        )
        .bind(amount)
        .bind(amount)
        .bind(order_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 软删除订单。
    pub async fn soft_delete(&self, order_id: i32) -> Result<()> {
        sqlx::query("UPDATE \"order\" SET is_del = 1 WHERE order_id = $1")
            .bind(order_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 统计用户已支付订单数（新人专享券判定，`pay_status >= 2`）。
    ///
    /// Java `UserCouponServiceImpl#claim` 原口径为 `gt(payStatus, 0)`；
    /// 我方建单曾误写 pay_status=1 使未付单被计入已付，2026-12-10 统一
    /// 语义（0=未支付/1=支付中/2=已支付）后收紧为 >=2，支付中不算已付。
    pub async fn count_paid_by_user(&self, user_id: i32) -> Result<i64> {
        let (n,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM \"order\" WHERE user_id = $1 AND pay_status >= 2",
        )
        .bind(user_id)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(n)
    }

    /// 订单状态流转 + 同事务逐行落 `stock_restore` outbox 事件
    /// （PR #8 §4 INV-6：取消状态与待恢复事件事务内记录，worker
    /// 幂等回补；回补失败保留可重试事件，不再只记日志）。
    ///
    /// `items` 每项为 `(item_id, product_id, sku_id, quantity)`
    /// （sku_id 为 None 表示无 SKU 商品、走商品级库存）。流转
    /// 条件与 [`Self::transition_status`] 相同（同一状态列争用）。
    ///
    /// 返回 `(是否流转, 事件是否已落库)`。降级：outbox 表不存在
    /// （迁移未执行，SQLSTATE 42P01）时整事务回滚并回落
    /// [`Self::transition_status`]，返回 `(流转结果, false)`，
    /// 调用方按现行逐行恢复口径处理。
    pub async fn transition_status_with_restore_events(
        &self,
        order_id: i32,
        from_statuses: &[i32],
        to_status: i32,
        items: &[(i32, i32, Option<i32>, i32)],
    ) -> Result<(bool, bool)> {
        if from_statuses.is_empty() {
            return Err(Error::Validation("缺少源状态".into()));
        }
        let mut tx = self.pool.begin().await.map_err(map_err)?;
        let placeholders = vec!["?"; from_statuses.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "UPDATE \"order\" SET order_status = $1 WHERE order_id = $2 AND order_status IN ({placeholders})"
        ));
        let mut query = sqlx::query(&sql).bind(to_status).bind(order_id);
        for s in from_statuses {
            query = query.bind(s);
        }
        let affected = query
            .execute(&mut *tx)
            .await
            .map_err(map_err)?
            .rows_affected();
        if affected == 0 {
            return Ok((false, false));
        }
        let now = chrono::Utc::now().timestamp();
        for (item_id, product_id, sku_id, quantity) in items {
            let payload = serde_json::json!({
                "order_id": order_id,
                "item_id": item_id,
                "product_id": product_id,
                "sku_id": sku_id,
                "quantity": quantity,
            });
            let ins = sqlx::query(
                "INSERT INTO pay_outbox_event
                 (event_type, event_key, payload, status, attempts,
                  next_attempt_at, created_at, updated_at)
                 VALUES ($1, $2, $3, 0, 0, $4, $4, $4)
                 ON CONFLICT (event_key) DO NOTHING",
            )
            .bind(crate::db::repo::payment::outbox::EVENT_STOCK_RESTORE)
            .bind(crate::db::repo::payment::outbox::stock_restore_key(
                order_id, *item_id,
            ))
            .bind(payload)
            .bind(now)
            .execute(&mut *tx)
            .await;
            if let Err(e) = ins {
                if is_undefined_table(&e) {
                    drop(tx);
                    tracing::warn!(
                        "outbox 表未就绪（迁移未执行？），订单流转回落单语句口径: order_id={order_id}"
                    );
                    let ok = self
                        .transition_status(order_id, from_statuses, to_status)
                        .await?;
                    return Ok((ok, false));
                }
                return Err(map_err(e));
            }
        }
        tx.commit().await.map_err(map_err)?;
        Ok((true, true))
    }
}

/// SQLSTATE 42P01（undefined_table）：outbox 迁移未执行时的降级判定。
fn is_undefined_table(e: &sqlx::Error) -> bool {
    match e {
        sqlx::Error::Database(db) => db.code().as_deref() == Some("42P01"),
        _ => false,
    }
}

fn map_err(e: sqlx::Error) -> Error {
    match e {
        sqlx::Error::RowNotFound => Error::NotFound("订单不存在".into()),
        other => Error::Database(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    /// 回归不变式：建单 INSERT 必须写 `shipping_type_id` 列。
    /// 此前列清单漏了该列，订单头恒落库默认 0，同城配送（=3）订单
    /// 无法触发派送单生产者（骑手 MVP 断链）。
    ///
    /// 扫描范围限定在 `insert_order_in_tx` 的 INSERT 语句体内
    /// （本文件其余 SELECT 亦含该列名，整文件扫描会假阳性）。
    #[test]
    fn insert_order_writes_shipping_type_id() {
        let src = include_str!("order.rs");
        let start = src
            .find("INSERT INTO \\\"order\\\"")
            .expect("insert_order_in_tx 的 INSERT 必须存在");
        let stmt = &src[start..src[start..]
            .find("RETURNING order_id")
            .map(|e| start + e)
            .unwrap_or(src.len())];
        assert!(
            stmt.contains("shipping_type_id"),
            "建单 INSERT 列清单必须含 shipping_type_id"
        );
        assert!(
            stmt.contains("$49"),
            "加列后占位符应达 $49（列数与绑定数对齐）"
        );
    }

    /// 【我方修复】建单 INSERT 必须写 `is_exchange_order` 列并绑定
    /// 结构体值：此前列清单漏了该列，积分兑换单标记恒落 NULL，
    /// 取消/退款的兑换积分返还分支永不命中。
    #[test]
    fn insert_order_writes_is_exchange_order() {
        let src = include_str!("order.rs");
        let start = src
            .find("INSERT INTO \\\"order\\\"")
            .expect("insert_order_in_tx 的 INSERT 必须存在");
        let stmt = &src[start..src[start..]
            .find("RETURNING order_id")
            .map(|e| start + e)
            .unwrap_or(src.len())];
        assert!(
            stmt.contains("is_exchange_order"),
            "建单 INSERT 列清单必须含 is_exchange_order"
        );
        assert!(
            src.contains(".bind(order.is_exchange_order.unwrap_or(0))"),
            "必须绑定结构体 is_exchange_order（None 写 0）"
        );
    }

    /// PR #8 INV-4 回归钉：mark_paid 必须与取消争用同一状态列——
    /// 条件含 `order_status = 0`，已取消订单不得被支付回调改写回已付。
    #[test]
    fn mark_paid_requires_unpaid_order_status() {
        let src = include_str!("order.rs");
        let start = src
            .find("pub async fn mark_paid")
            .expect("mark_paid 必须存在");
        let stmt = &src[start..(start + 1200).min(src.len())];
        assert!(
            stmt.contains("pay_status <> 2 AND order_status = 0"),
            "mark_paid 条件必须同时含 pay_status <> 2 与 order_status = 0"
        );
    }
}
