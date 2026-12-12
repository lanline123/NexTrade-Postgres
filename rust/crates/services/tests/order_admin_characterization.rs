//! 订单管理（trade::order_admin）特征测试（characterization tests）。
//!
//! TD-003 后续拆分（`services/src/trade/order_admin.rs` 5,454 行 +
//! `infrastructure/src/db/repo/trade/order_admin.rs` 2,201 行按子域拆分）
//! 的前置回归基线：先锁住当前行为，再搬家。仿 PR #10 A1 支付特征测试
//! 的 idiom——
//!
//! - 本文件只加测试，不改任何生产代码；
//! - 行为级用例只走 `nextrade-services` 公开 API，不依赖数据库/网络；
//! - 服务方法签名、状态门、SQL 原子守卫、事务边界等无法从公开 API
//!   触及的接线，用 `include_str!` 源码断言锁定：拆分移动代码时
//!   这些断言会第一时间失败，而不是静默失守。拆分后 SVC_SRC /
//!   REPO_SRC 改为拼接 mod.rs 与各子模块全文（断言内容不变）。

use std::collections::HashMap;

use nextrade_core::entities::OrderItem;
use nextrade_services::trade::order_admin::{
    can_view_supply_price, compute_deliver_plan, SUPPLY_PRICE_KEY, SUPPLY_PRICE_TOTAL_KEY,
};

/// 订单管理服务源码（TD-003 拆分后为 mod.rs + 9 个子模块，concat 拼接全文；
/// 拼接顺序与子模块在源码树中的组织一致，断言内容与拆分前单文件版不变）。
const SVC_SRC: &str = concat!(
    include_str!("../src/trade/order_admin/mod.rs"),
    include_str!("../src/trade/order_admin/common.rs"),
    include_str!("../src/trade/order_admin/vo.rs"),
    include_str!("../src/trade/order_admin/query.rs"),
    include_str!("../src/trade/order_admin/deliver.rs"),
    include_str!("../src/trade/order_admin/actions.rs"),
    include_str!("../src/trade/order_admin/modify.rs"),
    include_str!("../src/trade/order_admin/print.rs"),
    include_str!("../src/trade/order_admin/export.rs"),
    include_str!("../src/trade/order_admin/import.rs"),
);
/// 订单管理仓储源码（TD-003 拆分后为 mod.rs + 5 个子模块，concat 拼接全文）。
const REPO_SRC: &str = concat!(
    include_str!("../../infrastructure/src/db/repo/trade/order_admin/mod.rs"),
    include_str!("../../infrastructure/src/db/repo/trade/order_admin/filter.rs"),
    include_str!("../../infrastructure/src/db/repo/trade/order_admin/query.rs"),
    include_str!("../../infrastructure/src/db/repo/trade/order_admin/aftersales.rs"),
    include_str!("../../infrastructure/src/db/repo/trade/order_admin/write.rs"),
    include_str!("../../infrastructure/src/db/repo/trade/order_admin/lookup.rs"),
);
/// 管理端订单路由源码（本批不拆分，仅锁定注册面）。
const ROUTE_SRC: &str = include_str!("../../api/admin/src/routes/trade/order_admin.rs");

/// 截取源码中 `start` 起至 `end` 之前的片段；找不到任一标记即失败。
fn slice_between<'a>(src: &'a str, start: &str, end: &str) -> &'a str {
    let s = src
        .find(start)
        .unwrap_or_else(|| panic!("源码中找不到起始标记: {start}"));
    let tail = &src[s..];
    let e = tail
        .find(end)
        .unwrap_or_else(|| panic!("源码中找不到结束标记: {end}（起始 {start} 之后）"));
    &tail[..e]
}

fn item(item_id: i32, quantity: i32) -> OrderItem {
    OrderItem {
        item_id,
        order_id: 1,
        quantity,
        ..Default::default()
    }
}

// ———————————————————— 公开 API 行为（发货计划） ————————————————————

#[test]
fn deliver_plan_public_full_delivery() {
    let items = vec![item(1, 2), item(2, 3)];
    let mut map = HashMap::new();
    map.insert(1, 2);
    map.insert(2, 3);
    let plan = compute_deliver_plan(&items, &map, &HashMap::new()).unwrap();
    assert_eq!(plan.deliver, vec![(1, 2), (2, 3)]);
    assert!(plan.remain.is_empty());
}

