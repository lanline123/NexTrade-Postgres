//! TD-003 拆分：order_admin 服务子模块 —— 批量发货导入：模板下载、导入解析校验与错误数据回执。

use std::collections::HashMap;
use nextrade_core::entities::OrderItem;
use nextrade_core::models::trade::order_admin::{
    shipping_method, DeliverOrderParam, OrderDeliverImportErrorVO, OrderDeliverImportFailVO,
    OrderDeliverImportResultVO, OrderDeliverImportRow, OrderDeliverTemplateRow,
    OrderDeliverTemplateVO, ORDER_DELIVER_TEMPLATE_DESCRIPTION, ORDER_DELIVER_TEMPLATE_HEADERS,
};
use nextrade_core::{
    Error, Result,
};
use super::common::*;
use super::modify::item_sku_value;
use super::OrderAdminService;

/// 解析批量发货导入文件：Excel (.xlsx)、JSON 数组或 CSV 文本（跳过说明行 + 表头）。
pub(super) fn parse_deliver_import_rows(bytes: &[u8]) -> Result<Vec<OrderDeliverImportRow>> {
    // 检查是否为 xlsx 二进制（PK zip magic: 0x50, 0x4B, 0x03, 0x04）
    if bytes.starts_with(&[0x50, 0x4B, 0x03, 0x04]) {
        let sheet = crate::system::excel::read_xlsx(bytes)
            .map_err(|e| Error::Validation(format!("Excel 解析失败: {e}")))?;
        let mut rows = Vec::new();
        // 物理行 0 = 说明，物理行 1 = 表头，物理行 2 起是数据（从 Excel 第 3 行开始）
        for (idx, line) in sheet.into_iter().enumerate() {
            if idx < 2 {
                continue;
            }
            let get = |i: usize| {
                line.get(i)
                    .map(|s| s.trim())
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            };
            let row = OrderDeliverImportRow {
                order_sn: get(0),
                product_name: get(6),
                sku_name: get(7),
                delivery_quantity: get(9),
                shipping_method: get(10),
                logistics_name: get(11),
                tracking_no: get(13),
                row_num: Some(idx as i32 + 1),
            };
            if row.order_sn.is_some() || row.product_name.is_some() {
                rows.push(row);
            }
        }
        return Ok(rows);
    }

    let text = std::str::from_utf8(bytes)
        .map_err(|e| Error::Validation(format!("文件编码错误: {e}")))?;
    let text = text.trim_start_matches('\u{feff}').trim();
    if text.is_empty() {
        return Err(Error::biz_msg("表格数据为空"));
    }
    if text.starts_with('[') {
        let mut rows: Vec<OrderDeliverImportRow> = serde_json::from_str(text)
            .map_err(|e| Error::Validation(format!("导入数据 JSON 解析失败: {e}")))?;
        for (i, row) in rows.iter_mut().enumerate() {
            if row.row_num.is_none() {
                row.row_num = Some(i as i32 + 3);
            }
        }
        return Ok(rows);
    }
    let mut rows = Vec::new();
    for (idx, line) in text.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() || idx < 2 {
            // CSV 是「整张表」的文本镜像：物理行 0 = Excel 第 1 行（说明），
            // 物理行 1 = Excel 第 2 行（表头），物理行 2 起是数据。
            continue;
        }
        let cols: Vec<&str> = line.split(',').map(str::trim).collect();
        let get = |i: usize| {
            cols.get(i)
                .map(|s| s.trim_matches('"').trim())
                .filter(|s| !s.is_empty())
                .map(str::to_string)
        };
        rows.push(OrderDeliverImportRow {
            order_sn: get(0),
            product_name: get(6),
            sku_name: get(7),
            delivery_quantity: get(9),
            shipping_method: get(10),
            logistics_name: get(11),
            tracking_no: get(13),
            // 物理行号 0-based → Excel 行号 1-based：
            // 首条数据 idx=2 → Excel 第 3 行，与 Java `rowNum = dataListIndex + 3`
            // 在「数据从 Excel 第 3 行开始」时的口径一致。
            row_num: Some(idx as i32 + 1),
        });
    }
    Ok(rows)
}

