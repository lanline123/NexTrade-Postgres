//! TD-003 拆分：order_admin 服务子模块 —— 订单修改：改价、改收货人、改配送、改商品与新增商品信息。

use std::collections::HashMap;
use rust_decimal::{
    Decimal, RoundingStrategy,
};
use nextrade_common::utils;
use nextrade_core::entities::{
    Order, OrderItem, Product,
};
use nextrade_core::models::trade::order_admin::{
    shipping_method, OrderItemParam, OrderModifyConsigneeParam, OrderModifyMoneyParam,
    OrderModifyProductParam, OrderModifyShippingParam, OrderStatus, PayStatus,
    ProductAddInfoVO,
};
use nextrade_core::{
    Error, Result,
};
use nextrade_infrastructure::db::repo::trade::order_admin::OrderPatch;
use super::common::*;
use super::vo::vendor_self_service;
use super::OrderAdminService;

/// 折扣按明细小计比例分摊（Java `modifyOrderMoney` 的分配算法）：
/// 除最后一行外按 `折扣 × 行小计 / 总小计` 四舍五入（2 位），最后一行取差额；
/// 单价 = 原单价 - 每件分摊（不小于 0）；返回 `(item_id, 新单价, 改价前单价)`。
pub(super) fn allocate_discount(
    items: &[OrderItem],
    discount: Decimal,
) -> Result<Vec<(i32, Decimal, Option<Decimal>)>> {
    if items.is_empty() {
        return Ok(Vec::new());
    }
    let originals: Vec<Decimal> = items
        .iter()
        .map(|it| it.admin_change_pre_price.unwrap_or(it.price))
        .collect();
    let subtotals: Vec<Decimal> = items
        .iter()
        .zip(originals.iter())
        .map(|(it, unit)| *unit * Decimal::from(it.quantity))
        .collect();
    let total: Decimal = subtotals.iter().copied().sum();
    if total <= Decimal::ZERO {
        return Err(Error::biz_msg(
            "商品价格总和减去优惠价格（优惠券抵扣，优惠折扣）必须大于0",
        ));
    }
    let mut updates = Vec::with_capacity(items.len());
    let mut allocated = Decimal::ZERO;
    let mut new_price_sum = Decimal::ZERO;
    for (i, it) in items.iter().enumerate() {
        let line_discount = if i + 1 < items.len() {
            let v = (discount * subtotals[i] / total)
                .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero);
            allocated += v;
            v
        } else {
            discount - allocated
        };
        let qty = Decimal::from(it.quantity.max(1));
        let per_unit =
            (line_discount / qty).round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero);
        let mut new_price = originals[i] - per_unit;
        if new_price < Decimal::ZERO {
            new_price = Decimal::ZERO;
        }
        new_price_sum += new_price;
        updates.push((it.item_id, new_price, Some(originals[i])));
    }
    if new_price_sum <= Decimal::ZERO {
        return Err(Error::biz_msg(
            "商品价格总和减去优惠价格（优惠券抵扣，优惠折扣）必须大于0",
        ));
    }
    Ok(updates)
}

/// 合并收货人地址快照（Java `modifyOrderConsignee` 构造 `UserAddressVO` 的逻辑）：
/// 保留原快照中的地址标签 / 用户 / 默认标记，覆盖展示字段。
pub(super) fn merge_address_data(
    old: Option<&str>,
    p: &OrderModifyConsigneeParam,
    region_ids: &[i32],
    region_names: &[String],
) -> Option<String> {
    let mut obj = old
        .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
        .filter(serde_json::Value::is_object)
        .unwrap_or_else(|| serde_json::json!({}));
    if let Some(v) = p.address.as_deref() {
        obj["address"] = serde_json::json!(v);
    }
    if !region_ids.is_empty() {
        obj["regionIds"] = serde_json::json!(region_ids);
    }
    if !region_names.is_empty() {
        obj["regionNames"] = serde_json::json!(region_names);
    }
    if let Some(v) = p.postcode.as_deref() {
        obj["postcode"] = serde_json::json!(v);
    }
    if let Some(v) = p.telephone.as_deref() {
        obj["telephone"] = serde_json::json!(v);
    }
    if let Some(v) = p.mobile.as_deref() {
        obj["mobile"] = serde_json::json!(v);
    }
    if let Some(v) = p.email.as_deref() {
        obj["email"] = serde_json::json!(v);
    }
    Some(obj.to_string())
}

