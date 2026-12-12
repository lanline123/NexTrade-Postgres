//! TD-003 拆分：order_admin 服务子模块 —— 发货与物流：发货计划、发货执行、电子面单与物流轨迹。

use std::collections::HashMap;
use rust_decimal::Decimal;
use nextrade_common::utils;
use nextrade_core::entities::{
    Order, OrderItem,
};
use nextrade_core::models::trade::order_admin::{
    aftersales_status, join_status, order_type, pay_type, shipping_method, DeliverOrderParam,
    OrderItemVO, OrderStatus, ShippingInfoVO, ShippingStatus, ShippingTraceVO,
};
use nextrade_core::{
    Error, Result,
};
use super::common::*;
use super::vo::*;
use super::OrderAdminService;

/// 发货计划：本次应发（含售后占用数量）与剩余数量。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DeliverPlan {
    /// `(item_id, 本次发货数量)`——已并入售后占用数量
    pub deliver: Vec<(i32, i32)>,
    /// `(item_id, 剩余数量)`
    pub remain: Vec<(i32, i32)>,
}

/// 计算发货/剩余明细。
///
/// 逐条对照 Java `DeliverOrderParam#getDeliverItems` / `#getRemainItems`：
/// - 未指定发货数量的明细：若存在有效售后占用则按占用数量发货，否则整条留作剩余；
/// - 指定发货数量的明细：必须 `0 < 数量 <= 购买数量`，否则「发货数量错误」；
///   未全额发货时，售后占用数量并入发货单，超出可发数量报
///   「发货数量超出可发数量，该商品有部分数量正在售后中」。
pub fn compute_deliver_plan(
    items: &[OrderItem],
    deliver_map: &HashMap<i32, i32>,
    aftersales: &HashMap<i32, i32>,
) -> Result<DeliverPlan> {
    let mut plan = DeliverPlan::default();
    for item in items {
        let qty = item.quantity;
        match deliver_map.get(&item.item_id).copied() {
            None => {
                match aftersales.get(&item.item_id).copied().filter(|n| *n > 0) {
                    None => plan.remain.push((item.item_id, qty)),
                    Some(occupied) => {
                        let remain = qty - occupied;
                        if remain > 0 {
                            plan.remain.push((item.item_id, remain));
                        }
                        plan.deliver.push((item.item_id, occupied));
                    }
                }
            }
            Some(deliver_qty) => {
                if deliver_qty <= 0 || deliver_qty > qty {
                    return Err(Error::biz_msg("发货数量错误"));
                }
                let occupied = aftersales.get(&item.item_id).copied().unwrap_or(0);
                if deliver_qty == qty {
                    plan.deliver.push((item.item_id, qty));
                } else {
                    let total = deliver_qty.saturating_add(occupied);
                    if total > qty {
                        return Err(Error::biz_msg(
                            "发货数量超出可发数量，该商品有部分数量正在售后中",
                        ));
                    }
                    plan.deliver.push((item.item_id, total));
                    let remain = qty - deliver_qty - occupied;
                    if remain > 0 {
                        plan.remain.push((item.item_id, remain));
                    }
                }
            }
        }
    }
    Ok(plan)
}

