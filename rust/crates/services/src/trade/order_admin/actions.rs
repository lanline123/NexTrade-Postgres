//! TD-003 拆分：order_admin 服务子模块 —— 订单状态操作：确认、置已付、取消、删除、核销、改状态、催发货与批量操作。

use rust_decimal::Decimal;
use nextrade_common::utils;
use nextrade_core::entities::{
    Aftersales, AftersalesItem, AftersalesLog, Order,
};
use nextrade_core::models::trade::order_admin::{
    aftersales_status, aftersales_type, order_type, pay_type, shipping_method,
    DeliverOrderParam, OrderAdminNoteParam, OrderActionVO, OrderBatchParam,
    OrderChangeStatusParam, OrderStatus, OrderVO, PayStatus, ShippingStatus,
    AftersalesApplyAdminParam,
};
use nextrade_core::{
    Error, Result,
};
use nextrade_infrastructure::db::repo::trade::order_admin::OrderPatch;
use super::common::*;
use super::vo::*;
use super::OrderAdminService;

/// v6 B11 + 用户裁定 2026-12-13：供应商订单由供应商履约，平台/
/// 店铺/其他供应商不得取消订单或取消发货（`AdminPaidOrderCancelPolicy`
/// 同文案）；供应商本人（作用域=订单归属 vendor）可自助取消。
fn assert_vendor_order_operator(order: &Order, operator_vendor_id: Option<i32>) -> Result<()> {
    if order.vendor_id.is_some_and(|v| v > 0)
        && !vendor_self_service(order, operator_vendor_id)
    {
        return Err(Error::biz_msg("供应商订单不支持取消订单或取消发货"));
    }
    Ok(())
}

/// v6 C2：未付拆单子单不得单独处理（支付/设已付），须等父单付清
/// 后由激活链统一处理，避免积分重复赠送与重复扣款。
fn assert_not_unpaid_split_child(order: &Order) -> Result<()> {
    if order.parent_order_id.is_some_and(|p| p > 0)
        && order.pay_status != PayStatus::Paid as i32
    {
        return Err(Error::biz_msg("拆单子单不能单独处理，请对父订单操作"));
    }
    Ok(())
}

/// 取消发货开关判定（FIX3-B）：平台账号看 `isPlatformCancelDeliverOrder`，
/// 店铺账号（`caller_shop_id=Some`）看 `isShopCancelDeliverOrder`；
/// 两开关默认 `0`，未开启时与现行行为一致（静默不回退）。
#[must_use]
pub fn cancel_deliver_allowed(
    caller_shop_id: Option<i32>,
    platform_switch: Option<&str>,
    shop_switch: Option<&str>,
) -> bool {
    let raw = if caller_shop_id.is_some() {
        shop_switch
    } else {
        platform_switch
    };
    raw.map(str::trim) == Some("1")
}