/// 请求明细 → 订单明细实体（`modifyProduct` 整批写入）。
pub(super) fn to_order_item(order_id: i32, order: &Order, p: &OrderItemParam) -> OrderItem {
    OrderItem {
        item_id: 0,
        order_id,
        order_sn: order.order_sn.clone(),
        user_id: order.user_id,
        price: p.price,
        quantity: p.quantity,
        product_id: p.product_id.unwrap_or(0),
        product_name: p.product_name.clone().unwrap_or_default(),
        product_sn: p.product_sn.clone().unwrap_or_default(),
        pic_thumb: p.pic_thumb.clone().unwrap_or_default(),
        sku_id: p.sku_id.unwrap_or(0),
        sku_data: p
            .sku_data
            .as_ref()
            .map(|v| serde_json::to_string(v).unwrap_or_else(|_| "[]".into()))
            .unwrap_or_else(|| "[]".to_string()),
        delivery_quantity: p.delivery_quantity.unwrap_or(0),
        product_type: p.product_type.unwrap_or(1),
        is_gift: p.is_gift.unwrap_or(0),
        shop_id: p.shop_id.unwrap_or(order.shop_id),
        is_pin: p.is_pin.unwrap_or(0),
        prepay_price: p.prepay_price.unwrap_or(Decimal::ZERO),
        commission: p.commission.clone(),
        origin_price: p.origin_price,
        promotion_data: p.promotion_data.clone(),
        is_seckill: p.is_seckill,
        extra_sku_data: p
            .extra_sku_data
            .as_ref()
            .map(|v| serde_json::to_string(v).unwrap_or_default()),
        suppliers_id: p.suppliers_id.unwrap_or(0),
        card_group_name: p.card_group_name.clone().unwrap_or_default(),
        vendor_product_id: p.vendor_product_id,
        vendor_product_sku_id: p.vendor_product_sku_id,
        vendor_id: p.vendor_id,
        vendor_product_supply_price: p.vendor_product_supply_price,
        ..Default::default()
    }
}

/// 商品实体 → `ProductAddInfoVO`（`getAddProductInfo` 返回）。
pub(super) fn to_product_add_info(p: &Product) -> ProductAddInfoVO {
    ProductAddInfoVO {
        product_id: p.product_id,
        product_name: p.product_name.clone(),
        product_sn: p.product_sn.clone(),
        product_stock: p.product_stock,
        product_price: p.product_price,
        market_price: p.market_price,
        product_status: p.product_status,
        product_type: p.product_type,
        shop_id: p.shop_id,
        pic_url: p.pic_url.clone(),
        pic_thumb: p.pic_thumb.clone(),
        product_weight: p.product_weight,
        virtual_sales: p.virtual_sales,
        suppliers_id: p.suppliers_id,
        product_brief: p.product_brief.clone(),
        is_delete: Some(p.is_delete),
    }
}

/// 订单明细规格数组：把下单快照 `order_item.sku_data` 的 JSON 字符串还原成数组。
pub(super) fn parse_sku_data_array(raw: &str) -> Vec<serde_json::Value> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Vec::new();
    }
    match serde_json::from_str::<serde_json::Value>(raw) {
        Ok(serde_json::Value::Array(items)) => items,
        _ => Vec::new(),
    }
}

/// 订单明细规格文本（`sku_value` 未写时由 `sku_data` JSON 还原，`名称:值|...`）。
pub(super) fn item_sku_value(it: &OrderItem) -> Option<String> {
    let raw = it.sku_data.trim();
    if raw.is_empty() {
        return None;
    }
    let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(raw) else {
        return None;
    };
    let parts: Vec<String> = items
        .iter()
        .filter_map(|v| {
            let o = v.as_object()?;
            let name = o.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let value = o.get("value").and_then(|v| v.as_str()).unwrap_or("");
            Some(format!("{name}:{value}"))
        })
        .collect();
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("|"))
    }
}

