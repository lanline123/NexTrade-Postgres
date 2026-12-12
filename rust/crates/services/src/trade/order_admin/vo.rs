//! TD-003 拆分：order_admin 服务子模块 —— 订单 VO 组装（build_vo 与可用操作矩阵）。

use rust_decimal::Decimal;
use nextrade_core::entities::{
    OfflinePaymentClaim, Order, OrderItem, Shop, User,
};
use nextrade_core::models::trade::order_admin::{
    join_status, order_type, pay_type, shipping_method, OrderActionVO, OrderItemVO,
    OrderShopVO, OrderStatus, OrderUserVO, OrderVO, PayStatus, ShippingStatus,
};
use nextrade_core::{
    Error, Result,
};
use super::common::*;
use super::modify::parse_sku_data_array;
use super::DEFAULT_CANCEL_MINUTE;

/// `build_vo` 的外部数据集合。
pub(super) struct VoInput<'a> {
    pub(super) order: &'a Order,
    pub(super) items: &'a [OrderItem],
    pub(super) user: Option<&'a User>,
    pub(super) shop: Option<&'a Shop>,
    /// 是否整单售后进行中（`confirmReceipt` 拦截条件）
    pub(super) full_aftersales: bool,
    /// 订单内仍有在售商品（`rebuy` 条件）
    pub(super) rebuy_available: bool,
    /// 拼团记录 `(groupon_promotion_record_id, join_status)`
    pub(super) groupon: Option<(i64, i32)>,
    /// Java `OrderVO.wayBill`：`list` 走默认构造（false），`detail` 走 `OrderVO(Order)`（true）
    pub(super) way_bill: bool,
    pub(super) now: i32,
    /// 最新一笔线下认款单（列表/详情按订单批量预取后回填；无认款或未预取为 None）
    pub(super) offline_claim: Option<OfflinePaymentClaim>,
    /// 操作者供应商作用域（供应商账号为 Some(本 vendor_id)，平台/店铺为 None）
    pub(super) operator_vendor_id: Option<i32>,
}

