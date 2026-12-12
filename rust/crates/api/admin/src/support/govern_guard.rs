//! 平台治理模式后端写拦截（R3，用户 2026-12-13 裁定补）。
//!
//! 来源标注：**原版有·v6.0.1**（`GovernModeRegistry` +
//! `GovernModeGuardInterceptor`），C3-A 只落菜单显隐，本线补后端
//! 路由政策，口径照 v6 三分：
//! - 隐藏域 [`HIDDEN_ROUTES`]：治理下平台账号全方法拒绝
//!   （经营面整体不可达，两个 GET 例外照 v6）；
//! - 只读域 [`READ_ONLY_ROUTES`]：读放行、写拒绝，仅
//!   [`ALLOWED_ACTIONS`] 精确路径 + 受限请求体放行
//!   （下架/审核/退款审核等治理动作）；
//! - 越权介入 [`OVERRIDE_ROUTES`]：带 `X-Govern-Override`
//!   头 + `governOverrideManage` 权限 + 路由自身写权限三重
//!   校验才放行（商品/订单介入），无头/错头一律拒绝。
//! 非只读/隐藏域的写（设置、权限、治理开关本身、本人自助）
//! 不拦——治理是「只治理不经营」，不是全站只读。
//! 非平台账号（商户/门店/供应商）不受治理拦截，经营照常；
//! 但携带越权头的一律拒绝（防伪造介入通道）。
//!
//! 与 FIX1 权限机制衔接：本中间件挂在权限 `enforce` 之内层
//! （请求序：认证 → 权限登记/默认拒绝 → 治理判定 → handler），
//! 即先确认「这个账号有权做这件事」，再确认「治理模式下平台
//! 能不能做这件事」；无权限者先吃权限 403，不泄漏治理口径。
//! 拒绝一律留痕管理日志（best-effort，不阻断拒绝响应）。

use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;

use nextrade_core::error::ApiResponse;
use nextrade_security::web::AuthUser;
use nextrade_services::identity::admin_log::AdminLogService;
use nextrade_services::identity::permission::PermissionService;
use nextrade_services::system::platform_mode;

/// 治理拒绝文案（照 v6）。
pub const GOVERN_DENIED_MSG: &str = "平台治理模式下请到官方自营后台操作";
/// 越权介入权限（照 v6 `OVERRIDE_PERMISSION`）。
pub const OVERRIDE_PERMISSION: &str = "governOverrideManage";
/// 越权介入请求头（照 v6）。
pub const OVERRIDE_HEADER: &str = "x-govern-override";

/// 隐藏域路由前缀（照 v6 HIDDEN_ROUTES 映射我方路径）。
pub const HIDDEN_ROUTES: &[&str] = &[
    "/adminapi/product/productGroup",
    "/adminapi/product/productBatch",
    "/adminapi/product/stock",
    "/adminapi/product/productInventoryLog",
    "/adminapi/product/stockWarning",
    "/adminapi/o2o/stockCalendar",
    "/adminapi/product/priceInquiry",
    "/adminapi/proxyShopping",
    "/adminapi/pos",
    "/adminapi/o2o/serviceStaff",
    "/adminapi/wholesale/product",
    "/adminapi/supplyChain",
    "/im",
    "/adminapi/im",
    "/adminapi/print",
    "/adminapi/setting/logisticsCompanyConfig",
    "/adminapi/setting/shippingTpl",
    "/adminapi/setting/config/kefuSettings",
    "/adminapi/setting/config/saveKefu",
    "/adminapi/o2o/labelPrint",
    "/adminapi/o2o/labelTemplate",
];

/// 只读域路由前缀（照 v6 READ_ONLY_ROUTES）。
pub const READ_ONLY_ROUTES: &[&str] = &[
    "/adminapi/product/product",
    "/adminapi/order/order",
    "/adminapi/order/orderLog",
    "/adminapi/order/aftersales",
    "/adminapi/shop/orderConfig",
    "/adminapi/order/config",
    "/adminapi/promotion/promotion",
    "/adminapi/promotion/coupon",
    "/adminapi/promotion/seckill",
    "/adminapi/promotion/productPromotion",
    "/adminapi/promotion/timeDiscount",
    "/adminapi/promotion/groupon",
    "/adminapi/promotion/productGift",
    "/adminapi/product/eCard",
    "/adminapi/product/eCardGroup",
    "/adminapi/promotion/giftCards",
    "/adminapi/promotion/giftCardGroups",
    "/adminapi/vendor/product/platform",
    "/adminapi/finance/refundApply",
    "/adminapi/salesman/product",
    "/adminapi/o2o/storeProduct",
    "/adminapi/o2o/productOrg",
];

