//! 供应链（v5.8.61 `/adminapi/supplyChain/*`）基础路由。
//!
//! 覆盖供应商、供应商分类、供应商商品、采购单/入库/对账/退货/设置。
//! 列表/详情/状态/删除使用通用表读取；复杂保存动作先返回明确未迁移错误。

mod common;
mod dual_mode;
mod payments;
mod products;
mod purchase_orders;
mod receiving;
mod reconciliation;
mod returns;
mod settings;
mod suppliers;

use axum::{
    routing::{get, post},
    Router,
};
use serde_json::{json, Map, Value};
use std::str::FromStr;

use crate::AdminState;

pub(crate) use common::row_to_json;
use common::{add_camel_aliases, list_filter_columns, parse_decimal_flex, snake_to_camel};
use dual_mode::{mapping_list, mapping_save, product_purchase_enabled, sku_purchase_save};
use payments::{derive_payable_status, parse_pay_date, payable_detail, payable_list, payment_create, payment_delete};
use products::{product_batch_delete, product_batch_save, product_delete, product_detail, product_list, product_save, product_selection, product_status};
use purchase_orders::{order_create, order_delete, order_detail, order_finish, order_list, order_ship, order_submit, order_update, parse_order_items, validate_formal_pairs, draft_items, OrderItemInput};
use receiving::{receipt_detail, receipt_list, receipt_save};
use reconciliation::{reconciliation_approve, reconciliation_candidates, reconciliation_create, reconciliation_detail, reconciliation_export, reconciliation_list, reconciliation_reject, reconciliation_resubmit, reconciliation_update, reconciliation_void};
use returns::{return_confirm, return_delete, return_detail, return_list, return_save};
use settings::{setting_detail, setting_save};
use suppliers::{category_delete, category_list, category_save, category_status, extract_supplier_form, merge_vendor_data, qualification_upload, supplier_create, supplier_delete, supplier_detail, supplier_list, supplier_status, supplier_update};

pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        // supplier
        .route("/supplyChain/supplier/list", get(supplier_list))
        .route("/supplyChain/supplier/detail", get(supplier_detail))
        .route("/supplyChain/supplier/create", post(supplier_create))
        .route("/supplyChain/supplier/update", post(supplier_update))
        .route("/supplyChain/supplier/status", post(supplier_status))
        .route("/supplyChain/supplier/delete", post(supplier_delete))
        .route(
            "/supplyChain/supplier/qualification/upload",
            post(qualification_upload),
        )
        // category
        .route("/supplyChain/supplierCategory/list", get(category_list))
        .route("/supplyChain/supplierCategory/save", post(category_save))
        .route(
            "/supplyChain/supplierCategory/status",
            post(category_status),
        )
        .route(
            "/supplyChain/supplierCategory/delete",
            post(category_delete),
        )
        // supplier product
        .route("/supplyChain/supplierProduct/list", get(product_list))
        .route("/supplyChain/supplierProduct/summary", get(product_list))
        .route("/supplyChain/supplierProduct/selection", get(product_selection))
        .route("/supplyChain/supplierProduct/detail", get(product_detail))
        .route("/supplyChain/supplierProduct/status", post(product_status))
        .route("/supplyChain/supplierProduct/delete", post(product_delete))
        .route(
            "/supplyChain/supplierProduct/batchDelete",
            post(product_batch_delete),
        )
        .route("/supplyChain/supplierProduct/save", post(product_save))
        .route(
            "/supplyChain/supplierProduct/batchSave",
            post(product_batch_save),
        )
        // 双模式：商品进货开关 + 入库对应关系
        .route(
            "/supplyChain/supplierProduct/purchaseEnabled",
            post(product_purchase_enabled),
        )
        .route(
            "/supplyChain/supplierProduct/skuPurchase",
            post(sku_purchase_save),
        )
        .route("/supplyChain/purchaseMapping/list", get(mapping_list))
        .route("/supplyChain/purchaseMapping/save", post(mapping_save))
        // purchase order
        .route("/supplyChain/purchaseOrder/list", get(order_list))
        .route("/supplyChain/purchaseOrder/detail", get(order_detail))
        .route("/supplyChain/purchaseOrder/create", post(order_create))
        .route("/supplyChain/purchaseOrder/update", post(order_update))
        .route("/supplyChain/purchaseOrder/submit", post(order_submit))
        .route("/supplyChain/purchaseOrder/delete", post(order_delete))
        .route("/supplyChain/purchaseOrder/finish", post(order_finish))
        .route("/supplyChain/purchaseOrder/ship", post(order_ship))
        // receipt
        .route("/supplyChain/purchaseReceipt/list", get(receipt_list))
        .route("/supplyChain/purchaseReceipt/detail", get(receipt_detail))
        .route("/supplyChain/purchaseReceipt/save", post(receipt_save))
        // reconciliation
        .route(
            "/supplyChain/purchaseReconciliation/list",
            get(reconciliation_list),
        )
        .route(
            "/supplyChain/purchaseReconciliation/detail",
            get(reconciliation_detail),
        )
        .route(
            "/supplyChain/purchaseReconciliation/candidates",
            get(reconciliation_candidates),
        )
        .route(
            "/supplyChain/purchaseReconciliation/export",
            get(reconciliation_export),
        )
        .route(
            "/supplyChain/purchaseReconciliation/create",
            post(reconciliation_create),
        )
        .route(
            "/supplyChain/purchaseReconciliation/update",
            post(reconciliation_update),
        )
        .route(
            "/supplyChain/purchaseReconciliation/approve",
            post(reconciliation_approve),
        )
        .route(
            "/supplyChain/purchaseReconciliation/reject",
            post(reconciliation_reject),
        )
        .route(
            "/supplyChain/purchaseReconciliation/resubmit",
            post(reconciliation_resubmit),
        )
        .route(
            "/supplyChain/purchaseReconciliation/void",
            post(reconciliation_void),
        )
        // payable（采购结算：应付 + 付款登记台账，我方新增）
        .route("/supplyChain/purchasePayable/list", get(payable_list))
        .route("/supplyChain/purchasePayable/detail", get(payable_detail))
        .route(
            "/supplyChain/purchasePayable/payment/create",
            post(payment_create),
        )
        .route(
            "/supplyChain/purchasePayable/payment/delete",
            post(payment_delete),
        )
        // return
        .route("/supplyChain/purchaseReturn/list", get(return_list))
        .route("/supplyChain/purchaseReturn/detail", get(return_detail))
        .route("/supplyChain/purchaseReturn/save", post(return_save))
        .route("/supplyChain/purchaseReturn/confirm", post(return_confirm))
        .route("/supplyChain/purchaseReturn/delete", post(return_delete))
        // setting
        .route("/supplyChain/purchaseSetting/detail", get(setting_detail))
        .route("/supplyChain/purchaseSetting/save", post(setting_save))
}


