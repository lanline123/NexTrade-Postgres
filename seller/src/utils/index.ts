import { useConfigStore } from "@/store/config";
import { TOKEN_KEY, ADMIN_TYPE_KEY, SHOP_ID_KEY, SHOP_TYPE_KEY } from "@/utils/storage";

// 商家称谓（原产物 jE）
export const shopWord = (): string => "店铺";

export const isUrl = (value: string): boolean => value.indexOf("http://") !== -1 || value.indexOf("https://") !== -1;

// 静态资源前缀（原产物 aP）
export function staticResource(path: string): string {
    if (isUrl(path)) return path;
    return `https://cdn.tigshop.com/seller/${path}`;
}

// 图片 URL 拼接（原产物 lP，走 config.storageUrl）
export function imageUrl(path?: string): string {
    const configStore = useConfigStore();
    if (!path) return "";
    return path.includes("http") ? path : configStore.storageUrl + path;
}

export function parseArray(value: any): any[] {
    if (Array.isArray(value)) return value;
    if (typeof value === "string" && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) return parsed;
        } catch {}
    }
    return [];
}

export function isWechatBrowser(): boolean {
    return /micromessenger/.test(navigator.userAgent.toLowerCase());
}

// 非移动端判定（原产物 tP：返回 true 表示桌面端）
export function isDesktopBrowser(): boolean {
    const ua = navigator.userAgent.toLowerCase();
    const touch = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 1);
    return !(/android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile|phone|harmonyos|openharmony|hm os|arkweb/i.test(ua) || (isWechatBrowser() && touch));
}

export function currentRoute(): string {
    const pages = getCurrentPages();
    const page = pages[pages.length - 1];
    return page ? page.route || "" : "";
}

export function currentFullPath(): string {
    const pages = getCurrentPages();
    const page: any = pages[pages.length - 1];
    return page?.$page?.fullPath || (page?.route ? `/${page.route}` : "");
}

export function queryRect(selector: string, scope?: any, all = false): Promise<any> {
    return new Promise((resolve) => {
        const query = scope ? uni.createSelectorQuery().in(scope) : uni.createSelectorQuery();
        (all ? query.selectAll(selector) : query.select(selector))
            .boundingClientRect((rect: any) => {
                if (rect) {
                    if (all) resolve(Array.isArray(rect) ? rect : [rect]);
                    else resolve(Array.isArray(rect) ? rect[0] || null : rect);
                } else {
                    resolve(all ? [] : null);
                }
            })
            .exec();
    });
}

const tabBarPaths = ["/pages/index/index", "/pages/order/index", "/pages/product/index", "/pages/message/index", "/pages/marketing/index"];

// 统一跳转（原产物 GE）
export function navigate(options: { url: string; mode?: string; param?: Record<string, any>; success?: () => void; fail?: () => void; complete?: () => void }) {
    let { url, mode = "navigateTo", param, success, fail, complete } = options;
    if (isUrl(url)) {
        window.open(url, "_blank");
        return;
    }
    if (tabBarPaths.includes(url)) mode = "switchTab";
    if (mode !== "switchTab" && param && Object.keys(param).length) {
        url += (uni as any).$u.queryParams(param);
    }
    const callbacks = {
        url,
        success: () => success && success(),
        fail: () => fail && fail(),
        complete: () => complete && complete()
    };
    switch (mode) {
        case "switchTab":
            uni.switchTab(callbacks);
            break;
        case "navigateTo":
            uni.navigateTo(callbacks);
            break;
        case "reLaunch":
            uni.reLaunch(callbacks);
            break;
        case "redirectTo":
            uni.redirectTo(callbacks);
            break;
    }
}

// 经 webviewPage 打开外链（原产物 YE）
export function openWebview(url: string, title?: string) {
    if (!url) {
        uni.showToast({ title: "后台未配置跳转域名", icon: "none" });
        return;
    }
    const titleParam = title ? `&title=${encodeURIComponent(title)}` : "";
    uni.navigateTo({ url: `/pages/webviewPage/index?url=${encodeURIComponent(url)}${titleParam}` });
}

// 商品 H5 链接（原产物 KE）
export function productH5Url(id: number | string): string {
    if (!id) return "";
    const configStore = useConfigStore();
    let base = (configStore.baseInfo.h5Domain || "").replace(/\/$/, "");
    if (!base) {
        const pcDomain = (configStore.baseInfo.pcDomain || "").replace(/\/$/, "");
        if (pcDomain) base = `${pcDomain}/mobile`;
    }
    if (!base) base = `${window.location.origin}/mobile`;
    if (!base) return "";
    const shopId = uni.getStorageSync(SHOP_ID_KEY);
    return `${base}/pages/product/index?id=${id}${shopId ? `&shopId=${shopId}` : ""}`;
}

// PC 后台 SSO 跳转（原产物 XE）
export function openAdminPath(path: string, title?: string) {
    const buildUrl = (target: string): string => {
        const pcDomain = (useConfigStore().baseInfo.pcDomain || "").replace(/\/$/, "");
        let base = pcDomain ? `${pcDomain}/admin` : "";
        if (!base) base = `${window.location.origin}/admin`;
        if (!base || !target) return "";
        const tokenValue = uni.getStorageSync(TOKEN_KEY) || "";
        const adminType = uni.getStorageSync(ADMIN_TYPE_KEY) || "shop";
        const shopId = uni.getStorageSync(SHOP_ID_KEY) || "";
        const separator = target.includes("?") ? "&" : "?";
        const redirect = encodeURIComponent(`${target}${separator}embed=1`);
        return base + "/sso?token=" + encodeURIComponent(tokenValue) + "&adminType=" + encodeURIComponent(adminType) + "&shopId=" + encodeURIComponent(String(shopId)) + "&redirect=" + redirect;
    };
    const url = buildUrl(path);
    if (url) openWebview(url, title);
    else uni.showToast({ title: "后台未配置跳转域名", icon: "none" });
}

