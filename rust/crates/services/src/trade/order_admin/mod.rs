//! 订单管理服务（trade::order_admin）：订单列表、详情、状态流转、发货、
//! 打印、导出、批量发货导入等 **34 条**管理端接口
//! （wave1 已实现 `list` / `detail` / `deliver` / `cancelOrderByAdmin` 4 条，
//! wave3 扩展其余 30 条）。
//!
//! 对应原 Java `OrderServiceImpl`（6585 行）与 `OrderController` 中的对应链路。
//!
//! 迁移要点（逐条对照 Java 源）：
//! - `list`：`buildQueryWrapper` 的全部筛选条件在仓储层按同序绑定；
//!   列表所需关联数据（明细 / 用户 / 店铺 / 在售商品 / 整单售后 / 拼团记录）
//!   全部**批量预取**，与原 Java 的 N+1 消除改造一致。
//! - `detail`：失效父单（`is_valid = 0` 且无子单）返回 `5004 订单已被拆分为多个订单`；
//!   后台状态头文案覆盖仅在「状态名为标准文案」时生效（对齐 Java 的字符串比较）。
//! - `deliver`：状态门（仅「已确认，待发货」可发货）+ 整单售后拦截 +
//!   发货数量校验 + **原子条件更新**（`WHERE order_status = 1`，防并发重复发货）。
//! - `cancelOrderByAdmin`：仅「已确认，待发货」可取消，按整单生成
//!   `aftersales`（类型=仅退款，状态=审核处理中）+ 明细 + 日志，单事务写入。
//! - wave3 新增（30 条）：`statusCount` / `setAdminNote` / `parentDetail` /
//!   `setConfirm` / `splitStoreOrder` / `setPaid` / `cancelOrder` / `delOrder` /
//!   `modifyMoney` / `modifyConsignee` / `confirmReceipt` / `modifyShipping` /
//!   `modifyProduct` / `getAddProductInfo` / `orderPrint` / `orderPrintBill` /
//!   `severalDetail` / `batch` / `printSeveral` / 导出标签 3 条 / `orderExport` /
//!   `shippingInfo` / `getOrderPageConfig` / `changeOrderStatus` / `remindDeliver` /
//!   批量发货导入 2 条 / `downloadDeliverTemplate`。
//!
//! **仍未迁移（偏差已在各方法注释列明）**：
//! - 多店铺/多供应商支付后拆单（`createSplitOrder` 的尾差/税费补齐 + 分销拆单）
//! - 定金预售支付状态机（`presaleType = 2`）
//! - 拼团限购恢复、拼团退款解散整团
//! - 售后自动退款/退款申请创建（财务域）
//! - 微信小程序发货信息录入/RabbitMQ 延时任务
//! - xlsx 读写（部分导出/批量导入降级为结构化 JSON/CSV）
//!
//! 已实现：部分发货拆单、电子面单（KDNiao 1007）、快递鸟 1002 轨迹、
//! 取消订单积分/余额/优惠券/秒杀/礼品卡返还、催发货/确认收货后台消息、
//! 商品改价 `order_amount_detail` 店铺级分摊。

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use rust_decimal::{Decimal, RoundingStrategy};
use nextrade_common::utils;
use nextrade_core::entities::{Aftersales, AftersalesItem, AftersalesLog, OfflinePaymentClaim, Order, OrderItem, Product, Shop, User};
use nextrade_core::models::trade::order_admin::{
    aftersales_status, aftersales_type, join_status, order_type, pay_type, shipping_method,
    DeliverOrderParam, ExportItemSaveParam, LogisticsApiLogVO, OrderAdminNoteParam, OrderActionVO,
    OrderBatchParam, OrderChangeStatusParam, OrderDeliverImportErrorVO, OrderDeliverImportFailVO,
    OrderDeliverImportResultVO, OrderDeliverImportRow, OrderDeliverTemplateRow,
    OrderDeliverTemplateVO, OrderExportItemVO, OrderExportRowVO, OrderExportVO, OrderItemParam,
    OrderItemVO, OrderListQuery, OrderModifyConsigneeParam, OrderModifyMoneyParam,
    OrderModifyProductParam, OrderModifyShippingParam, OrderPageConfigVO, OrderShopVO,
    OrderStatus, OrderStatusCountVO, OrderUserVO, OrderVO, ParentOrderDetailVO, PayStatus,
    ProductAddInfoVO, ProxySplitVO, ShippingInfoVO, ShippingStatus, ShippingTraceVO,
    AftersalesApplyAdminParam,
    ORDER_DELIVER_TEMPLATE_DESCRIPTION, ORDER_DELIVER_TEMPLATE_HEADERS,
};
use nextrade_core::types::PageResult;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::trade::order_admin::OrderPatch;
use nextrade_infrastructure::db::Repositories;


