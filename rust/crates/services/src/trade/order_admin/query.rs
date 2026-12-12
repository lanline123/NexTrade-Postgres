//! TD-003 拆分：order_admin 服务子模块 —— 订单查询：列表、详情、父单、批量详情、状态计数与页面配置。

use std::collections::{
    HashMap, HashSet,
};
use nextrade_common::utils;
use nextrade_core::entities::{
    Order, OrderItem, Shop, User,
};
use nextrade_core::models::trade::order_admin::{
    aftersales_status, fund_mode_name, OrderListQuery, OrderPageConfigVO, OrderStatus,
    OrderStatusCountVO, OrderVO, ParentOrderDetailVO, ProxySplitVO,
};
use nextrade_core::types::PageResult;
use nextrade_core::{
    Error, Result,
};
use super::common::*;
use super::vo::*;
use super::OrderAdminService;

impl OrderAdminService {
    /// 订单资金模式快照批量读取（`"order".fund_mode`，迁移 055）。
    /// 列/行缺失或查询失败回落空表，调用方按默认门店入账展示，
    /// 不因展示字段阻断订单列表/详情。
    async fn fund_mode_map(&self, order_ids: &[i32]) -> HashMap<i32, i32> {
        if order_ids.is_empty() {
            return HashMap::new();
        }
        let rows: Vec<(i32, i32)> = sqlx::query_as(
            "SELECT order_id, fund_mode FROM \"order\" WHERE order_id = ANY($1)",
        )
        .bind(order_ids)
        .fetch_all(&self.repos.pool)
        .await
        .unwrap_or_default();
        rows.into_iter().collect()
    }