/// 按订单号分组（保持首次出现顺序），行号缺省按 `index + 3` 补全。
pub(super) fn group_import_rows(
    rows: &[OrderDeliverImportRow],
) -> Vec<(String, Vec<(i32, OrderDeliverImportRow)>)> {
    let mut groups: Vec<(String, Vec<(i32, OrderDeliverImportRow)>)> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    for (i, row) in rows.iter().enumerate() {
        let sn = row.order_sn.as_deref().unwrap_or("").trim().to_string();
        let row_num = row.row_num.unwrap_or(i as i32 + 3);
        let pos = *index.entry(sn.clone()).or_insert_with(|| {
            groups.push((sn.clone(), Vec::new()));
            groups.len() - 1
        });
        groups[pos].1.push((row_num, row.clone()));
    }
    groups
}

/// 配送方式名 → 数值（Java \"parseShippingMethod\"）。
pub(super) fn parse_shipping_method_name(name: &str) -> Option<i32> {
    match name.trim() {
        "物流配送" => Some(shipping_method::LOGISTICS),
        "商家配送" => Some(shipping_method::MERCHANT),
        "无需配送" => Some(shipping_method::NONE),
        "电子面单" => Some(shipping_method::WAYBILL),
        _ => None,
    }
}

/// 基础字段校验（Java `validateDeliverExcelData`）。
pub(super) fn validate_deliver_excel_data(row: &OrderDeliverImportRow) -> Option<String> {
    if row.order_sn.as_deref().is_none_or(|s| s.trim().is_empty()) {
        return Some("订单编号不能为空".to_string());
    }
    if row
        .shipping_method
        .as_deref()
        .is_none_or(|s| s.trim().is_empty())
    {
        return Some("配送方式不能为空".to_string());
    }
    None
}

/// 按配送方式校验必填项（Java `validateShippingMethodFields`）。
pub(super) fn validate_shipping_method_fields(row: &OrderDeliverImportRow, method: i32) -> Option<String> {
    let blank = |v: Option<&str>| v.is_none_or(|s| s.trim().is_empty());
    match method {
        shipping_method::LOGISTICS => {
            if blank(row.logistics_name.as_deref()) {
                return Some("配送方式为物流配送时，物流公司必填".to_string());
            }
            if blank(row.tracking_no.as_deref()) {
                return Some("配送方式为物流配送时，物流单号必填".to_string());
            }
        }
        shipping_method::WAYBILL => {
            if blank(row.logistics_name.as_deref()) {
                return Some("配送方式为电子面单时，物流公司必填".to_string());
            }
        }
        shipping_method::MERCHANT | shipping_method::NONE => {}
        _ => return Some("无效的配送方式".to_string()),
    }
    None
}

/// 解析发货数量（`std::result::Result<Option<i32>, 错误文案>`）：空白 → `None`（整行数量）。
///
/// 注意：本文件顶部 `use nextrade_core::Result` 引用了单参数别名
/// `Result<T> = std::result::Result<T, nextrade_core::Error>`，因此这里必须显式写
/// `std::result::Result<_, String>`，不能用 2 参数形式。
pub(super) fn parse_delivery_quantity(row: &OrderDeliverImportRow) -> std::result::Result<Option<i32>, String> {
    let Some(raw) = row.delivery_quantity.as_deref().map(str::trim).filter(|s| !s.is_empty())
    else {
        return Ok(None);
    };
    match raw.parse::<i32>() {
        Ok(qty) if qty > 0 => Ok(Some(qty)),
        Ok(_) => Err("发货数量必须大于0".to_string()),
        Err(_) => Err("发货数量格式错误，必须为正整数".to_string()),
    }
}

/// 按商品名/规格匹配订单明细（Java `matchOrderItem`）。
pub(super) fn match_order_item<'a>(
    items: &'a [OrderItem],
    product_name: Option<&str>,
    sku_name: Option<&str>,
) -> Option<&'a OrderItem> {
    let name = product_name?.trim();
    if name.is_empty() {
        return None;
    }
    let sku = sku_name
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "-");
    for it in items {
        if it.product_name.trim() != name {
            continue;
        }
        let item_sku = item_sku_value(it);
        match sku {
            Some(want) => {
                if item_sku.as_deref() == Some(want) {
                    return Some(it);
                }
            }
            None => {
                if item_sku
                    .as_deref()
                    .is_none_or(|v| v.trim().is_empty() || v == "-")
                {
                    return Some(it);
                }
            }
        }
    }
    items.iter().find(|it| it.product_name.trim() == name)
}