mod actions;
mod common;
mod deliver;
mod export;
mod import;
mod modify;
mod print;
mod query;
mod vo;

pub use deliver::{compute_deliver_plan, DeliverPlan};
pub use export::{can_view_supply_price, SUPPLY_PRICE_KEY, SUPPLY_PRICE_TOTAL_KEY};

/// 待支付订单支付倒计时兜底分钟数（Java `AUTO_CANCEL_ORDER_MINUTE` 未配置时同为 30）。
const DEFAULT_CANCEL_MINUTE: i32 = 30;

pub struct OrderAdminService {
    repos: Arc<Repositories>,
}

impl OrderAdminService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    // ————————————————————— 列表 —————————————————————

}

#[cfg(test)]
mod tests {
    use super::*;
    use super::{common::*, deliver::*, export::*, import::*, modify::*, vo::*};
    use std::str::FromStr;

    fn item(item_id: i32, quantity: i32) -> OrderItem {
        OrderItem {
            item_id,
            order_id: 1,
            quantity,
            ..Default::default()
        }
    }

    fn order(order_status: i32, pay_status: i32) -> Order {
        Order {
            order_id: 1,
            order_sn: "SN1".into(),
            user_id: 2,
            order_status,
            pay_status,
            shipping_status: 0,
            add_time: 1_700_000_000,
            is_valid: 1,
            shop_id: 0,
            order_type: Some(order_type::NORMAL),
            total_amount: Decimal::from_str("100.00").unwrap(),
            ..Default::default()
        }
    }

    // ————————————————— 发货数量计算 —————————————————

    #[test]
    fn deliver_plan_full_delivery_has_no_remain() {
        let items = vec![item(1, 2), item(2, 3)];
        let mut map = HashMap::new();
        map.insert(1, 2);
        map.insert(2, 3);
        let plan = compute_deliver_plan(&items, &map, &HashMap::new()).unwrap();
        assert_eq!(plan.deliver, vec![(1, 2), (2, 3)]);
        assert!(plan.remain.is_empty());
    }

    #[test]
    fn deliver_plan_partial_reports_remain() {
        let items = vec![item(1, 5)];
        let mut map = HashMap::new();
        map.insert(1, 2);
        let plan = compute_deliver_plan(&items, &map, &HashMap::new()).unwrap();
        assert_eq!(plan.deliver, vec![(1, 2)]);
        assert_eq!(plan.remain, vec![(1, 3)]);
    }

    #[test]
    fn deliver_plan_rejects_bad_quantity() {
        let items = vec![item(1, 2)];
        let mut map = HashMap::new();
        map.insert(1, 3); // 超过购买数量
        assert!(compute_deliver_plan(&items, &map, &HashMap::new()).is_err());
        map.insert(1, 0); // 非正数
        assert!(compute_deliver_plan(&items, &map, &HashMap::new()).is_err());
    }

    #[test]
    fn deliver_plan_merges_aftersales_quantity() {
        // 购买 5 件，售后占用 2 件，本次发 3 件 → 发货单并入售后 2 件 = 5，无剩余
        let items = vec![item(1, 5)];
        let mut map = HashMap::new();
        map.insert(1, 3);
        let mut af = HashMap::new();
        af.insert(1, 2);
        let plan = compute_deliver_plan(&items, &map, &af).unwrap();
        assert_eq!(plan.deliver, vec![(1, 5)]);
        assert!(plan.remain.is_empty());

        // 发 1 件 + 售后 2 件 = 3 < 5 → 剩余 2
        map.insert(1, 1);
        let plan = compute_deliver_plan(&items, &map, &af).unwrap();
        assert_eq!(plan.deliver, vec![(1, 3)]);
        assert_eq!(plan.remain, vec![(1, 2)]);
    }

