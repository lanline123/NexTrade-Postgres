#!/usr/bin/env python3
"""管理端权限登记生成器（FIX1 恢复生成链）。

扫描 admin crate 实际 `.route()` 注册（protected 面：routes/ + root/im +
lib.rs 受保护路由），与既有 generated_permissions.rs 对账，为未登记端点
生成 supplemental_permissions.rs。推断口径（同域既有权限优先）：
  1. 显式覆盖表 OVERRIDES（审计点名敏感域，人工核定）；
  2. setting/config：GET=config，POST 保存=uploadFileModifyManage
     （与既有支付/凭据保存口径一致）；
  3. 同控制器（路径前三段）既有登记的权限并集（读端点剔除
     Modify/Update/Delete/Batch 类写权限后仍有剩余则用剩余）；
  4. authority 种子中存在的 `<控制器>Manage`；
  5. 新建 `<控制器>Manage`（迁移种子补 authority 节点，见
     --emit-authority-seed）。
白名单 ALLOWLIST：登录/健康等匿名面与本人自助面（改密、mineDetail、
apiToken 自助、getAuthority 菜单树等），中间件默认拒绝时放行。
新端点准入：新增路由后重跑本脚本；CI 对账测试
（permissions::tests::all_protected_routes_registered）未登记即红。
"""
import collections
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ADMIN = os.path.join(ROOT, "rust/crates/api/admin/src")
OUT = os.path.join(ADMIN, "support/supplemental_permissions.rs")

