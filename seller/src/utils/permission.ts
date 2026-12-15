import { useUserStore } from "@/store/user";
import { useConfigStore } from "@/store/config";
import { useAuthorityStore } from "@/store/authority";
import { TOKEN_KEY, IDENTITY_READY_KEY, SHOP_ID_KEY } from "@/utils/storage";

// 免登录白名单 4 页
export const whiteList = [
    "/pages/login/index",
    "/pages/login/selectShop",
    "/pages/404",
    "/pages/webviewPage/index",
    // 服务不可用提示页（我方新增）：接口挂时免登录可达
    "/pages/serviceUnavailable/index"
];

// 10 页 authoritySn 权限门（任一命中放行）
export const pageAuthMap: Record<string, string | string[]> = {
    "/pages/order/index": ["orderManagement", "orderManage", "aftersaleManagement", "aftersalesManage"],
    "/pages/product/index": ["commodityManage", "productManage"],
    "/pages/product/edit": ["commodityManage", "productManage"],
    "/pages/marketing/index": [
        "promotion",
        "promotionOverview",
        "couponManage",
        "seckillManage",
        "fullReductionManage",
        "rewardGiftManage",
        "limitdiscountManage",
        "grouponPromotionManage",
        "productGiftManage",
        "eCardManage",
        "giftCardManage"
    ],
    "/pages/coupon/list": "couponManage",
    "/pages/shippingTemplate/list": ["shippingTplManage", "shopShippingTplManage"],
    "/pages/dataCenter/index": "consoleManage",
    "/pages/order/verify/index": "orderManage",
    "/pages/address/list": ["logisticsManage", "shopShipReceiveInfoManage"],
    "/pages/address/edit": ["logisticsManage", "shopShipReceiveInfoManage"]
};

function normalizePath(url: string): string {
    let path = url;
    if (path.includes("?")) path = path.split("?")[0];
    return path;
}

// 启动身份门：无 token 跳登录；有 token 无身份/店铺强制选店
export function checkIdentity(): "guest" | "ready" | "needIdentity" {
    const userStore = useUserStore();
    const hasToken = !(!uni.getStorageSync(TOKEN_KEY) && !userStore.token);
    const route = (() => {
        const pages = getCurrentPages();
        if (pages.length) return pages[pages.length - 1].route || "";
        try {
            const match = (window.location.pathname || "").match(/\/pages\/[\w/-]+/);
            if (match) return match[0].replace(/^\//, "");
        } catch {}
        return "";
    })();
    const path = route ? (route.startsWith("/") ? route : `/${route}`) : "";
    if (!hasToken) {
        if (path !== "/pages/login/index") uni.reLaunch({ url: "/pages/login/index" });
        return "guest";
    }
    if (uni.getStorageSync(IDENTITY_READY_KEY) || uni.getStorageSync(SHOP_ID_KEY)) return "ready";
    if (path !== "/pages/login/selectShop") uni.reLaunch({ url: "/pages/login/selectShop" });
    return "needIdentity";
}

function checkLogin(url: string): boolean {
    const userStore = useUserStore();
    const path = normalizePath(url);
    return !(whiteList.indexOf(path) === -1 && !uni.getStorageSync(TOKEN_KEY) && !userStore.token);
}

function checkPageAuth(url: string): boolean {
    const path = normalizePath(url);
    const auth = pageAuthMap[path];
    if (!auth) return true;
    const authorityStore = useAuthorityStore();
    return Array.isArray(auth) ? authorityStore.hasAnyAuth(auth) : authorityStore.hasAuth(auth);
}

// 导航拦截器：白名单/登录门 + 权限门（照抄原产物主包）
export function installPermissionGuard() {
    const userStore = useUserStore();
    const configStore = useConfigStore();
    ["navigateTo", "redirectTo", "reLaunch", "switchTab"].forEach((method) => {
        uni.addInterceptor(method as any, {
            invoke(options: any) {
                const seoEl = document.getElementById("seo-json-ld");
                if (seoEl) seoEl.remove();
                if (checkLogin(options.url)) {
                    if (checkPageAuth(options.url)) return true;
                    uni.showToast({ title: "无权限", icon: "none" });
                    return false;
                }
                if (
                    configStore.openWechatOauth !== 1 ||
                    configStore.openWechatRegister !== 1 ||
                    (configStore.XClientType !== "miniProgram" && configStore.XClientType !== "wechat")
                ) {
                    uni.setStorageSync("URL", options.url);
                    uni.navigateTo({ url: "/pages/login/index" });
                } else {
                    userStore.setAuthType("wechatLogin");
                }
                return false;
            },
            fail() {}
        });
    });
}