    #[test]
    fn deliver_plan_rejects_quantity_over_available_with_aftersales() {
        let items = vec![item(1, 4)];
        let mut map = HashMap::new();
        map.insert(1, 3); // 3 + 售后2 = 5 > 4
        let mut af = HashMap::new();
        af.insert(1, 2);
        let err = compute_deliver_plan(&items, &map, &af).unwrap_err();
        assert!(err.to_string().contains("发货数量超出可发数量"));
    }

    #[test]
    fn deliver_plan_treats_aftersales_only_items_as_deliverable() {
        // 未指定发货数量但存在售后占用 → 按占用数量发货，剩余保留
        let items = vec![item(1, 4)];
        let mut af = HashMap::new();
        af.insert(1, 1);
        let plan = compute_deliver_plan(&items, &HashMap::new(), &af).unwrap();
        assert_eq!(plan.deliver, vec![(1, 1)]);
        assert_eq!(plan.remain, vec![(1, 3)]);
    }

    // ————————————————— 可操作项 —————————————————

    #[test]
    fn available_actions_follow_java_status_matrix() {
        // 待支付：可取消/改价/设置已支付
        let a = available_actions(&order(0, 0), false, true, None);
        assert!(a.cancel_order && a.set_confirm && a.to_pay && a.modify_order_money);
        assert!(!a.deliver && !a.confirm_receipt);
        // 后台用户对非线下支付订单不下发「设置已支付」入口（pay_type_id 默认 0）
        assert!(!a.set_paid);
        let mut offline = order(0, 0);
        offline.pay_type_id = pay_type::OFFLINE;
        assert!(available_actions(&offline, false, true, None).set_paid);

        // 已确认待发货 + 已支付：\"deliver\" 与 \"split_order\" **互斥**。
        // Java `OrderServiceImpl:1082-1086`：
        //   if (isStoreSplited == 1) setSplitOrder(false); else setDeliver(false);
        // 默认 `is_store_splited == 0` → 关闭发货入口、保留拆单入口。
        let confirmed = order(1, 2);
        let a = available_actions(&confirmed, false, true, None);
        assert!(a.split_order && !a.deliver);
        assert!(!a.cancel_order);
        assert!(!a.set_unpaid);

        // `is_store_splited == 1`（已拆单）：关闭拆单入口、保留发货入口
        let mut splited = order(1, 2);
        splited.is_store_splited = 1;
        let a = available_actions(&splited, false, true, None);
        assert!(a.deliver && !a.split_order);

        // 已确认待发货 + 未支付：可取消 + 可设置已支付（该分支不受线下支付限制），
        // 同样受 \"is_store_splited\" 互斥规则约束（默认 0 → 保留拆单、关闭发货）
        let unpaid = order(1, 0);
        let a = available_actions(&unpaid, false, true, None);
        assert!(a.split_order && !a.deliver && a.cancel_order && a.set_paid);

        // 处理中：可确认收货；整单售后进行中则不可
        let a = available_actions(&order(2, 2), false, true, None);
        assert!(a.confirm_receipt);
        let a = available_actions(&order(2, 2), true, true, None);
        assert!(!a.confirm_receipt);

        // v6 B2：自提单处理中不下发确认收货（靠核销）
        let mut pickup = order(2, 2);
        pickup.shipping_method = 2;
        assert!(!available_actions(&pickup, false, true, None).confirm_receipt);
        let mut pickup2 = order(2, 2);
        pickup2.shipping_type_id = 2;
        assert!(!available_actions(&pickup2, false, true, None).confirm_receipt);

        // v6 B11 + 裁定 2026-12-13 三视角：平台/店铺（None）与跨
        // 供应商不下发改配送/取消并标受限；供应商本人正常下发。
        let mut vendor = order(0, 0);
        vendor.vendor_id = Some(7);
        let a = available_actions(&vendor, false, true, None);
        assert!(!a.modify_shipping_info && !a.cancel_order && a.vendor_order_restricted);
        let a = available_actions(&vendor, false, true, Some(8));
        assert!(!a.modify_shipping_info && !a.cancel_order && a.vendor_order_restricted);
        let a = available_actions(&vendor, false, true, Some(7));
        assert!(a.modify_shipping_info && a.cancel_order && !a.vendor_order_restricted);
        let mut vendor_processing = order(2, 2);
        vendor_processing.vendor_id = Some(7);
        assert!(!available_actions(&vendor_processing, false, true, None).modify_shipping_info);
        assert!(available_actions(&vendor_processing, false, true, Some(7)).modify_shipping_info);
        // 非供应商订单不受操作者作用域影响
        assert!(!available_actions(&order(0, 0), false, true, Some(7)).vendor_order_restricted);

        // 已完成：可再次购买（无在售商品时关闭）
        let a = available_actions(&order(5, 2), false, true, None);
        assert!(a.rebuy);
        let a = available_actions(&order(5, 2), false, false, None);
        assert!(!a.rebuy);

        // 已取消 / 无效
        let a = available_actions(&order(3, 0), false, true, None);
        assert!(!a.cancel_order && a.rebuy && a.del_order);
        let a = available_actions(&order(4, 0), false, true, None);
        assert!(a.del_order && !a.rebuy);
    }

