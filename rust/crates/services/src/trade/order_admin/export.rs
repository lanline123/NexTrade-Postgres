//! TD-003 拆分：order_admin 服务子模块 —— 订单导出：导出列定义、导出项配置与订单导出。

use std::collections::{
    HashMap, HashSet,
};
use rust_decimal::Decimal;
use nextrade_common::utils;
use nextrade_core::entities::{
    OrderItem, Shop, User,
};
use nextrade_core::models::trade::order_admin::{
    ExportItemSaveParam, OrderExportItemVO, OrderExportRowVO, OrderExportVO, OrderListQuery,
};
use nextrade_core::{
    Error, Result,
};
use super::common::*;
use super::vo::*;
use super::OrderAdminService;


// ————————————————————— wave3 纯函数辅助（可单测） —————————————————————

/// 订单导出可选列（顺序与 Java `getExportItemList()` 一致）。
/// 单个导出单元格取值（列 key → 展示文本），与 Java EasyExcel 字段一致。
pub(super) fn export_cell(key: &str, row: &OrderExportRowVO) -> String {
    match key {
        "orderSn" => row.order_sn.clone(),
        "addTime" => row.add_time.clone(),
        "orderStatusName" => row.order_status_name.clone(),
        "payStatusName" => row.pay_status_name.clone(),
        "shopName" => row.shop_name.clone(),
        "username" => row.username.clone(),
        "consignee" => row.consignee.clone(),
        "mobile" => row.mobile.clone(),
        "address" => row.address.clone(),
        "postcode" => row.postcode.clone(),
        "totalAmount" => row.total_amount.to_string(),
        "balance" => row.balance.to_string(),
        "discountAmount" => row.discount_amount.to_string(),
        "pointsAmount" => row.points_amount.to_string(),
        "couponAmount" => row.coupon_amount.to_string(),
        "payTime" => row.pay_time.clone().unwrap_or_default(),
        "payTypeId" => row.pay_type_id.to_string(),
        "payTypeName" => row.pay_type_name.clone(),
        "payCode" => row.pay_code.clone(),
        "outTradeNo" => row.out_trade_no.clone().unwrap_or_default(),
        "paidAmount" => row.paid_amount.to_string(),
        "shippingTime" => row.shipping_time.clone().unwrap_or_default(),
        "shippingFee" => row.shipping_fee.to_string(),
        "logisticsName" => row.logistics_name.clone(),
        "trackingNo" => row.tracking_no.clone(),
        "buyerNote" => row.buyer_note.clone(),
        "adminNote" => row.admin_note.clone(),
        "shippingStatusName" => row.shipping_status_name.clone(),
        "productWeight" => row.product_weight.to_string(),
        "usePoints" => row.use_points.to_string(),
        "vendorProductSupplyPrice" => row
            .vendor_product_supply_price
            .map(|v| v.to_string())
            .unwrap_or_default(),
        "vendorProductSupplyTotal" => row
            .vendor_product_supply_total
            .map(|v| v.to_string())
            .unwrap_or_default(),
        "productName" => row.product_name.clone(),
        "skuData" => row.sku_data.clone(),
        "productSn" => row.product_sn.clone(),
        "quantity" => row.quantity.to_string(),
        "price" => row.price.to_string(),
        "totalPrice" => row.total_price.to_string(),
        other => String::new(),
    }
}

/// 供货价导出列 key（平台/供应商视角可见，店铺视角不可见）。
pub const SUPPLY_PRICE_KEY: &str = "vendorProductSupplyPrice";

/// 供货价小计导出列 key（供货价 × 购买数量）。
pub const SUPPLY_PRICE_TOTAL_KEY: &str = "vendorProductSupplyTotal";

/// 当前视角是否可见供货价：平台 + 供应商账号可见，店铺账号不可见。
pub fn can_view_supply_price(platform: bool, vendor: bool) -> bool {
    platform || vendor
}

/// 按视角过滤导出列：不可见供货价时剔除供货价两列。
pub(super) fn export_columns_for(supply_price_visible: bool) -> Vec<OrderExportItemVO> {
    export_columns()
        .into_iter()
        .filter(|c| {
            supply_price_visible || (c.key != SUPPLY_PRICE_KEY && c.key != SUPPLY_PRICE_TOTAL_KEY)
        })
        .collect()
}

