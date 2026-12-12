//! 管理端方法级权限中间件（契约权限自动挂载）。
//!
//! 必须在 `require_auth` 之后执行（依赖 `Extension<AuthUser>`）。
//! 所需权限来自 [`super::generated_permissions`] + FIX1 补充登记
//! [`super::supplemental_permissions`]。FIX1 前查不到条目即放行，新端点
//! 默认裸奔；现改为**默认拒绝**：仅白名单（登录/本人自助面）无登记放行，
//! 其余未登记端点一律 403 并告警。新端点准入：重跑
//! `tools/compat/gen_admin_permissions.py` 登记，对账测试未登记即红。
//!
//! 拒绝响应：HTTP 403 + `{"code":1001,"msg":...}`。已登记端点权限
//! 不足时照 v6 `AuthorizationDeniedMessageResolver` 点名所需权限
//! （中文菜单路径/操作名，见 `PermissionService::denied_message`，
//! 不回权限码）；未登记默认拒绝与无身份仍回 Java
//! `JwtAccessDeniedHandler` 的「参数校验异常」，不泄漏登记口径。
//! 判定序不变：本层在治理写拦截（R3）外层，无权限者先吃本层 403。
use std::sync::Arc;

use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;

use nextrade_core::error::ApiResponse;
use nextrade_security::web::AuthUser;
use nextrade_services::identity::permission::PermissionService;

use super::{generated_permissions, supplemental_permissions};

/// 权限校验中间件。
pub async fn enforce(
    State(permission): State<Arc<PermissionService>>,
    req: Request,
    next: Next,
) -> Response {
    let method = req.method().as_str().to_string();
    // 嵌套路由（`.nest("/adminapi", ...)`）内 `req.uri()` 是去掉前缀的路径，
    // 权限表使用契约完整路径，必须优先取 `OriginalUri`。
    let path = req
        .extensions()
        .get::<axum::extract::OriginalUri>()
        .map(|o| o.0.path().to_string())
        .unwrap_or_else(|| req.uri().path().to_string());
    let required = required_permissions(&method, &path);
    let Some(required) = required else {
        if is_allowlisted(&method, &path) {
            return next.run(req).await;
        }
        tracing::warn!("权限未登记默认拒绝: {method} {path}");
        return denied();
    };
    let Some((admin_id, shop_scope)) = req
        .extensions()
        .get::<AuthUser>()
        .map(|u| (u.id, u.shop_id))
    else {
        return denied();
    };
    // 店铺型账号的权限源包含其店铺绑定/角色（与选店 choose 同口径），
    // 按令牌携带的店铺作用域解析；平台账号 shop_id 为空/0，不受影响。
    match permission.check_scoped(admin_id, shop_scope, required).await {
        Ok(true) => next.run(req).await,
        // 点名所需权限（中文名优先，目录查不到回「尚未配置」口径）。
        Ok(false) => denied_with(permission.denied_message(required).await),
        Err(e) => {
            tracing::warn!("权限校验失败: admin_id={admin_id} path={path} err={e}");
            denied()
        }
    }
}


/// 白名单：匿名面（实际不挂本中间件，防御性保留）与本人自助面。
/// 新增白名单须评审：仅限「只操作本人账号/菜单树」类端点。
pub const ALLOWLIST: &[(&str, &str)] = &[
    ("POST", "/adminapi/login/signin"),
    ("POST", "/adminapi/login/mobileSignin"),
    ("POST", "/adminapi/login/sendMobileCode"),
    ("POST", "/adminapi/login/refresh"),
    ("GET", "/adminapi/health"),
    ("POST", "/adminapi/system/profile/password"),
    ("GET", "/adminapi/authority/adminUser/mineDetail"),
    ("GET", "/adminapi/authority/adminUser/getCode"),
    ("GET", "/adminapi/authority/adminUser/apiToken/list"),
    ("POST", "/adminapi/authority/adminUser/apiToken/generate"),
    ("POST", "/adminapi/authority/adminUser/apiToken/revoke"),
    ("GET", "/adminapi/authority/authority/getAllAuthority"),
    ("GET", "/adminapi/authority/authority/getAuthority"),
    ("GET", "/adminapi/authority/authority/getAuthorityParentName"),
    // 本人双因素自助 + 表单令牌（只操作本人账号，FIX 合并对账补白名单）
    ("GET", "/adminapi/authority/adminUser/twoFactor/status"),
    ("GET", "/adminapi/authority/adminUser/twoFactor/switches"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/backupCodes/regenerate"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/disable"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/enable"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/setup"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/stepUp"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/switches"),
    ("GET", "/adminapi/common/csrf/create"),
];

#[must_use]
pub fn is_allowlisted(method: &str, path: &str) -> bool {
    ALLOWLIST.iter().any(|(m, p)| *m == method && *p == path)
}

/// 既有生成表 + FIX1 补充登记合并查询。
#[must_use]
pub fn required_permissions(method: &str, path: &str) -> Option<&'static [&'static str]> {
    if let Some(req) = generated_permissions::required(method, path) {
        return Some(req);
    }
    supplemental_permissions::SUPPLEMENTAL_PERMISSIONS
        .iter()
        .find(|(m, p, _)| *m == method && generated_permissions::path_matches(p, path))
        .map(|(_, _, perms)| *perms)
}