impl OrderAdminService {
    /// 发货（对应 Java `OrderController.deliver` / `OrderServiceImpl#deliverOrder`）。
    ///
    /// 支持整单与部分发货：部分发货时把未发商品拆成待发货子订单
    /// （`createSplitOrder` 简化版），并写拆单日志。
    pub async fn deliver(&self, param: &DeliverOrderParam) -> Result<()> {
        let order_id = param
            .id
            .ok_or_else(|| Error::Validation("订单 ID不能为空".into()))?;
        let order = self
            .repos.trade.order_admin
            .find_order(order_id)
            .await?
            .ok_or_else(|| Error::biz_msg("未知的订单"))?;

        // 状态门：等价 Java `Assert.isTrue(orderVO.getAvailableActions().getDeliver(), "状态错误")`
        // —— 已确认待发货 + 已按店铺拆分（支付成功时自动拆分）+ 非未支付拆单子单。
        // 整单售后标记只影响 confirmReceipt，不影响 deliver，故此处传 false。
        if !available_actions(&order, false, true, None).deliver {
            return Err(Error::biz_msg("状态错误"));
        }
        // 拼团待成团不允许发货（Java `detail` 中把 availableActions.deliver 置 false）
        let groupon = if order.order_type == Some(order_type::PIN) {
            self.repos.trade.order_admin
                .find_groupon_records(&[order_id])
                .await?
                .into_iter()
                .next()
        } else {
            None
        };
        if groupon.is_some_and(|(_, _, js)| js == join_status::WAIT_GROUP) {
            return Err(Error::biz_msg("状态错误"));
        }

        // 送礼物守卫（我方新增）：待领取时收货地址还是空快照，禁止发货
        crate::trade::gift_order::ensure_deliverable(self.repos.clone(), order_id).await?;

        // 整单售后进行中禁止发货（Java `hasInProgressFullOrderAftersales`）
        let total_qty = self.repos.trade.order_admin.order_items_total_quantity(order_id).await?;
        if total_qty > 0 {
            let covered_qty = self
                .repos.trade.order_admin
                .aftersales_covered_quantity(order_id, &aftersales_status::valid_statuses())
                .await?;
            if covered_qty >= total_qty {
                return Err(Error::biz_msg("该订单存在售后，无法发货"));
            }
        }

        // 买家取消退款进行中禁止发货（我方新增）：整单退款在途时
        // 发货会与退款完成后的关单/库存回补冲突；退款被拒/退回后
        // 申请转终态，本拦截自动解除，订单可正常发货。
        if self
            .repos
            .payment
            .refund_apply
            .exists_active_by_order_initiator(
                order_id,
                nextrade_core::models::payment::refund_apply::RefundInitiator::BuyerCancel
                    as i32,
            )
            .await?
        {
            return Err(Error::biz_msg(
                "买家已申请取消退款，退款处理完成前无法发货",
            ));
        }

        if param.deliver_data.as_ref().is_none_or(Vec::is_empty) {
            return Err(Error::Validation("请填写发货数量".into()));
        }

        let items = self.repos.trade.order_admin.find_items(order_id).await?;
        let occupied = self
            .repos.trade.order_admin
            .aftersales_quantity_by_item(order_id, &aftersales_status::valid_statuses())
            .await?;
        let plan = compute_deliver_plan(&items, &param.deliver_quantity_map(), &occupied)?;
        if plan.deliver.is_empty() {
            return Err(Error::Validation("请填写发货数量".into()));
        }
        let now = utils::now_seconds() as i32;
        if !plan.remain.is_empty() {
            // 部分发货：拆分未发货的商品为待发货子订单
            let item_map: HashMap<i32, &OrderItem> = items.iter().map(|it| (it.item_id, it)).collect();
            let mut remain_order = order.clone();
            remain_order.order_id = 0;
            let remain_sn = utils::generate_order_sn();
            remain_order.order_sn = remain_sn.clone();
            remain_order.parent_order_id = Some(order_id);
            remain_order.parent_order_sn = Some(order.order_sn.clone());
            remain_order.order_status = OrderStatus::Confirmed as i32;
            remain_order.shipping_status = ShippingStatus::Pending as i32;
            remain_order.is_store_splited = 1;
            remain_order.is_valid = 1;

            let mut remain_items = Vec::new();
            let mut remain_product_amount = Decimal::ZERO;
            for (item_id, remain_qty) in &plan.remain {
                if let Some(orig_item) = item_map.get(item_id) {
                    let mut r_item = (*orig_item).clone();
                    r_item.item_id = 0;
                    r_item.order_sn = remain_sn.clone();
                    r_item.quantity = *remain_qty;
                    remain_product_amount += r_item.price * Decimal::from(*remain_qty);
                    remain_items.push(r_item);
                }
            }
            remain_order.product_amount = remain_product_amount;
            if order.product_amount > Decimal::ZERO {
                let ratio = (remain_product_amount / order.product_amount).min(Decimal::ONE);
                remain_order.total_amount = (order.total_amount * ratio).round_dp(2);
                remain_order.paid_amount = (order.paid_amount * ratio).round_dp(2);
                remain_order.unpaid_amount = (remain_order.total_amount - remain_order.paid_amount).max(Decimal::ZERO);
                // 积分抵扣按剩余商品占比分摊【原版有·v6修复移植】：
                // 此前剩余子单由 order.clone() 生成，points_amount /
                // use_points 全额复制原单，退款返还时与原单重复计份额
                // （退款侧另有父单家族封顶兜底）。use_points 向下取整，
                // 与拆单分摊口径一致。
                remain_order.points_amount = (order.points_amount * ratio).round_dp(2);
                remain_order.use_points = {
                    use rust_decimal::prelude::ToPrimitive;
                    (Decimal::from(order.use_points.max(0)) * ratio)
                        .trunc()
                        .to_i32()
                        .unwrap_or(0)
                        .max(0)
                };
            } else {
                remain_order.total_amount = remain_product_amount;
                remain_order.points_amount = Decimal::ZERO;
                remain_order.use_points = 0;
            }

            let remain_order_id = self.repos.trade.order.insert_order(&remain_order, &remain_items).await?;
            for (item_id, deliver_qty) in &plan.deliver {
                let _ = self.repos.trade.order_admin.update_item_quantity(*item_id, *deliver_qty).await;
            }
            let _ = self.repos.trade.order_admin.insert_order_split_log(
                order_id,
                remain_order_id,
                now,
                &format!("部分发货拆单，剩余商品拆入子订单 {remain_order_id}"),
            ).await;
            let _ = self.repos.trade.order_admin.quick_order_log(
                order_id,
                &order.order_sn,
                &format!("部分发货拆单，生成剩余待发货子订单 {remain_sn}"),
            ).await;
        }

        let method = param.shipping_method.unwrap_or(shipping_method::LOGISTICS);
        let (logistics_id, logistics_provider, logistics_name, tracking_no) = match method {
            shipping_method::LOGISTICS => {
                let lid = param
                    .logistics_id
                    .filter(|v| *v > 0)
                    .ok_or_else(|| Error::biz_msg("物流公司不能为空"))?;
                let name = self
                    .repos.trade.order_admin
                    .find_company_name(lid)
                    .await?
                    .unwrap_or_default();
                let tn = param
                    .tracking_no
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or_else(|| Error::biz_msg("物流快递单号不能为空"))?
                    .to_string();
                // 物流服务商由 Java `logisticsProviderRouter.getActive()`（配置驱动）决定，
                // 该配置未迁移：保留订单既有 provider，避免写入臆测值
                (lid, order.logistics_provider, name, tn)
            }
            shipping_method::MERCHANT => (0, 0, "商家配送".to_string(), String::new()),
            shipping_method::NONE => (0, 0, "无需配送".to_string(), String::new()),
            shipping_method::WAYBILL => {
                let lid = param.logistics_id.unwrap_or(0);
                let name = if lid > 0 {
                    self.repos
                        .trade
                        .order_admin
                        .find_company_name(lid)
                        .await?
                        .unwrap_or_else(|| "电子面单".to_string())
                } else {
                    "电子面单".to_string()
                };
                let mut tn = param
                    .tracking_no
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string)
                    .unwrap_or_else(|| format!("EB{}", utils::now_millis()));
                let mut provider = order.logistics_provider;
                // 当前激活快递鸟且配置完整时，真正下 1007 电子面单；
                // 面单失败直接报错，不写入假单号。
                if lid > 0
                    && crate::logistics::logistics_company::LogisticsCompanyService::new(
                        self.repos.clone(),
                    )
                    .resolve_active_provider_type()
                    .await?
                        == nextrade_core::models::logistics::logistics_company::PROVIDER_KDNIAO
                {
                    let waybill = self
                        .create_kdn_waybill(&order, lid, param.bill_remark.as_deref(), &items)
                        .await?;
                    tn = waybill.1.clone();
                    provider = 1;
                    self.repos
                        .trade
                        .order_admin
                        .insert_logistics_api_log(
                            order_id,
                            1,
                            &waybill.0,
                            &waybill.1,
                            waybill.2.as_deref().unwrap_or(""),
                            now,
                        )
                        .await?;
                } else if lid > 0
                    && crate::logistics::logistics_company::LogisticsCompanyService::new(
                        self.repos.clone(),
                    )
                    .resolve_active_provider_type()
                    .await?
                        == nextrade_core::models::logistics::logistics_company::PROVIDER_KUAIDI100
                {
                    // 快递100 电子面单（Java Kuaidi100LogisticsProvider#createElectronicWaybill）
                    let waybill = self
                        .create_kuaidi100_waybill(&order, lid, param.bill_remark.as_deref(), &items)
                        .await?;
                    tn = waybill.1.clone();
                    provider = 2;
                    self.repos
                        .trade
                        .order_admin
                        .insert_logistics_api_log(
                            order_id,
                            2,
                            &waybill.0,
                            &waybill.1,
                            waybill.2.as_deref().unwrap_or(""),
                            now,
                        )
                        .await?;
                }
                (lid, provider, name, tn)
            }
            other => {
                return Err(Error::Validation(format!("无效的配送方式: {other}")));
            }
        };

