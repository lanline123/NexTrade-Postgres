//! TD-003 拆分：order_admin 仓储子模块 —— 订单、明细、日志的写入与条件更新。

use sqlx::PgPool;
use nextrade_core::entities::{
    Order, OrderItem,
};
use nextrade_core::Result;
use super::{Bind, OrderPatch, map_err, now_secs, OrderAdminRepository};

/// 执行「订单字段更新」SQL（`update_order` / `update_order_if_status` 共用）。
async fn update_with_patch(
    pool: &PgPool,
    sql: &str,
    patch: &OrderPatch,
    order_id: i32,
    expect_status: Option<i32>,
) -> Result<sqlx::postgres::PgQueryResult> {
    let mut q = sqlx::query(sql);
    for b in patch.binds() {
        q = match b {
            Bind::I32(v) => q.bind(v),
            Bind::I64(v) => q.bind(v),
            Bind::Str(v) => q.bind(v),
            Bind::Decimal(v) => q.bind(v),
            Bind::Null => q.bind(Option::<i32>::None),
        };
    }
    q = q.bind(order_id);
    if let Some(status) = expect_status {
        q = q.bind(status);
    }
    q.execute(pool).await.map_err(map_err)
}

impl OrderAdminRepository {
    /// 发货落库：**原子条件更新**（仅当订单仍为「已确认，待发货」时才写入），
    /// 返回是否更新成功。等价 Java `@Transactional` + `updateById` 的
    /// 「状态门 + 写入」组合，且并发重复发货只有一次能成功。
    #[allow(clippy::too_many_arguments)]
    pub async fn update_deliver(
        &self,
        order_id: i32,
        shipping_method: i32,
        shipping_status: i32,
        shipping_time: i32,
        logistics_id: i32,
        logistics_provider: i32,
        logistics_name: &str,
        tracking_no: &str,
    ) -> Result<bool> {
        let affected = sqlx::query(
            "UPDATE \"order\" SET
               order_status = 2,
               shipping_method = $1,
               shipping_status = $2,
               shipping_time = $3,
               logistics_id = $4,
               logistics_provider = $5,
               logistics_name = $6,
               tracking_no = $7
             WHERE order_id = $8 AND order_status = 1",
        )
        .bind(shipping_method)
        .bind(shipping_status)
        .bind(shipping_time)
        .bind(logistics_id)
        .bind(logistics_provider)
        .bind(logistics_name)
        .bind(tracking_no)
        .bind(order_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?
        .rows_affected();
        Ok(affected > 0)
    }

    /// 通用订单字段更新（列名由 [`OrderPatch`] 白名单保证，值走占位符绑定）。
    pub async fn update_order(&self, order_id: i32, patch: &OrderPatch) -> Result<u64> {
        if patch.is_empty() {
            return Ok(0);
        }
        let sql = crate::db::to_pg_placeholders(&format!(
            "UPDATE \"order\" SET {} WHERE order_id = ?",
            patch.sets_sql()
        ));
        Ok(update_with_patch(&self.pool, &sql, patch, order_id, None)
            .await?
            .rows_affected())
    }

    /// 带状态门的订单更新（并发保护）：仅当当前 `order_status = expected` 时生效。
    pub async fn update_order_if_status(
        &self,
        order_id: i32,
        expected_status: i32,
        patch: &OrderPatch,
    ) -> Result<u64> {
        if patch.is_empty() {
            return Ok(0);
        }
        let sql = crate::db::to_pg_placeholders(&format!(
            "UPDATE \"order\" SET {} WHERE order_id = ? AND order_status = ?",
            patch.sets_sql()
        ));
        Ok(update_with_patch(&self.pool, &sql, patch, order_id, Some(expected_status))
            .await?
            .rows_affected())
    }

    /// 写订单操作日志（`order_log`；Java `OrderLogService#quickCreate` / `save`）。
    pub async fn insert_order_log(
        &self,
        order_id: i32,
        order_sn: &str,
        description: &str,
        admin_id: i32,
        shop_id: i32,
    ) -> Result<()> {
        sqlx::query(
            "INSERT INTO order_log (order_id, order_sn, admin_id, user_id, description, log_time, shop_id) \
             VALUES ($1, $2, $3, 0, $4, $5, $6)",
        )
        .bind(order_id)
        .bind(order_sn)
        .bind(admin_id)
        .bind(description)
        .bind(now_secs())
        .bind(shop_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 写「无操作人」的订单日志（Java \"quickCreate\" 的 adminId/userId 缺省值）。
    pub async fn quick_order_log(
        &self,
        order_id: i32,
        order_sn: &str,
        description: &str,
    ) -> Result<()> {
        self.insert_order_log(order_id, order_sn, description, 0, 0)
            .await
    }

    /// 保存管理员导出列配置。
    pub async fn update_admin_order_export(&self, admin_id: i32, raw: &str) -> Result<u64> {
        Ok(sqlx::query("UPDATE admin_user SET order_export = $1 WHERE admin_id = $2")
            .bind(raw)
            .bind(admin_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?
            .rows_affected())
    }

    /// 写入电子面单日志（Java `logisticsApiLogMapper.insert`）。
    pub async fn insert_logistics_api_log(
        &self,
        order_id: i32,
        provider_type: i32,
        order_code: &str,
        logistic_code: &str,
        print_template: &str,
        add_time: i32,
    ) -> Result<u64> {
        let res: i32 = sqlx::query_scalar(
            "INSERT INTO logistics_api_log \
             (order_id, provider_type, order_code, logistic_code, add_time, print_template) \
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
        )
        .bind(order_id)
        .bind(provider_type)
        .bind(order_code)
        .bind(logistic_code)
        .bind(add_time)
        .bind(print_template)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res as u64)
    }

    /// 取消订单：返还 SKU / 商品库存，并扣回虚拟销量（Java `cancelOrder` 的库存部分）。
    pub async fn restore_stock(&self, product_id: i32, sku_id: i32, quantity: i32) -> Result<()> {
        if quantity <= 0 {
            return Ok(());
        }
        if sku_id > 0 {
            sqlx::query("UPDATE product_sku SET sku_stock = sku_stock + $1 WHERE sku_id = $2")
                .bind(quantity)
                .bind(sku_id)
                .execute(&self.pool)
                .await
                .map_err(map_err)?;
        }
        sqlx::query("UPDATE product SET product_stock = product_stock + $1 WHERE product_id = $2")
            .bind(quantity)
            .bind(product_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        sqlx::query(
            "UPDATE product SET virtual_sales = CASE WHEN virtual_sales >= $1 THEN virtual_sales - $2 ELSE 0 END WHERE product_id = $3",
        )
        .bind(quantity)
        .bind(quantity)
        .bind(product_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 更新店铺金额明细的优惠金额。
    pub async fn update_amount_detail_discount(
        &self,
        order_discount_detail_id: i32,
        discount_amount: rust_decimal::Decimal,
    ) -> Result<u64> {
        let res = sqlx::query(
            "UPDATE order_amount_detail SET discount_amount = $1 WHERE order_discount_detail_id = $2",
        )
        .bind(discount_amount)
        .bind(order_discount_detail_id)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res.rows_affected())
    }

    /// 批量更新订单明细价格（改价后按比例分摊折扣，Java `orderItemService.updateBatchById`）。
    pub async fn update_item_prices(
        &self,
        updates: &[(i32, rust_decimal::Decimal, Option<rust_decimal::Decimal>)],
    ) -> Result<()> {
        for (item_id, price, admin_pre) in updates {
            sqlx::query("UPDATE order_item SET price = $1, admin_change_pre_price = $2 WHERE item_id = $3")
                .bind(*price)
                .bind(*admin_pre)
                .bind(*item_id)
                .execute(&self.pool)
                .await
                .map_err(map_err)?;
        }
        Ok(())
    }

    /// 删除订单全部明细（`modifyProduct` 整批替换）。
    pub async fn delete_items(&self, order_id: i32) -> Result<u64> {
        Ok(sqlx::query("DELETE FROM order_item WHERE order_id = $1")
            .bind(order_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?
            .rows_affected())
    }

    /// 新增订单明细（`modifyProduct` 整批写入）。
    pub async fn insert_order_item(&self, it: &OrderItem) -> Result<i32> {
        let r: i32 = sqlx::query_scalar(
            "INSERT INTO order_item (
                order_id, order_sn, user_id, price, quantity, product_id, product_name,
                product_sn, pic_thumb, sku_id, sku_data, delivery_quantity, product_type,
                is_gift, shop_id, is_pin, prepay_price, commission, origin_price,
                promotion_data, is_seckill, extra_sku_data, suppliers_id, card_group_name,
                vendor_product_id, vendor_product_sku_id, vendor_id, vendor_product_supply_price,
                admin_change_pre_price, delivery_service_fee, server_service_fee,
                is_wholesale_line, wholesale_grade_id, wholesale_base_price, cost_price
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35) RETURNING item_id",
        )
        .bind(it.order_id)
        .bind(&it.order_sn)
        .bind(it.user_id)
        .bind(it.price)
        .bind(it.quantity)
        .bind(it.product_id)
        .bind(&it.product_name)
        .bind(&it.product_sn)
        .bind(&it.pic_thumb)
        .bind(it.sku_id)
        .bind(&it.sku_data)
        .bind(it.delivery_quantity)
        .bind(it.product_type)
        .bind(it.is_gift)
        .bind(it.shop_id)
        .bind(it.is_pin)
        .bind(it.prepay_price)
        .bind(&it.commission)
        .bind(it.origin_price)
        .bind(&it.promotion_data)
        .bind(it.is_seckill)
        .bind(&it.extra_sku_data)
        .bind(it.suppliers_id)
        .bind(&it.card_group_name)
        .bind(it.vendor_product_id)
        .bind(it.vendor_product_sku_id)
        .bind(it.vendor_id)
        .bind(it.vendor_product_supply_price)
        .bind(it.admin_change_pre_price)
        .bind(it.delivery_service_fee)
        .bind(it.server_service_fee)
        .bind(it.is_wholesale_line)
        .bind(it.wholesale_grade_id)
        .bind(it.wholesale_base_price)
        .bind(it.cost_price.or(it.vendor_product_supply_price))
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(r)
    }

    /// 插入拆单记录（`order_split_log`）。
    pub async fn insert_order_split_log(
        &self,
        parent_order_id: i32,
        order_id: i32,
        split_time: i32,
        parent_order_data: &str,
    ) -> Result<i32> {
        let res: i32 = sqlx::query_scalar(
            "INSERT INTO order_split_log (parent_order_id, order_id, split_time, parent_order_data)
             VALUES ($1, $2, $3, $4) RETURNING log_id",
        )
        .bind(parent_order_id)
        .bind(order_id)
        .bind(split_time)
        .bind(parent_order_data)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res)
    }

    /// 插入子订单行（拆单专用，全列复制父单行）。
    ///
    /// 与 `insert_order`（下单路径的 47 列子集）不同，拆单子单必须完整
    /// 继承父单的支付/费用/周期等全部字段，故按实体全列写入；
    /// `table_no` / `table_area_name` 与下单路径一致写空串（实体未承载）。
    pub async fn insert_order_full(&self, o: &Order) -> Result<i32> {
        let r: i32 = sqlx::query_scalar(
            "INSERT INTO \"order\" (
                order_sn, user_id, parent_order_id, parent_order_sn, order_status,
                shipping_status, pay_status, add_time, consignee, address,
                region_ids, region_names, address_data, mobile, email,
                buyer_note, admin_note, shipping_method, logistics_id, logistics_provider,
                logistics_name, shipping_type_id, shipping_type_name, tracking_no, shipping_time,
                received_time, pay_type_id, pay_time, use_points, is_need_commisson,
                distribution_status, referrer_user_id, is_del, shop_id, is_store_splited,
                is_valid, comment_status, total_amount, paid_amount, unpaid_amount,
                unrefund_amount, product_amount, coupon_amount, points_amount, discount_amount,
                balance, credit_amount, is_credit_order, online_paid_amount, offline_paid_amount,
                service_fee, shipping_fee, invoice_fee, order_extension, order_source,
                invoice_data, out_trade_no, is_settlement, is_exchange_order, order_type,
                is_cycle_order, is_card_order, is_presale, presale_type, mark,
                vendor_id, cancel_remark, cash_amount, cash_change_amount, round_off_dime_amount,
                round_off_cents_amount, pos_user_id, device_code, discount_change_price, tax_rate,
                tax_rate_amount, change_price_data, gift_card_amount, delivery_date, delivery_time_slot,
                period_index, time_index, table_no, table_area_name
             ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
                $21, $22, $23, $24, $25, $26, $27, $28, $29, $30,
                $31, $32, $33, $34, $35, $36, $37, $38, $39, $40,
                $41, $42, $43, $44, $45, $46, $47, $48, $49, $50,
                $51, $52, $53, $54, $55, $56, $57, $58, $59, $60,
                $61, $62, $63, $64, $65, $66, $67, $68, $69, $70,
                $71, $72, $73, $74, $75, $76, $77, $78, $79, $80,
                $81, $82, $83, $84
             ) RETURNING order_id",
        )
        .bind(&o.order_sn)
        .bind(o.user_id)
        .bind(o.parent_order_id.unwrap_or(0))
        .bind(o.parent_order_sn.as_deref().unwrap_or(""))
        .bind(o.order_status)
        .bind(o.shipping_status)
        .bind(o.pay_status)
        .bind(o.add_time)
        .bind(&o.consignee)
        .bind(&o.address)
        .bind(&o.region_ids)
        .bind(&o.region_names)
        .bind(&o.address_data)
        .bind(&o.mobile)
        .bind(&o.email)
        .bind(&o.buyer_note)
        .bind(&o.admin_note)
        .bind(o.shipping_method)
        .bind(o.logistics_id)
        .bind(o.logistics_provider)
        .bind(&o.logistics_name)
        .bind(o.shipping_type_id)
        .bind(&o.shipping_type_name)
        .bind(&o.tracking_no)
        .bind(o.shipping_time)
        .bind(o.received_time)
        .bind(o.pay_type_id)
        .bind(o.pay_time)
        .bind(o.use_points)
        .bind(o.is_need_commisson)
        .bind(o.distribution_status)
        .bind(o.referrer_user_id)
        .bind(o.is_del)
        .bind(o.shop_id)
        .bind(o.is_store_splited)
        .bind(o.is_valid)
        .bind(o.comment_status)
        .bind(o.total_amount)
        .bind(o.paid_amount)
        .bind(o.unpaid_amount)
        .bind(o.unrefund_amount)
        .bind(o.product_amount)
        .bind(o.coupon_amount)
        .bind(o.points_amount)
        .bind(o.discount_amount)
        .bind(o.balance)
        .bind(o.credit_amount)
        .bind(o.is_credit_order)
        .bind(o.online_paid_amount)
        .bind(o.offline_paid_amount)
        .bind(o.service_fee)
        .bind(o.shipping_fee)
        .bind(o.invoice_fee)
        .bind(&o.order_extension)
        .bind(&o.order_source)
        .bind(&o.invoice_data)
        .bind(&o.out_trade_no)
        .bind(o.is_settlement)
        .bind(o.is_exchange_order)
        .bind(o.order_type)
        .bind(o.is_cycle_order)
        .bind(o.is_card_order)
        .bind(o.is_presale)
        .bind(o.presale_type)
        .bind(o.mark)
        .bind(o.vendor_id)
        .bind(&o.cancel_remark)
        .bind(o.cash_amount)
        .bind(o.cash_change_amount)
        .bind(o.round_off_dime_amount)
        .bind(o.round_off_cents_amount)
        .bind(o.pos_user_id)
        .bind(&o.device_code)
        .bind(o.discount_change_price)
        .bind(o.tax_rate)
        .bind(o.tax_rate_amount)
        .bind(&o.change_price_data)
        .bind(o.gift_card_amount)
        .bind(&o.delivery_date)
        .bind(&o.delivery_time_slot)
        .bind(o.period_index)
        .bind(o.time_index)
        .bind("")
        .bind("")
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(r)
    }

    /// 插入子订单明细（拆单专用，全列复制父单明细行，含 `gift_card_id` /
    /// `change_price_data`；恒为新行新 `item_id`，永不回指父单明细——
    /// 对应原版 createSplitOrder 的明细复制语义，根除双写）。
    pub async fn insert_order_item_full(&self, it: &OrderItem) -> Result<i32> {
        let r: i32 = sqlx::query_scalar(
            "INSERT INTO order_item (
                order_id, order_sn, user_id, price, quantity, product_id, product_name,
                product_sn, pic_thumb, sku_id, sku_data, delivery_quantity, product_type,
                is_gift, shop_id, is_pin, prepay_price, commission, origin_price,
                promotion_data, is_seckill, extra_sku_data, suppliers_id, card_group_name,
                vendor_product_id, vendor_product_sku_id, vendor_id, vendor_product_supply_price,
                change_price_data, admin_change_pre_price, gift_card_id, delivery_service_fee,
                server_service_fee, is_wholesale_line, wholesale_grade_id, wholesale_base_price, cost_price
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37) RETURNING item_id",
        )
        .bind(it.order_id)
        .bind(&it.order_sn)
        .bind(it.user_id)
        .bind(it.price)
        .bind(it.quantity)
        .bind(it.product_id)
        .bind(&it.product_name)
        .bind(&it.product_sn)
        .bind(&it.pic_thumb)
        .bind(it.sku_id)
        .bind(&it.sku_data)
        .bind(it.delivery_quantity)
        .bind(it.product_type)
        .bind(it.is_gift)
        .bind(it.shop_id)
        .bind(it.is_pin)
        .bind(it.prepay_price)
        .bind(&it.commission)
        .bind(it.origin_price)
        .bind(&it.promotion_data)
        .bind(it.is_seckill)
        .bind(&it.extra_sku_data)
        .bind(it.suppliers_id)
        .bind(&it.card_group_name)
        .bind(it.vendor_product_id)
        .bind(it.vendor_product_sku_id)
        .bind(it.vendor_id)
        .bind(it.vendor_product_supply_price)
        .bind(&it.change_price_data)
        .bind(it.admin_change_pre_price)
        .bind(it.gift_card_id)
        .bind(it.delivery_service_fee)
        .bind(it.server_service_fee)
        .bind(it.is_wholesale_line)
        .bind(it.wholesale_grade_id)
        .bind(it.wholesale_base_price)
        .bind(it.cost_price.or(it.vendor_product_supply_price))
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(r)
    }

    /// 写入店铺金额明细（`order_amount_detail`，下单时逐店一行；
    /// 对应原版结算 `creatOrderAmountDetail`，是拆单单 vendor 分支的数据源）。
    pub async fn insert_amount_detail(
        &self,
        d: &nextrade_core::entities::OrderAmountDetail,
    ) -> Result<i32> {
        let r: i32 = sqlx::query_scalar(
            "INSERT INTO order_amount_detail
             (order_id, shop_id, shipping_fee, discount_amount, coupon_amount, time_discount_amount)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING order_discount_detail_id",
        )
        .bind(d.order_id)
        .bind(d.shop_id)
        .bind(d.shipping_fee)
        .bind(d.discount_amount)
        .bind(d.coupon_amount)
        .bind(d.time_discount_amount)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(r)
    }

    /// 写入优惠券明细（`order_coupon_detail`，下单时逐券一行）。
    pub async fn insert_coupon_detail(
        &self,
        d: &nextrade_core::entities::OrderCouponDetail,
    ) -> Result<i32> {
        let r: i32 = sqlx::query_scalar(
            "INSERT INTO order_coupon_detail (order_id, shop_id, coupon_id, coupon_fee)
             VALUES ($1, $2, $3, $4) RETURNING order_coupon_detail_id",
        )
        .bind(d.order_id)
        .bind(d.shop_id)
        .bind(d.coupon_id)
        .bind(d.coupon_fee)
        .fetch_one(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(r)
    }

    /// 删除订单行（支付时拆单删除父单，对应原版 `removeById`；
    /// 明细由 `delete_items` 另行删除）。
    pub async fn delete_order_row(&self, order_id: i32) -> Result<u64> {
        Ok(sqlx::query("DELETE FROM \"order\" WHERE order_id = $1")
            .bind(order_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?
            .rows_affected())
    }

    /// 迁移订单项所属订单 ID。
    pub async fn update_item_order_id(&self, item_id: i32, new_order_id: i32) -> Result<()> {
        sqlx::query("UPDATE order_item SET order_id = $1 WHERE item_id = $2")
            .bind(new_order_id)
            .bind(item_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }

    /// 更新订单项数量。
    pub async fn update_item_quantity(&self, item_id: i32, quantity: i32) -> Result<()> {
        sqlx::query("UPDATE order_item SET quantity = $1 WHERE item_id = $2")
            .bind(quantity)
            .bind(item_id)
            .execute(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(())
    }
}