/// 组装订单 VO（对齐 Java `OrderVO` 构造 + `list` 循环内的派生字段）。
pub(super) fn build_vo(input: VoInput<'_>) -> OrderVO {
    let VoInput {
        order: o,
        items,
        user,
        shop,
        full_aftersales,
        rebuy_available,
        groupon,
        way_bill,
        now,
        offline_claim,
        operator_vendor_id,
    } = input;

    let region_names = parse_string_list(&o.region_names);
    let user_address = if region_names.is_empty() {
        None
    } else {
        Some(format!("{} {}", region_names.join(" "), o.address))
    };

    let mut status_name = order_status_name(o);
    let mut join_status_code = None;
    let mut join_status_desc = None;
    let mut groupon_record_id = None;
    let mut deliver_blocked_by_groupon = false;

    if o.order_type == Some(order_type::PIN) {
        let cancelled = o.order_status == OrderStatus::Cancelled as i32;
        if cancelled {
            join_status_desc = Some("已取消".to_string());
        }
        if let Some((rec_id, js)) = groupon {
            groupon_record_id = Some(rec_id);
            join_status_code = Some(js);
            if !cancelled {
                join_status_desc = Some(join_status::description(js));
            }
            if o.order_status == OrderStatus::Confirmed as i32 && js == join_status::WAIT_GROUP {
                status_name = "已付款，待成团".to_string();
                deliver_blocked_by_groupon = true;
            }
            if js == join_status::FAIL {
                status_name = if cancelled {
                    "拼团失败".to_string()
                } else {
                    "拼团失败，待退款".to_string()
                };
            }
        }
    }

    // 待支付订单支付截止时间（Java：下单时间 + 自动取消分钟数，配置缺失时兜底 30）
    let pay_end_time = if o.order_status == OrderStatus::Pending as i32 && o.add_time > 0 {
        Some(fmt_time(
            o.add_time.saturating_add(DEFAULT_CANCEL_MINUTE * 60),
        ))
    } else {
        None
    };

    let mut actions = available_actions(o, full_aftersales, rebuy_available, operator_vendor_id);
    if deliver_blocked_by_groupon {
        actions.deliver = false;
    }
    // 线下认款入口：有认款单即可看详情，被驳回可修改申请
    if let Some(claim) = &offline_claim {
        actions.offline_payment_claim_detail = true;
        actions.edit_offline_payment_claim =
            claim.status == OfflinePaymentClaim::STATUS_REJECTED;
    }

    OrderVO {
        order_id: o.order_id,
        order_type: o.order_type,
        order_sn: o.order_sn.clone(),
        user_id: o.user_id,
        parent_order_id: o.parent_order_id,
        parent_order_sn: o.parent_order_sn.clone(),
        order_status: o.order_status,
        shipping_status: o.shipping_status,
        pay_status: o.pay_status,
        consignee: o.consignee.clone(),
        address: o.address.clone(),
        mobile: o.mobile.clone(),
        email: o.email.clone(),
        buyer_note: o.buyer_note.clone(),
        admin_note: o.admin_note.clone(),
        shipping_method: o.shipping_method,
        logistics_id: o.logistics_id,
        logistics_provider: o.logistics_provider,
        logistics_name: o.logistics_name.clone(),
        shipping_type_id: o.shipping_type_id,
        shipping_type_name: o.shipping_type_name.clone(),
        tracking_no: o.tracking_no.clone(),
        pay_type_id: o.pay_type_id,
        use_points: o.use_points,
        is_need_commisson: o.is_need_commisson,
        distribution_status: o.distribution_status,
        referrer_user_id: o.referrer_user_id,
        is_del: o.is_del,
        shop_id: o.shop_id,
        is_store_splited: o.is_store_splited,
        is_valid: o.is_valid,
        comment_status: o.comment_status,
        total_amount: o.total_amount,
        paid_amount: o.paid_amount,
        unpaid_amount: o.unpaid_amount,
        unrefund_amount: o.unrefund_amount,
        product_amount: o.product_amount,
        coupon_amount: o.coupon_amount,
        points_amount: o.points_amount,
        discount_amount: o.discount_amount,
        balance: o.balance,
        credit_amount: o.credit_amount,
        is_credit_order: o.is_credit_order,
        online_paid_amount: o.online_paid_amount,
        offline_paid_amount: o.offline_paid_amount,
        service_fee: o.service_fee,
        shipping_fee: o.shipping_fee,
        invoice_fee: o.invoice_fee,
        order_extension: o.order_extension.clone(),
        order_source: o.order_source.clone(),
        out_trade_no: o.out_trade_no.clone(),
        is_settlement: o.is_settlement,
        is_exchange_order: o.is_exchange_order,
        mark: o.mark,
        is_presale: o.is_presale,
        presale_type: o.presale_type,
        vendor_id: o.vendor_id,
        cancel_remark: o.cancel_remark.clone(),
        round_off_cents_amount: o.round_off_cents_amount,
        round_off_dime_amount: o.round_off_dime_amount,
        tax_rate: o.tax_rate.unwrap_or(Decimal::ZERO),
        tax_rate_amount: o.tax_rate_amount.unwrap_or(Decimal::ZERO),
        discount_change_price: o.discount_change_price,
        order_status_name: status_name,
        order_status_tip: None,
        pay_status_name: PayStatus::name_of(o.pay_status),
        shipping_status_name: ShippingStatus::name_of(o.shipping_status),
        add_time: fmt_time(o.add_time),
        pay_time: (o.pay_time > 0).then(|| fmt_time(o.pay_time)),
        shipping_time: (o.shipping_time > 0).then(|| fmt_time(o.shipping_time)),
        received_time: (o.received_time > 0).then(|| fmt_time(o.received_time)),
        region_ids: parse_i32_list(&o.region_ids),
        region_names,
        address_data: parse_address_data(o.address_data.as_deref()),
        invoice_data: o.invoice_data.as_deref().and_then(parse_json),
        user_address,
        server_time: Some(fmt_time(now)),
        pay_end_time,
        way_bill,
        pre_order_status: None,
        pre_order_status_desc: None,
        is_change_order_status: 0,
        to_aftersalses: actions.to_aftersales,
        after_sales_ing: 0,
        paid_cancel_refund_status: None,
        join_status: join_status_code,
        join_status_desc,
        groupon_promotion_record_id: groupon_record_id,
        // 跨店分成摘要仅 detail() 回填（我方新增），列表/组装默认 None。
        proxy_split: None,
        items: items.iter().map(to_item_vo).collect(),
        user: user.map(to_user_vo),
        shop: shop.map(to_shop_vo),
        shop_name: shop.and_then(|s| s.shop_title.clone()),
        vendor_name: String::new(),
        available_actions: actions,
        host: None,
        print_time: None,
        sub_order_ids: None,
        pay_code: None,
        offline_payment_claim_status: offline_claim.as_ref().map(|c| c.status),
        offline_payment_claim_status_name: offline_claim
            .as_ref()
            .map(|c| nextrade_core::models::trade::offline_claim::status_name(c.status)),
        offline_payment_claim_id: offline_claim.as_ref().map(|c| c.claim_id),
        offline_payment_claim_reject_reason: offline_claim.as_ref().and_then(|c| {
            (c.status == OfflinePaymentClaim::STATUS_REJECTED && !c.reject_reason.is_empty())
                .then(|| c.reject_reason.clone())
        }),
        offline_payment_claim: offline_claim
            .as_ref()
            .map(crate::trade::order::to_offline_claim_vo),
        // 送礼物标记由 list 在 build_vo 后回填（默认非礼物）
        is_gift_order: false,
        gift_status: None,
        // 同城送达时段由 list/detail 在 build_vo 后回填（默认未选时段）
        delivery_time_text: None,
        delivery_time_start: None,
        delivery_time_end: None,
        // 资金模式快照由 list/detail 在 build_vo 后回填（默认门店入账）
        fund_mode: 1,
        fund_mode_name: "门店入账".to_string(),
        // 多包裹由 detail 在 build_vo 后回填（列表恒空）
        shipments: Vec::new(),
    }
}