    #[test]
    fn available_actions_respects_split_flags() {
        // Java `OrderServiceImpl:1082-1086` 是**互斥**的 kill-switch：
        //   if (isStoreSplited == 1) setSplitOrder(false); else setDeliver(false);
        // 因此 `is_store_splited == 1` → 关闭拆单入口，\"deliver\" 保留；
        // `is_store_splited == 0`  → 关闭发货入口，\"split_order\" 保留。
        // ⚠️ 早先本测试把两个分支写反了（与服务实现一致地反），此处按 Java 修正。
        let mut o = order(1, 2);
        o.is_store_splited = 1;
        let a = available_actions(&o, false, true, None);
        assert!(!a.split_order, "is_store_splited=1 必须关闭拆单入口");
        assert!(a.deliver, "is_store_splited=1 时发货入口应保留");

        // is_store_splited = 0 → 关闭发货，保留拆分
        let o = order(1, 2);
        let a = available_actions(&o, false, true, None);
        assert!(a.split_order, "is_store_splited=0 时拆单入口应保留");
        assert!(!a.deliver, "is_store_splited=0 必须关闭发货入口");

        // 未支付拆单子单：全只读
        let mut o = order(1, 0);
        o.parent_order_id = Some(9);
        let a = available_actions(&o, false, true, None);
        let json = serde_json::to_value(&a).unwrap();
        assert!(json.as_object().unwrap().values().all(|v| v == &serde_json::json!(false)));

        // 卡密订单（type 8）不再下发售后入口
        let mut o = order(5, 2);
        o.order_type = Some(8);
        let a = available_actions(&o, false, true, None);
        assert!(!a.to_aftersales && !a.rebuy);
    }

    // ————————————————— 派生字段 —————————————————

    #[test]
    fn status_name_switches_by_order_kind() {
        let mut o = order(2, 2);
        assert_eq!(order_status_name(&o), "处理中，已发货");

        o.order_type = Some(order_type::RESERVATION_STORE);
        assert_eq!(order_status_name(&o), "预约成功");

        o.order_type = Some(order_type::NORMAL);
        o.shipping_type_id = 3; // 同城配送
        assert_eq!(order_status_name(&o), "配送中");
    }

    #[test]
    fn fmt_time_handles_zero_and_positive() {
        assert_eq!(fmt_time(0), "");
        assert_eq!(fmt_time(-1), "");
        assert_eq!(fmt_time(1_700_000_000).len(), 19);
    }