impl OrderAdminService {
    /// 修改订单金额（`POST /order/order/modifyMoney`）。
    ///
    /// 对应 Java `modifyOrderMoney`：可换订单号（仅待支付未付款）、改运费/
    /// 发票费/服务费/折扣；折扣按明细小计比例分摊到 `order_item.price`
    /// （`admin_change_pre_price` 记录改价前单价），随后 `updateOrderMoney`
    /// 重算订单总额/未付金额。
    pub async fn modify_money(
        &self,
        param: &OrderModifyMoneyParam,
        admin_id: i32,
    ) -> Result<()> {
        let id = param
            .id
            .ok_or_else(|| Error::Validation("订单ID不能为空".into()))?;
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        let actions = self.order_actions(&order, None).await?;
        if !actions.modify_order_money {
            return Err(Error::biz_msg("订单状态错误"));
        }
        let mut patch = OrderPatch::new();
        if param.update_order_sn == Some(1) {
            if order.pay_status != PayStatus::Unpaid as i32
                || order.order_status != OrderStatus::Pending as i32
            {
                return Err(Error::biz_msg("支付状态异常，仅未支付订单可更换订单号"));
            }
            let mut sn = utils::generate_order_sn();
            let mut guard = 0;
            while self
                .repos
                .trade
                .order_admin
                .find_order_by_sn(&sn)
                .await?
                .is_some()
                && guard < 5
            {
                sn = utils::generate_order_sn();
                guard += 1;
            }
            patch = patch.str_val("order_sn", &sn);
        }
        if let Some(v) = param.shipping_fee {
            patch = patch.decimal("shipping_fee", v);
        }
        if let Some(v) = param.invoice_fee {
            patch = patch.decimal("invoice_fee", v);
        }
        if let Some(v) = param.service_fee {
            patch = patch.decimal("service_fee", v);
        }
        if let Some(discount) = param.discount_amount {
            let items = self.repos.trade.order_admin.find_items(id).await?;
            let updates = allocate_discount(&items, discount)?;
            self.repos
                .trade
                .order_admin
                .update_item_prices(&updates)
                .await?;
            self.reallocate_amount_detail_shop_discount(id, &items, discount)
                .await?;
            patch = patch.decimal("discount_amount", discount);
        }
        self.repos.trade.order_admin.update_order(id, &patch).await?;
        self.recompute_order_money(id).await?;
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, "订单金额修改", admin_id, order.shop_id)
            .await?;
        Ok(())
    }

    /// 按店铺重算 `order_amount_detail.discount_amount`（Java `modifyOrderMoney`）。
    async fn reallocate_amount_detail_shop_discount(
        &self,
        order_id: i32,
        items: &[OrderItem],
        discount: Decimal,
    ) -> Result<()> {
        let details = self
            .repos
            .trade
            .order_admin
            .find_amount_details(order_id)
            .await?;
        if details.is_empty() {
            return Ok(());
        }
        let mut shop_subtotals: HashMap<i32, Decimal> = HashMap::new();
        let mut total = Decimal::ZERO;
        for it in items {
            let unit = it.admin_change_pre_price.unwrap_or(it.price);
            let subtotal = unit * Decimal::from(it.quantity);
            *shop_subtotals.entry(it.shop_id).or_insert(Decimal::ZERO) += subtotal;
            total += subtotal;
        }
        if total <= Decimal::ZERO {
            return Ok(());
        }
        let mut allocated = Decimal::ZERO;
        for (index, detail) in details.iter().enumerate() {
            let part = if index + 1 < details.len() {
                let shop_subtotal = shop_subtotals
                    .get(&detail.shop_id.unwrap_or(0))
                    .copied()
                    .unwrap_or(Decimal::ZERO);
                let v = (discount * shop_subtotal / total)
                    .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero);
                allocated += v;
                v
            } else {
                discount - allocated
            };
            self.repos
                .trade
                .order_admin
                .update_amount_detail_discount(detail.order_discount_detail_id, part)
                .await?;
        }
        Ok(())
    }

    /// 修改收货人信息（`POST /order/order/modifyConsignee`）。
    pub async fn modify_consignee(
        &self,
        param: &OrderModifyConsigneeParam,
        admin_id: i32,
    ) -> Result<()> {
        let id = param
            .id
            .ok_or_else(|| Error::Validation("订单ID不能为空".into()))?;
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        let actions = self.order_actions(&order, None).await?;
        if !actions.modify_order_consignee {
            return Err(Error::biz_msg("订单状态错误"));
        }
        let mut patch = OrderPatch::new();
        if let Some(v) = param.consignee.as_deref() {
            patch = patch.str_val("consignee", v);
        }
        if let Some(v) = param.mobile.as_deref() {
            patch = patch.str_val("mobile", v);
        }
        if let Some(v) = param.email.as_deref() {
            patch = patch.str_val("email", v);
        }
        if let Some(v) = param.address.as_deref() {
            patch = patch.str_val("address", v);
        }
        let region_ids = param.region_ids.clone().unwrap_or_default();
        let region_names = if region_ids.is_empty() {
            Vec::new()
        } else {
            self.repos
                .trade
                .order_admin
                .find_region_names(&region_ids)
                .await?
        };
        if !region_ids.is_empty() {
            let ids_json =
                serde_json::to_string(&region_ids).unwrap_or_else(|_| "[]".to_string());
            let names_json =
                serde_json::to_string(&region_names).unwrap_or_else(|_| "[]".to_string());
            patch = patch
                .str_val("region_ids", &ids_json)
                .str_val("region_names", &names_json);
        }
        // address_data：保留原快照中的地址标签/用户/默认标记，覆盖展示字段
        let address_data = merge_address_data(
            order.address_data.as_deref(),
            param,
            &region_ids,
            &region_names,
        );
        if let Some(raw) = address_data {
            patch = patch.str_val("address_data", &raw);
        }
        self.repos.trade.order_admin.update_order(id, &patch).await?;
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, "修改收货人信息", admin_id, order.shop_id)
            .await?;
        Ok(())
    }

    /// 修改配送信息（`POST /order/order/modifyShipping`）。
    ///
    /// 对应 Java `modifyOrderShipping`：`shipping_method` 1 物流（物流公司 + 单号）、
    /// 2 商家配送、3 无需配送、4 电子面单（物流公司，单号留空）。
    /// Java 末尾固定 `return false`（接口 void），本实现同样只落库 + 日志。
    pub async fn modify_shipping(
        &self,
        param: &OrderModifyShippingParam,
        admin_id: i32,
        operator_vendor_id: Option<i32>,
    ) -> Result<()> {
        let id = param
            .id
            .ok_or_else(|| Error::Validation("订单ID不能为空".into()))?;
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        // v6 B11 + 裁定：供应商订单配送信息由供应商本人维护，
        // 平台/店铺/其他供应商不得修改。
        if order.vendor_id.is_some_and(|v| v > 0)
            && !vendor_self_service(&order, operator_vendor_id)
        {
            return Err(Error::biz_msg("供应商订单不支持修改配送信息"));
        }
        let actions = self.order_actions(&order, operator_vendor_id).await?;
        if !actions.modify_shipping_info {
            return Err(Error::biz_msg("订单状态错误"));
        }
        let mut patch = OrderPatch::new();
        if let Some(method) = param.shipping_method {
            patch = patch.i32_val("shipping_method", method);
            match method {
                shipping_method::LOGISTICS | shipping_method::WAYBILL => {
                    let lid = param.logistics_id.unwrap_or(0);
                    let name = self
                        .repos
                        .trade
                        .order_admin
                        .find_company_name(lid)
                        .await?
                        .unwrap_or_default();
                    patch = patch
                        .i32_val("logistics_id", lid)
                        .str_val("logistics_name", &name);
                    let tracking = if method == shipping_method::LOGISTICS {
                        param.tracking_no.clone().unwrap_or_default()
                    } else {
                        String::new()
                    };
                    patch = patch.str_val("tracking_no", &tracking);
                }
                shipping_method::MERCHANT => {
                    patch = patch
                        .i32_val("logistics_provider", 0)
                        .i32_val("logistics_id", 0)
                        .str_val("tracking_no", "")
                        .str_val("logistics_name", "商家配送");
                }
                shipping_method::NONE => {
                    patch = patch
                        .i32_val("logistics_provider", 0)
                        .i32_val("logistics_id", 0)
                        .str_val("tracking_no", "")
                        .str_val("logistics_name", "无需配送");
                }
                _ => {}
            }
        }
        self.repos.trade.order_admin.update_order(id, &patch).await?;
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, "修改配送信息", admin_id, order.shop_id)
            .await?;
        // 物流变更后微信发货重评估（原版有·v6.0.1 reevaluateAfterLogisticsChange）：
        // 摘要变化才走第二次修正上报，同摘要账本幂等收口；不阻塞改配送。
        if param.shipping_method.is_some() {
            crate::trade::wechat_shipping::WechatShippingService::trigger_after_shipping(
                self.repos.clone(),
                id,
            );
        }
        Ok(())
    }

    /// 修改商品信息（`POST /order/order/modifyProduct`）。
    ///
    /// 对应 Java `modifyOrderProduct`：
    /// 1. 状态门 `availableActions.modifyOrderProduct`；
    /// 2. 商品单价合计 - 折扣 - 优惠券必须 > 0；
    /// 3. 以请求明细整批替换订单明细（Java `orderItemService.modifyOrderItem`，
    ///    这里简化为「删除原明细 + 整批插入」，**item_id 会变化**，见偏差说明）；
    /// 4. 重算 `product_amount` 与订单金额，写日志。
    pub async fn modify_product(
        &self,
        param: &OrderModifyProductParam,
        admin_id: i32,
    ) -> Result<()> {
        let id = param
            .id
            .ok_or_else(|| Error::Validation("订单ID不能为空".into()))?;
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        let actions = self.order_actions(&order, None).await?;
        if !actions.modify_order_product {
            return Err(Error::biz_msg("当前订单状态不可执行此操作"));
        }
        let items = param
            .items
            .as_ref()
            .filter(|v| !v.is_empty())
            .ok_or_else(|| Error::Validation("请填写商品信息".into()))?;
        let unit_sum: Decimal = items.iter().map(|it| it.price).sum();
        if unit_sum - order.discount_amount - order.coupon_amount <= Decimal::ZERO {
            return Err(Error::biz_msg(
                "商品价格总和减去优惠价格（优惠券抵扣，优惠折扣）必须大于0",
            ));
        }
        self.repos.trade.order_admin.delete_items(id).await?;
        for it in items {
            let entity = to_order_item(id, &order, it);
            self.repos.trade.order_admin.insert_order_item(&entity).await?;
        }
        self.recompute_order_money(id).await?;
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, "订单商品信息修改", admin_id, order.shop_id)
            .await?;
        Ok(())
    }

    /// 添加商品时获取商品信息（`POST /order/order/getAddProductInfo`）。
    pub async fn add_product_info(&self, ids: &[i32]) -> Result<Vec<ProductAddInfoVO>> {
        if ids.is_empty() {
            return Err(Error::Validation("请选择商品".into()));
        }
        let products = self.repos.trade.order_admin.find_products(ids).await?;
        Ok(products.iter().map(to_product_add_info).collect())
    }

    /// 重算订单金额（对应 Java `updateOrderMoney(order, true)` 的可迁移部分）：
    /// `product_amount = Σ(price × quantity)`；
    /// `total_amount = product_amount - 折扣 - 优惠券 - 积分抵现 + 运费 + 发票费 + 服务费`；
    /// `unpaid_amount = max(total - paid, 0)`。
    ///
    /// ⚠️ Java 还会按 `order_extension` 重算各店铺金额明细（`order_amount_detail`），
    /// 该表未迁移，店铺级分摊保持原值。
    async fn recompute_order_money(&self, order_id: i32) -> Result<()> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(order_id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        let items = self.repos.trade.order_admin.find_items(order_id).await?;
        let product_amount: Decimal = items
            .iter()
            .map(|it| it.price * Decimal::from(it.quantity))
            .sum();
        let total = product_amount
            - order.discount_amount
            - order.coupon_amount
            - order.points_amount
            + order.shipping_fee
            + order.invoice_fee
            + order.service_fee;
        let unpaid = (total - order.paid_amount).max(Decimal::ZERO);
        self.repos
            .trade
            .order_admin
            .update_order(
                order_id,
                &OrderPatch::new()
                    .decimal("product_amount", product_amount)
                    .decimal("total_amount", total)
                    .decimal("unpaid_amount", unpaid),
            )
            .await?;
        Ok(())
    }

}