#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    let paths = [
        ("GET", "/api/supplyChain/supplier/list"),
        ("GET", "/api/supplyChain/supplier/detail"),
        ("POST", "/api/supplyChain/supplier/create"),
        ("POST", "/api/supplyChain/supplier/update"),
        ("POST", "/api/supplyChain/supplier/status"),
        ("POST", "/api/supplyChain/supplier/delete"),
        ("POST", "/api/supplyChain/supplier/qualification/upload"),
        ("GET", "/api/supplyChain/supplierCategory/list"),
        ("POST", "/api/supplyChain/supplierCategory/save"),
        ("POST", "/api/supplyChain/supplierCategory/status"),
        ("POST", "/api/supplyChain/supplierCategory/delete"),
        ("GET", "/api/supplyChain/supplierProduct/list"),
        ("GET", "/api/supplyChain/supplierProduct/summary"),
        ("GET", "/api/supplyChain/supplierProduct/selection"),
        ("GET", "/api/supplyChain/supplierProduct/detail"),
        ("POST", "/api/supplyChain/supplierProduct/status"),
        ("POST", "/api/supplyChain/supplierProduct/delete"),
        ("POST", "/api/supplyChain/supplierProduct/batchDelete"),
        ("POST", "/api/supplyChain/supplierProduct/save"),
        ("POST", "/api/supplyChain/supplierProduct/batchSave"),
        ("POST", "/api/supplyChain/supplierProduct/purchaseEnabled"),
        ("POST", "/api/supplyChain/supplierProduct/skuPurchase"),
        ("GET", "/api/supplyChain/purchaseMapping/list"),
        ("POST", "/api/supplyChain/purchaseMapping/save"),
        ("GET", "/api/supplyChain/purchaseOrder/list"),
        ("GET", "/api/supplyChain/purchaseOrder/detail"),
        ("POST", "/api/supplyChain/purchaseOrder/create"),
        ("POST", "/api/supplyChain/purchaseOrder/update"),
        ("POST", "/api/supplyChain/purchaseOrder/submit"),
        ("POST", "/api/supplyChain/purchaseOrder/delete"),
        ("POST", "/api/supplyChain/purchaseOrder/finish"),
        ("POST", "/api/supplyChain/purchaseOrder/ship"),
        ("GET", "/api/supplyChain/purchaseReceipt/list"),
        ("GET", "/api/supplyChain/purchaseReceipt/detail"),
        ("POST", "/api/supplyChain/purchaseReceipt/save"),
        ("GET", "/api/supplyChain/purchaseReconciliation/list"),
        ("GET", "/api/supplyChain/purchaseReconciliation/detail"),
        ("GET", "/api/supplyChain/purchaseReconciliation/candidates"),
        ("GET", "/api/supplyChain/purchaseReconciliation/export"),
        ("POST", "/api/supplyChain/purchaseReconciliation/create"),
        ("POST", "/api/supplyChain/purchaseReconciliation/update"),
        ("POST", "/api/supplyChain/purchaseReconciliation/approve"),
        ("POST", "/api/supplyChain/purchaseReconciliation/reject"),
        ("POST", "/api/supplyChain/purchaseReconciliation/resubmit"),
        ("POST", "/api/supplyChain/purchaseReconciliation/void"),
        ("GET", "/api/supplyChain/purchasePayable/list"),
        ("GET", "/api/supplyChain/purchasePayable/detail"),
        ("POST", "/api/supplyChain/purchasePayable/payment/create"),
        ("POST", "/api/supplyChain/purchasePayable/payment/delete"),
        ("GET", "/api/supplyChain/purchaseReturn/list"),
        ("GET", "/api/supplyChain/purchaseReturn/detail"),
        ("POST", "/api/supplyChain/purchaseReturn/save"),
        ("POST", "/api/supplyChain/purchaseReturn/confirm"),
        ("POST", "/api/supplyChain/purchaseReturn/delete"),
        ("GET", "/api/supplyChain/purchaseSetting/detail"),
        ("POST", "/api/supplyChain/purchaseSetting/save"),
    ];
    paths
        .iter()
        .map(|(m, p)| nextrade_openapi::RouteDoc::new(m, p, "SupplyChainController"))
        .collect()
}

// ————————————————— 采购单草稿（我方新增）口径测试 —————————————————
#[cfg(test)]
mod camel_alias_tests {
    use super::*;

    #[test]
    fn snake_to_camel_converts_doc_keys() {
        assert_eq!(snake_to_camel("order_sn"), "orderSn");
        assert_eq!(snake_to_camel("product_amount"), "productAmount");
        assert_eq!(snake_to_camel("create_time"), "createTime");
        assert_eq!(snake_to_camel("id"), "id");
        assert_eq!(snake_to_camel("is_del"), "isDel");
    }

    #[test]
    fn add_camel_aliases_keeps_snake_and_formats_epoch() {
        let mut v = json!({
            "order_sn": "PO1",
            "product_amount": "12.30",
            "create_time": 1_700_000_000,
            "status": 1
        });
        add_camel_aliases(&mut v);
        // 蛇形原键保留
        assert_eq!(v["order_sn"], json!("PO1"));
        assert_eq!(v["create_time"], json!(1_700_000_000));
        // 驼峰别名补齐；时间列按 supplier 范式格式化为字符串
        assert_eq!(v["orderSn"], json!("PO1"));
        assert_eq!(v["productAmount"], json!("12.30"));
        let ct = v["createTime"].as_str().expect("createTime 应为字符串");
        assert_eq!(ct.len(), 19);
        assert!(ct.contains('-') && ct.contains(':'));
        // 无下划线键不产生别名
        assert!(v.get("status").is_some());
        assert!(v.get("Status").is_none());
    }
}