#[test]
fn deliver_plan_public_partial_merges_aftersales_occupation() {
    // 购买 5、发 1、售后占用 2 → 发货并入占用共 3，剩余 2
    let items = vec![item(1, 5)];
    let mut map = HashMap::new();
    map.insert(1, 1);
    let mut af = HashMap::new();
    af.insert(1, 2);
    let plan = compute_deliver_plan(&items, &map, &af).unwrap();
    assert_eq!(plan.deliver, vec![(1, 3)]);
    assert_eq!(plan.remain, vec![(1, 2)]);
}

#[test]
fn deliver_plan_public_rejects_bad_quantity_with_java_message() {
    let items = vec![item(1, 4)];
    let mut map = HashMap::new();
    map.insert(1, 0);
    let err = compute_deliver_plan(&items, &map, &HashMap::new()).unwrap_err();
    assert!(err.to_string().contains("发货数量错误"), "实际: {err}");

    map.insert(1, 5);
    let err = compute_deliver_plan(&items, &map, &HashMap::new()).unwrap_err();
    assert!(err.to_string().contains("发货数量错误"), "实际: {err}");
}

#[test]
fn deliver_plan_public_rejects_over_available_with_aftersales_message() {
    let items = vec![item(1, 4)];
    let mut map = HashMap::new();
    map.insert(1, 3); // 3 + 售后 2 = 5 > 4
    let mut af = HashMap::new();
    af.insert(1, 2);
    let err = compute_deliver_plan(&items, &map, &af).unwrap_err();
    assert!(
        err.to_string().contains("发货数量超出可发数量，该商品有部分数量正在售后中"),
        "实际: {err}"
    );
}

#[test]
fn supply_price_visibility_public_surface() {
    assert!(can_view_supply_price(true, false));
    assert!(can_view_supply_price(false, true));
    assert!(can_view_supply_price(true, true));
    assert!(!can_view_supply_price(false, false));
    assert_eq!(SUPPLY_PRICE_KEY, "vendorProductSupplyPrice");
    assert_eq!(SUPPLY_PRICE_TOTAL_KEY, "vendorProductSupplyTotal");
}

// ———————————————————— 服务层接线（源码断言） ————————————————————

/// `OrderAdminService` 全部 46 个方法名必须在服务源码中存在
/// （拆分只搬家，不许丢方法、不许改名）。
#[test]
fn service_method_surface_is_complete() {
    const METHODS: [&str; 46] = [
        "new",
        "list",
        "detail",
        "deliver",
        "cancel_order_by_admin",
        "status_count",
        "set_admin_note",
        "parent_detail",
        "set_confirm",
        "split_store_order",
        "set_paid",
        "cancel_order",
        "del_order",
        "modify_money",
        "reallocate_amount_detail_shop_discount",
        "modify_consignee",
        "confirm_receipt",
        "write_off",
        "modify_shipping",
        "modify_product",
        "add_product_info",
        "order_print",
        "order_print_bill",
        "several_detail",
        "create_kdn_waybill",
        "create_kuaidi100_waybill",
        "batch_operation",
        "print_several",
        "export_item_list",
        "export_item_info",
        "save_export_item",
        "order_export_xlsx",
        "order_export",
        "shipping_info",
        "kdn_customer_name",
        "order_page_config",
        "change_order_status",
        "remind_deliver",
        "download_deliver_template",
        "download_deliver_template_xlsx",
        "batch_deliver_import_error_xlsx",
        "batch_deliver_import",
        "batch_deliver_import_error_data",
        "order_actions",
        "recompute_order_money",
        "find_logistics_company_by_name",
    ];
    for name in METHODS {
        assert!(
            SVC_SRC.contains(&format!("fn {name}(")),
            "服务源码缺少方法 fn {name}("
        );
    }
    // 关键公开签名逐字锁定（路由层按此调用）
    assert!(SVC_SRC.contains(
        "pub async fn list(\n        &self,\n        q: &OrderListQuery,\n        platform_view: bool,\n        operator_vendor_id: Option<i32>,\n    ) -> Result<PageResult<OrderVO>>"
    ));
    assert!(SVC_SRC.contains(
        "pub async fn deliver(&self, param: &DeliverOrderParam) -> Result<()>"
    ));
    assert!(SVC_SRC.contains("pub async fn detail(&self, order_id: i32, operator_vendor_id: Option<i32>) -> Result<OrderVO>"));
}

/// `detail`：失效父单且无子单 → 5004「订单已被拆分为多个订单」。
#[test]
fn detail_split_parent_returns_5004() {
    let body = slice_between(SVC_SRC, "pub async fn detail(", "pub async fn deliver(");
    assert!(body.contains("Error::biz(5004, \"订单已被拆分为多个订单\")"));
}