        // 同城配送不改动发货状态（Java 对 SAME_CITY 不 setShippingStatus）
        let shipping_status = if is_same_city(order.shipping_type_id) {
            order.shipping_status
        } else {
            ShippingStatus::Sent as i32
        };
        let now = utils::now_seconds() as i32;
        let updated = self
            .repos.trade.order_admin
            .update_deliver(
                order_id,
                method,
                shipping_status,
                now,
                logistics_id,
                logistics_provider,
                &logistics_name,
                &tracking_no,
            )
            .await?;
        if !updated {
            return Err(Error::Conflict("订单状态已变更，请刷新后重试".into()));
        }

        // 多包裹（C-MID-B）：本次发货落一条包裹（整单/部分发货同口径；
        // 部分发货的剩余子单后续发货再落其包裹，家族聚合展示）。
        // 包裹写失败不回滚发货主链（订单快照已更新，读面快照回落兜底），
        // 但记 error 日志供排障（表未迁移为最常见因，部署先 SQL 后后端）。
        {
            let item_map: HashMap<i32, &OrderItem> =
                items.iter().map(|it| (it.item_id, it)).collect();
            let shipment_svc =
                crate::trade::order_shipment::OrderShipmentService::new(self.repos.clone());
            let create = crate::trade::order_shipment::ShipmentCreate {
                order_id,
                shop_id: order.shop_id,
                shipping_method: method,
                logistics_provider,
                logistics_id,
                logistics_name: logistics_name.clone(),
                tracking_no: tracking_no.clone(),
                bill_remark: param.bill_remark.clone().unwrap_or_default(),
                shipping_time: i64::from(now),
                source: crate::trade::order_shipment::SOURCE_MANUAL,
                operator_type: "admin".to_string(),
                operator_id: 0,
                request_key: None,
                items: plan
                    .deliver
                    .iter()
                    .filter_map(|(item_id, qty)| {
                        item_map.get(item_id).map(|it| {
                            crate::trade::order_shipment::ShipmentItemCreate {
                                order_item_id: *item_id,
                                product_id: it.product_id,
                                sku_id: it.sku_id,
                                product_name: it.product_name.clone(),
                                sku_data: Some(it.sku_data.clone()),
                                quantity: *qty,
                            }
                        })
                    })
                    .collect(),
            };
            if let Err(e) = shipment_svc.create_shipment(&create).await {
                tracing::error!("订单发货包裹落库失败 order_id={order_id}: {e}");
            }
        }