/// 只读域内放行的治理动作（精确路径 → 动作名，照 v6 ALLOWED_ACTIONS）。
pub const ALLOWED_ACTIONS: &[(&str, &str)] = &[
    ("/adminapi/product/product/updateField", "productStatus"),
    ("/adminapi/product/product/saleStatus", "productSaleStatus"),
    ("/adminapi/product/product/audit", "productAudit"),
    ("/adminapi/product/product/auditAgain", "productAuditAgain"),
    ("/adminapi/product/product/auditQueue/audit", "productAudit"),
    ("/adminapi/product/product/auditQueue/batchApprove", "productAuditBatch"),
    ("/adminapi/order/order/saveExportItem", "exportPreference"),
    ("/adminapi/finance/refundApply/audit", "refundAudit"),
    ("/adminapi/finance/refundApply/offlineAudit", "refundOfflineAudit"),
];

/// 越权介入路由（域 → (方法, 路径, 路由写权限)，照 v6 OVERRIDE_ROUTES）。
pub const OVERRIDE_ROUTES: &[(&str, &str, &str, &str)] = &[
    ("product", "POST", "/adminapi/product/product/update", "productModifyManage"),
    ("product", "POST", "/adminapi/product/product/create", "productModifyManage"),
    ("order", "POST", "/adminapi/order/order/setAdminNote", "setAdminNoteManage"),
    ("order", "POST", "/adminapi/order/order/cancelOrder", "cancelOrderManage"),
    ("order", "POST", "/adminapi/order/order/cancelOrderByAdmin", "cancelOrderManage"),
    ("order", "POST", "/adminapi/order/order/cancelDeliver", "orderDeliverManage"),
    ("order", "POST", "/adminapi/order/order/delOrder", "delOrderManage"),
    ("order", "POST", "/adminapi/order/order/modifyMoney", "orderModifyMoneyManage"),
    ("order", "POST", "/adminapi/order/order/modifyConsignee", "orderModifyConsigneeManage"),
    ("order", "POST", "/adminapi/order/order/modifyShipping", "orderModifyShippingManage"),
    ("order", "POST", "/adminapi/order/order/deliver", "orderDeliverManage"),
    ("order", "POST", "/adminapi/order/orderLog/create", "orderLogModifyManage"),
];

/// 本人自助/治理开关白名单（治理下平台账号恒放行）。
pub const SELF_ALLOWLIST: &[(&str, &str)] = &[
    ("POST", "/adminapi/system/profile/password"),
    ("POST", "/adminapi/authority/adminUser/apiToken/generate"),
    ("POST", "/adminapi/authority/adminUser/apiToken/revoke"),
    ("POST", "/adminapi/setting/config/savePlatformMode"),
];