impl OrderAdminService {
    /// 后台取消订单（对应 Java `OrderController.cancelOrderByAdmin` /
    /// `OrderServiceImpl#cancelOrderByAdmin`）。
    ///
    /// 语义与原 Java 一致：**不直接改订单状态**，而是按整单创建一张
    /// 「仅退款」售后申请（状态=审核处理中），由售后审核流程完成退款/关单。
    ///
    /// 对齐 Java：随后按配置项 `afterSalesReview` 判定，若关闭人工审核（!= "1"），
    /// 则自动审核通过并触发财务退款、回滚库存以及取消订单。
    ///
    /// 返回新建的 `aftersale_id`。
    pub async fn cancel_order_by_admin(
        &self,
        param: &AftersalesApplyAdminParam,
        operator: Option<&str>,
        operator_vendor_id: Option<i32>,
    ) -> Result<i32> {
        let order_id = param
            .order_id
            .ok_or_else(|| Error::Validation("订单ID不能为空".into()))?;
        let order = self
            .repos.trade.order_admin
            .find_order(order_id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;

        assert_vendor_order_operator(&order, operator_vendor_id)?;
        // Java：订单必须处于「已确认，待发货」，否则「已发货订单不能取消」
        if order.order_status != OrderStatus::Confirmed as i32 {
            return Err(Error::biz_msg("已发货订单不能取消"));
        }
        // Java `afterSalesApply` 的前置校验
        if order.pay_status != PayStatus::Paid as i32 {
            return Err(Error::biz_msg("未支付订单不允许售后"));
        }
        if order.order_source == "pos" {
            return Err(Error::biz_msg("收银台订单无法售后"));
        }

        let items = self.repos.trade.order_admin.find_items(order_id).await?;
        if items.is_empty() {
            return Err(Error::biz_msg("请填写申请售后数量"));
        }
        if items.iter().any(|it| it.gift_card_id.is_some_and(|v| v > 0)) {
            return Err(Error::biz_msg("电子礼品卡不支持申请售后"));
        }

        // 数量校验（Java `validateOrderQuantity`，isAdminCancel=true 文案）
        let occupied = self
            .repos.trade.order_admin
            .aftersales_quantity_by_item(order_id, &aftersales_status::valid_statuses())
            .await?;
        for it in &items {
            if self
                .repos.trade.order_admin
                .has_applied_aftersales(order_id, it.item_id, &aftersales_status::applied_statuses())
                .await?
            {
                return Err(Error::biz_msg("订单已申请售后，无法取消，请先处理售后"));
            }
            let used = occupied.get(&it.item_id).copied().unwrap_or(0);
            // Java `validateOrderQuantity`：申请数量 + 已占用数量 <= 购买数量；
            // 后台取消订单按整单申请（申请数量 = 购买数量），故存在任何有效占用即不足
            if used > 0 {
                return Err(Error::biz_msg("该商品可申请数量不足"));
            }
        }

        let now = utils::now_seconds() as i32;
        let description = param
            .description
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("商家取消订单")
            .to_string();
        let pics = param
            .pics
            .as_ref()
            .map(|v| serde_json::to_string(v).unwrap_or_default())
            .unwrap_or_default();

        let aftersales = Aftersales {
            aftersale_id: 0,
            aftersale_type: aftersales_type::PAY_RETURN,
            status: aftersales_status::IN_REVIEW,
            pics: pics.clone(),
            description: description.clone(),
            reply: String::new(),
            add_time: now,
            tracking_no: String::new(),
            logistics_name: String::new(),
            return_address: None,
            aftersale_reason: Some("其他".into()),
            aftersales_sn: Some(aftersales_sn(order_id, now)),
            order_id: Some(order.order_id),
            user_id: Some(order.user_id),
            refund_amount: param.refund_amount.unwrap_or(Decimal::ZERO),
            shop_id: order.shop_id,
            audit_time: 0,
            deal_time: 0,
            final_time: 0,
            return_goods_tip: String::new(),
            // Java：订单绑定供应商时带上供应商ID
            vendor_id: order.vendor_id.filter(|v| *v > 0),
            close_type: 0,
            refund_scope: 0,
            apply_amount: None,
        };
        let af_items: Vec<AftersalesItem> = items
            .iter()
            .map(|it| AftersalesItem {
                aftersales_item_id: 0,
                order_item_id: Some(it.item_id),
                number: Some(it.quantity),
                aftersale_id: None,
                exchange_sku_id: None,
            })
            .collect();
        let log = AftersalesLog {
            log_id: 0,
            aftersale_id: 0,
            log_info: format!("会员发起了仅退款: {description}"),
            add_time: now,
            admin_name: String::new(),
            refund_money: Decimal::ZERO,
            refund_type: 0,
            refund_desc: String::new(),
            // Java：`SecurityUtils.getCurrentUsername()`（当前登录管理员）
            user_name: operator.map(ToString::to_string),
            return_pic: (!pics.is_empty()).then_some(pics),
            shop_id: Some(order.shop_id),
            vendor_id: order.vendor_id.filter(|v| *v > 0),
        };

        let aftersale_id = self
            .repos.trade.order_admin
            .insert_aftersales_bundle(&aftersales, &af_items, &log)
            .await?;

        let aftersale_review = self
            .repos
            .system
            .config_basic
            .find_by_code("afterSalesReview")
            .await?
            .unwrap_or_else(|| "1".into());

        // 当后台售后审核关闭（afterSalesReview != "1"），自动审核、退款、回滚库存并取消订单
        if aftersale_review != "1" {
            // 预约订单（我方新增）：预约行未扣商品库存，取消时释放
            // 时段名额代替回补（口径见 trade::reservation 模块头注）。
            let has_reservation = self
                .repos
                .payment
                .pay
                .find_reservation_by_order_id(order_id)
                .await
                .ok()
                .flatten()
                .is_some();
            let reserved = self.repos.catalog.upstream_source.reserved_items(order_id).await?;
            for it in &items {
                if reserved.contains(&it.item_id) {continue;}
                if has_reservation
                    && nextrade_core::models::marketing::groupon_promotion_item::is_reservation_product(
                        Some(it.product_type),
                    )
                {
                    continue;
                }
                let _ = self
                    .repos
                    .trade
                    .order_admin
                    .restore_stock(it.product_id, it.sku_id, it.quantity)
                    .await;
            }
            if has_reservation {
                let _ =
                    crate::trade::reservation::release_for_order(&self.repos, order_id, &items)
                        .await;
            }

            let _ = self
                .repos
                .trade
                .aftersales
                .update_aftersales(
                    aftersale_id,
                    Some(aftersales_status::COMPLETE),
                    Some("后台取消订单，系统自动审核通过"),
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    Some(now),
                    None,
                    None,
                )
                .await;

            let _ = self
                .repos
                .trade
                .order_admin
                .update_order(
                    order_id,
                    &OrderPatch::new().i32_val("order_status", OrderStatus::Cancelled as i32),
                )
                .await;

            let af_service = crate::trade::aftersales::AftersalesService::new(self.repos.clone());
            let mut created_aftersales = aftersales.clone();
            created_aftersales.aftersale_id = aftersale_id;
            let _ = af_service
                .create_refund_apply_and_handle_finance(
                    &created_aftersales,
                    aftersales.refund_amount,
                    "后台取消订单自动退款",
                )
                .await;
        }

        tracing::info!(
            "后台取消订单处理完成: order_id={order_id}, aftersale_id={aftersale_id}, items={}",
            af_items.len()
        );
        Ok(aftersale_id)
    }

    // ————————————————————— 管理端扩展（wave3：30 个端点） —————————————————————

    /// 设置商家备注 / 标记（`POST /order/order/setAdminNote`）。
    ///
    /// 对应 Java `setAdminNote`：`ids` 非空时批量更新，否则按 `id`；
    /// 每单写一条「订单商家备注已更新」日志。未传的字段不写库
    /// （MyBatis `NOT_NULL` 语义）。
    pub async fn set_admin_note(
        &self,
        param: &OrderAdminNoteParam,
        admin_id: i32,
    ) -> Result<()> {
        let ids = param.target_ids();
        if ids.is_empty() {
            return Err(Error::Validation("订单ID不能为空".into()));
        }
        let note = param.admin_note.clone();
        if note.is_none() && param.mark.is_none() {
            return Ok(());
        }
        for id in ids {
            let Some(order) = self.repos.trade.order_admin.find_order(id).await? else {
                continue;
            };
            let mut patch = OrderPatch::new();
            if let Some(v) = note.as_deref() {
                patch = patch.str_val("admin_note", v);
            }
            if let Some(mark) = param.mark {
                patch = patch.i32_val("mark", mark);
            }
            self.repos.trade.order_admin.update_order(id, &patch).await?;
            self.repos
                .trade
                .order_admin
                .insert_order_log(id, &order.order_sn, "订单商家备注已更新", admin_id, order.shop_id)
                .await?;
        }
        Ok(())
    }

    /// 设置订单确认（`POST /order/order/setConfirm`）。
    ///
    /// ⚠️ 逐字对照 Java `setOrderConfirm`：仅当 `availableActions.confirmReceipt`
    /// 为 true（即「处理中，已发货」）时才把订单置为「已确认，待发货」；
    /// 其余状态返回 false（Java 原实现同样返回 false，接口仍 200）。
    pub async fn set_confirm(&self, id: i32) -> Result<bool> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        let actions = self.order_actions(&order, None).await?;
        if !actions.confirm_receipt {
            return Ok(false);
        }
        self.repos
            .trade
            .order_admin
            .update_order(
                id,
                &OrderPatch::new().i32_val("order_status", OrderStatus::Confirmed as i32),
            )
            .await?;
        self.repos
            .trade
            .order_admin
            .quick_order_log(id, &order.order_sn, "订单状态已更新")
            .await?;
        Ok(true)
    }