    /// 订单分页（对应 Java `OrderController.list` / `OrderServiceImpl#list`）。
    ///
    /// `platform_view`：Java 用请求头 `x-shop-id` / `x-vendor-id` 判定
    /// 「平台 / 店铺（门店、供应商）视角」；Rust 侧 JWT 尚未签发 shop_id，
    /// 改由路由层根据 JWT 的 `admin_type` 传入（`admin` 或缺失 → 平台视角）。
    pub async fn list(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
        operator_vendor_id: Option<i32>,
    ) -> Result<PageResult<OrderVO>> {
        let mut query = q.clone();
        if let Some(ref tag_ids) = query.member_tag_ids {
            if !tag_ids.is_empty() {
                let match_all = query.member_tag_match_mode == Some(1);
                let uids = self
                    .repos
                    .marketing
                    .coupon_manage
                    .resolve_user_ids_by_tags(tag_ids, match_all)
                    .await?;
                query.tag_user_ids = Some(uids);
            }
        }

        let page = query.page_query();
        let (total, orders) = self.repos.trade.order_admin.paginate_orders(&query, platform_view).await?;
        if orders.is_empty() {
            return Ok(PageResult::empty(&page));
        }

        let order_ids: Vec<i32> = orders.iter().map(|o| o.order_id).collect();
        let items = self
            .repos.trade.order_admin
            .find_items_by_order_ids(&order_ids)
            .await?;
        let mut items_by_order: HashMap<i32, Vec<OrderItem>> = HashMap::new();
        for it in items {
            items_by_order.entry(it.order_id).or_default().push(it);
        }

        let user_ids = distinct_i32(orders.iter().map(|o| o.user_id));
        let users = self.repos.trade.order_admin.find_users(&user_ids).await?;
        let user_map: HashMap<i32, User> = users.into_iter().map(|u| (u.user_id, u)).collect();

        let shop_ids = distinct_i32(orders.iter().map(|o| o.shop_id).filter(|v| *v > 0));
        let shops = self.repos.trade.order_admin.find_shops(&shop_ids).await?;
        let shop_map: HashMap<i32, Shop> = shops.into_iter().map(|s| (s.shop_id, s)).collect();

        let covered: HashSet<i32> = self
            .repos.trade.order_admin
            .fully_covered_order_ids(&order_ids, &aftersales_status::valid_statuses())
            .await?
            .into_iter()
            .collect();

        // 「售后中」标记（afterSalesIng）：有任一进行中售后即亮，部分售后同样计入
        let aftersales_ing: HashSet<i32> = self
            .repos.trade.order_admin
            .order_ids_with_aftersales_in_statuses(&order_ids, &aftersales_ing_statuses())
            .await?
            .into_iter()
            .collect();

        // 「买家取消」标记（我方新增）：各单最新一笔买家取消退款申请状态
        let buyer_cancel_map = self
            .repos
            .payment
            .refund_apply
            .latest_map_by_orders_initiator(
                &order_ids,
                nextrade_core::models::payment::refund_apply::RefundInitiator::BuyerCancel
                    as i32,
            )
            .await
            .unwrap_or_default();

        let product_ids = distinct_i32(
            orders
                .iter()
                .flat_map(|o| items_by_order.get(&o.order_id).map(Vec::as_slice).unwrap_or(&[]))
                .map(|it| it.product_id),
        );
        let on_sale: HashSet<i32> = self
            .repos.trade.order_admin
            .on_sale_product_ids(&product_ids)
            .await?
            .into_iter()
            .collect();

        let groupon: HashMap<i32, (i64, i32)> = self
            .repos.trade.order_admin
            .find_groupon_records(&order_ids)
            .await?
            .into_iter()
            .map(|(order_id, rec_id, js)| (order_id, (rec_id, js)))
            .collect();

        // 线下认款：批量预取每单最新一笔，供列表行展示认款状态/审核入口
        let claims = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_orders(&order_ids)
            .await?;

        // 送礼物标记批量解析（我方新增；子单经父单命中）
        let gift_svc = crate::trade::gift_order::GiftOrderService::new(self.repos.clone());
        let gift_keys: Vec<(i32, Option<i32>)> =
            orders.iter().map(|o| (o.order_id, o.parent_order_id)).collect();
        let gift_map = gift_svc.resolve_map(&gift_keys).await.unwrap_or_default();

        // 同城送达时段批量解析（我方新增，论坛帖 467744；子单经父单命中）
        let slot_svc = crate::trade::delivery_slot::DeliverySlotService::new(self.repos.clone());
        let slot_map = slot_svc.resolve_map(&gift_keys).await.unwrap_or_default();

        // 资金模式快照批量回填（FIX2-C 展示下发；查不到按门店入账）
        let fund_map = self.fund_mode_map(&order_ids).await;

        let now = utils::now_seconds() as i32;
        let mut list = Vec::with_capacity(orders.len());
        for o in &orders {
            let empty: Vec<OrderItem> = Vec::new();
            let order_items = items_by_order.get(&o.order_id).unwrap_or(&empty);
            let rebuy_available = order_items.is_empty()
                || order_items.iter().any(|it| on_sale.contains(&it.product_id));
            let mut vo = build_vo(VoInput {
                order: o,
                items: order_items,
                user: user_map.get(&o.user_id),
                shop: (o.shop_id > 0)
                    .then(|| shop_map.get(&o.shop_id))
                    .flatten(),
                full_aftersales: covered.contains(&o.order_id),
                rebuy_available,
                groupon: groupon.get(&o.order_id).copied(),
                way_bill: false,
                now,
                offline_claim: claims.get(&o.order_id).cloned(),
                operator_vendor_id,
            });
            vo.after_sales_ing = i32::from(aftersales_ing.contains(&o.order_id));
            vo.paid_cancel_refund_status =
                buyer_cancel_map.get(&o.order_id).map(|a| a.refund_status);
            if let Some(gift) = gift_map.get(&o.order_id) {
                vo.is_gift_order = true;
                vo.gift_status = Some(gift.gift_status);
            }
            if let Some(slot) = slot_map.get(&o.order_id) {
                vo.delivery_time_text = Some(slot.slot_text.clone());
                vo.delivery_time_start = Some(slot.slot_start);
                vo.delivery_time_end = Some(slot.slot_end);
            }
            if let Some(mode) = fund_map.get(&o.order_id) {
                vo.fund_mode = *mode;
                vo.fund_mode_name = fund_mode_name(*mode).to_string();
            }
            list.push(vo);
        }
        Ok(PageResult::new(total, list, &page))
    }