/// 订单明细实体 → VO。
pub(super) fn to_item_vo(it: &OrderItem) -> OrderItemVO {
    OrderItemVO {
        item_id: it.item_id,
        order_id: it.order_id,
        order_sn: it.order_sn.clone(),
        user_id: it.user_id,
        product_id: it.product_id,
        product_name: it.product_name.clone(),
        product_sn: it.product_sn.clone(),
        pic_thumb: it.pic_thumb.clone(),
        sku_id: it.sku_id,
        sku_data: parse_sku_data_array(&it.sku_data),
        price: it.price,
        origin_price: it.origin_price,
        quantity: it.quantity,
        delivery_quantity: it.delivery_quantity,
        product_type: it.product_type,
        is_gift: it.is_gift,
        shop_id: it.shop_id,
        suppliers_id: it.suppliers_id,
        vendor_id: it.vendor_id,
        card_group_name: it.card_group_name.clone(),
        promotion_data: it.promotion_data.clone(),
        sku_value: None,
        product_weight: None,
        cost_price: it.cost_price,
        commission: it.commission.clone(),
    }
}

/// 用户实体 → VO。
pub(super) fn to_user_vo(u: &User) -> OrderUserVO {
    OrderUserVO {
        user_id: u.user_id,
        username: u.username.clone(),
        nickname: u.nickname.clone(),
        avatar: u.avatar.clone(),
        mobile: u.mobile.clone(),
        email: u.email.clone(),
    }
}

/// 店铺实体 → VO。
pub(super) fn to_shop_vo(s: &Shop) -> OrderShopVO {
    OrderShopVO {
        shop_id: s.shop_id,
        shop_title: s.shop_title.clone().unwrap_or_default(),
        status_text: shop_status_text(s.status),
        kefu_inlet: s.kefu_inlet.clone(),
        shop_logo: s.shop_logo.clone(),
    }
}