    /// 订单拆分（`POST /order/order/splitStoreOrder`）。
    ///
    /// 已收敛到统一拆单实现 `OrderSplitService::split_store_order`
    /// （方案 A 全量照迁原版模型）：已拆有子单 → 激活（父单未付时不激活）；
    /// 未拆单组 → 只置 `is_store_splited = 1`；未拆多组 → 建子单
    /// （金额明细行/分摊 + 尾差调整 + paylog 同 paySn 复制）后删除父单。
    /// 子单明细恒为全新行——旧实现 `insert + update_item_order_id` 回指
    /// 造成的明细双写已随收敛根除。
    pub async fn split_store_order(&self, id: i32) -> Result<bool> {
        crate::trade::order_split::OrderSplitService::new(self.repos.clone())
            .split_store_order(id)
            .await
    }

    /// 设置已付款（`POST /order/order/setPaid`）。
    ///
    /// 对应 Java `setOrderPaid` 的非预售分支：
    /// `pay_status = 已支付` + `pay_time = now`；线下支付补 `offline_paid_amount`
    /// 与 `paid_amount`；待支付订单同步转「已确认，待发货」并重算未付金额；
    /// 最后尝试自动拆单（单店铺分支）。返回 false 表示订单仍存在（未拆单）。
    ///
    /// ⚠️ **未迁移**：拼团成团、店铺会员记账。支付成功后置钩子（积分
    /// 赠送/电子卡券/对账单/分销/骑手/拆单激活）：非预售分支经
    /// on_payment_success 触发；预售尾款分支 2026-11-21 前直写已付、
    /// 钩子全缺（与余额支付 P0 同病），已改为同调 run_post_payment_hooks
    /// 单一入口补齐。
    pub async fn set_paid(&self, id: i32, description: Option<&str>) -> Result<bool> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        assert_not_unpaid_split_child(&order)?;
        // 定金预售：按「待付定金 → 待付尾款 → 已完成」推进
        if order.presale_type == Some(2) {
            let presale = self
                .repos
                .payment
                .pay
                .find_presale_by_order_id(id)
                .await?
                .ok_or_else(|| Error::biz_msg("预售订单信息不存在"))?;
            let now = utils::now_seconds() as i32;
            match presale.presale_status {
                0 => {
                    // 确认定金收款：订单已付 + 定金、未付改为尾款；预售状态置「待付尾款」
                    self.repos
                        .payment
                        .pay
                        .settle_presale_deposit(id, presale.deposit_amount)
                        .await?;
                    self.repos
                        .payment
                        .pay
                        .update_presale_deposit_paid(id, now, Some(now))
                        .await?;
                    self.repos
                        .trade
                        .order_admin
                        .quick_order_log(id, &order.order_sn, "定金收款")
                        .await?;
                    if let Err(e) = self
                        .repos
                        .payment
                        .paylog
                        .mark_order_paylogs_paid(id)
                        .await
                    {
                        tracing::warn!("定金确认同步 paylog 失败: order={id}, err={e}");
                    }
                    return Ok(false);
                }
                1 => {
                    // 确认尾款收款：订单全额付清 + 预售完成
                    let patch = OrderPatch::new()
                        .i32_val("pay_status", PayStatus::Paid as i32)
                        .i32_val("pay_time", now)
                        .decimal("paid_amount", order.total_amount)
                        .decimal("unpaid_amount", Decimal::ZERO);
                    self.repos
                        .trade
                        .order_admin
                        .update_order(id, &patch)
                        .await?;
                    self.repos
                        .payment
                        .pay
                        .update_presale_final_paid(id, now)
                        .await?;
                    self.repos
                        .trade
                        .order_admin
                        .quick_order_log(id, &order.order_sn, "尾款收款")
                        .await?;
                    if let Err(e) = self
                        .repos
                        .payment
                        .paylog
                        .mark_order_paylogs_paid(id)
                        .await
                    {
                        tracing::warn!("尾款确认同步 paylog 失败: order={id}, err={e}");
                    }
                    // 全额付清后置钩子（全仓单一入口）：该分支直写已付
                    // 状态、不经 on_payment_success，此前除日志外钩子全
                    // 缺（积分/卡券/对账/分销/骑手/拆单激活）——跨店预售
                    // 单尾款经后台确认后子单不激活，与余额支付 P0 同病
                    // （2026-11-21 同批补）。重复 set_paid 会先被
                    // presale_status=2 的状态机挡下，钩子不会重复触发。
                    let order_svc =
                        crate::trade::order::OrderService::from_repos(self.repos.clone());
                    order_svc
                        .run_post_payment_hooks(&order, order.total_amount)
                        .await;
                    return Ok(false);
                }
                _ => return Err(Error::biz_msg("预售订单已完成支付")),
            }
        }
        let now = utils::now_seconds() as i32;
        let offline = order.pay_type_id == pay_type::OFFLINE;
        let paid = if offline {
            order.balance + order.unpaid_amount
        } else {
            order.total_amount
        };