    // ————————————————————— 详情 —————————————————————

    /// 订单详情（对应 Java `OrderController.detail` / `OrderServiceImpl#detail(id)`）。
    pub async fn detail(&self, order_id: i32, operator_vendor_id: Option<i32>) -> Result<OrderVO> {
        let order = self
            .repos.trade.order_admin
            .find_order(order_id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;

        // 失效父单（已拆单）且找不到子单 → Java 抛 5004「订单已被拆分为多个订单」
        if order.is_valid == 0 && self.repos.trade.order_admin.count_children(order_id).await? == 0 {
            return Err(Error::biz(5004, "订单已被拆分为多个订单"));
        }

        let items = self.repos.trade.order_admin.find_items(order_id).await?;
        let users = self.repos.trade.order_admin.find_users(&[order.user_id]).await?;
        let shops = if order.shop_id > 0 {
            self.repos.trade.order_admin.find_shops(&[order.shop_id]).await?
        } else {
            Vec::new()
        };
        let total_qty = self.repos.trade.order_admin.order_items_total_quantity(order_id).await?;
        let covered_qty = self
            .repos.trade.order_admin
            .aftersales_covered_quantity(order_id, &aftersales_status::valid_statuses())
            .await?;
        let product_ids = distinct_i32(items.iter().map(|it| it.product_id));
        let on_sale: HashSet<i32> = self
            .repos.trade.order_admin
            .on_sale_product_ids(&product_ids)
            .await?
            .into_iter()
            .collect();
        let groupon = self
            .repos.trade.order_admin
            .find_groupon_records(&[order_id])
            .await?
            .into_iter()
            .next()
            .map(|(_, rec_id, js)| (rec_id, js));

        let rebuy_available =
            items.is_empty() || items.iter().any(|it| on_sale.contains(&it.product_id));
        let offline_claim = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_order(order_id)
            .await?;
        let mut vo = build_vo(VoInput {
            order: &order,
            items: &items,
            user: users.first(),
            shop: shops.first(),
            full_aftersales: total_qty > 0 && covered_qty >= total_qty,
            rebuy_available,
            groupon,
            way_bill: true,
            now: utils::now_seconds() as i32,
            offline_claim,
            operator_vendor_id,
        });
        // 送礼物标记（我方新增，详情与列表同口径）
        {
            let gift_svc = crate::trade::gift_order::GiftOrderService::new(self.repos.clone());
            if let Ok(Some(gift)) = gift_svc.resolve_for_order(order_id).await {
                vo.is_gift_order = true;
                vo.gift_status = Some(gift.gift_status);
            }
        }
        // 同城送达时段（我方新增，论坛帖 467744，详情与列表同口径）
        {
            let slot_svc =
                crate::trade::delivery_slot::DeliverySlotService::new(self.repos.clone());
            if let Ok(Some(slot)) = slot_svc.resolve_for_order(order_id).await {
                vo.delivery_time_text = Some(slot.slot_text);
                vo.delivery_time_start = Some(slot.slot_start);
                vo.delivery_time_end = Some(slot.slot_end);
            }
        }

        // 资金模式快照回填（FIX2-C，详情与列表同口径）
        if let Some(mode) = self.fund_mode_map(&[order_id]).await.get(&order_id) {
            vo.fund_mode = *mode;
            vo.fund_mode_name = fund_mode_name(*mode).to_string();
        }

        // 多包裹回填（C-MID-B，仅详情）：家族包裹优先，无包裹行时
        // 已发货订单按物流快照合成 legacy 包裹回落。
        vo.shipments = crate::trade::order_shipment::OrderShipmentService::new(
            self.repos.clone(),
        )
        .list_family(order_id)
        .await
        .unwrap_or_default();

        // 后台状态头文案覆盖：仅当当前状态名仍为标准文案时覆盖（Java 用字符串相等判断）
        if let Some(admin) = OrderStatus::of(order.order_status)
            .and_then(OrderStatus::admin_name)
            .filter(|_| vo.order_status_name == OrderStatus::name_of(order.order_status))
        {
            vo.order_status_name = admin.to_string();
        }
        vo.order_status_tip = OrderStatus::of(order.order_status).map(|s| s.tip().to_string());
        // 「售后中」标记（afterSalesIng）：与列表同一口径回填
        vo.after_sales_ing = i32::from(
            self.repos
                .trade
                .order_admin
                .order_ids_with_aftersales_in_statuses(&[order_id], &aftersales_ing_statuses())
                .await?
                .contains(&order_id),
        );
        // 「买家取消」标记（我方新增）：与列表同一口径回填
        vo.paid_cancel_refund_status = self
            .repos
            .payment
            .refund_apply
            .find_latest_by_order_initiator(
                order_id,
                nextrade_core::models::payment::refund_apply::RefundInitiator::BuyerCancel
                    as i32,
            )
            .await
            .ok()
            .flatten()
            .map(|a| a.refund_status);
        // 代客跨店分成摘要（我方新增）：有 proxy_order_ext 记录才回填。
        if let Some(ext) = self
            .repos
            .trade
            .order_admin
            .find_proxy_order_ext(order_id)
            .await?
        {
            vo.proxy_split = Some(ProxySplitVO {
                proxy_shop_id: ext.proxy_shop_id,
                proxy_shop_title: ext.proxy_shop_title,
                fulfill_shop_id: ext.fulfill_shop_id,
                fulfill_shop_title: ext.fulfill_shop_title,
                platform_rate: ext.platform_rate,
                proxy_rate: ext.proxy_rate,
                fulfill_rate: ext.fulfill_rate,
                split_base: ext.split_base,
                platform_amount: ext.platform_amount,
                proxy_amount: ext.proxy_amount,
                fulfill_amount: ext.fulfill_amount,
                split_status: ext.split_status,
                hall_status: ext.hall_status,
                hall_deadline: ext.hall_deadline,
                accept_time: ext.accept_time,
                assign_type: ext.assign_type,
                reassign_count: ext.reassign_count,
            });
        }
        Ok(vo)
    }

    // ————————————————————— 发货 —————————————————————

    /// 各状态订单数量统计（`GET /order/order/statusCount`）。
    ///
    /// 对应 Java `getStatusCount` + `buildQueryWrapper`：复用列表筛选条件
    /// （`orderStatus = -2` 表示已删除订单的虚拟状态），已删除单独统计。
    pub async fn status_count(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
    ) -> Result<OrderStatusCountVO> {
        let mut vo = OrderStatusCountVO::default();
        vo.deleted_count = self
            .repos
            .trade
            .order_admin
            .count_with_status_filter(q, platform_view, Some("-2"))
            .await?;
        for (status, count) in self
            .repos
            .trade
            .order_admin
            .status_counts(q, platform_view)
            .await?
        {
            vo.all_count += count;
            match OrderStatus::of(status) {
                Some(OrderStatus::Pending) => vo.pending_count = count,
                Some(OrderStatus::Confirmed) => vo.confirmed_count = count,
                Some(OrderStatus::Processing) => vo.processing_count = count,
                Some(OrderStatus::Cancelled) => vo.cancelled_count = count,
                Some(OrderStatus::Completed) => vo.completed_count = count,
                _ => {}
            }
        }
        // 待发货计数单独走拼团过滤【原版有·v6修复移植 B12】：GROUP BY
        // 聚合不带状态条件、含待成团/拼团失败单，与待发货列表口径不一；
        // 同 v6 `getStatusCount`，confirmedCount 单独按状态 1 计数
        // （build_filter 对 CONFIRMED 附加拼团过滤）。all_count 仍为
        // GROUP BY 全量（含待成团单），与 v6 一致。
        vo.confirmed_count = self
            .repos
            .trade
            .order_admin
            .count_with_status_filter(q, platform_view, Some("1"))
            .await?;
        Ok(vo)
    }

    /// 父订单详情（`GET /order/order/parentDetail`）。
    ///
    /// 对应 Java `OrderSpitLogServiceImpl#getParentDataByOrderId`：
    /// 优先按拆单日志（`order_split_log`）取父单；父单可读时返回详情并附
    /// `subOrderIds`，否则回退日志里的 `parent_order_data` JSON 快照；
    /// 无拆单日志时按 `order.parent_order_id` 兜底。无父单返回 `null`。
    pub async fn parent_detail(
        &self,
        order_id: i32,
        operator_vendor_id: Option<i32>,
    ) -> Result<Option<ParentOrderDetailVO>> {
        if let Some((parent_id, data)) = self
            .repos
            .trade
            .order_admin
            .find_order_split_log(order_id)
            .await?
        {
            if parent_id > 0 {
                if let Ok(mut vo) = self.detail(parent_id, operator_vendor_id).await {
                    let subs = self
                        .repos
                        .trade
                        .order_admin
                        .find_sub_order_ids(parent_id)
                        .await?;
                    if !subs.is_empty() {
                        vo.sub_order_ids = Some(subs);
                    }
                    return Ok(Some(ParentOrderDetailVO::Order(vo)));
                }
            }
            if let Some(raw) = data.filter(|s| !s.trim().is_empty()) {
                if let Ok(mut value) = serde_json::from_str::<serde_json::Value>(&raw) {
                    let subs = self
                        .repos
                        .trade
                        .order_admin
                        .find_sub_order_ids(parent_id)
                        .await?;
                    if !subs.is_empty() {
                        value["subOrderIds"] = serde_json::json!(subs);
                    }
                    return Ok(Some(ParentOrderDetailVO::Snapshot(value)));
                }
            }
            return Ok(None);
        }

        // 兜底：无拆单日志时通过 parent_order_id 直查主订单（次卡兑换子订单等）
        if let Some(order) = self.repos.trade.order_admin.find_order(order_id).await? {
            if let Some(parent_id) = order.parent_order_id.filter(|v| *v > 0) {
                if let Ok(mut vo) = self.detail(parent_id, operator_vendor_id).await {
                    let subs = self
                        .repos
                        .trade
                        .order_admin
                        .find_sub_order_ids(parent_id)
                        .await?;
                    if !subs.is_empty() {
                        vo.sub_order_ids = Some(subs);
                    }
                    return Ok(Some(ParentOrderDetailVO::Order(vo)));
                }
            }
        }
        Ok(None)
    }

    /// 批量详情（`GET /order/order/severalDetail?ids=1,2`）。
    pub async fn several_detail(&self, ids: &[i32], operator_vendor_id: Option<i32>) -> Result<Vec<OrderVO>> {
        if ids.is_empty() {
            return Err(Error::biz_msg("#ids 错误"));
        }
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            out.push(self.detail(*id, operator_vendor_id).await?);
        }
        if out.is_empty() {
            return Err(Error::biz_msg("请选择有效订单"));
        }
        Ok(out)
    }

    /// 订单列表页配置（`GET /order/order/getOrderPageConfig`）。
    ///
    /// 对应 Java `configService.getSettings(OrderPageConfigVO.class)`：
    /// `config.biz_code = isChangeOrderStatus`（`"1"` → 1）。
    pub async fn order_page_config(&self) -> Result<OrderPageConfigVO> {
        let raw = self
            .repos
            .trade
            .order_admin
            .find_config_val("isChangeOrderStatus")
            .await?;
        Ok(OrderPageConfigVO {
            is_change_order_status: if raw.as_deref() == Some("1") { 1 } else { 0 },
        })
    }

}