    #[test]
    fn parse_lists_tolerate_bad_json() {
        assert_eq!(parse_i32_list("[1,2,3]"), vec![1, 2, 3]);
        assert!(parse_i32_list("").is_empty());
        assert!(parse_i32_list("not json").is_empty());
        assert_eq!(parse_string_list(r#"["A","B"]"#), vec!["A", "B"]);
        assert!(parse_json("").is_none());
    }

    #[test]
    fn address_data_fills_region_name() {
        let v = parse_address_data(Some(r#"{"regionNames":["浙江省","杭州市"],"regionName":""}"#))
            .unwrap();
        assert_eq!(v["regionName"], "浙江省 杭州市");

        // 已有 regionName 时不覆盖
        let v = parse_address_data(Some(r#"{"regionNames":["浙江省"],"regionName":"X"}"#)).unwrap();
        assert_eq!(v["regionName"], "X");

        assert!(parse_address_data(None).is_none());
    }

    #[test]
    fn shop_status_text_matches_shop_type() {
        assert_eq!(shop_status_text(Some(1)), "开业");
        assert_eq!(shop_status_text(Some(10)), "打烊");
        assert_eq!(shop_status_text(None), "");
    }

    #[test]
    fn aftersales_ing_statuses_cover_in_progress_and_supplier_pending_only() {
        // 「售后中」标记口径：进行中（1/2/4/5 + 换货 8/9）+ 供应商待审核/待收货（21/22）；
        // 终态（驳回 3 / 完成 6 / 取消 7）绝不亮标记。
        let statuses = aftersales_ing_statuses();
        for expected in [1, 2, 4, 5, 8, 9, 21, 22] {
            assert!(statuses.contains(&expected), "missing {expected}");
        }
        for terminal in [
            aftersales_status::REFUSE,
            aftersales_status::COMPLETE,
            aftersales_status::CANCEL,
        ] {
            assert!(!statuses.contains(&terminal), "terminal {terminal} must not flag");
        }
    }

    #[test]
    fn aftersales_sn_is_unique_per_call() {
        let a = aftersales_sn(1, 1_700_000_000);
        let b = aftersales_sn(2, 1_700_000_000);
        assert_eq!(a.len(), 19); // 14 时间 + 5 数字
        assert_ne!(a, b);
    }

    #[test]
    fn build_vo_derives_user_address_and_pay_end_time() {
        let mut o = order(0, 0);
        o.region_names = r#"["浙江省","杭州市"]"#.into();
        o.address = "文一西路 1 号".into();
        o.mobile = "13812348000".into();
        let vo = build_vo(VoInput {
            order: &o,
            items: &[],
            user: None,
            shop: None,
            full_aftersales: false,
            rebuy_available: true,
            groupon: None,
            way_bill: true,
            now: 1_700_000_000,
            offline_claim: None,
            operator_vendor_id: None,
        });
        assert_eq!(vo.user_address.as_deref(), Some("浙江省 杭州市 文一西路 1 号"));
        // 待支付：支付截止时间 = add_time + 30 分钟
        assert!(vo.pay_end_time.is_some());
        assert_eq!(vo.pay_status_name, "未支付");
        assert_eq!(vo.order_status_tip, None); // tip 仅详情接口下发
        assert!(vo.way_bill);
        assert!(vo.available_actions.to_pay);
    }

    #[test]
    fn build_vo_applies_groupon_overrides() {
        let mut o = order(1, 2);
        o.order_type = Some(order_type::PIN);
        // is_store_splited = 1 时发货入口默认保留，才能验证拼团把 deliver 关掉
        o.is_store_splited = 1;
        let vo = build_vo(VoInput {
            order: &o,
            items: &[],
            user: None,
            shop: None,
            full_aftersales: false,
            rebuy_available: true,
            groupon: Some((77, join_status::WAIT_GROUP)),
            way_bill: false,
            now: 1_700_000_000,
            offline_claim: None,
            operator_vendor_id: None,
        });
        assert_eq!(vo.order_status_name, "已付款，待成团");
        assert_eq!(vo.groupon_promotion_record_id, Some(77));
        assert_eq!(vo.join_status, Some(join_status::WAIT_GROUP));
        assert_eq!(vo.join_status_desc.as_deref(), Some("待成团"));
        // 待成团不允许发货
        assert!(!vo.available_actions.deliver);
        assert!(!vo.way_bill);
    }

    #[test]
    fn groupon_write_off_gate_matrix() {
        // 无记录 / 成团成功 → 放行
        assert!(groupon_write_off_gate(None).is_ok());
        assert!(groupon_write_off_gate(Some(join_status::SUCCESS)).is_ok());
        // 待成团 → 拒绝（成团后方可核销）
        let wait = groupon_write_off_gate(Some(join_status::WAIT_GROUP)).unwrap_err();
        assert!(wait.to_string().contains("尚未成团"), "{wait}");
        // 拼团失败 → 拒绝（走自动退款链）
        let fail = groupon_write_off_gate(Some(join_status::FAIL)).unwrap_err();
        assert!(fail.to_string().contains("自动退款"), "{fail}");
        // 已取消 → 拒绝
        let cancelled = groupon_write_off_gate(Some(join_status::CANCELLED)).unwrap_err();
        assert!(cancelled.to_string().contains("已取消"), "{cancelled}");
    }

    #[test]
    fn user_and_shop_vo_mapping() {
        let u = User {
            user_id: 5,
            username: "u5".into(),
            nickname: Some("昵称".into()),
            avatar: "a.png".into(),
            mobile: "13800000000".into(),
            email: "u@example.com".into(),
            ..Default::default()
        };
        let vo = to_user_vo(&u);
        assert_eq!(vo.user_id, 5);
        assert_eq!(vo.nickname.as_deref(), Some("昵称"));

        let s = Shop {
            shop_id: 3,
            shop_title: Some("旗舰店".into()),
            status: Some(1),
            shop_logo: Some("l.png".into()),
            kefu_inlet: Some("kf".into()),
            ..Default::default()
        };
        let vo = to_shop_vo(&s);
        assert_eq!(vo.shop_title, "旗舰店");
        assert_eq!(vo.status_text, "开业");
    }

    // ————————————————— wave3 新增纯函数 —————————————————

    #[test]
    fn export_columns_match_java_map_order() {
        let cols = export_columns();
        assert_eq!(cols.len(), 32);
        assert_eq!(cols[0].key, "orderSn");
        assert_eq!(cols[0].label, "订单编号");
        assert_eq!(cols[26].key, "productInfo");
        assert_eq!(cols[29].key, "usePoints");
        assert_eq!(cols[29].label, "使用积分");
        // NexTrade 扩展：供货价两列追加在末尾（视角门控，不影响 Java 既有列序）
        assert_eq!(cols[30].key, "vendorProductSupplyPrice");
        assert_eq!(cols[30].label, "供货价");
        assert_eq!(cols[31].key, "vendorProductSupplyTotal");
        // 视角过滤：不可见时供货价两列不下发
        let visible = export_columns_for(true);
        assert_eq!(visible.len(), 32);
        let hidden = export_columns_for(false);
        assert_eq!(hidden.len(), 30);
        assert!(hidden.iter().all(|c| c.key != SUPPLY_PRICE_KEY));
        assert!(can_view_supply_price(true, false));
        assert!(can_view_supply_price(false, true));
        assert!(!can_view_supply_price(false, false));
    }

    #[test]
    fn expand_export_columns_handles_product_info_and_pay_type() {
        let cols = expand_export_columns(&[
            "orderSn".to_string(),
            "productInfo".to_string(),
            "payTypeId".to_string(),
        ])
        .unwrap();
        let keys: Vec<&str> = cols.iter().map(|c| c.key.as_str()).collect();
        assert_eq!(
            keys,
            vec![
                "orderSn",
                "productName",
                "skuData",
                "productSn",
                "quantity",
                "price",
                "totalPrice",
                "payTypeId",
                "payTypeName"
            ]
        );
        // 未知导出项报错
        assert!(expand_export_columns(&["notAKey".to_string()]).is_err());
        // 重复 key 去重
        let cols = expand_export_columns(&["orderSn".to_string(), "orderSn".to_string()]).unwrap();
        assert_eq!(cols.len(), 1);
    }

    #[test]
    fn allocate_discount_distributes_and_keeps_positive_prices() {
        let a = OrderItem {
            item_id: 1,
            price: Decimal::new(1000, 2), // 10.00
            quantity: 2,
            ..Default::default()
        };
        let b = OrderItem {
            item_id: 2,
            price: Decimal::new(500, 2), // 5.00
            quantity: 1,
            ..Default::default()
        };
        let updates = allocate_discount(&[a, b], Decimal::new(300, 2)).unwrap();
        assert_eq!(updates.len(), 2);
        // 小计 20 : 5，折扣 3 元 → 行折扣 2.40 / 0.60，单价降 1.20 / 0.60
        assert_eq!(updates[0].0, 1);
        assert_eq!(updates[0].1, Decimal::new(880, 2)); // 10.00 - 1.20
        assert_eq!(updates[0].2, Some(Decimal::new(1000, 2)));
        assert_eq!(updates[1].1, Decimal::new(440, 2)); // 5.00 - 0.60
        // 空明细不报错
        assert!(allocate_discount(&[], Decimal::ONE).unwrap().is_empty());
        // 无小计（全部 0 元）→ 报错
        let zero = OrderItem {
            item_id: 3,
            price: Decimal::ZERO,
            quantity: 1,
            ..Default::default()
        };
        assert!(allocate_discount(&[zero], Decimal::ONE).is_err());
    }

    #[test]
    fn merge_address_data_keeps_snapshot_extras() {
        let old = Some(r#"{"addressTag":"家","userId":5,"addressId":9,"isDefault":1}"#);
        let param = OrderModifyConsigneeParam {
            address: Some("文一西路 1 号".into()),
            mobile: Some("13800000000".into()),
            postcode: Some("310000".into()),
            ..Default::default()
        };
        let raw = merge_address_data(old, &param, &[110000, 110100], &["北京市".to_string(), "东城区".to_string()])
            .unwrap();
        let v: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(v["address"], "文一西路 1 号");
        assert_eq!(v["mobile"], "13800000000");
        assert_eq!(v["postcode"], "310000");
        assert_eq!(v["regionIds"], serde_json::json!([110000, 110100]));
        assert_eq!(v["regionNames"], serde_json::json!(["北京市", "东城区"]));
        // 原快照附加字段保留
        assert_eq!(v["addressTag"], "家");
        assert_eq!(v["addressId"], 9);
        assert_eq!(v["isDefault"], 1);
        // 旧值非法 JSON 时也能生成新快照
        let raw = merge_address_data(Some("oops"), &param, &[], &[]).unwrap();
        assert!(serde_json::from_str::<serde_json::Value>(&raw).is_ok());
    }

    #[test]
    fn import_rows_parse_from_csv_and_json() {
        let csv = "说明行\n订单编号,会员名称,收货人,手机号,收货地址,订单金额,商品名称,商品规格,商品数量,*发货数量,配送方式,物流公司,物流代号,物流单号,下单时间\n\
                   SN1,张三,张三,13800000000,北京市,100.00,衬衫,颜色:红,2,2,物流配送,顺丰,SF,SF123,2026-01-01 10:00:00\n";
        let rows = parse_deliver_import_rows(csv.as_bytes()).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].order_sn.as_deref(), Some("SN1"));
        assert_eq!(rows[0].product_name.as_deref(), Some("衬衫"));
        assert_eq!(rows[0].sku_name.as_deref(), Some("颜色:红"));
        assert_eq!(rows[0].delivery_quantity.as_deref(), Some("2"));
        assert_eq!(rows[0].shipping_method.as_deref(), Some("物流配送"));
        assert_eq!(rows[0].logistics_name.as_deref(), Some("顺丰"));
        assert_eq!(rows[0].tracking_no.as_deref(), Some("SF123"));
        assert_eq!(rows[0].row_num, Some(3));

        let json = r#"[{"orderSn":"SN2","productName":"裤子","deliveryQuantity":"1"}]"#;
        let rows = parse_deliver_import_rows(json.as_bytes()).unwrap();
        assert_eq!(rows[0].row_num, Some(3), "JSON 载体缺省行号按 index+3 补全");
        assert!(parse_deliver_import_rows(b"").is_err());
    }

    #[test]
    fn import_validation_matches_java_messages() {
        let row = OrderDeliverImportRow {
            order_sn: Some("SN1".into()),
            shipping_method: Some("物流配送".into()),
            ..Default::default()
        };
        assert_eq!(parse_shipping_method_name("物流配送"), Some(shipping_method::LOGISTICS));
        assert_eq!(parse_shipping_method_name("商家配送"), Some(shipping_method::MERCHANT));
        assert_eq!(parse_shipping_method_name("无需配送"), Some(shipping_method::NONE));
        assert_eq!(parse_shipping_method_name("电子面单"), Some(shipping_method::WAYBILL));
        assert_eq!(parse_shipping_method_name("x"), None);
        // 物流配送缺物流公司/单号
        assert_eq!(
            validate_shipping_method_fields(&row, shipping_method::LOGISTICS).as_deref(),
            Some("配送方式为物流配送时，物流公司必填")
        );
        let row2 = OrderDeliverImportRow {
            logistics_name: Some("顺丰".into()),
            ..row.clone()
        };
        assert_eq!(
            validate_shipping_method_fields(&row2, shipping_method::LOGISTICS).as_deref(),
            Some("配送方式为物流配送时，物流单号必填")
        );
        let row3 = OrderDeliverImportRow {
            logistics_name: Some("顺丰".into()),
            tracking_no: Some("SF1".into()),
            ..row.clone()
        };
        assert!(validate_shipping_method_fields(&row3, shipping_method::LOGISTICS).is_none());
        // 基础校验
        let blank = OrderDeliverImportRow::default();
        assert_eq!(validate_deliver_excel_data(&blank).as_deref(), Some("订单编号不能为空"));
        assert_eq!(
            validate_deliver_excel_data(&row).as_deref(),
            None
        );
        // 发货数量
        let q = OrderDeliverImportRow { delivery_quantity: Some("3".into()), ..Default::default() };
        assert_eq!(parse_delivery_quantity(&q), Ok(Some(3)));
        let q = OrderDeliverImportRow { delivery_quantity: Some("0".into()), ..Default::default() };
        assert_eq!(parse_delivery_quantity(&q), Err("发货数量必须大于0".to_string()));
        let q = OrderDeliverImportRow { delivery_quantity: Some("x".into()), ..Default::default() };
        assert_eq!(
            parse_delivery_quantity(&q),
            Err("发货数量格式错误，必须为正整数".to_string())
        );
        // 分组：同订单号聚合、保留行号
        let rows = vec![
            OrderDeliverImportRow { order_sn: Some("A".into()), row_num: Some(3), ..Default::default() },
            OrderDeliverImportRow { order_sn: Some("B".into()), row_num: Some(4), ..Default::default() },
            OrderDeliverImportRow { order_sn: Some("A".into()), row_num: Some(5), ..Default::default() },
        ];
        let groups = group_import_rows(&rows);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].0, "A");
        assert_eq!(groups[0].1.len(), 2);
        assert_eq!(groups[0].1[1].0, 5);
        assert_eq!(groups[1].0, "B");
    }

    #[test]
    fn match_order_item_prefers_exact_sku_then_name() {
        let items = vec![
            OrderItem {
                item_id: 1,
                product_id: 7,
                product_name: "衬衫".into(),
                sku_data: r#"[{"name":"颜色","value":"红"}]"#.into(),
                ..Default::default()
            },
            OrderItem {
                item_id: 2,
                product_id: 8,
                product_name: "裤子".into(),
                sku_data: "[]".into(),
                ..Default::default()
            },
        ];
        // 精确规格命中
        let hit = match_order_item(&items, Some("衬衫"), Some("颜色:红")).unwrap();
        assert_eq!(hit.item_id, 1);
        // 规格 "-" 视为无规格 → 命中无规格商品
        let hit = match_order_item(&items, Some("裤子"), Some("-")).unwrap();
        assert_eq!(hit.item_id, 2);
        // 规格不匹配 → 回退按商品名命中
        let hit = match_order_item(&items, Some("衬衫"), Some("颜色:蓝")).unwrap();
        assert_eq!(hit.item_id, 1);
        assert!(match_order_item(&items, Some("不存在"), None).is_none());
        assert!(match_order_item(&items, None, None).is_none());
    }

    #[test]
    fn export_cell_maps_core_columns() {
        let row = OrderExportRowVO {
            order_sn: "SN2026".into(),
            order_status_name: "待发货".into(),
            total_amount: Decimal::new(12345, 2),
            quantity: 2,
            product_name: "测试商品".into(),
            ..Default::default()
        };
        assert_eq!(export_cell("orderSn", &row), "SN2026");
        assert_eq!(export_cell("orderStatusName", &row), "待发货");
        assert_eq!(export_cell("totalAmount", &row), "123.45");
        assert_eq!(export_cell("quantity", &row), "2");
        assert_eq!(export_cell("productName", &row), "测试商品");
        assert_eq!(export_cell("unknown", &row), "");
        // 供货价：快照为空时输出空串；有值时输出供货价与小计
        assert_eq!(export_cell("vendorProductSupplyPrice", &row), "");
        let row2 = OrderExportRowVO {
            vendor_product_supply_price: Some(Decimal::new(5000, 2)),
            vendor_product_supply_total: Some(Decimal::new(10000, 2)),
            ..row.clone()
        };
        assert_eq!(export_cell("vendorProductSupplyPrice", &row2), "50.00");
        assert_eq!(export_cell("vendorProductSupplyTotal", &row2), "100.00");
    }
}