/// 构造批量发货导入失败行（Java `OrderDeliverImportErrorExcelVO`）。
#[allow(clippy::too_many_arguments)]
pub(super) fn build_import_error_row(
    row_num: i32,
    order_sn: &str,
    row: &OrderDeliverImportRow,
    shipping_method: &str,
    logistics_name: &str,
    tracking_no: &str,
    error_msg: &str,
) -> OrderDeliverImportErrorVO {
    OrderDeliverImportErrorVO {
        row_num,
        order_sn: order_sn.to_string(),
        product_name: row.product_name.clone(),
        sku_name: row.sku_name.clone(),
        delivery_quantity: row.delivery_quantity.clone(),
        shipping_method: (!shipping_method.trim().is_empty()).then(|| shipping_method.to_string()),
        logistics_name: (!logistics_name.trim().is_empty()).then(|| logistics_name.to_string()),
        tracking_no: (!tracking_no.trim().is_empty()).then(|| tracking_no.to_string()),
        error_msg: error_msg.to_string(),
    }
}

/// 把订单级错误复制到该订单的每一行（`getBatchDeliverImportErrorData`）。
#[allow(clippy::too_many_arguments)]
pub(super) fn push_all_import_errors(
    errors: &mut Vec<OrderDeliverImportErrorVO>,
    order_sn: &str,
    row_list: &[(i32, OrderDeliverImportRow)],
    shipping_method: &str,
    logistics_name: &str,
    tracking_no: &str,
    msg: &str,
) {
    for (row_num, row) in row_list {
        errors.push(build_import_error_row(
            *row_num,
            order_sn,
            row,
            shipping_method,
            logistics_name,
            tracking_no,
            msg,
        ));
    }
}

/// 把「(行号, 原因)」列表追加到失败明细。
pub(super) fn push_fail(
    out: &mut Vec<OrderDeliverImportFailVO>,
    rows: &[(i32, String)],
    order_sn: &str,
) {
    for (row_num, reason) in rows {
        out.push(OrderDeliverImportFailVO {
            row_num: *row_num,
            order_sn: order_sn.to_string(),
            reason: reason.clone(),
        });
    }
}