#[cfg(test)]
mod purchase_draft_tests {
    use super::*;

    fn input(sku_id: i64, qty: i64) -> OrderItemInput {
        OrderItemInput {
            sku_id,
            qty,
            price: rust_decimal::Decimal::ZERO,
        }
    }

    #[test]
    fn formal_pairs_require_at_least_one_item() {
        assert_eq!(validate_formal_pairs(&[]), Err("请选择采购商品"));
    }

    #[test]
    fn formal_pairs_reject_bad_sku_or_qty() {
        assert_eq!(
            validate_formal_pairs(&[(0, 3)]),
            Err("采购商品或数量不合法")
        );
        assert_eq!(
            validate_formal_pairs(&[(9, 0)]),
            Err("采购商品或数量不合法")
        );
        assert_eq!(
            validate_formal_pairs(&[(9, -2)]),
            Err("采购商品或数量不合法")
        );
        // 草稿里按 0 暂存的数量行在提交时必须被全量校验拦下
        assert_eq!(
            validate_formal_pairs(&[(9, 5), (8, 0)]),
            Err("采购商品或数量不合法")
        );
    }

    #[test]
    fn formal_pairs_accept_valid_items() {
        assert_eq!(validate_formal_pairs(&[(9, 5)]), Ok(()));
        assert_eq!(validate_formal_pairs(&[(9, 5), (8, 1)]), Ok(()));
    }

    #[test]
    fn draft_items_drop_unselected_rows_and_clamp_qty() {
        let kept = draft_items(&[input(0, 3), input(9, 0), input(8, -4), input(7, 6)]);
        // 未选规格的空行（sku=0）不落库；数量未填（0）与负数都按 0 暂存
        let pairs: Vec<(i64, i64)> = kept.iter().map(|i| (i.sku_id, i.qty)).collect();
        assert_eq!(pairs, vec![(9, 0), (8, 0), (7, 6)]);
    }

    #[test]
    fn draft_isolation_invariants_hold_in_source() {
        // 隔离守卫不变量（源码级断言，防后续改动悄悄拆守卫）。
        // 针串用 concat! 拼装，避免断言行自身的字面量让 contains 恒真。
        let src = concat!(include_str!("mod.rs"), include_str!("common.rs"), include_str!("suppliers.rs"), include_str!("products.rs"), include_str!("purchase_orders.rs"), include_str!("receiving.rs"), include_str!("reconciliation.rs"), include_str!("payments.rs"), include_str!("returns.rs"), include_str!("settings.rs"));
        // 1) 入库 save 对草稿有显式拦截，且正式状态校验（仅 1/2 可入库）仍在
        assert!(src.contains(concat!("草稿采购单不能入库", "，请先提交")));
        assert!(src.contains(concat!("status != 1 &&", " status != 2")));
        // 2) 提交/删除都只允许作用于草稿
        assert!(src.contains(concat!("只有草稿采购单", "可以提交")));
        assert!(src.contains(concat!("只有草稿采购单", "可以删除")));
        // 3) create 的状态绑定：草稿落 0、正式落 1
        assert!(src.contains(concat!("if draft { 0 }", " else { 1 }")));
    }

    // ——— 门店采购全流程批（帖 777863）口径测试 ———