ALLOWLIST = {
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
    ("GET", "/adminapi/authority/adminUser/twoFactor/status"),
    ("GET", "/adminapi/authority/adminUser/twoFactor/switches"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/backupCodes/regenerate"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/disable"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/enable"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/setup"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/stepUp"),
    ("POST", "/adminapi/authority/adminUser/twoFactor/switches"),
    ("GET", "/adminapi/common/csrf/create"),
}

# 审计点名敏感域显式覆盖：(method,path) 或 ("*",path) / ("PREFIX",prefix)
OVERRIDES = [
    ("GET", "/adminapi/promotion/activityNotes", ["productPromotionModifyManage"]),
    ("POST", "/adminapi/promotion/activityNotes", ["productPromotionModifyManage"]),
    ("GET", "/adminapi/setting/config/invoiceSettings", ["config", "configManage"]),
    ("POST", "/adminapi/setting/config/saveInvoiceSettings", ["saveSettingShoppingManage"]),
    # FIX 合并对账：AI 接待配置 + FIX2-B 新端点显式登记
    ("GET", "/im/aiKefu/receptionConfig", ["kefuManage", "kefuSystemSetting"]),
    ("POST", "/im/aiKefu/receptionConfig", ["kefuManage", "kefuSystemSetting"]),
    ("GET", "/adminapi/o2o/sfDelivery/orderStatus", ["sfDeliveryManage"]),
    ("GET", "/adminapi/o2o/rescheduleLog/list", ["orderManage"]),
    ("POST", "/adminapi/supplyChain/supplierProduct/skuPurchase", ["supplierProductManage"]),
    # 易支付/码支付/当面付凭据：与既有支付渠道保存同口径
    ("PREFIX", "/adminapi/setting/config/epaySettings", ["config"]),
    ("PREFIX", "/adminapi/setting/config/saveEpay", ["uploadFileModifyManage"]),
    ("PREFIX", "/adminapi/setting/config/codepaySettings", ["config"]),
    ("PREFIX", "/adminapi/setting/config/saveCodepay", ["uploadFileModifyManage"]),
    ("PREFIX", "/adminapi/setting/config/alipayF2fSettings", ["config"]),
    ("PREFIX", "/adminapi/setting/config/saveAlipayF2f", ["uploadFileModifyManage"]),
    ("PREFIX", "/adminapi/setting/config/savePlatformMode", ["configManage"]),
    ("PREFIX", "/adminapi/setting/config/platformModeSettings", ["config"]),
    ("PREFIX", "/adminapi/setting/config/saveSystemMode", ["configManage"]),
    ("PREFIX", "/adminapi/setting/config/systemModeSettings", ["config"]),
    ("PREFIX", "/adminapi/setting/config/saveAccountSecurity", ["configManage"]),
    ("PREFIX", "/adminapi/setting/config/accountSecuritySettings", ["config"]),
    # AI 全域
    ("PREFIX", "/adminapi/ai/channels", ["aiManage"]),
    ("PREFIX", "/adminapi/ai/usage", ["aiManage"]),
    ("PREFIX", "/adminapi/ai/guide", ["aiManage"]),
    ("PREFIX", "/adminapi/ai/mcp/settings", ["aiManage"]),
    ("PREFIX", "/adminapi/ai/mcp/approvals", ["aiManage"]),
    ("PREFIX", "/adminapi/ai/mcp/logs", ["aiManage"]),
    ("PREFIX", "/adminapi/ai/chat", ["aiManage"]),
    ("PREFIX", "/adminapi/ai/conversations", ["aiManage"]),
    # 发票
    ("POST", "/adminapi/finance/orderInvoice/autoIssue", ["orderInvoiceUpdateManage"]),
    ("POST", "/adminapi/finance/orderInvoice/toManual", ["orderInvoiceUpdateManage"]),
    ("POST", "/adminapi/finance/orderInvoice/recall", ["orderInvoiceUpdateManage"]),
    ("GET", "/adminapi/finance/orderInvoice/list", ["orderInvoiceManage"]),
    ("GET", "/adminapi/finance/orderInvoice/detail", ["orderInvoiceManage"]),
    # 批发设置
    ("GET", "/adminapi/wholesale/setting/get", ["wholesaleSettingManage"]),
    ("POST", "/adminapi/wholesale/setting/save", ["wholesaleSettingSaveManage"]),
    ("GET", "/adminapi/wholesale/setting/shopSwitch", ["wholesaleSettingManage"]),
    ("POST", "/adminapi/wholesale/setting/shopSwitch/save", ["wholesaleSettingSaveManage"]),
    # 线下支付五端点（作用域隔离另见 offline_claim）
    ("PREFIX", "/adminapi/order/offlinePaymentClaim", ["offlinePaymentClaimManage"]),
    # SEO 收录检查（v6 seoSettingManage）
    ("PREFIX", "/adminapi/setting/seo", ["seoSettingManage"]),
    # 语言/币种整域
    ("PREFIX", "/adminapi/lang/", ["languagesListManage"]),
    # 分销业绩导出
    ("GET", "/adminapi/salesman/order/export", ["salesmanDetailedManage", "salesmanSettlementManage"]),
    ("GET", "/adminapi/salesman/order/list", ["salesmanDetailedManage", "salesmanManage"]),
    # 顺丰同城 / 同城起送价平台配置
    ("PREFIX", "/adminapi/o2o/sfDelivery/savePlatformConfig", ["configManage"]),
    ("PREFIX", "/adminapi/o2o/sfDelivery/getPlatformConfig", ["config"]),
    ("PREFIX", "/adminapi/o2o/sfDelivery", ["sfDeliveryManage"]),
    ("PREFIX", "/adminapi/o2o/intraCityDelivery/platformConfig/saveConfig", ["configManage"]),
    ("PREFIX", "/adminapi/o2o/intraCityDelivery/platformConfig/getConfig", ["config"]),
    # IM / AI 客服（根级路由，FIX1 起挂权限中间件）
    ("PREFIX", "/im/aiKefu/record/", ["aiReceptionRecord", "kefuManage"]),
    ("PREFIX", "/im/aiKefu/knowledge", ["kefuManage", "kefuSystemSetting"]),
    ("PREFIX", "/im/aiKefu", ["kefuWorkbench", "kefuManage"]),
    ("PREFIX", "/im/conversation/message/translate", ["kefuWorkbench", "kefuManage"]),
    ("PREFIX", "/im/config", ["kefuSystemSetting", "kefuManage"]),
    ("PREFIX", "/im/conversation", ["kefuWorkbench", "kefuManage", "kefuHistoryList"]),
    ("PREFIX", "/im/servant", ["kefuWorkbench", "kefuManage"]),
]

WRITE_HINT = re.compile(r"(Modify|Update|Delete|Del|Batch|Save|Create|Audit|Settlement)Manage$|ModifyManage$")


def scan_routes():
    routes = {}
    for dp, _, fs in os.walk(ADMIN):
        for f in fs:
            if not f.endswith(".rs"):
                continue
            p = os.path.join(dp, f)
            rel = os.path.relpath(p, ADMIN).replace(os.sep, "/")
            if "generated_permissions" in rel or "supplemental_permissions" in rel:
                continue
            s = open(p, errors="ignore").read()
            for m in re.finditer(r'\.route\(\s*"([^"]+)"\s*,\s*([a-z_]+)\s*\(', s):
                path, meth = m.group(1), m.group(2).upper()
                if meth not in ("GET", "POST", "PUT", "DELETE", "PATCH"):
                    continue
                tail = s[m.end():m.end() + 300].split(".route(")[0]
                methods = [meth] + [c.group(1).upper() for c in
                                    re.finditer(r'\)\s*\.(get|post|put|delete|patch)\s*\(', tail)]
                fns = list(re.finditer(r'pub fn (\w+)', s[:m.start()]))
                ctx = fns[-1].group(1) if fns else "?"
                if ctx == "public_routes":
                    continue
                if rel == "lib.rs" and path in ("/health", "/version", "/metrics", "/ws"):
                    continue  # 顶层匿名/探活面，不挂权限中间件
                prefix = "/adminapi" if rel.startswith("routes/") or rel == "lib.rs" else ""
                full = prefix + path if path.startswith("/") else prefix + "/" + path
                if full.startswith("/img/") or full.startswith("/video/") or full.startswith("/app/"):
                    continue  # root_public 静态文件面
                for mm in methods:
                    routes.setdefault((mm, full), rel)
    return routes


def existing_perms():
    s = open(os.path.join(ADMIN, "support/generated_permissions.rs")).read()
    perms = {}
    for m in re.finditer(r'\(\s*"(GET|POST|PUT|DELETE|PATCH)"\s*,\s*"(/[^"]+)"\s*,\s*&\[([^\]]*)\]', s):
        perms[(m.group(1), m.group(2))] = re.findall(r'"([^"]+)"', m.group(3))
    return perms


def authority_names():
    seed = os.path.join(ROOT, "rust/deploy/pg-baseline/seed.sql")
    names = set()
    if os.path.exists(seed):
        s = open(seed, errors="ignore").read()
        m = re.search(r'INSERT INTO "authority" \(([^)]*)\) VALUES (.*?);\n', s, re.S)
        if m:
            names |= set(re.findall(r"\(\d+,'([^']+)'", m.group(2)))
            names |= set(re.findall(r'"auth_sn":"([^"]+)"', m.group(2)))
    return names


def controller(path):
    parts = path.strip("/").split("/")
    return "/".join(parts[:3]) if len(parts) >= 3 else path


def infer(method, path, perms, auth_names):
    for om, op, req in OVERRIDES:
        if om == "PREFIX" and path.startswith(op):
            return req, "override"
        if om == method and op == path:
            return req, "override"
    if path.startswith("/adminapi/setting/config/"):
        return (["config"] if method == "GET" else ["uploadFileModifyManage"]), "config-rule"
    seg = path.strip("/").split("/")
    stem = seg[2] if len(seg) > 2 else seg[-1]
    cand = stem + "Manage"
    if cand in auth_names:
        return [cand], "authority-seed"
    ctrl = controller(path)
    siblings = []
    for (m, p), req in perms.items():
        if controller(p) == ctrl:
            siblings.extend(req)
    # 仅采纳与控制器同词干的同域权限，避免 merchant/shop 误挂 vendorSetting 类
    siblings = sorted({x for x in siblings if stem.lower() in x.lower()})
    if siblings:
        if method == "GET":
            read = [x for x in siblings if not WRITE_HINT.search(x)]
            if read:
                return read, "sibling-read"
        return siblings, "sibling"
    return [cand], "new-authority"


def main():
    routes = scan_routes()
    perms = existing_perms()
    auth_names = authority_names()
    missing = {k: v for k, v in routes.items() if k not in perms and k not in ALLOWLIST}
    stats = collections.Counter()
    rows = []
    new_names = set()
    for (method, path) in sorted(missing):
        req, how = infer(method, path, perms, auth_names)
        stats[how] += 1
        rows.append((method, path, req))
        for r in req:
            if r not in auth_names:
                new_names.add(r)
    print(f"routes={len(routes)} existing={len(perms)} allowlist={len(ALLOWLIST)} supplemental={len(rows)}")
    print("inference:", dict(stats))
    print("new authority names:", len(new_names), sorted(new_names))
    if "--check" in sys.argv:
        return
    lines = [
        "//! 管理端权限登记补充表（FIX1，由 `tools/compat/gen_admin_permissions.py` 生成）。",
        "//!",
        "//! 既有 `generated_permissions.rs` 生成链断裂后新端点未登记、中间件查不到",
        "//! 即放行（任意已登录管理员可调用）。本表按同域既有权限推断补齐全部",
        "//! 受保护端点；审计点名敏感域（支付凭据/AI/发票/批发/线下/SEO/语言/",
        "//! 分销导出/顺丰/治理/IM）为显式覆盖。新增端点后重跑生成脚本，",
        "//! 对账测试未登记即红。白名单（登录/本人自助）见 `permissions.rs`。",
        "",
        "/// `(method, path_pattern, required_permissions[: any-of])`。",
        "pub static SUPPLEMENTAL_PERMISSIONS: &[(&str, &str, &[&str])] = &[",
    ]
    for method, path, req in rows:
        req_s = ", ".join(f'"{r}"' for r in req)
        lines.append(f'    ("{method}", "{path}", &[{req_s}]),')
    lines.append("];")
    lines.append("")
    open(OUT, "w").write("\n".join(lines))
    print("wrote", OUT)
    if "--emit-authority-seed" in sys.argv:
        for name in sorted(new_names):
            print(name)


if __name__ == "__main__":
    main()