function clientBaseUrl(): string {
    const configStore = useConfigStore();
    let base = "";
    if (1 === (configStore.clientDefaultUse || 0)) {
        base = (configStore.baseInfo.h5Domain || "").replace(/\/$/, "");
        if (!base) {
            const pcDomain = (configStore.baseInfo.pcDomain || "").replace(/\/$/, "");
            if (pcDomain) base = `${pcDomain}/mobile`;
        }
        if (!base) base = `${window.location.origin}/mobile`;
    } else {
        base = (configStore.baseInfo.pcDomain || "").replace(/\/$/, "");
        if (!base) base = window.location.origin;
    }
    return base;
}

// 店铺主页（原产物 ZE）
export function openShopHome(title?: string) {
    const shopId = Number(uni.getStorageSync(SHOP_ID_KEY)) || 0;
    const shopType = Number(uni.getStorageSync(SHOP_TYPE_KEY)) || 0;
    const adminType = uni.getStorageSync(ADMIN_TYPE_KEY) || "";
    const base = clientBaseUrl();
    const url = base ? `${base}${shopId > 0 && adminType === "shop" && shopType === 1 ? `/shop/${shopId}` : "/"}` : "";
    if (url) openWebview(url, title);
    else uni.showToast({ title: "后台未配置跳转域名", icon: "none" });
}

// 链接字典（原产物 cP，消费者端残留照抄，seller 路由表中不存在的映射保留原样）
export const linkList = [
    { name: "商城首页", link: "/", url: "/pages/index/index" },
    { name: "分类页面（仅分类）", link: "list", url: "/pages/productCate/index" },
    { name: "限时秒杀", link: "seckill/list", url: "/pages/seckill/list" },
    { name: "购物车", link: "cart", url: "/pages/cart/index" },
    { name: "搜索页面", link: "search", url: "/pages/search/index" },
    { name: "会员首页", link: "member", url: "/pages/member/index" },
    { name: "我的优惠券", link: "member/coupon/list", url: "/pages/coupon/index?type=2" },
    { name: "我的订单", link: "member/order/list", url: "/pages/user/order/list" },
    { name: "待评价订单", link: "member/comment/list", url: "/pages/user/order/list?type=await_comment" },
    { name: "收货地址", link: "member/address/list", url: "/pages/address/list" },
    { name: "退换货", link: "member/return/list", url: "/pages/user/afterSale/list" },
    { name: "账户余额", link: "member/account/detail", url: "/pages/user/account/index" },
    { name: "我的积分", link: "member/point/list", url: "/pages/user/point/detail" },
    { name: "收藏商品", link: "member/collectProduct/list", url: "/pages/user/collectProduct/index" },
    { name: "站内消息", link: "member/userMessage/list", url: "/pages/user/messageLog/index" },
    { name: "发票管理", link: "member/orderInvoice/list", url: "/pages/user/invoiceManagement/index" },
    { name: "账号信息", link: "member/profile/info", url: "/pages/user/profile/index" },
    { name: "账号信息", link: "exchange/list", url: "/pages/exchange/list" },
    { name: "店铺列表", link: "shop/list", url: "/pages/shop/list" },
    { name: "买家秀", link: "buyerShow", url: "/pages/buyerShow/index" },
    { name: "礼品卡兑换", link: "giftCard/exchange", url: "/pages/giftCard/exchange" },
    { name: "留言咨询", link: "member/feedback/list", url: "/pages/user/suggest/index" },
    { name: "拼团", link: "joining/list", url: "/pages/groupon/mylist" },
    { name: "抽奖", link: "lottery/index", url: "/pages/lottery/index" }
];

// 链接格式化（原产物 uP）
export function formatLink(link: any): string {
    if (!link) return "";
    if (typeof link === "string") return link;
    if (typeof link === "object" && Object.values(link).length) {
        let query: string | undefined;
        if (Object.keys(link).length) query = (uni as any).$u.queryParams(link.data);
        switch (link.path) {
            case "product":
                return `/pages/product/index${query}`;
            case "list":
                return `/pages/search/result?categoryId=${link.data.id}`;
            case "article":
                return `/pages/article/news/detail?id=${link.data.id}`;
            case "shop":
                return `/pages/shop/index?shopId=${link.data.id}`;
            case "brand": {
                if (link.data.id) {
                    const data = { ...link.data, brand_id: link.data.id };
                    delete data.id;
                    query = (uni as any).$u.queryParams(data);
                }
                return `/pages/search/result${query}`;
            }
            case "coupon":
                return `/pages/coupon/detail${query}`;
            case "base": {
                const { url = "/pages/index/index" } = linkList.find((item) => item.link === link.link) || ({} as any);
                return url;
            }
            case "custom":
                return link.appLink;
            case "decorate":
                return `/pages/customPage/index?id=${link.data.id}`;
            case "default":
                return link.link;
            case "order":
                return `/pages/user/order/info?id=${link.id}`;
            default:
                return link.path;
        }
    }
    return "";
}