        // 发货后置动作：赠送积分（发货节点 Node 2）及向用户发送发货站内信通知
        let order_svc = crate::trade::order::OrderService::from_repos(self.repos.clone());
        if let Ok(Some(full_order)) = self.repos.trade.order.find_by_id(order_id).await {
            let _ = order_svc.order_success_point(&full_order, 2).await;
            if full_order.user_id > 0 {
                let _ = self.repos.member.user_message.insert_user_message(
                    full_order.user_id,
                    "订单发货提醒",
                    &format!("您的订单【{}】已发货，快递单号：{}，请注意查收。", full_order.order_sn, tracking_no),
                    1,
                    Some(&format!("/order/detail?id={}", full_order.order_id)),
                ).await;
            }
        }

        // 微信小程序发货信息录入（原版有·v6.0.1）：仅 miniProgram 订单，
        // spawn 即时上报 + 落补偿任务，失败不阻塞发货主链。
        crate::trade::wechat_shipping::WechatShippingService::trigger_after_shipping(
            self.repos.clone(),
            order_id,
        );

        tracing::info!(
            "订单发货成功: order_id={order_id}, method={method}, tracking_no={tracking_no}, items={}",
            plan.deliver.len()
        );
        Ok(())
    }

    // ————————————————————— 后台取消订单 —————————————————————

    /// 创建快递鸟 1007 电子面单。
    ///
    /// 返回 `(OrderCode, LogisticCode, PrintTemplate)`；失败直接返回业务错误。
    async fn create_kdn_waybill(
        &self,
        order: &nextrade_core::entities::Order,
        logistics_id: i32,
        remark: Option<&str>,
        items: &[nextrade_core::entities::OrderItem],
    ) -> Result<(String, String, Option<String>)> {
        // 公司账号参数按订单归属解析租户物流设置（店铺/供应商/平台行），
        // 无租户行回落全局 logistics_company（见 logistics::waybill_settings）
        let company = crate::logistics::waybill_settings::resolve_waybill_company(
            &self.repos,
            logistics_id,
            order.shop_id,
            order.vendor_id,
        )
        .await?
        .ok_or_else(|| Error::biz_msg("物流公司不存在"))?;
        let exp_type = company
            .exp_type
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                Error::biz_msg(format!(
                    "物流公司[{}]未配置快递类型(ExpType)，请在后台物流公司管理或配送设置-物流设置中完善后再发货",
                    company.logistics_name
                ))
            })?
            .to_string();
        let client = crate::logistics::kdniao::KdniaoClient::from_repos(&self.repos).await?;
        // 发货人按订单归属解析：供应商/店铺 ship_info → 平台配置
        let sender_info = crate::logistics::waybill_settings::resolve_waybill_sender(
            &self.repos,
            order.shop_id,
            order.vendor_id,
        )
        .await?;
        let region_names: Vec<String> =
            serde_json::from_str(&order.region_names).unwrap_or_default();
        let receiver = crate::logistics::kdniao::KdniaoAddress {
            name: order.consignee.clone(),
            mobile: order.mobile.clone(),
            province_name: region_names.first().cloned().unwrap_or_default(),
            city_name: region_names.get(1).cloned().unwrap_or_default(),
            exp_area_name: region_names.get(2).cloned().unwrap_or_default(),
            address: order.address.clone(),
            post_code: None,
        };
        let sender = crate::logistics::kdniao::KdniaoAddress {
            name: sender_info.sender,
            mobile: sender_info.mobile,
            province_name: sender_info.province_name,
            city_name: sender_info.city_name,
            exp_area_name: sender_info.area_name,
            address: sender_info.address,
            post_code: Some("000000".to_string()),
        };
        let now = nextrade_core::time::platform_now();
        let request = crate::logistics::kdniao::KdniaoWaybillRequest {
            order_code: format!(
                "{}{}{}",
                order.order_sn,
                order.order_id,
                100 + (utils::now_millis() % 900)
            ),
            shipper_code: company.logistics_code.clone(),
            pay_type: 3,
            exp_type,
            receiver,
            sender,
            quantity: 1,
            weight: 1.0,
            volume: 1.0,
            remark: remark.map(ToString::to_string),
            commodity: vec![serde_json::json!({ "GoodsName": "电商产品" })],
            customer_name: company.customer_name.clone(),
            customer_pwd: company.customer_pwd.clone(),
            send_site: company.send_site.clone(),
            send_staff: company.send_staff.clone(),
            month_code: company.month_code.clone(),
            is_notice: 0,
            start_date: (now + chrono::Duration::hours(1))
                .format("%Y-%m-%d %H:%M:%S")
                .to_string(),
            end_date: (now + chrono::Duration::hours(3))
                .format("%Y-%m-%d %H:%M:%S")
                .to_string(),
            currency_code: "CNY".to_string(),
            is_return_print_template: 1,
        };
        let result = client.create_waybill(&request).await?;
        let order_code = result.order_code.unwrap_or(request.order_code);
        let logistic_code = result
            .logistic_code
            .ok_or_else(|| Error::biz_msg("快递鸟电子面单未返回运单号"))?;
        tracing::info!(
            "快递鸟电子面单创建成功: order_id={}, logistics={}, tracking_no={}, items={}",
            order.order_id,
            company.logistics_name,
            logistic_code,
            items.len()
        );
        Ok((order_code, logistic_code, result.print_template))
    }

    /// 快递100 电子面单（Java `Kuaidi100LogisticsProvider#createElectronicWaybill`）。
    ///
    /// 校验逐条对齐：凭证三件套 / CLOUD 需 siid / IMAGE|HTML|CLOUD 需 tempId /
    /// 编码解析（`kuaidi100_code` 优先，内置映射兜底）。
    /// 返回 `(order_code, 运单号, 面单模板)`。
    async fn create_kuaidi100_waybill(
        &self,
        order: &nextrade_core::entities::Order,
        logistics_id: i32,
        remark: Option<&str>,
        items: &[nextrade_core::entities::OrderItem],
    ) -> Result<(String, String, Option<String>)> {
        // 公司账号参数（partner/网点/模板等）按订单归属解析租户物流设置，
        // 无租户行回落全局 logistics_company（见 logistics::waybill_settings）
        let company = crate::logistics::waybill_settings::resolve_waybill_company(
            &self.repos,
            logistics_id,
            order.shop_id,
            order.vendor_id,
        )
        .await?
        .ok_or_else(|| Error::biz_msg("未存在物流公司信息"))?;
        let client = crate::logistics::kuaidi100::Kuaidi100Client::from_repos(&self.repos).await?;
        if !client.is_label_configured() {
            return Err(Error::biz_msg(
                "快递100凭证未配置完整（customer/key/secret），请先在配送设置中填写",
            ));
        }
        let print_type = client.print_type();
        if print_type.eq_ignore_ascii_case("CLOUD") && client.siid().trim().is_empty() {
            return Err(Error::biz_msg("快递100云打印需要配置云打印机设备码(siid)"));
        }
        let need_template = print_type.eq_ignore_ascii_case("IMAGE")
            || print_type.eq_ignore_ascii_case("HTML")
            || print_type.eq_ignore_ascii_case("CLOUD");
        if need_template && company.kuaidi100_temp_id.trim().is_empty() {
            return Err(Error::biz_msg(format!(
                "物流公司[{}]未配置快递100面单模板ID(tempId)，打印类型[{print_type}]无法生成面单，请在物流公司管理或配送设置-物流设置中补充",
                company.logistics_name
            )));
        }
        let com = nextrade_core::models::logistics::logistics_company::resolve_kuaidi100_code(
            Some(&company.logistics_code),
        )
        .or_else(|| {
            let s = company.kuaidi100_code.trim();
            (!s.is_empty()).then(|| s.to_string())
        })
        .ok_or_else(|| {
            Error::biz_msg(format!(
                "物流公司[{}]未配置快递100编码(kuaidi100Code)，且内置映射无匹配物流编码[{}]，请在后台物流公司管理中补充",
                company.logistics_name, company.logistics_code
            ))
        })?;

        // 发货人按订单归属解析：供应商/店铺 ship_info → 平台配置
        let sender_info = crate::logistics::waybill_settings::resolve_waybill_sender(
            &self.repos,
            order.shop_id,
            order.vendor_id,
        )
        .await?;
        let region_names: Vec<String> =
            serde_json::from_str(&order.region_names).unwrap_or_default();
        let recv_addr = format!(
            "{}{}{}{}",
            region_names.first().cloned().unwrap_or_default(),
            region_names.get(1).cloned().unwrap_or_default(),
            region_names.get(2).cloned().unwrap_or_default(),
            order.address
        );
        let send_addr = format!(
            "{}{}{}{}",
            sender_info.province_name, sender_info.city_name, sender_info.area_name,
            sender_info.address
        );
        // Java 汇总 OrderItemVO.productWeight（商品联表值）；Rust OrderItem
        // 不携带该字段，取 1.0 兜底（与快递鸟路径同口径，已记 uncertain_points）。
        let weight_sum = 0.0_f64;
        let order_code = format!(
            "{}{}{}",
            order.order_sn,
            order.order_id,
            100 + (utils::now_millis() % 900)
        );
        let request = crate::logistics::kuaidi100::Kuaidi100WaybillRequest {
            kuaidicom: com,
            print_type: print_type.to_string(),
            order_code: order_code.clone(),
            rec_man: crate::logistics::kuaidi100::Kuaidi100Man {
                name: order.consignee.clone(),
                mobile: order.mobile.clone(),
                print_addr: recv_addr,
            },
            send_man: crate::logistics::kuaidi100::Kuaidi100Man {
                name: sender_info.sender,
                mobile: sender_info.mobile,
                print_addr: send_addr,
            },
            weight: if weight_sum > 0.0 { weight_sum } else { 1.0 },
            remark: remark.unwrap_or_default().to_string(),
            partner_id: Some(company.kuaidi100_partner_id.clone()).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()),
            partner_key: Some(company.kuaidi100_partner_key.clone()).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()),
            partner_secret: Some(company.kuaidi100_partner_secret.clone()).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()),
            net: Some(company.kuaidi100_net.clone()).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()),
            check_man: (!company.kuaidi100_check_man.trim().is_empty())
                .then(|| company.kuaidi100_check_man.trim().to_string()),
            exp_type: (!company.kuaidi100_exp_type.trim().is_empty())
                .then(|| company.kuaidi100_exp_type.trim().to_string()),
            temp_id: Some(company.kuaidi100_temp_id.clone()).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()),
            child_temp_id: (!company.kuaidi100_child_temp_id.trim().is_empty())
                .then(|| company.kuaidi100_child_temp_id.trim().to_string()),
            back_temp_id: (!company.kuaidi100_back_temp_id.trim().is_empty())
                .then(|| company.kuaidi100_back_temp_id.trim().to_string()),
        };
        let result = client.create_waybill(&request).await?;
        tracing::info!(
            "快递100电子面单创建成功: order_id={}, logistics={}, tracking_no={}, items={}",
            order.order_id,
            company.logistics_name,
            result.logistic_code,
            items.len()
        );
        Ok((
            result.order_code,
            result.logistic_code,
            Some(result.print_template).filter(|l| !l.is_empty()),
        ))
    }

    /// 物流信息（`GET /order/order/shippingInfo`）。
    ///
    /// 对应 Java `getShippingInfo`：无运单号 / 物流公司不存在返回 `null`。
    ///
    /// 当前激活服务商为快递鸟且配置完整时，实时调用 1002 查询轨迹；
    /// 快递鸟失败/未配置或激活快递100 时回退为订单运单快照
    /// （`success = "0"` 表示未接入对应第三方查询）。
    pub async fn shipping_info(
        &self,
        id: i32,
        user_id: i32,
    ) -> Result<Option<ShippingInfoVO>> {
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        if user_id != 0 && order.user_id != user_id {
            return Ok(None);
        }
        if order.tracking_no.trim().is_empty() {
            return Ok(None);
        }
        if self
            .repos
            .trade
            .order_admin
            .find_company_name(order.logistics_id)
            .await?
            .is_none()
        {
            return Ok(None);
        }

        // 当前激活服务商为快递鸟时，实时查询 1002 轨迹。
        let provider = crate::logistics::logistics_company::LogisticsCompanyService::new(
            self.repos.clone(),
        )
        .resolve_active_provider_type()
        .await?;
        if provider == nextrade_core::models::logistics::logistics_company::PROVIDER_KDNIAO {
            if let Some((company_code, _)) = self
                .repos
                .trade
                .order_admin
                .find_company_code_name(order.logistics_id)
                .await?
            {
                if let Ok(client) =
                    crate::logistics::kdniao::KdniaoClient::from_repos(&self.repos).await
                {
                    let customer_name = Self::kdn_customer_name(&company_code, &order.mobile);
                    match client
                        .query_track(&company_code, &order.tracking_no, customer_name.as_deref())
                        .await
                    {
                        Ok(r) if r.success => {
                            return Ok(Some(ShippingInfoVO {
                                e_business_id: None,
                                shipper_code: r.shipper_code.or(Some(company_code)),
                                logistic_code: r.logistic_code.or(Some(order.tracking_no.clone())),
                                state: r.state,
                                state_ex: r.state_ex,
                                location: r.location,
                                traces: r
                                    .traces
                                    .into_iter()
                                    .map(|t| ShippingTraceVO {
                                        action: None,
                                        accept_time: t.accept_time,
                                        accept_station: t.accept_station,
                                        location: t.location,
                                    })
                                    .collect(),
                                success: Some("true".to_string()),
                            }));
                        }
                        Ok(r) => {
                            tracing::warn!(
                                order_id = id,
                                reason = r.reason.as_deref().unwrap_or(""),
                                "快递鸟轨迹查询失败，按 Java 语义返回 null"
                            );
                            return Ok(None);
                        }
                        Err(e) => {
                            tracing::warn!(order_id = id, "快递鸟轨迹查询异常: {e}");
                            return Ok(None);
                        }
                    }
                }
            }
        } else if provider == nextrade_core::models::logistics::logistics_company::PROVIDER_KUAIDI100
        {
            // 快递100 实时轨迹（Java Kuaidi100LogisticsProvider#queryTrack）
            if let Some(company) = self
                .repos
                .logistics
                .logistics_company
                .find_by_id(order.logistics_id)
                .await?
            {
                let com = nextrade_core::models::logistics::logistics_company::resolve_kuaidi100_code(
                    Some(&company.logistics_code),
                )
                .or_else(|| {
                    let s = company.kuaidi100_code.trim();
                    (!s.is_empty()).then(|| s.to_string())
                });
                let Some(com) = com else {
                    tracing::warn!(order_id = id, "物流公司未配置快递100编码，跳过轨迹查询");
                    return Ok(None);
                };
                let Ok(client) =
                    crate::logistics::kuaidi100::Kuaidi100Client::from_repos(&self.repos).await
                else {
                    return Ok(None);
                };
                if !client.is_configured() {
                    tracing::warn!("快递100凭证未配置，跳过轨迹查询");
                    return Ok(None);
                }
                match client.query_track(&com, &order.tracking_no, None).await {
                    Ok(r) if r.success => {
                        return Ok(Some(ShippingInfoVO {
                            e_business_id: None,
                            shipper_code: r.shipper_code.or(Some(com)),
                            logistic_code: r
                                .logistic_code
                                .or(Some(order.tracking_no.clone())),
                            state: r.state,
                            state_ex: r.state_ex,
                            location: r.location,
                            traces: r
                                .traces
                                .into_iter()
                                .map(|t| ShippingTraceVO {
                                    action: None,
                                    accept_time: t.accept_time,
                                    accept_station: t.accept_station,
                                    location: t.location,
                                })
                                .collect(),
                            success: Some("true".to_string()),
                        }));
                    }
                    Ok(r) => {
                        tracing::warn!(
                            order_id = id,
                            reason = r.reason.as_deref().unwrap_or(""),
                            "快递100轨迹查询未成功，按 Java 语义返回 null"
                        );
                        return Ok(None);
                    }
                    Err(e) => {
                        tracing::warn!(order_id = id, "快递100轨迹查询异常: {e}");
                        return Ok(None);
                    }
                }
            }
        }

        Ok(Some(ShippingInfoVO {
            e_business_id: None,
            shipper_code: Some(order.logistics_name.clone()),
            logistic_code: Some(order.tracking_no.clone()),
            state: None,
            state_ex: None,
            location: None,
            traces: Vec::new(),
            success: Some("0".to_string()),
        }))
    }

    /// 快递鸟 SF/KYSY/ZTO 查询所需的手机号后四位。
    fn kdn_customer_name(company_code: &str, mobile: &str) -> Option<String> {
        let code = company_code.to_ascii_uppercase();
        if !matches!(code.as_str(), "SF" | "KYSY" | "ZTO") || mobile.len() < 4 {
            return None;
        }
        Some(mobile[mobile.len() - 4..].to_string())
    }

}