        // 触发订单支付后置流程（积分赠送 Node 1、电子卡券分配、对账单入账流水）
        let order_svc = crate::trade::order::OrderService::from_repos(self.repos.clone());
        if let Err(e) = order_svc.on_payment_success(id, paid, None).await {
            tracing::warn!("后台设置已支付触发后置动作告警: order={id}, err={e}");
        }

        let mut patch = OrderPatch::new()
            .i32_val("pay_status", PayStatus::Paid as i32)
            .i32_val("pay_time", now);
        if order.order_status == OrderStatus::Pending as i32 {
            patch = patch.i32_val("order_status", OrderStatus::Confirmed as i32);
            let paid = if offline {
                order.balance + order.unpaid_amount
            } else {
                order.paid_amount
            };
            patch = patch.decimal("unpaid_amount", (order.total_amount - paid).max(Decimal::ZERO));
        }
        self.repos
            .trade
            .order_admin
            .update_order(id, &patch)
            .await?;
        let desc = description
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("订单支付");
        self.repos
            .trade
            .order_admin
            .quick_order_log(id, &order.order_sn, desc)
            .await?;
        // 线下汇款确认收款：同步把待支付 paylog 置为已支付，保证资金流水一致
        if offline {
            match self
                .repos
                .payment
                .paylog
                .mark_order_paylogs_paid(id)
                .await
            {
                Ok(n) => tracing::info!("后台确认收款：订单 {id} 同步 {n} 条 paylog 为已支付"),
                Err(e) => tracing::warn!("后台确认收款：订单 {id} 同步 paylog 失败: {e}"),
            }
        }
        // Java 末尾无条件调用 splitStoreOrder；多店铺返回明确错误，这里降级为告警
        if let Err(e) = self.split_store_order(id).await {
            tracing::warn!("设置已支付后自动拆单未执行: order_id={id}, err={e}");
        }
        Ok(self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .is_none())
    }

    /// 取消订单（`POST /order/order/cancelOrder`）。
    ///
    /// 对应 Java `cancelOrder`：状态门（`availableActions.cancelOrder`）→
    /// 返还库存 + 扣回虚拟销量 → 置「已取消」+ 取消原因 → 级联取消子单 → 日志。
    ///
    /// 已补：未付款/兑换订单返还抵扣积分、余额原路返还并写余额日志、
    /// 释放订单/父单优惠券占用、写店铺与供应商后台取消消息、
    /// 回补秒杀库存/扣回秒杀销量、返还礼品卡组可用库存、
    /// 拼团记录置已取消并恢复明细可售数量、预约订单释放时段名额。
    /// 仍未迁移：预售尾款校验。
    pub async fn cancel_order(
        &self,
        id: i32,
        description: Option<&str>,
        admin_id: i32,
        operator_vendor_id: Option<i32>,
    ) -> Result<()> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        // 定金预售：已付定金、待付尾款阶段不允许取消（Java 返回 false）。
        if order.presale_type == Some(2) {
            if let Some(presale) = self
                .repos
                .payment
                .pay
                .find_presale_by_order_id(id)
                .await?
            {
                if presale.presale_status == 1 {
                    return Err(Error::biz_msg("预售订单已支付定金，待付尾款阶段无法取消"));
                }
            }
        }
        assert_vendor_order_operator(&order, operator_vendor_id)?;
        let actions = self.order_actions(&order, operator_vendor_id).await?;
        if !actions.cancel_order {
            return Err(Error::biz_msg("订单状态错误"));
        }
        let items = self.repos.trade.order_admin.find_items(id).await?;
        // 预约订单（我方新增）：预约行建单时未扣商品库存（名额由时段
        // 容量承载），取消时不回补商品库存、改在下方释放时段名额。
        let has_reservation = self
            .repos
            .payment
            .pay
            .find_reservation_by_order_id(id)
            .await
            .ok()
            .flatten()
            .is_some();
        // 原子认领取消：状态 CAS 流转即返还认领（与买家取消同一
        // 口径，见 trade::cancel_return）。此前先回补/返还、后裸改
        // 状态，并发取消可重复回补库存与重复返还资产（审计 B1）。
        let claimed = self
            .repos
            .trade
            .order
            .transition_status(
                id,
                &[
                    OrderStatus::Pending as i32,
                    OrderStatus::Confirmed as i32,
                ],
                OrderStatus::Cancelled as i32,
            )
            .await?;
        if !claimed {
            return Err(Error::biz_msg("订单状态已变更，请刷新后重试"));
        }
        let reserved = self.repos.catalog.upstream_source.reserved_items(id).await?;
        for it in &items {
            if reserved.contains(&it.item_id) {continue;}
            let is_reservation_line = has_reservation
                && nextrade_core::models::marketing::groupon_promotion_item::is_reservation_product(
                    Some(it.product_type),
                );
            if !is_reservation_line {
                self.repos
                    .trade
                    .order_admin
                    .restore_stock(it.product_id, it.sku_id, it.quantity)
                    .await?;
            }
        }
        // 预约订单取消：释放时段名额（尽力而为，失败仅告警）。
        if has_reservation {
            if let Err(e) =
                crate::trade::reservation::release_for_order(&self.repos, id, &items).await
            {
                tracing::warn!("订单 {id} 后台取消后释放预约名额失败: {e}");
            }
        }
        let remark = description
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("");
        if !remark.is_empty() {
            let patch = OrderPatch::new().str_val("cancel_remark", remark);
            self.repos.trade.order_admin.update_order(id, &patch).await?;
        }

        // 取消返还（积分/余额/优惠券/秒杀/拼团/礼品卡组）：与买家
        // 取消同一实现，CAS 认领防重复返还（审计 B1）。
        crate::trade::cancel_return::return_cancel_assets(&self.repos, &order, &items).await?;

        // 后台订单取消消息（Java AdminMsgTypeEnum.ORDER_CANCELED = 31）。
        let title = format!("订单已被取消：{},金额：{}", order.order_sn, order.total_amount);
        let content = format!(
            "订单编号：{}，订单金额：{}，订单取消。",
            order.order_sn, order.total_amount
        );
        let related = serde_json::json!({ "orderId": order.order_id }).to_string();
        let _ = self
            .repos
            .system
            .admin_msg
            .create_message(31, order.shop_id, order.order_id, &title, &content, &related)
            .await;
        if let Some(vendor_id) = order.vendor_id.filter(|v| *v > 0) {
            let _ = self
                .repos
                .system
                .admin_msg
                .create_vendor_message(
                    31,
                    vendor_id,
                    order.shop_id,
                    order.order_id,
                    &title,
                    &content,
                    &related,
                )
                .await;
        }
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, "订单已取消", admin_id, order.shop_id)
            .await?;
        // 级联取消子单（Java：is_store_splited=1 且父单取消）
        for child in self.repos.trade.order_admin.find_children(id).await? {
            if child.order_status == OrderStatus::Cancelled as i32 {
                continue;
            }
            // 子单同样 CAS 流转，避免覆盖并发已变更的子单状态。
            let child_claimed = self
                .repos
                .trade
                .order
                .transition_status(
                    child.order_id,
                    &[
                        OrderStatus::Pending as i32,
                        OrderStatus::Confirmed as i32,
                    ],
                    OrderStatus::Cancelled as i32,
                )
                .await?;
            if child_claimed {
                self.repos
                    .trade
                    .order_admin
                    .update_order(
                        child.order_id,
                        &OrderPatch::new().str_val("cancel_remark", "父订单取消，级联取消"),
                    )
                    .await?;
            }
        }
        Ok(())
    }

    /// 删除订单（`POST /order/order/delOrder`，软删除：`is_del = 1` + 已取消）。
    pub async fn del_order(&self, id: i32, admin_id: i32) -> Result<()> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        let actions = self.order_actions(&order, None).await?;
        if !actions.del_order {
            return Err(Error::biz_msg("订单状态错误"));
        }
        self.repos
            .trade
            .order_admin
            .update_order(
                id,
                &OrderPatch::new()
                    .i32_val("order_status", OrderStatus::Cancelled as i32)
                    .i32_val("is_del", 1),
            )
            .await?;
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, "订单删除", admin_id, order.shop_id)
            .await?;
        Ok(())
    }

    /// 确认收货（`POST /order/order/confirmReceipt`）。
    ///
    /// 对应 Java `confirmReceipt`：状态门（`availableActions.confirmReceipt`）→
    /// `order_status = 已完成`、`shipping_status = 已发货`、`received_time = now`；
    /// 预约上门订单写「完成上门服务」日志，其余写「确认收货」。
    ///
    /// 收尾统一走 [`crate::trade::settlement::SettlementService::after_order_completed`]
    /// （2026-10-25 起）：积分/成长值/次卡/出账单/分销结算/店铺结算/分销员升级。
    pub async fn confirm_receipt(&self, id: i32, admin_id: i32) -> Result<()> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        let actions = self.order_actions(&order, None).await?;
        if !actions.confirm_receipt {
            return Err(Error::biz_msg("订单状态错误"));
        }
        let now = utils::now_seconds() as i32;
        self.repos
            .trade
            .order_admin
            .update_order(
                id,
                &OrderPatch::new()
                    .i32_val("order_status", OrderStatus::Completed as i32)
                    .i32_val("shipping_status", ShippingStatus::Sent as i32)
                    .i32_val("received_time", now),
            )
            .await?;
        let desc = if order.order_type == Some(order_type::RESERVATION_HOME) {
            "完成上门服务"
        } else {
            "确认收货"
        };
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, desc, admin_id, order.shop_id)
            .await?;

        // 订单完成后台消息（Java AdminMsgTypeEnum.ORDER_COMPLETED = 13）。
        let title = format!(
            "订单已完成通知：{},金额：{}",
            order.order_sn, order.total_amount
        );
        let content = format!("您有订单【{}】已完成，请注意查看。", order.order_sn);
        let related = serde_json::json!({ "orderId": order.order_id }).to_string();
        let _ = self
            .repos
            .system
            .admin_msg
            .create_message(13, order.shop_id, order.order_id, &title, &content, &related)
            .await;
        if let Some(vendor_id) = order.vendor_id.filter(|v| *v > 0) {
            let _ = self
                .repos
                .system
                .admin_msg
                .create_vendor_message(
                    13,
                    vendor_id,
                    order.shop_id,
                    order.order_id,
                    &title,
                    &content,
                    &related,
                )
                .await;
        }

        // 统一收尾：积分（节点 3）/成长值/次卡/出账单/结算级联（与前台同款）
        if let Ok(Some(full_order)) = self.repos.trade.order.find_by_id(id).await {
            crate::trade::settlement::SettlementService::new(self.repos.clone())
                .after_order_completed(&full_order)
                .await;
        }
        Ok(())
    }

    /// 门店核销（`POST /order/order/writeOff?pickupSn=`）。
    ///
    /// Java 来源：新版管理端前端
    /// `view/admin/src/api/order/order.ts#writeOffOrder`（扫码核销，门店自提单）。
    /// 旧版 Java `OrderController` 未含该端点（o2o 门店核销链路未迁移），
    /// 按**最小可用**实现：
    /// 1. `pickupSn` 按**订单号**匹配订单（前端扫码/手输核销码即订单号）；
    /// 2. 仅「已确认，待发货」/「处理中，已发货」且未删除的订单可核销，
    ///    核销 = 置为已完成（`order_status = Completed`）并记录收货时间；
    /// 3. 写订单日志「核销」（不涉及核销员/门店归属校验）；
    /// 4. 返回核销后的订单详情 VO（前端把返回值 unshift 进核销列表）。
    /// 5. 拼团订单（`order_type=PIN`，含拼团自提单）另过成团门
    ///    （我方新增，论坛帖 407906）：必须成团成功才可核销，口径见
    ///    [`groupon_write_off_gate`]，与发货门（deliver 的 WAIT_GROUP
    ///    拦截）一致。
    ///
    /// # Errors
    /// `pickupSn` 为空 → `Validation`；订单不存在 → 业务错误
    /// `订单不存在`；状态不允许 → 业务错误 `订单状态错误`；
    /// 拼团未成团/失败/取消 → 对应业务错误文案。
    pub async fn write_off(&self, pickup_sn: &str, admin_id: i32) -> Result<OrderVO> {
        let pickup_sn = pickup_sn.trim();
        if pickup_sn.is_empty() {
            return Err(Error::Validation("核销码不能为空".into()));
        }
        let order = self
            .repos
            .trade
            .order_admin
            .find_order_by_sn(pickup_sn)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        if order.is_del == 1 {
            return Err(Error::biz_msg("订单不存在"));
        }
        let can_write_off = matches!(
            OrderStatus::of(order.order_status),
            Some(OrderStatus::Confirmed) | Some(OrderStatus::Processing)
        );
        if !can_write_off {
            return Err(Error::biz_msg("订单状态错误"));
        }
        // 拼团×自提核销门（我方新增，论坛帖 407906）：拼团单货款虽已付，
        // 但团未成时提前核销等于绕过成团直接履约；失败单走既有拼团失败
        // 自动退款售后链（scheduler 的 create_groupon_refund），核销拒绝。
        if order.order_type == Some(order_type::PIN) {
            let groupon = self
                .repos
                .trade
                .order_admin
                .find_groupon_records(&[order.order_id])
                .await?
                .into_iter()
                .next();
            groupon_write_off_gate(groupon.map(|(_, _, js)| js))?;
        }
        let now = utils::now_seconds() as i32;
        self.repos
            .trade
            .order_admin
            .update_order(
                order.order_id,
                &OrderPatch::new()
                    .i32_val("order_status", OrderStatus::Completed as i32)
                    .i32_val("shipping_status", ShippingStatus::Sent as i32)
                    .i32_val("received_time", now),
            )
            .await?;
        self.repos
            .trade
            .order_admin
            .insert_order_log(order.order_id, &order.order_sn, "核销", admin_id, order.shop_id)
            .await?;

        // 核销即完成：走统一收尾（积分/成长值/次卡/出账单/结算级联），
        // 否则自提核销单永远不触发店铺结算与分销佣金。
        if let Ok(Some(full_order)) = self.repos.trade.order.find_by_id(order.order_id).await {
            crate::trade::settlement::SettlementService::new(self.repos.clone())
                .after_order_completed(&full_order)
                .await;
        }
        self.detail(order.order_id, None).await
    }

    /// 批量操作（`POST /order/order/batch`）：仅支持 `type = "deliver"`。
    pub async fn batch_operation(
        &self,
        param: &OrderBatchParam,
        admin_id: i32,
    ) -> Result<()> {
        if param.op_type.as_deref() != Some("deliver") {
            return Err(Error::biz_msg("#type 错误"));
        }
        let data = param
            .data
            .as_ref()
            .ok_or_else(|| Error::biz_msg("请选择发货信息"))?;
        let ids = param.ids.as_deref().unwrap_or_default();
        if ids.is_empty() {
            return Err(Error::Validation("未选择订单".into()));
        }
        for id in ids {
            let entry = data
                .deliver_data
                .as_ref()
                .and_then(|list| list.iter().find(|d| d.id == Some(*id)));
            let deliver_param = DeliverOrderParam {
                id: Some(*id),
                deliver_data: entry.and_then(|e| e.deliver_info.clone()),
                shipping_method: data.shipping_method,
                logistics_id: data.logistics_id,
                tracking_no: entry.and_then(|e| e.tracking_no.clone()),
                ..Default::default()
            };
            if let Err(e) = self.deliver(&deliver_param).await {
                return Err(Error::biz_msg(e.to_string()));
            }
        }
        let _ = admin_id;
        Ok(())
    }

    /// 修改订单状态（`POST /order/order/changeOrderStatus`）。
    ///
    /// 对应 Java `changeOrderStatus`：
    /// - `val = 3`（已取消）→ 走「后台取消订单」售后流程；
    /// - 平台取消已付款订单（配置 `isPlatformCancelPaidOrder=1` 且状态=1）→ 回退到已取消；
    /// - 平台取消已发货订单（配置 `isPlatformCancelDeliverOrder=1` 且状态=2）→ 回退到待发货；
    /// - 店铺取消已发货订单（配置 `isShopCancelDeliverOrder=1`，FIX3-B 接线，
    ///   店铺账号专用）→ 同样回退到待发货并清空物流信息；
    /// - 未开启对应配置 → 静默返回（Java 也直接 return）。
    pub async fn change_order_status(
        &self,
        param: &OrderChangeStatusParam,
        admin_id: i32,
        operator: Option<&str>,
        caller_shop_id: Option<i32>,
        operator_vendor_id: Option<i32>,
    ) -> Result<()> {
        let id = param
            .id
            .ok_or_else(|| Error::Validation("订单ID不能为空".into()))?;
        let field = param
            .field
            .as_deref()
            .ok_or_else(|| Error::Validation("字段名不能为空".into()))?;
        let val = param
            .val
            .ok_or_else(|| Error::Validation("目标状态不能为空".into()))?;
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        if field != "orderStatus" {
            return Err(Error::Validation("仅支持修改订单状态".into()));
        }
        // v6 B11 + 裁定：供应商订单取消（val=3）/取消发货（val=1）
        // 对非本人硬拒（不看平台配置开关），供应商本人放行。
        if val == OrderStatus::Cancelled as i32 || val == OrderStatus::Confirmed as i32 {
            assert_vendor_order_operator(&order, operator_vendor_id)?;
        }
        if val == OrderStatus::Cancelled as i32 {
            let mut admin_param = AftersalesApplyAdminParam {
                order_id: Some(id),
                description: param.admin_note.clone(),
                ..Default::default()
            };
            if admin_param.description.is_none() {
                admin_param.description = Some("商家取消订单".into());
            }
            let _ = self
                .cancel_order_by_admin(&admin_param, operator, operator_vendor_id)
                .await?;
            return Ok(());
        }
        let old_status = order.order_status;
        let cfg_paid = self
            .repos
            .trade
            .order_admin
            .find_config_val("isPlatformCancelPaidOrder")
            .await?
            .as_deref()
            == Some("1");
        let cfg_platform_deliver = self
            .repos
            .trade
            .order_admin
            .find_config_val("isPlatformCancelDeliverOrder")
            .await?;
        let cfg_shop_deliver = self
            .repos
            .trade
            .order_admin
            .find_config_val("isShopCancelDeliverOrder")
            .await?;
        let cfg_deliver = cancel_deliver_allowed(
            caller_shop_id,
            cfg_platform_deliver.as_deref(),
            cfg_shop_deliver.as_deref(),
        );
        let target = if cfg_paid && old_status == OrderStatus::Confirmed as i32 {
            Some(OrderStatus::Cancelled)
        } else if cfg_deliver && old_status == OrderStatus::Processing as i32 {
            Some(OrderStatus::Confirmed)
        } else {
            None
        };
        let Some(target) = target else {
            return Ok(());
        };
        // 已付单平台取消不许裸改 order_status（会恒显「已取消+已支付」
        // 且不退款）：强制走后台取消的售后退款链（2026-12-10 订单
        // 状态审计 F 项）。未付单取消在下方 patch 中 pay_status 落 0。
        if target == OrderStatus::Cancelled && order.pay_status == PayStatus::Paid as i32 {
            let mut admin_param = AftersalesApplyAdminParam {
                order_id: Some(id),
                description: param.admin_note.clone(),
                ..Default::default()
            };
            if admin_param.description.is_none() {
                admin_param.description = Some("商家取消订单".into());
            }
            let _ = self
                .cancel_order_by_admin(&admin_param, operator, operator_vendor_id)
                .await?;
            return Ok(());
        }
        // 未付单改状态取消：先 CAS 认领流转（返还防重口径同
        // cancel_order / 买家取消，见 trade::cancel_return），
        // 此前裸改状态且不返还积分/余额/券/秒杀（审计 B1 同类面）。
        if target == OrderStatus::Cancelled {
            let claimed = self
                .repos
                .trade
                .order
                .transition_status(id, &[old_status], OrderStatus::Cancelled as i32)
                .await?;
            if !claimed {
                return Err(Error::biz_msg("订单状态已变更，请刷新后重试"));
            }
        }
        let mut patch = OrderPatch::new();
        if target != OrderStatus::Cancelled {
            patch = patch.i32_val("order_status", target as i32);
        }
        if target == OrderStatus::Cancelled {
            patch = patch.i32_val("pay_status", PayStatus::Unpaid as i32);
        }
        if let Some(note) = param.admin_note.as_deref() {
            patch = patch.str_val("admin_note", note);
        }
        if target == OrderStatus::Cancelled {
            let items = self.repos.trade.order_admin.find_items(id).await?;
            // 预约订单（我方新增）：预约行未扣商品库存，改释放时段名额。
            let has_reservation = self
                .repos
                .payment
                .pay
                .find_reservation_by_order_id(id)
                .await
                .ok()
                .flatten()
                .is_some();
            let reserved = self.repos.catalog.upstream_source.reserved_items(id).await?;
            for it in &items {
                if reserved.contains(&it.item_id) {continue;}
                if has_reservation
                    && nextrade_core::models::marketing::groupon_promotion_item::is_reservation_product(
                        Some(it.product_type),
                    )
                {
                    continue;
                }
                self.repos
                    .trade
                    .order_admin
                    .restore_stock(it.product_id, it.sku_id, it.quantity)
                    .await?;
            }
            if has_reservation {
                let _ =
                    crate::trade::reservation::release_for_order(&self.repos, id, &items).await;
            }
            // 资产返还与买家/后台取消同一实现（CAS 已认领）。
            crate::trade::cancel_return::return_cancel_assets(&self.repos, &order, &items)
                .await?;
        } else if target == OrderStatus::Confirmed {
            patch = patch
                .i32_val("shipping_status", ShippingStatus::Pending as i32)
                .i32_val("shipping_time", 0)
                .i32_val("logistics_id", 0)
                .str_val("tracking_no", "")
                .str_val("logistics_name", "");
        }
        self.repos.trade.order_admin.update_order(id, &patch).await?;
        let desc = format!(
            "订单状态由{}改为{}",
            OrderStatus::name_of(old_status),
            OrderStatus::name_of(target as i32)
        );
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, &desc, admin_id, order.shop_id)
            .await?;
        Ok(())
    }

    /// 催发货（`POST /order/order/remindDeliver`）。
    ///
    /// 对应 Java `remindDeliver`：仅供应商订单（`vendor_id > 0`）且状态为
    /// 「已确认，待发货」可催；写入 `admin_msg`（类型 54 发货提醒，vendor 维度），
    /// 同时落订单日志便于审计。
    pub async fn remind_deliver(&self, id: i32, admin_id: i32) -> Result<()> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        if order.vendor_id.is_none_or(|v| v <= 0) {
            return Err(Error::biz_msg("非供应商订单不允许操作"));
        }
        if order.order_status != OrderStatus::Confirmed as i32 {
            return Err(Error::biz_msg("订单状态错误"));
        }
        let vendor_id = order.vendor_id.unwrap_or(0);
        let title = format!(
            "发货提醒：{},金额：{}",
            order.order_sn, order.total_amount
        );
        let content = format!(
            "收到订单号：{}，金额：{}，的催发货提醒，请尽快进行发货",
            order.order_sn, order.total_amount
        );
        let related_data = serde_json::json!({ "orderId": order.order_id }).to_string();
        let _ = self
            .repos
            .system
            .admin_msg
            .create_vendor_message(
                54, // AdminMsgTypeEnum.QUICK_DELIVERY
                vendor_id,
                order.shop_id,
                order.order_id,
                &title,
                &content,
                &related_data,
            )
            .await;
        self.repos
            .trade
            .order_admin
            .insert_order_log(id, &order.order_sn, "催发货", admin_id, order.shop_id)
            .await?;
        Ok(())
    }

    /// 订单可操作项（`availableActions`；整单售后/在售商品批量预取）。
    pub(super) async fn order_actions(
        &self,
        order: &Order,
        operator_vendor_id: Option<i32>,
    ) -> Result<OrderActionVO> {
        let total_qty = self
            .repos
            .trade
            .order_admin
            .order_items_total_quantity(order.order_id)
            .await?;
        let full_aftersales = if total_qty > 0 {
            let covered = self
                .repos
                .trade
                .order_admin
                .aftersales_covered_quantity(order.order_id, &aftersales_status::valid_statuses())
                .await?;
            covered >= total_qty
        } else {
            false
        };
        let items = self.repos.trade.order_admin.find_items(order.order_id).await?;
        let product_ids = distinct_i32(items.iter().map(|it| it.product_id));
        let rebuy_available = items.is_empty()
            || self
                .repos
                .trade
                .order_admin
                .any_product_on_sale(&product_ids)
                .await?;
        Ok(available_actions(order, full_aftersales, rebuy_available, operator_vendor_id))
    }

}

#[cfg(test)]
mod cancel_deliver_tests {
    use super::cancel_deliver_allowed;

    #[test]
    fn platform_and_shop_switches_are_separate() {
        // 平台账号只看平台开关，店铺账号只看店铺开关
        assert!(cancel_deliver_allowed(None, Some("1"), Some("0")));
        assert!(!cancel_deliver_allowed(None, Some("0"), Some("1")));
        assert!(cancel_deliver_allowed(Some(7), Some("0"), Some("1")));
        assert!(!cancel_deliver_allowed(Some(7), Some("1"), Some("0")));
        // 默认/缺失均关（现行行为不变）
        assert!(!cancel_deliver_allowed(None, None, None));
        assert!(!cancel_deliver_allowed(Some(7), None, None));
    }
}