    #[test]
    fn decimal_flex_accepts_string_and_number() {
        use rust_decimal::Decimal;
        assert_eq!(
            parse_decimal_flex(Some(&json!("12.30"))),
            Decimal::from_str("12.30").unwrap()
        );
        assert_eq!(
            parse_decimal_flex(Some(&json!(12.3))),
            Decimal::from_str("12.3").unwrap()
        );
        assert_eq!(parse_decimal_flex(Some(&json!(7))), Decimal::from(7));
        assert_eq!(parse_decimal_flex(Some(&json!("abc"))), Decimal::ZERO);
        assert_eq!(parse_decimal_flex(Some(&json!(""))), Decimal::ZERO);
        assert_eq!(parse_decimal_flex(None), Decimal::ZERO);
        // parse_order_items：数字 purchasePrice 不再恒落 0（历史缺陷）
        let items = parse_order_items(&json!({
            "items": [{"vendorProductSkuId": 9, "quantity": 2, "purchasePrice": 3.5}]
        }));
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].price, Decimal::from_str("3.5").unwrap());
    }

    #[test]
    fn procure_flow_invariants_hold_in_source() {
        // 全流程守卫不变量（源码级断言，同 draft_isolation 手法）。
        let src = concat!(include_str!("mod.rs"), include_str!("common.rs"), include_str!("suppliers.rs"), include_str!("products.rs"), include_str!("purchase_orders.rs"), include_str!("receiving.rs"), include_str!("reconciliation.rs"), include_str!("payments.rs"), include_str!("returns.rs"), include_str!("settings.rs"));
        // 1) 发货环：端点已注册，且入库放行已发货状态（5）
        assert!(src.contains(concat!("purchaseOrder", "/ship")));
        assert!(src.contains(concat!("status != 1 && status != 2 &&", " status != 5")));
        // 2) 库存落点：入库/退货分别委托库存服务的采购入库/采购退货出库类型
        assert!(src.contains(concat!("stock_record_type::", "PURCHASE_IN")));
        assert!(src.contains(concat!("stock_record_type::", "PURCHASE_RETURN_OUT")));
        // 3) 对账占用：候选排除已占用 + 保存时占用校验文案在位
        assert!(src.contains(concat!(
            "NOT EXISTS (SELECT 1 FROM purchase_reconciliation",
            "_source s"
        )));
        assert!(src.contains(concat!("对账来源单据已被其他对账单", "占用")));
        // 4) 退货确认方向已纠正为 待确认(1) → 已确认(2) 的条件更新
        assert!(src.contains(concat!(
            "purchase_return SET status=2",
            ", confirm_time=COALESCE"
        )));
        // 5) 超收设置消费点在位
        assert!(src.contains(concat!("load_allow_over", "_receive")));
    }

    // ——— 供应商主数据与选品契约修复（D1/D2/D3）口径测试 ———

    #[test]
    fn supplier_form_extract_primary_phone_and_patch() {
        let body = json!({
            "contactName": "张三",
            "contactPhones": [
                {"type": "landline", "number": "021-555", "areaCode": "021"},
                {"type": "mobile", "number": "13800000000", "primary": true},
                {"type": "mobile", "number": "  "}
            ],
            "remark": "备注"
        });
        let ex = extract_supplier_form(&body);
        // 主号取显式 primary；空白号码行被剔除
        assert_eq!(ex.primary_mobile.as_deref(), Some("13800000000"));
        let phones = ex
            .data_patch
            .get("contactPhones")
            .and_then(Value::as_array)
            .unwrap();
        assert_eq!(phones.len(), 2);
        assert_eq!(ex.data_patch.get("contactName"), Some(&json!("张三")));
        assert_eq!(ex.data_patch.get("remark"), Some(&json!("备注")));
        // 无 primary 时取首个有效号码
        let body2 = json!({"contactPhones": [{"type": "mobile", "number": "111"}]});
        assert_eq!(
            extract_supplier_form(&body2).primary_mobile.as_deref(),
            Some("111")
        );
        // 存量 contactMobile 单值兼容
        let body3 = json!({"contactMobile": " 139 "});
        assert_eq!(
            extract_supplier_form(&body3).primary_mobile.as_deref(),
            Some("139")
        );
        // 未传任何扩展字段时 patch 为空（更新不覆盖）
        assert!(extract_supplier_form(&json!({})).data_patch.is_empty());
    }

    #[test]
    fn vendor_data_merge_keeps_existing_keys() {
        let mut patch = Map::new();
        patch.insert("contactName".to_string(), json!("李四"));
        let merged = merge_vendor_data(
            Some("{\"contactPhone\":\"021-1\",\"contactName\":\"旧\"}"),
            &patch,
        );
        let v: Value = serde_json::from_str(&merged).unwrap();
        // 商家域既有键不被冲掉，同义键按新值更新
        assert_eq!(v.get("contactPhone"), Some(&json!("021-1")));
        assert_eq!(v.get("contactName"), Some(&json!("李四")));
        // 非法存量 JSON 按空对象合并，不 panic
        let merged2 = merge_vendor_data(Some("not-json"), &patch);
        assert!(serde_json::from_str::<Value>(&merged2).is_ok());
    }

    #[test]
    fn vendor_master_fix_invariants_hold_in_source() {
        // 源码级不变量（同 draft_isolation 手法，concat! 拼针防自证）。
        let src = concat!(include_str!("mod.rs"), include_str!("common.rs"), include_str!("suppliers.rs"), include_str!("products.rs"), include_str!("purchase_orders.rs"), include_str!("receiving.rs"), include_str!("reconciliation.rs"), include_str!("payments.rs"), include_str!("returns.rs"), include_str!("settings.rs"));
        // D1) 供应价走双口径解析，不再只认字符串
        assert!(src.contains(concat!(
            "parse_decimal_flex(sku.get(",
            "\"supplyPrice\"))"
        )));
        // D2) 建档 INSERT 落 vendor_data；更新带未命中校验
        assert!(src.contains(concat!("add_time, vendor", "_data, purchase_enabled, purchase_scope) VALUES(2,")));
        assert!(src.contains(concat!("rows_affected() ", "== 0")));
        // D3) selection 路由指向专用查询而非通用列表
        assert!(src.contains(concat!(
            "supplierProduct/selection\", get(product",
            "_selection))"
        )));
    }

    // ——— 供应商/采购链缺陷批（D4/D6/D7/D9/D10）口径测试 ———

    #[test]
    fn list_filter_columns_match_real_schema() {
        // 模式实证（00-pure.sql）：vendor_product 无 status/category_name
        // 列，状态列为 product_state；采购单据四表无 category_name。
        // 映射里出现的每一列都必须在对应表内真实存在，否则列表 500。
        let known: &[(&str, &[&str])] = &[
            ("vendor", &["status", "vendor_name"]),
            (
                "purchase_supplier_category",
                &["status", "category_name"],
            ),
            (
                "vendor_product",
                &["product_state", "product_name", "product_sn"],
            ),
            ("purchase_order", &["status", "order_sn", "vendor_name"]),
            ("purchase_receipt", &["status", "receipt_sn"]),
            ("purchase_return", &["status", "return_sn"]),
            ("purchase_reconciliation", &["status", "reconciliation_sn"]),
        ];
        for (table, cols) in known {
            let (status_col, kw_cols) = list_filter_columns(table);
            assert!(
                cols.contains(&status_col),
                "{table} 状态列 {status_col} 不在实证列集内"
            );
            for c in kw_cols {
                assert!(cols.contains(c), "{table} 关键词列 {c} 不在实证列集内");
            }
        }
        // 回归针：vendor_product 的状态过滤必须落到 product_state
        assert_eq!(list_filter_columns("vendor_product").0, "product_state");
        // 回归针：除分类表外，任何表都不许再把 category_name 当关键词列
        for (table, _) in known {
            if *table != "purchase_supplier_category" {
                assert!(
                    !list_filter_columns(table).1.contains(&"category_name"),
                    "{table} 不应映射 category_name"
                );
            }
        }
    }

    #[test]
    fn vendor_chain_fix_invariants_hold_in_source() {
        // 本批守卫不变量（源码级断言，同既有手法；针串 concat! 拼装
        // 避免断言行自身字面量让 contains 恒真）。
        let src = concat!(include_str!("mod.rs"), include_str!("common.rs"), include_str!("suppliers.rs"), include_str!("products.rs"), include_str!("purchase_orders.rs"), include_str!("receiving.rs"), include_str!("reconciliation.rs"), include_str!("payments.rs"), include_str!("returns.rs"), include_str!("settings.rs"));
        // D6) 收货/退货的库存动作走事务变体、且父单行锁在位
        assert!(src.contains(concat!("stock_in", "_tx")));
        assert!(src.contains(concat!("stock_out", "_tx")));
        assert!(src.contains(concat!(
            "FROM purchase_order WHERE id=$1 AND is_del=0 LIMIT 1 FOR",
            " UPDATE"
        )));
        assert!(src.contains(concat!(
            "FROM purchase_receipt WHERE id=$1 AND is_del=0 LIMIT 1 FOR",
            " UPDATE"
        )));
        // D7) 对账状态流转先查状态（未命中明确报错）
        assert!(src.contains(concat!("load_reconciliation", "_status")));
        assert!(src.contains(concat!("只有待审核的采购对账单", "可以审核通过")));
        // D9) 建单供应商启用校验在位
        assert!(src.contains(concat!("ensure_vendor", "_enabled")));
        // D10) 四类单号都经防撞号生成（针串拆段避免断言行自匹配）
        assert!(src.contains(concat!("unique_doc", "_sn")));
        assert_eq!(src.matches(concat!("unique_doc", "_sn(&state")).count(), 3);
        assert_eq!(src.matches(concat!("unique_doc", "_sn(state")).count(), 1);
    }

    // ——— 采购结算（应付/付款登记，我方新增）口径测试 ———

    #[test]
    fn payable_status_is_derived_from_amounts() {
        use rust_decimal::Decimal;
        let d = |s: &str| Decimal::from_str(s).unwrap();
        // 未付 → 待付款
        assert_eq!(derive_payable_status(d("100.00"), d("0")), 1);
        // 部分付 → 部分付款
        assert_eq!(derive_payable_status(d("100.00"), d("40.50")), 2);
        // 付清 / 超付（守卫上不会发生，推导仍收敛为结清）
        assert_eq!(derive_payable_status(d("100.00"), d("100.00")), 3);
        assert_eq!(derive_payable_status(d("100.00"), d("120.00")), 3);
        // 应付额为 0 或负数（退货净额抵平/反超）→ 无付款义务，直接结清
        assert_eq!(derive_payable_status(d("0"), d("0")), 3);
        assert_eq!(derive_payable_status(d("-20.00"), d("0")), 3);
    }

    #[test]
    fn pay_date_accepts_unix_and_date_string() {
        assert_eq!(parse_pay_date(Some(&json!(1763845600))), 1763845600);
        assert_eq!(parse_pay_date(Some(&json!("1763845600"))), 1763845600);
        // 日期串按 UTC 零点落秒（只记日期口径）
        assert_eq!(parse_pay_date(Some(&json!("2026-11-21"))), 1795219200);
        assert_eq!(parse_pay_date(Some(&json!(""))), 0);
        assert_eq!(parse_pay_date(Some(&json!("abc"))), 0);
        assert_eq!(parse_pay_date(None), 0);
    }

    #[test]
    fn payable_settlement_invariants_hold_in_source() {
        // 源码级不变量（同 draft_isolation 手法，concat! 拼针防自证）。
        let src = concat!(include_str!("mod.rs"), include_str!("common.rs"), include_str!("suppliers.rs"), include_str!("products.rs"), include_str!("purchase_orders.rs"), include_str!("receiving.rs"), include_str!("reconciliation.rs"), include_str!("payments.rs"), include_str!("returns.rs"), include_str!("settings.rs"));
        // 1) 应付四端点已注册
        assert!(src.contains(concat!("purchasePayable", "/list")));
        assert!(src.contains(concat!("purchasePayable/payment", "/create")));
        assert!(src.contains(concat!("purchasePayable/payment", "/delete")));
        // 2) 对账通过钩子在位：approve 后生成应付
        assert!(src.contains(concat!("ensure_payable", "_for(&state, id)")));
        // 3) 生成与对账单 1:1 幂等：ON CONFLICT 不重复生成
        assert!(src.contains(concat!(
            "ON CONFLICT (reconciliation_id)",
            " DO NOTHING"
        )));
        // 4) 登记防超付 + 应付行锁（并发口径）
        assert!(src.contains(concat!("付款金额超过", "未付金额")));
        assert!(src.contains(concat!(
            "FROM purchase_payable WHERE id = $1 AND is_del = 0",
            " FOR UPDATE"
        )));
        // 5) 状态只由推导函数产生：入参里不存在可写 status 的字段名
        assert!(!src.contains(concat!("body.get(\"payable", "Status\")")));
        assert!(!src.contains(concat!("body.get(\"paid", "Amount\")")));
    }
}