// 按管理员保存的顺序恢复列，同时过滤失效、重复及当前账号不可见的字段。
fn saved_export_columns(selected: Vec<String>, supply_price_visible: bool) -> Vec<OrderExportItemVO> {
    let mut available: HashMap<_, _> = export_columns_for(supply_price_visible)
        .into_iter()
        .map(|column| (column.key.clone(), column))
        .collect();
    selected
        .into_iter()
        .filter_map(|key| available.remove(&key))
        .collect()
}

#[test]
fn saved_export_columns_preserve_order_and_visibility() {
    let selected = ["mobile", SUPPLY_PRICE_KEY, "unknown", "orderSn", "mobile"];
    let columns = saved_export_columns(selected.map(String::from).to_vec(), false);
    assert_eq!(
        columns.iter().map(|c| c.key.as_str()).collect::<Vec<_>>(),
        ["mobile", "orderSn"]
    );
}

pub(super) fn export_columns() -> Vec<OrderExportItemVO> {
    const COLS: [(&str, &str); 32] = [
        ("orderSn", "订单编号"),
        ("addTime", "下单时间"),
        ("orderStatusName", "订单状态"),
        ("payStatusName", "支付状态"),
        ("shopName", "店铺名称"),
        ("username", "会员名称"),
        ("consignee", "收件人姓名"),
        ("mobile", "收件人电话"),
        ("address", "收件人地址"),
        ("postcode", "收件人邮编"),
        ("totalAmount", "订单总价"),
        ("balance", "使用余额"),
        ("discountAmount", "折扣"),
        ("pointsAmount", "积分抵金额"),
        ("couponAmount", "优惠券金额"),
        ("payTime", "支付时间"),
        ("payTypeId", "支付类型"),
        ("payCode", "支付方式"),
        ("outTradeNo", "交易单号"),
        ("paidAmount", "支付金额"),
        ("shippingTime", "发货时间"),
        ("shippingFee", "运费"),
        ("logisticsName", "物流名称"),
        ("trackingNo", "发货单号"),
        ("buyerNote", "订单备注"),
        ("adminNote", "商家备注"),
        ("productInfo", "商品信息"),
        ("shippingStatusName", "发货状态"),
        ("productWeight", "总重量(KG)"),
        ("usePoints", "使用积分"),
        ("vendorProductSupplyPrice", "供货价"),
        ("vendorProductSupplyTotal", "供货价小计"),
    ];
    COLS.iter()
        .map(|(key, label)| OrderExportItemVO {
            key: (*key).to_string(),
            label: (*label).to_string(),
        })
        .collect()
}

/// 展开选中导出列（Java `orderExport` 的 `productInfo` / `payTypeId` 展开规则）。
pub(super) fn expand_export_columns(selected: &[String]) -> Result<Vec<OrderExportItemVO>> {
    let all = export_columns();
    let mut keys: Vec<String> = Vec::new();
    for key in selected {
        if key == "productInfo" {
            for expanded in [
                "productName",
                "skuData",
                "productSn",
                "quantity",
                "price",
                "totalPrice",
            ] {
                keys.push(expanded.to_string());
            }
        } else {
            keys.push(key.clone());
            if key == "payTypeId" {
                keys.push("payTypeName".to_string());
            }
        }
    }
    let mut columns = Vec::new();
    for key in keys {
        // 原版前端未选择列时回传导出列的数组下标（如 `0,1`），
        // 兼容“键名”和“下标”两种提交形式。
        if let Some(col) = key
            .parse::<usize>()
            .ok()
            .and_then(|idx| all.get(idx))
            .cloned()
        {
            columns.push(col);
            continue;
        }
        if let Some(col) = all.iter().find(|c| c.key == key) {
            columns.push(col.clone());
            continue;
        }
        // 展开字段没有单独的列定义，按 Java `@ExcelProperty` 文案补齐
        let label = match key.as_str() {
            "productName" => "商品名称",
            "skuData" => "商品规格",
            "productSn" => "商品编号",
            "quantity" => "购买数量",
            "price" => "购买价格",
            "totalPrice" => "小计",
            "payTypeName" => "支付类型",
            _ => {
                return Err(Error::Validation(format!("无效的导出项: {key}")));
            }
        };
        columns.push(OrderExportItemVO {
            key,
            label: label.to_string(),
        });
    }
    // 去重（保持首次出现顺序）
    let mut seen = HashSet::new();
    columns.retain(|c| seen.insert(c.key.clone()));
    Ok(columns)
}