/// 可操作项（逐条对照 Java `OrderServiceImpl#availableActions`）。
///
/// 依赖未迁移服务/配置的项取安全默认值（`to_aftersales` 恒 false：
/// Java 由 `orderAfterSalesService.getOrderAfterSalesToAction` 判定）；
/// `to_comment` 依赖配置项 `product_comment_enabled`，同样恒 false。
pub(super) fn available_actions(
    o: &Order,
    full_aftersales: bool,
    rebuy_available: bool,
    operator_vendor_id: Option<i32>,
) -> OrderActionVO {
    let mut a = OrderActionVO::default();
    match OrderStatus::of(o.order_status) {
        Some(OrderStatus::Pending) => {
            a.set_confirm = true;
            a.cancel_order = true;
            a.modify_order = true;
            a.modify_shipping_info = true;
            a.modify_order_money = true;
            a.modify_order_product = true;
            a.set_paid = true;
            a.modify_order_consignee = true;
            a.to_pay = true;
            // Java：后台用户（`SecurityUtils.isAdminUser()` 即 adminId > 0，本切片
            // 四条端点全在管理端）不允许对「非线下支付」订单执行「设置已支付」
            if o.pay_type_id != pay_type::OFFLINE {
                a.set_paid = false;
            }
        }
        Some(OrderStatus::Confirmed) => {
            a.split_order = true;
            a.deliver = true;
            a.modify_order_consignee = true;
            if o.pay_status != PayStatus::Paid as i32 {
                a.set_paid = true;
                a.cancel_order = true;
            }
        }
        Some(OrderStatus::Processing) => {
            // v6 B2：自提单靠门店核销完成，不下发确认收货；整单售后
            // 进行中同样拦截（availableActions 与接口共用本判定）。
            if !full_aftersales && !is_pickup_order(o) {
                a.confirm_receipt = true;
            }
            a.modify_shipping_info = true;
        }
        Some(OrderStatus::Completed) => {
            a.rebuy = true;
        }
        Some(OrderStatus::Cancelled) => {
            a.cancel_order = false;
            a.rebuy = true;
            a.del_order = true;
        }
        Some(OrderStatus::Invalid) => {
            a.del_order = true;
        }
        None => {}
    }

    if o.pay_status == PayStatus::Paid as i32 {
        a.set_unpaid = false;
    }

    // v6 B11 + 用户裁定 2026-12-13：供应商订单由供应商履约，平台/
    // 店铺/其他供应商视角不下发改配送与取消入口并标受限（前端置灰
    // 提示）；供应商本人视角按状态矩阵正常下发（服务层硬守卫同口径，
    // 见 actions/modify）。
    if is_vendor_order(o) && !vendor_self_service(o, operator_vendor_id) {
        a.modify_shipping_info = false;
        a.cancel_order = false;
        a.vendor_order_restricted = true;
    }

    // 未支付拆单子单：只读，禁止所有操作
    let is_unpaid_split_child =
        o.parent_order_id.is_some_and(|p| p > 0) && o.pay_status == PayStatus::Unpaid as i32;
    if is_unpaid_split_child {
        return OrderActionVO::default();
    }

    // 互斥的 kill-switch（Java `OrderServiceImpl:1082-1086` 逐字对照）：
    //   if (isStoreSplited == 1) setSplitOrder(false); else setDeliver(false);
    // 即已是店铺拆单订单时不再提供「拆单」入口；尚未拆单时反而**关闭发货**入口
    // （必须先拆单才能发货）。两者永远不可能同时为 true。
    if o.is_store_splited == 1 {
        a.split_order = false;
    } else {
        a.deliver = false;
    }
    if o.is_del == 1 {
        a.del_order = false;
    }
    if o.order_type.is_some_and(|t| t > 1) {
        a.rebuy = false;
        if is_no_aftersales_type(o.order_type) {
            a.to_aftersales = false;
        }
    }
    if a.rebuy && !rebuy_available {
        a.rebuy = false;
    }
    a
}

/// 自提订单判定（建单口径：`shipping_method`/`shipping_type_id` = 2 到店自提）。
#[must_use]
pub(super) fn is_pickup_order(o: &Order) -> bool {
    o.shipping_method == 2 || o.shipping_type_id == 2
}

/// 供应商订单判定（订单头 `vendor_id > 0`）。
#[must_use]
pub(super) fn is_vendor_order(o: &Order) -> bool {
    o.vendor_id.is_some_and(|v| v > 0)
}

/// 供应商本人自助判定（用户裁定 2026-12-13）：操作者供应商作用域
/// 与订单归属供应商一致才算本人；平台/店铺（None）与跨供应商均否。
#[must_use]
pub(super) fn vendor_self_service(o: &Order, operator_vendor_id: Option<i32>) -> bool {
    match (o.vendor_id.filter(|v| *v > 0), operator_vendor_id.filter(|v| *v > 0)) {
        (Some(order_vendor), Some(operator_vendor)) => order_vendor == operator_vendor,
        _ => false,
    }
}

/// 拼团核销门判定（纯函数，供单测；我方新增，论坛帖 407906）。
///
/// 拼团订单（含拼团自提单）的核销口径：
/// - 无拼团记录 / 成团成功（`SUCCESS`）→ 放行（与普通自提单一致）；
/// - 待成团（`WAIT_GROUP`）→ 拒绝：货款虽已付，团未成不可提前履约；
/// - 拼团失败（`FAIL`）→ 拒绝：订单走拼团失败自动退款售后链，
///   不存在可核销的履约；
/// - 已取消等其它状态 → 拒绝。
///
/// # Errors
/// 不放行时返回对应业务错误文案（商家核销台直接展示）。
pub(super) fn groupon_write_off_gate(join_status: Option<i32>) -> Result<()> {
    match join_status {
        None | Some(join_status::SUCCESS) => Ok(()),
        Some(join_status::WAIT_GROUP) => {
            Err(Error::biz_msg("拼团尚未成团，成团后方可核销"))
        }
        Some(join_status::FAIL) => {
            Err(Error::biz_msg("拼团失败，订单将自动退款，无法核销"))
        }
        Some(_) => Err(Error::biz_msg("拼团已取消，无法核销")),
    }
}