/// 隐藏域 GET 例外（照 v6：客服语音播报列表、商品批量导出）。
pub const HIDDEN_GET_EXCEPTIONS: &[&str] = &[
    "/im/conversation/message/receivedList",
    "/adminapi/product/productBatch/productBatchDeal",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Decision {
    Allow,
    Deny,
    /// 需校验越权双权限后放行（路由写权限名）。
    OverrideCheck(&'static str),
    /// 需校验受限请求体后放行（动作名）。
    AllowedActionCheck(&'static str),
}

fn matches_prefix(path: &str, prefixes: &[&str]) -> bool {
    prefixes
        .iter()
        .any(|p| path == *p || path.starts_with(&format!("{p}/")))
}

fn is_read_method(method: &str) -> bool {
    matches!(method, "GET" | "HEAD" | "OPTIONS")
}

/// 纯判定（不含模式/身份/权限/请求体）：治理开 + 平台账号时调用。
#[must_use]
pub fn classify(method: &str, path: &str, override_domain: Option<&str>) -> Decision {
    if let Some(domain) = override_domain {
        return OVERRIDE_ROUTES
            .iter()
            .find(|(d, m, p, _)| *d == domain && *m == method && *p == path)
            .map_or(Decision::Deny, |(_, _, _, perm)| {
                Decision::OverrideCheck(perm)
            });
    }
    if SELF_ALLOWLIST.iter().any(|(m, p)| *m == method && *p == path) {
        return Decision::Allow;
    }
    if matches_prefix(path, HIDDEN_ROUTES) {
        if method == "GET" && HIDDEN_GET_EXCEPTIONS.contains(&path) {
            return Decision::Allow;
        }
        return Decision::Deny;
    }
    if !matches_prefix(path, READ_ONLY_ROUTES) {
        return Decision::Allow;
    }
    if is_read_method(method) {
        return Decision::Allow;
    }
    if method == "POST" {
        if let Some((_, action)) = ALLOWED_ACTIONS.iter().find(|(p, _)| *p == path) {
            return Decision::AllowedActionCheck(action);
        }
        // 照 v6：平台禁用促销是治理动作。
        if path == "/adminapi/promotion/promotion/platformDisable" {
            return Decision::Allow;
        }
    }
    Decision::Deny
}

/// 受限请求体校验（照 v6 allowedBody 键集口径，防借治理动作夹带改字段）。
#[must_use]
pub fn allowed_body(action: &str, body: &[u8]) -> bool {
    let Ok(value) = serde_json::from_slice::<serde_json::Value>(body) else {
        return false;
    };
    let Some(obj) = value.as_object() else {
        return false;
    };
    let keys_ok = |allowed: &[&str]| obj.keys().all(|k| allowed.contains(&k.as_str()));
    let positive_id = |field: &str| {
        obj.get(field)
            .and_then(serde_json::Value::as_i64)
            .is_some_and(|v| v > 0)
    };
    match action {
        "productStatus" => {
            keys_ok(&["id", "field", "val"])
                && positive_id("id")
                && obj.get("field").and_then(serde_json::Value::as_str) == Some("productStatus")
                && obj.get("val").and_then(serde_json::Value::as_i64) == Some(0)
        }
        "productAuditAgain" => keys_ok(&["id"]) && positive_id("id"),
        "productAudit" => {
            keys_ok(&["id", "checkStatus", "checkReason"])
                && positive_id("id")
                && matches!(
                    obj.get("checkStatus").and_then(serde_json::Value::as_i64),
                    Some(1 | 2)
                )
        }
        "productAuditBatch" => {
            keys_ok(&["ids"])
                && obj
                    .get("ids")
                    .and_then(serde_json::Value::as_array)
                    .is_some_and(|a| {
                        !a.is_empty()
                            && a.len() <= 100
                            && a.iter().all(|v| v.as_i64().is_some_and(|n| n > 0))
                    })
        }
        "productSaleStatus" => {
            keys_ok(&["productId", "shopId", "saleStatus", "saleBanTime", "saleRecoverTime"])
                && positive_id("productId")
                && matches!(
                    obj.get("saleStatus").and_then(serde_json::Value::as_i64),
                    Some(0 | 1)
                )
        }
        "exportPreference" => {
            keys_ok(&["exportItem"])
                && obj
                    .get("exportItem")
                    .and_then(serde_json::Value::as_str)
                    .is_some_and(|s| !s.trim().is_empty())
        }
        "refundAudit" => {
            keys_ok(&[
                "refundId",
                "refundStatus",
                "refundNote",
                "onlineBalance",
                "offlineBalance",
                "paymentVoucher",
                "refundBalance",
                "creditRefundAmount",
                "systemAutoRefund",
            ]) && positive_id("refundId")
        }
        "refundOfflineAudit" => {
            keys_ok(&["refundId", "refundNote", "paymentVoucher"]) && positive_id("refundId")
        }
        _ => false,
    }
}

/// 中间件状态：模式读取 + 越权权限 + 拒绝留痕。
#[derive(Clone)]
pub struct GovernGuardState {
    pub pool: sqlx::PgPool,
    pub permission: Arc<PermissionService>,
    pub admin_log: Arc<AdminLogService>,
}

fn denied() -> Response {
    (
        StatusCode::FORBIDDEN,
        Json(ApiResponse::<()>::fail(403, GOVERN_DENIED_MSG)),
    )
        .into_response()
}

async fn deny_with_audit(
    state: &GovernGuardState,
    auth: &AuthUser,
    method: &str,
    path: &str,
    reason: &str,
) -> Response {
    // 留痕 best-effort：日志失败不改变拒绝结果。
    let info = format!("平台治理模式拦截写操作: {method} {path}（{reason}）");
    if let Err(e) = state
        .admin_log
        .record_log(auth.id, "platform", 0, &info, None, None)
        .await
    {
        tracing::warn!("治理拦截留痕失败: admin_id={} path={path} err={e}", auth.id);
    }
    denied()
}

/// 治理写拦截中间件（挂权限 enforce 内层，见模块头）。
pub async fn enforce_govern(
    State(state): State<GovernGuardState>,
    req: Request,
    next: Next,
) -> Response {
    let method = req.method().as_str().to_string();
    let path = req
        .extensions()
        .get::<axum::extract::OriginalUri>()
        .map(|o| o.0.path().to_string())
        .unwrap_or_else(|| req.uri().path().to_string());
    let override_domain = req
        .headers()
        .get(OVERRIDE_HEADER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let Some(auth) = req.extensions().get::<AuthUser>().cloned() else {
        return next.run(req).await;
    };
    let effective = platform_mode::load_effective(&state.pool).await;
    let govern = platform_mode::is_govern(&effective);
    // 非治理/非平台：仅伪造越权头拒绝，其余照常。
    if !govern || !auth.is_platform() {
        if override_domain.is_some() {
            return deny_with_audit(&state, &auth, &method, &path, "非治理越权头").await;
        }
        return next.run(req).await;
    }
    match classify(&method, &path, override_domain.as_deref()) {
        Decision::Allow => next.run(req).await,
        Decision::Deny => {
            deny_with_audit(&state, &auth, &method, &path, "隐藏/只读域写拦截").await
        }
        Decision::OverrideCheck(route_perm) => {
            let ok = state
                .permission
                .check_scoped(auth.id, auth.shop_id, &[OVERRIDE_PERMISSION])
                .await
                .unwrap_or(false)
                && state
                    .permission
                    .check_scoped(auth.id, auth.shop_id, &[route_perm])
                    .await
                    .unwrap_or(false);
            if ok {
                next.run(req).await
            } else {
                deny_with_audit(&state, &auth, &method, &path, "越权介入权限不足").await
            }
        }
        Decision::AllowedActionCheck(action) => {
            // 受限体校验需缓冲请求体（精确路径小体，64KB 上限）。
            let (parts, body) = req.into_parts();
            let Ok(bytes) = axum::body::to_bytes(body, 64 * 1024).await else {
                return deny_with_audit(&state, &auth, &method, &path, "治理动作请求体超限")
                    .await;
            };
            if !allowed_body(action, &bytes) {
                return deny_with_audit(&state, &auth, &method, &path, "治理动作请求体不合规")
                    .await;
            }
            next.run(Request::from_parts(parts, Body::from(bytes))).await
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 四象限：治理开（本判定）× 写/读 × 白名单。
    #[test]
    fn govern_quadrants() {
        // 只读域：读放行、写拒绝
        assert_eq!(classify("GET", "/adminapi/product/product/list", None), Decision::Allow);
        assert_eq!(classify("POST", "/adminapi/product/product/update", None), Decision::Deny);
        assert_eq!(classify("POST", "/adminapi/order/order/deliver", None), Decision::Deny);
        // 隐藏域：读写全拒，GET 例外放行
        assert_eq!(classify("GET", "/adminapi/pos/list", None), Decision::Deny);
        assert_eq!(classify("POST", "/im/conversation/send", None), Decision::Deny);
        assert_eq!(
            classify("GET", "/im/conversation/message/receivedList", None),
            Decision::Allow
        );
        // 非经营域写放行（设置/权限/治理开关/本人自助）
        assert_eq!(classify("POST", "/adminapi/setting/config/saveBase", None), Decision::Allow);
        assert_eq!(
            classify("POST", "/adminapi/setting/config/savePlatformMode", None),
            Decision::Allow
        );
        assert_eq!(classify("POST", "/adminapi/system/profile/password", None), Decision::Allow);
        // 前缀边界：相似路径不误伤
        assert_eq!(classify("POST", "/adminapi/product/productGroupX/save", None), Decision::Allow);
    }

    #[test]
    fn override_routes_need_domain_match() {
        assert_eq!(
            classify("POST", "/adminapi/order/order/deliver", Some("order")),
            Decision::OverrideCheck("orderDeliverManage")
        );
        assert_eq!(
            classify("POST", "/adminapi/order/order/deliver", Some("product")),
            Decision::Deny
        );
        assert_eq!(
            classify("POST", "/adminapi/order/order/shipAll", Some("order")),
            Decision::Deny
        );
    }

    #[test]
    fn allowed_actions_body_guard() {
        assert_eq!(
            classify("POST", "/adminapi/finance/refundApply/audit", None),
            Decision::AllowedActionCheck("refundAudit")
        );
        assert!(allowed_body("refundAudit", br#"{"refundId":1,"refundStatus":1}"#));
        // 夹带字段拒绝
        assert!(!allowed_body(
            "refundAudit",
            br#"{"refundId":1,"shopId":9}"#
        ));
        // 下架动作只许 val=0
        assert!(allowed_body(
            "productStatus",
            br#"{"id":1,"field":"productStatus","val":0}"#
        ));
        assert!(!allowed_body(
            "productStatus",
            br#"{"id":1,"field":"productStatus","val":1}"#
        ));
        assert!(!allowed_body("productAudit", b"not-json"));
    }
}