/// 支付类型文案（Java `payTypeName` 翻译前的兜底文案）。
pub(super) fn pay_type_name(id: i32) -> String {
    match id {
        1 => "在线支付",
        2 => "货到付款",
        _ => "线下支付",
    }
    .to_string()
}

impl OrderAdminService {
    /// 订单导出可选列（`GET /order/order/getExportItemList`）。
    ///
    /// 与 Java `getExportItemList()` 的 Map 顺序/文案一致（O2O 场景店铺名称
    /// 文案差异未迁移，统一「店铺名称」）。
    #[must_use]
    pub fn export_item_list(&self, supply_price_visible: bool) -> Vec<OrderExportItemVO> {
        export_columns_for(supply_price_visible)
    }

    /// 当前管理员已选导出列（`GET /order/order/exportItemInfo`）。
    pub async fn export_item_info(
        &self,
        admin_id: i32,
        supply_price_visible: bool,
    ) -> Result<Vec<OrderExportItemVO>> {
        let raw = self
            .repos
            .trade
            .order_admin
            .find_admin_order_export(admin_id)
            .await?
            .unwrap_or_default();
        let selected: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
        Ok(saved_export_columns(selected, supply_price_visible))
    }

    /// 保存导出列（`POST /order/order/saveExportItem`）。
    pub async fn save_export_item(
        &self,
        param: &ExportItemSaveParam,
        admin_id: i32,
    ) -> Result<()> {
        let raw = param
            .export_item
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| Error::Validation("请选择导出项".into()))?;
        let items: Vec<String> = raw
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect();
        let json = serde_json::to_string(&items)
            .map_err(|e| Error::Internal(format!("导出列序列化失败: {e}")))?;
        self.repos
            .trade
            .order_admin
            .update_admin_order_export(admin_id, &json)
            .await?;
        Ok(())
    }

    /// 订单导出为 xlsx（Java `orderExport` 直接回写 xlsx 二进制）。
    ///
    /// 复用 [`Self::order_export`] 的列表读取/富化逻辑，按 `columns` 顺序
    /// 生成与 Java EasyExcel 等价的工作表。
    pub async fn order_export_xlsx(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
        supply_price_visible: bool,
    ) -> Result<(String, Vec<u8>)> {
        let vo = self.order_export(q, platform_view, supply_price_visible).await?;
        let headers: Vec<&str> = vo.columns.iter().map(|c| c.label.as_str()).collect();
        let rows: Vec<Vec<String>> = vo
            .rows
            .iter()
            .map(|row| {
                vo.columns
                    .iter()
                    .map(|col| export_cell(&col.key, row))
                    .collect()
            })
            .collect();
        let bytes = crate::system::excel::build_xlsx(&headers, &rows, &vo.sheet_name)
            .map_err(|e| Error::Internal(format!("订单导出 Excel 生成失败: {e}")))?;
        Ok((vo.file_name, bytes))
    }

    /// 订单导出（`GET /order/order/orderExport`）。
    ///
    /// 对应 Java `orderExport`：按 2000 条/批流式读取列表并富化，
    /// 一行 = 一个订单的一个商品；选中 `productInfo` 时展开为商品字段。
    ///
    /// ⚠️ **降级**：Java 直接回写 xlsx 二进制（EasyExcel）；Rust 侧未启用
    /// xlsx 写出依赖，返回「列定义 + 行数据」JSON，前端/运维可自行落地。
    pub async fn order_export(
        &self,
        q: &OrderListQuery,
        platform_view: bool,
        supply_price_visible: bool,
    ) -> Result<OrderExportVO> {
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
        let mut selected = query.export_items();
        // 视角门控：无供货价查看权的账号即使手动指定供货价列也不下发
        if !supply_price_visible {
            selected.retain(|k| k != SUPPLY_PRICE_KEY && k != SUPPLY_PRICE_TOTAL_KEY);
        }
        if selected.is_empty() {
            return Err(Error::Validation("请选择导出项".into()));
        }
        let columns = expand_export_columns(&selected)?;
        let mut rows: Vec<OrderExportRowVO> = Vec::new();
        let batch = 2000u64;
        let mut page = 1u64;
        loop {
            let (_, orders) = self
                .repos
                .trade
                .order_admin
                .paginate_orders_with(&query, platform_view, page, batch)
                .await?;
            if orders.is_empty() {
                break;
            }
            let fetched = orders.len() as u64;
            let order_ids: Vec<i32> = orders.iter().map(|o| o.order_id).collect();
            let items = self
                .repos
                .trade
                .order_admin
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
            let pay_codes: HashMap<i32, String> = self
                .repos
                .trade
                .order_admin
                .find_pay_codes(&order_ids)
                .await?
                .into_iter()
                .collect();
            let product_ids = distinct_i32(
                items_by_order
                    .values()
                    .flat_map(|list| list.iter().map(|it| it.product_id)),
            );
            let products = self.repos.trade.order_admin.find_products(&product_ids).await?;
            let weight_map: HashMap<i32, Decimal> =
                products.iter().map(|p| (p.product_id, p.product_weight)).collect();

            let now = utils::now_seconds() as i32;
            for order in &orders {
                let empty: Vec<OrderItem> = Vec::new();
                let order_items = items_by_order.get(&order.order_id).unwrap_or(&empty);
                let vo = build_vo(VoInput {
                    order,
                    items: order_items,
                    user: user_map.get(&order.user_id),
                    shop: shop_map.get(&order.shop_id),
                    full_aftersales: false,
                    rebuy_available: true,
                    groupon: None,
                    way_bill: false,
                    now,
                    offline_claim: None,
                    operator_vendor_id: None,
                });
                for item in order_items {
                    rows.push(OrderExportRowVO {
                        order_sn: vo.order_sn.clone(),
                        add_time: vo.add_time.clone(),
                        order_status_name: vo.order_status_name.clone(),
                        pay_status_name: vo.pay_status_name.clone(),
                        shop_name: vo.shop_name.clone().unwrap_or_default(),
                        username: user_map
                            .get(&order.user_id)
                            .map(|u| u.username.clone())
                            .unwrap_or_default(),
                        consignee: vo.consignee.clone(),
                        mobile: vo.mobile.clone(),
                        address: vo.user_address.clone().unwrap_or_default(),
                        postcode: vo
                            .address_data
                            .as_ref()
                            .and_then(|v| v.get("postcode"))
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string(),
                        total_amount: vo.total_amount,
                        balance: vo.balance,
                        discount_amount: vo.discount_amount,
                        points_amount: vo.points_amount,
                        coupon_amount: vo.coupon_amount,
                        pay_time: vo.pay_time.clone(),
                        pay_type_id: vo.pay_type_id,
                        pay_type_name: pay_type_name(vo.pay_type_id),
                        pay_code: pay_codes.get(&order.order_id).cloned().unwrap_or_else(|| "余额支付".to_string()),
                        out_trade_no: vo.out_trade_no.clone(),
                        paid_amount: vo.paid_amount,
                        shipping_time: vo.shipping_time.clone(),
                        shipping_fee: vo.shipping_fee,
                        logistics_name: vo.logistics_name.clone(),
                        tracking_no: vo.tracking_no.clone(),
                        buyer_note: vo.buyer_note.clone(),
                        admin_note: vo.admin_note.clone(),
                        shipping_status_name: vo.shipping_status_name.clone(),
                        product_weight: weight_map
                            .get(&item.product_id)
                            .copied()
                            .unwrap_or(Decimal::ZERO),
                        use_points: vo.use_points,
                        product_name: item.product_name.clone(),
                        sku_data: item.sku_data.clone(),
                        product_sn: item.product_sn.clone(),
                        quantity: item.quantity,
                        total_price: item.price * Decimal::from(item.quantity),
                        price: item.price,
                        // 供货价取下单快照 order_item.vendor_product_supply_price
                        vendor_product_supply_price: item.vendor_product_supply_price,
                        vendor_product_supply_total: item
                            .vendor_product_supply_price
                            .map(|v| v * Decimal::from(item.quantity)),
                    });
                }
            }
            if fetched < batch {
                break;
            }
            page += 1;
        }
        Ok(OrderExportVO {
            file_name: format!("订单列表信息{}.xlsx", fmt_time(utils::now_seconds() as i32)),
            sheet_name: "订单列表信息".to_string(),
            columns,
            rows,
        })
    }

}