/// `deliver`：状态门 + 整单售后拦截 + 原子更新落仓储 `update_deliver`。
#[test]
fn deliver_keeps_state_gate_and_aftersales_block() {
    let body = slice_between(
        SVC_SRC,
        "pub async fn deliver(",
        "pub async fn cancel_order_by_admin(",
    );
    assert!(body.contains("Error::biz_msg(\"状态错误\")"), "发货状态门丢失");
    assert!(
        body.contains("该订单存在售后，无法发货"),
        "整单售后拦截丢失"
    );
    assert!(body.contains("update_deliver("), "发货未落仓储原子更新");
    assert!(body.contains("compute_deliver_plan("), "发货数量未走发货计划计算");
}

/// `cancel_order_by_admin`：仅已确认+已支付可取消，整单生成
/// 仅退款售后（PAY_RETURN / IN_REVIEW），走事务版 bundle 插入。
#[test]
fn cancel_by_admin_creates_refund_aftersales_bundle() {
    // 结束标记取同组（actions）内排在其后的方法：拆分后 status_count 位于
    // query 子模块、拼接顺序在前，故改用 set_admin_note 作为切片终点，
    // 切片范围仍完整覆盖 cancel_order_by_admin 方法体，断言内容不变。
    let body = slice_between(
        SVC_SRC,
        "pub async fn cancel_order_by_admin(",
        "pub async fn set_admin_note(",
    );
    assert!(body.contains("OrderStatus::Confirmed as i32"));
    assert!(body.contains("PayStatus::Paid as i32"));
    assert!(body.contains("aftersale_type: aftersales_type::PAY_RETURN"));
    assert!(body.contains("status: aftersales_status::IN_REVIEW"));
    assert!(body.contains("insert_aftersales_bundle("));
}

// ———————————————————— 仓储层守卫（源码断言） ————————————————————

/// `OrderAdminRepository` 全部 60 个方法名必须在仓储源码中存在。
#[test]
fn repository_method_surface_is_complete() {
    const METHODS: [&str; 60] = [
        "new",
        "pool_clone",
        "find_order",
        "find_proxy_order_ext",
        "count_children",
        "paginate_orders",
        "find_items_by_order_ids",
        "find_items",
        "count_items",
        "update_deliver",
        "find_company_name",
        "find_company_code_name",
        "find_logistics_company_id_by_name",
        "aftersales_covered_quantity",
        "order_items_total_quantity",
        "fully_covered_order_ids",
        "order_ids_with_aftersales_in_statuses",
        "on_sale_product_ids",
        "find_groupon_records",
        "aftersales_quantity_by_item",
        "has_applied_aftersales",
        "insert_aftersales",
        "insert_aftersales_bundle",
        "find_users",
        "find_shops",
        "any_product_on_sale",
        "update_order",
        "update_order_if_status",
        "insert_order_log",
        "quick_order_log",
        "find_order_by_sn",
        "find_children",
        "find_sub_order_ids",
        "find_admin_order_export",
        "update_admin_order_export",
        "find_config_val",
        "find_logistics_api_log",
        "insert_logistics_api_log",
        "find_pay_codes",
        "find_products",
        "find_region_names",
        "restore_stock",
        "find_order_split_log",
        "status_counts",
        "count_with_status_filter",
        "paginate_orders_with",
        "find_amount_details",
        "update_amount_detail_discount",
        "update_item_prices",
        "delete_items",
        "insert_order_item",
        "insert_order_split_log",
        "insert_order_full",
        "insert_order_item_full",
        "insert_amount_detail",
        "insert_coupon_detail",
        "find_coupon_details",
        "delete_order_row",
        "update_item_order_id",
        "update_item_quantity",
    ];
    for name in METHODS {
        assert!(
            REPO_SRC.contains(&format!("fn {name}(")),
            "仓储源码缺少方法 fn {name}("
        );
    }
}

/// 发货落库必须带原子条件更新守卫：`order_status = 1` 才能置 2，
/// 防并发重复发货。
#[test]
fn repo_update_deliver_keeps_atomic_status_guard() {
    let body = slice_between(
        REPO_SRC,
        "pub async fn update_deliver(",
        "pub async fn find_company_name(",
    );
    assert!(body.contains("order_status = 2"), "发货未置已发货状态");
    assert!(
        body.contains("WHERE order_id = $8 AND order_status = 1"),
        "发货原子守卫丢失"
    );
}