/// Java `JwtAccessDeniedHandler`：403 + code 1001（未登记/无身份/校验
/// 异常的通用拒绝，不点名、不泄漏登记与治理口径）。
fn denied() -> Response {
    denied_with("参数校验异常".to_string())
}

/// 权限不足点名拒绝：403 + code 1001 + 点名文案（前端 api 层把
/// `msg` 原样抛为 Error 提示，见 admin-semi `api.ts`）。
fn denied_with(msg: String) -> Response {
    (
        StatusCode::FORBIDDEN,
        Json(ApiResponse::<()>::fail(1001, msg)),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn denied_body_matches_java() {
        let resp = denied();
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
        // 点名拒绝同为 403（文案组装单测在 services::identity::permission）。
        let named = denied_with(
            "权限不足：当前账号没有「商品 / 商品审核」权限，请联系管理员在角色权限中开通"
                .to_string(),
        );
        assert_eq!(named.status(), StatusCode::FORBIDDEN);
    }

    #[test]
    fn permission_table_lookup_consistent() {
        assert!(
            generated_permissions::required("GET", "/adminapi/authority/adminRole/list").is_some()
        );
        assert!(generated_permissions::required("POST", "/adminapi/login/signin").is_none());
        // FIX1 审计点名敏感端点必须有登记
        for (m, p) in [
            ("POST", "/adminapi/setting/config/saveEpay"),
            ("POST", "/adminapi/setting/config/saveCodepay"),
            ("POST", "/adminapi/setting/config/saveAlipayF2f"),
            ("POST", "/adminapi/ai/channels"),
            ("POST", "/adminapi/finance/orderInvoice/autoIssue"),
            ("POST", "/adminapi/finance/orderInvoice/toManual"),
            ("POST", "/adminapi/wholesale/setting/save"),
            ("POST", "/adminapi/order/offlinePaymentClaim/audit"),
            ("POST", "/adminapi/order/offlinePaymentClaim/register"),
            ("GET", "/adminapi/setting/seo/indexing"),
            ("GET", "/adminapi/salesman/order/export"),
            ("POST", "/adminapi/lang/translations/update"),
            ("POST", "/adminapi/o2o/sfDelivery/callRider"),
            ("POST", "/adminapi/setting/config/savePlatformMode"),
            ("POST", "/im/aiKefu/suggest"),
            ("POST", "/im/aiKefu/knowledge/save"),
        ] {
            assert!(required_permissions(m, p).is_some(), "未登记: {m} {p}");
        }
        assert!(is_allowlisted("POST", "/adminapi/login/signin"));
        assert!(!is_allowlisted("POST", "/adminapi/setting/config/saveEpay"));
        // FIX2-A（审计 a1 §5③）：退运费审核/金财自动开票三端点须在
        // 生成表登记具体权限（与 supplemental 去重后单一登记源一致），
        // 不得落入未登记默认拒绝、更不得无条目放行。
        for (path, perm) in [
            ("/adminapi/order/aftersales/auditShippingRefund", "aftersalesModifyManage"),
            ("/adminapi/finance/orderInvoice/autoIssue", "orderInvoiceUpdateManage"),
            ("/adminapi/finance/orderInvoice/toManual", "orderInvoiceUpdateManage"),
        ] {
            let required = generated_permissions::required("POST", path)
                .unwrap_or_else(|| panic!("{path} 未登记权限"));
            assert!(required.contains(&perm), "{path} 应要求 {perm}");
            assert_eq!(required_permissions("POST", path), Some(required));
        }
    }

    /// 新端点准入对账：implemented_routes 声明的受保护端点必须已登记
    /// 或在白名单。新增路由未跑 gen_admin_permissions.py 登记即红。
    /// 声明路径含契约别名（/api/... 旧前缀），仅核 /adminapi 与 /im 面；
    /// 路径参数以占位段匹配登记表 {param}。
    #[test]
    fn all_protected_routes_registered() {
        // 匿名面（public_routes，不挂本中间件）声明路由豁免
        const PUBLIC_EXEMPT: &[(&str, &str)] = &[
            ("POST", "/adminapi/ai/mcp"),
            ("GET", "/adminapi/wechat/autoReply/loginSuccess"),
            ("POST", "/adminapi/wechat/autoReply/loginSuccess/save"),
            ("POST", "/adminapi/user/shopMember/importErrorData"),
        ];
        let mut missing = Vec::new();
        for doc in crate::implemented_routes() {
            if !(doc.path.starts_with("/adminapi/") || doc.path.starts_with("/im/")) {
                continue;
            }
            if is_allowlisted(&doc.method, &doc.path)
                || PUBLIC_EXEMPT
                    .iter()
                    .any(|(m, p)| *m == doc.method && *p == doc.path)
            {
                continue;
            }
            if required_permissions(&doc.method, &doc.path).is_none() {
                missing.push(format!("{} {}", doc.method, doc.path));
            }
        }
        missing.sort();
        missing.dedup();
        assert!(
            missing.is_empty(),
            "未登记权限端点 {} 条（重跑 tools/compat/gen_admin_permissions.py）:\n{}",
            missing.len(),
            missing.join("\n")
        );
    }
}