impl OrderAdminService {
    /// 批量发货模板（`GET /order/order/downloadDeliverTemplate?ids=`）。
    ///
    /// 对应 Java `downloadDeliverTemplate`：每个订单的每个商品一行，
    /// 发货数量默认 = 购买数量、配送方式/物流公司/单号留空待填写。
    ///
    /// ⚠️ **降级**：Java 回写 xlsx；Rust 返回「说明 + 表头 + 行数据」JSON。
    pub async fn download_deliver_template(
        &self,
        ids: &[i32],
    ) -> Result<OrderDeliverTemplateVO> {
        if ids.is_empty() {
            return Err(Error::biz_msg("请选择要发货的订单"));
        }
        let mut rows = Vec::new();
        for id in ids {
            let vo = self.detail(*id, None).await?;
            let users = self
                .repos
                .trade
                .order_admin
                .find_users(&[vo.user_id])
                .await?;
            let username = users
                .first()
                .map(|u| u.username.clone())
                .unwrap_or_default();
            let full_address = if vo.region_names.is_empty() {
                vo.address.clone()
            } else {
                format!("{} {}", vo.region_names.join(" "), vo.address)
            };
            if vo.items.is_empty() {
                rows.push(OrderDeliverTemplateRow {
                    order_sn: vo.order_sn.clone(),
                    username: username.clone(),
                    consignee: vo.consignee.clone(),
                    mobile: vo.mobile.clone(),
                    address: full_address.trim().to_string(),
                    total_amount: vo.total_amount.to_string(),
                    product_name: String::new(),
                    sku_name: String::new(),
                    quantity: String::new(),
                    delivery_quantity: String::new(),
                    shipping_method: String::new(),
                    logistics_name: String::new(),
                    logistics_code: String::new(),
                    tracking_no: String::new(),
                    add_time: vo.add_time.clone(),
                });
                continue;
            }
            for item in &vo.items {
                let sku_name = item
                    .sku_value
                    .clone()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "-".to_string());
                rows.push(OrderDeliverTemplateRow {
                    order_sn: vo.order_sn.clone(),
                    username: username.clone(),
                    consignee: vo.consignee.clone(),
                    mobile: vo.mobile.clone(),
                    address: full_address.trim().to_string(),
                    total_amount: vo.total_amount.to_string(),
                    product_name: item.product_name.clone(),
                    sku_name,
                    quantity: item.quantity.to_string(),
                    delivery_quantity: item.quantity.to_string(),
                    shipping_method: String::new(),
                    logistics_name: String::new(),
                    logistics_code: String::new(),
                    tracking_no: String::new(),
                    add_time: vo.add_time.clone(),
                });
            }
        }
        Ok(OrderDeliverTemplateVO {
            file_name: "批量发货模板.xlsx".to_string(),
            description: ORDER_DELIVER_TEMPLATE_DESCRIPTION.to_string(),
            headers: ORDER_DELIVER_TEMPLATE_HEADERS
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            rows,
        })
    }

    /// 批量发货模板导出为 xlsx（Java `downloadDeliverTemplate` 直接回写 xlsx）。
    pub async fn download_deliver_template_xlsx(
        &self,
        ids: &[i32],
    ) -> Result<(String, Vec<u8>)> {
        let vo = self.download_deliver_template(ids).await?;
        let headers: Vec<&str> = vo.headers.iter().map(String::as_str).collect();
        let rows: Vec<Vec<String>> = vo
            .rows
            .iter()
            .map(|row| {
                vec![
                    row.order_sn.clone(),
                    row.username.clone(),
                    row.consignee.clone(),
                    row.mobile.clone(),
                    row.address.clone(),
                    row.total_amount.clone(),
                    row.product_name.clone(),
                    row.sku_name.clone(),
                    row.quantity.clone(),
                    row.delivery_quantity.clone(),
                    row.shipping_method.clone(),
                    row.logistics_name.clone(),
                    row.logistics_code.clone(),
                    row.tracking_no.clone(),
                    row.add_time.clone(),
                ]
            })
            .collect();
        let leading = vec![vo.description.clone()];
        let bytes = crate::system::excel::build_xlsx_with_leading(
            &headers,
            Some(&leading),
            &rows,
            "批量发货模板",
        )
        .map_err(|e| Error::Internal(format!("批量发货模板生成失败: {e}")))?;
        Ok((vo.file_name, bytes))
    }

    /// 批量发货导入失败数据导出为 xlsx。
    pub async fn batch_deliver_import_error_xlsx(
        &self,
        bytes: &[u8],
    ) -> Result<(String, Vec<u8>)> {
        let rows = self.batch_deliver_import_error_data(bytes).await?;
        let headers = [
            "行号",
            "订单编号",
            "商品名称",
            "商品规格",
            "发货数量",
            "配送方式",
            "物流公司",
            "物流单号",
            "错误信息",
        ];
        let data: Vec<Vec<String>> = rows
            .iter()
            .map(|row| {
                vec![
                    row.row_num.to_string(),
                    row.order_sn.clone(),
                    row.product_name.clone().unwrap_or_default(),
                    row.sku_name.clone().unwrap_or_default(),
                    row.delivery_quantity.clone().unwrap_or_default(),
                    row.shipping_method.clone().unwrap_or_default(),
                    row.logistics_name.clone().unwrap_or_default(),
                    row.tracking_no.clone().unwrap_or_default(),
                    row.error_msg.clone(),
                ]
            })
            .collect();
        let bytes = crate::system::excel::build_xlsx(&headers, &data, "错误数据")
            .map_err(|e| Error::Internal(format!("失败数据 Excel 生成失败: {e}")))?;
        Ok(("批量发货失败数据.xlsx".to_string(), bytes))
    }

    /// 批量发货 Excel/CSV/JSON 导入（`POST /order/order/batchDeliverImport`）。
    ///
    /// 对应 Java `batchDeliverImport`：按订单号分组，每个订单只发一次；
    /// 订单级校验 → 配送方式/物流公司校验 → 逐行匹配商品并汇总发货数量 →
    /// 调用 `deliverOrder`。失败行进 `failDetails`，不阻断其它订单。
    ///
    /// 支持 `.xlsx`（calamine）以及 JSON 数组 / CSV 文本（跳过说明行+表头）。
    pub async fn batch_deliver_import(
        &self,
        bytes: &[u8],
        _file_name: Option<&str>,
    ) -> Result<OrderDeliverImportResultVO> {
        let rows = parse_deliver_import_rows(bytes)?;
        if rows.is_empty() {
            return Err(Error::biz_msg("表格数据为空"));
        }
        let groups = group_import_rows(&rows);
        let mut fail_details: Vec<OrderDeliverImportFailVO> = Vec::new();
        let mut success_count = 0;
        for (order_sn, row_list) in groups {
            let first = &row_list[0].1;
            let mut order_errors: Vec<(i32, String)> = Vec::new();
            if let Some(err) = validate_deliver_excel_data(first) {
                for (row_num, _) in &row_list {
                    order_errors.push((*row_num, err.clone()));
                }
                push_fail(&mut fail_details, &order_errors, &order_sn);
                continue;
            }
            let Some(order) = self
                .repos
                .trade
                .order_admin
                .find_order_by_sn(&order_sn)
                .await?
            else {
                push_fail(
                    &mut fail_details,
                    &row_list.iter().map(|(n, _)| (*n, "订单不存在".to_string())).collect::<Vec<_>>(),
                    &order_sn,
                );
                continue;
            };
            let actions = self.order_actions(&order, None).await?;
            if !actions.deliver {
                push_fail(
                    &mut fail_details,
                    &row_list.iter().map(|(n, _)| (*n, "订单状态不允许发货".to_string())).collect::<Vec<_>>(),
                    &order_sn,
                );
                continue;
            }
            let Some(method) = first.shipping_method.as_deref().and_then(parse_shipping_method_name) else {
                push_fail(
                    &mut fail_details,
                    &row_list.iter().map(|(n, _)| (*n, "无效的配送方式，有效值：物流配送、商家配送、无需配送、电子面单".to_string())).collect::<Vec<_>>(),
                    &order_sn,
                );
                continue;
            };
            if let Some(err) = validate_shipping_method_fields(first, method) {
                push_fail(
                    &mut fail_details,
                    &row_list.iter().map(|(n, _)| (*n, err.clone())).collect::<Vec<_>>(),
                    &order_sn,
                );
                continue;
            }
            let mut logistics_id = 0i32;
            if method == shipping_method::LOGISTICS || method == shipping_method::WAYBILL {
                let name = first.logistics_name.as_deref().unwrap_or("").trim();
                match self.find_logistics_company_by_name(name).await? {
                    Some(id) => logistics_id = id,
                    None => {
                        push_fail(
                            &mut fail_details,
                            &row_list
                                .iter()
                                .map(|(n, _)| (*n, format!("物流公司不存在：{name}")))
                                .collect::<Vec<_>>(),
                            &order_sn,
                        );
                        continue;
                    }
                }
            }
            let items = self.repos.trade.order_admin.find_items(order.order_id).await?;
            let mut deliver_info = Vec::new();
            let mut has_error = false;
            for (row_num, row) in &row_list {
                let qty = match parse_delivery_quantity(row) {
                    Ok(q) => q,
                    Err(msg) => {
                        fail_details.push(OrderDeliverImportFailVO {
                            row_num: *row_num,
                            order_sn: order_sn.clone(),
                            reason: msg,
                        });
                        has_error = true;
                        continue;
                    }
                };
                let matched = match_order_item(
                    &items,
                    row.product_name.as_deref(),
                    row.sku_name.as_deref(),
                );
                let Some(matched) = matched else {
                    fail_details.push(OrderDeliverImportFailVO {
                        row_num: *row_num,
                        order_sn: order_sn.clone(),
                        reason: format!(
                            "未找到匹配的商品：{}{}",
                            row.product_name.as_deref().unwrap_or(""),
                            row.sku_name
                                .as_deref()
                                .filter(|s| !s.trim().is_empty())
                                .map(|s| format!("({s})"))
                                .unwrap_or_default()
                        ),
                    });
                    has_error = true;
                    continue;
                };
                deliver_info.push(nextrade_core::models::trade::order_admin::DeliverInfo {
                    item_id: Some(matched.item_id),
                    to_delivery_quantity: Some(qty.unwrap_or(matched.quantity)),
                });
            }
            if has_error || deliver_info.is_empty() {
                continue;
            }
            let param = DeliverOrderParam {
                id: Some(order.order_id),
                deliver_data: Some(deliver_info),
                shipping_method: Some(method),
                logistics_id: Some(logistics_id),
                tracking_no: first
                    .tracking_no
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string),
                ..Default::default()
            };
            match self.deliver(&param).await {
                Ok(()) => success_count += 1,
                Err(e) => push_fail(
                    &mut fail_details,
                    &row_list
                        .iter()
                        .map(|(n, _)| (*n, format!("发货失败：{e}")))
                        .collect::<Vec<_>>(),
                    &order_sn,
                ),
            }
        }
        Ok(OrderDeliverImportResultVO {
            total_count: rows.len() as i32,
            success_count,
            fail_count: fail_details.len() as i32,
            fail_details,
        })
    }

    /// 批量发货导入失败数据（`POST /order/order/getBatchDeliverImportErrorData`）。
    ///
    /// 校验逻辑与 [`Self::batch_deliver_import`] 完全一致；本方法返回失败行数据，
    /// 路由层再经 [`Self::batch_deliver_import_error_xlsx`] 输出 xlsx 下载流。
    pub async fn batch_deliver_import_error_data(
        &self,
        bytes: &[u8],
    ) -> Result<Vec<OrderDeliverImportErrorVO>> {
        let rows = parse_deliver_import_rows(bytes)?;
        if rows.is_empty() {
            return Err(Error::biz_msg("表格数据为空"));
        }
        let mut errors = Vec::new();
        for (order_sn, row_list) in group_import_rows(&rows) {
            let first = &row_list[0].1;
            let shipping_method = first
                .shipping_method
                .as_deref()
                .map(str::trim)
                .unwrap_or("")
                .to_string();
            let logistics_name = first.logistics_name.clone().unwrap_or_default();
            let tracking_no = first.tracking_no.clone().unwrap_or_default();
            if let Some(err) = validate_deliver_excel_data(first) {
                push_all_import_errors(
                    &mut errors,
                    &order_sn,
                    &row_list,
                    &shipping_method,
                    &logistics_name,
                    &tracking_no,
                    &err,
                );
                continue;
            }
            let Some(order) = self
                .repos
                .trade
                .order_admin
                .find_order_by_sn(&order_sn)
                .await?
            else {
                push_all_import_errors(
                    &mut errors,
                    &order_sn,
                    &row_list,
                    &shipping_method,
                    &logistics_name,
                    &tracking_no,
                    "订单不存在",
                );
                continue;
            };
            let actions = self.order_actions(&order, None).await?;
            if !actions.deliver {
                push_all_import_errors(
                    &mut errors,
                    &order_sn,
                    &row_list,
                    &shipping_method,
                    &logistics_name,
                    &tracking_no,
                    "订单状态不允许发货",
                );
                continue;
            }
            let method = if shipping_method.is_empty() {
                None
            } else {
                parse_shipping_method_name(&shipping_method)
            };
            let Some(method) = method else {
                push_all_import_errors(
                    &mut errors,
                    &order_sn,
                    &row_list,
                    &shipping_method,
                    &logistics_name,
                    &tracking_no,
                    "无效的配送方式，有效值：物流配送、商家配送、无需配送、电子面单",
                );
                continue;
            };
            if let Some(err) = validate_shipping_method_fields(first, method) {
                push_all_import_errors(
                    &mut errors,
                    &order_sn,
                    &row_list,
                    &shipping_method,
                    &logistics_name,
                    &tracking_no,
                    &err,
                );
                continue;
            }
            if (method == shipping_method::LOGISTICS || method == shipping_method::WAYBILL)
                && self
                    .find_logistics_company_by_name(logistics_name.trim())
                    .await?
                    .is_none()
            {
                push_all_import_errors(
                    &mut errors,
                    &order_sn,
                    &row_list,
                    &shipping_method,
                    &logistics_name,
                    &tracking_no,
                    &format!("物流公司不存在：{logistics_name}"),
                );
                continue;
            }
            let items = self.repos.trade.order_admin.find_items(order.order_id).await?;
            for (row_num, row) in &row_list {
                if let Err(msg) = parse_delivery_quantity(row) {
                    errors.push(build_import_error_row(
                        *row_num,
                        &order_sn,
                        row,
                        &shipping_method,
                        &logistics_name,
                        &tracking_no,
                        msg.as_str(),
                    ));
                    continue;
                }
                if match_order_item(&items, row.product_name.as_deref(), row.sku_name.as_deref())
                    .is_none()
                {
                    errors.push(build_import_error_row(
                        *row_num,
                        &order_sn,
                        row,
                        &shipping_method,
                        &logistics_name,
                        &tracking_no,
                        &format!(
                            "未找到匹配的商品：{}{}",
                            row.product_name.as_deref().unwrap_or(""),
                            row.sku_name
                                .as_deref()
                                .filter(|s| !s.trim().is_empty())
                                .map(|s| format!("({s})"))
                                .unwrap_or_default()
                        ),
                    ));
                }
            }
        }
        Ok(errors)
    }

    // ————————————————————— 内部辅助 —————————————————————

    /// 按物流公司名查询 ID（批量发货导入用）。
    async fn find_logistics_company_by_name(&self, name: &str) -> Result<Option<i32>> {
        if name.is_empty() {
            return Ok(None);
        }
        self.repos
            .trade
            .order_admin
            .find_logistics_company_id_by_name(name)
            .await
    }
}