/// 条件更新必须把期望状态写进 WHERE（乐观锁口径）。
#[test]
fn repo_update_order_if_status_keeps_expected_status_guard() {
    let body = slice_between(
        REPO_SRC,
        "pub async fn update_order_if_status(",
        "pub async fn insert_order_log(",
    );
    assert!(body.contains("WHERE order_id = ? AND order_status = ?"));
    assert!(body.contains("update_with_patch("));
}

/// 售后 bundle（售后单 + 明细 + 日志）必须单事务写入。
#[test]
fn repo_aftersales_bundle_is_single_transaction() {
    let body = slice_between(
        REPO_SRC,
        "pub async fn insert_aftersales_bundle(",
        "pub async fn find_users(",
    );
    assert!(body.contains("self.pool.begin()"), "bundle 未开事务");
    assert!(body.contains("tx.commit()"), "bundle 未提交事务");
}

/// 列表筛选默认值：未删 + 有效；回收站视角才查已删。
#[test]
fn repo_filter_keeps_default_visibility_conditions() {
    let body = slice_between(REPO_SRC, "fn build_filter(", "fn order_by_clause(");
    assert!(body.contains("\"is_del = 0\""), "默认未删条件丢失");
    assert!(body.contains("\"is_del = 1\""), "已删视角条件丢失");
    assert!(body.contains("\"is_valid = 1\""), "默认有效条件丢失");
}

/// 分页/计数必须走同一套筛选构造 + 统一绑定宏，防筛选口径漂移。
#[test]
fn repo_pagination_shares_filter_and_bind_macro() {
    for start in [
        "pub async fn paginate_orders(",
        "pub async fn paginate_orders_with(",
        "pub async fn status_counts(",
        "pub async fn count_with_status_filter(",
    ] {
        let s = REPO_SRC
            .find(start)
            .unwrap_or_else(|| panic!("仓储源码找不到 {start}"));
        let window = &REPO_SRC[s..(s + 4000).min(REPO_SRC.len())];
        assert!(window.contains("build_filter("), "{start} 未走 build_filter");
        assert!(window.contains("bind_all!"), "{start} 未走 bind_all! 绑定");
    }
}

// ———————————————————— 路由注册面（源码断言） ————————————————————

/// 管理端订单 38 条路由路径与 ROUTE_TABLE 规模锁定。
#[test]
fn admin_order_routes_surface_is_complete() {
    const PATHS: [&str; 38] = [
        "/order/order/list",
        "/order/order/statusCount",
        "/order/order/detail",
        "/order/order/setAdminNote",
        "/order/order/parentDetail",
        "/order/order/setConfirm",
        "/order/order/splitStoreOrder",
        "/order/order/setPaid",
        "/order/order/cancelOrder",
        "/order/order/delOrder",
        "/order/order/modifyMoney",
        "/order/order/modifyConsignee",
        "/order/order/confirmReceipt",
        "/order/order/modifyShipping",
        "/order/order/modifyProduct",
        "/order/order/getAddProductInfo",
        "/order/order/deliver",
        "/order/order/orderPrint",
        "/order/order/orderPrintBill",
        "/order/order/severalDetail",
        "/order/order/batch",
        "/order/order/printSeveral",
        "/order/order/getExportItemList",
        "/order/order/exportItemInfo",
        "/order/order/saveExportItem",
        "/order/order/orderExport",
        "/order/order/shippingInfo",
        "/order/order/getOrderPageConfig",
        "/order/order/changeOrderStatus",
        "/order/order/remindDeliver",
        "/order/order/cancelOrderByAdmin",
        "/order/order/batchDeliverImport",
        "/order/order/writeOff",
        "/order/order/getBatchDeliverImportErrorData",
        "/order/order/downloadDeliverTemplate",
        "/order/order/shipments",
        "/order/order/shipment/add",
        "/order/order/shipment/revoke",
    ];
    for path in PATHS {
        // 每条路径须出现两次：ROUTE_TABLE 一次、routes() 注册一次
        // （含多行 .route( 写法）。
        let needle = format!("\"{path}\"");
        let count = ROUTE_SRC.matches(&needle).count();
        assert!(count >= 2, "路由源码中 {path} 只出现 {count} 次（应 ≥2）");
    }
    assert!(ROUTE_SRC.contains("const ROUTE_TABLE: [(&str, &str, &str); 38]"));
}
