import { useMemo } from "react";
import { create } from "zustand";
import { useRouter } from "@tarojs/taro";

import { t } from "@/utils/i18n";
import { rpxToDevicePx } from "@/components/modules";
import { getMobileNav } from "@/api/tabbar";
import { useConfigStore } from "@/store/config";
import { useMiniShopStore } from "@/store/miniShop";
import { urlFormat } from "@/utils/format";
import ico1 from "@/static/images/common/ico_1.png";
import ico2 from "@/static/images/common/ico_2.png";
import ico3 from "@/static/images/common/ico_3.png";
import ico4 from "@/static/images/common/ico_4.png";
import ico1h from "@/static/images/common/ico_1h.png";
import ico2h from "@/static/images/common/ico_2h.png";
import ico3h from "@/static/images/common/ico_3h.png";
import ico4h from "@/static/images/common/ico_4h.png";

const TABBAR_HEIGHT_RPX = 120;
const FLOATING_HEIGHT_RPX = 144;

const builtInIcons: Record<string, [string, string]> = {
    "/pages/index/index": [ico1, ico1h],
    "/pages/productCate/index": [ico2, ico2h],
    "/pages/cart/index": [ico3, ico3h],
    "/pages/member/index": [ico4, ico4h]
};

// 打包图标已带部署子路径，不能再拼接上传资源域名。
const bundledIcons = new Set(Object.values(builtInIcons).flat());
export const isBundledNavIcon = (src: string) => bundledIcons.has(src);

function navAppearance(source: Record<string, unknown>) {
    const floating = process.env.TARO_ENV === "h5" && source.navStyle === "aiFloating";
    return {
        floating,
        aiAvatar: floating && typeof source.aiAvatar === "string" ? source.aiAvatar : "",
        tabbarHeightNum: floating ? Math.max(66, Math.min(84, rpxToDevicePx(FLOATING_HEIGHT_RPX))) : rpxToDevicePx(TABBAR_HEIGHT_RPX)
    };
}

export interface TabbarItem {
    link: string;
    image: string;
    activeImage: string;
    text: string;
    /** 入口类型（我方新增）：'qrcode' = 扫码入口（点击弹二维码），其余 = 链接跳转 */
    entryType: string;
    /** 二维码类型（我方新增）：'wecom' 企业微信 / 'official' 公众号 */
    qrType: string;
    /** 二维码图片 URL（我方新增） */
    qrImage: string;
}

export interface TabbarState {
    tabbarListDefault: TabbarItem[];
    tabbarEnableAnimation: boolean;
    /** 高度以 rpx 为源，向占位和浮动控件提供换算后的实际 px。 */
    tabbarHeightNum: number;
    floating: boolean;
    aiAvatar: string;
    currRoute: string;
    // 后台导航装修：背景与配色配置
    tabbarBackgroundColorType: number; // 1=系统色 2=自定义颜色
    tabbarBackgroundColor: string;
    tabbarCornerStyle: number; // 1=直角 2=圆角 3=大圆角
    tabbarIconColorType: number; // 1=系统配色 2=自定义配置
    tabbarSelectedTextColor: string;
    tabbarUnselectedTextColor: string;
    getTabbarList: () => Promise<void>;
    setCurrRoute: (route: string) => void;
}

/**
 * 路由归一化：剥掉查询串（H5 的 path 带 ?stamp=）、前导斜杠与
 * basename 前缀，保证结果恒为 pages/... 形式供 tabbar 匹配。
 */
export function normalizeRoutePath(route: string): string {
    const clean = (route || "").split("?")[0].replace(/^\//, "");
    const pagesIdx = clean.indexOf("pages/");
    return pagesIdx > 0 ? clean.slice(pagesIdx) : clean;
}

// 旧编辑器写入的 { link } 没有 path，需先区分商城基础页和完整路径。
function normalizeNavLink(link: any) {
    if (typeof link === "string") {
        if (link.startsWith("/pages/") || link.startsWith("http")) return link;
        const key = link === "/" ? link : link.replace(/^\//, "");
        if (["/", "list", "member", "cart", "search", "buyerShow"].includes(key)) return { path: "base", link: key };
        return link;
    }
    if (!link || typeof link !== "object" || link.path || !link.link) return link;
    const target = String(link.link);
    if (target.startsWith("/pages/") || /^https?:\/\//i.test(target)) return target;
    return { ...link, path: "base", link: target === "/" ? target : target.replace(/^\//, "") };
}

export const useTabbarStore = create<TabbarState>((set) => ({
    tabbarListDefault: [],
    tabbarEnableAnimation: false,
    ...navAppearance({}),
    currRoute: "",
    tabbarBackgroundColorType: 1,
    tabbarBackgroundColor: "",
    tabbarCornerStyle: 1,
    tabbarIconColorType: 1,
    tabbarSelectedTextColor: "",
    tabbarUnselectedTextColor: "",

    setCurrRoute(route: string) {
        set({ currRoute: normalizeRoutePath(route) });
    },

    async getTabbarList() {
        try {
            const result = await getMobileNav({ isNew: 1 });
            // request 已解包，result 即响应体：
            // 1) 新结构：result 直接包含 navList / enableAnimation
            // 2) 旧结构：navList 位于 result.data（对象或 JSON 字符串）中
            const root = result && typeof result === "object" ? (result as Record<string, any>) : {};
            let navSource: Record<string, any> = root;
            if (!Array.isArray(root.navList) && root.data) {
                navSource = typeof root.data === "string" ? JSON.parse(root.data) : root.data;
            }
            const navList = Array.isArray(navSource?.navList) ? navSource.navList : [];
            // 开启缩放动画效果开关（兼容 true/false 或 1/0）
            const enableAnimation =
                navSource?.enableAnimation === true || navSource?.enableAnimation === 1 || navSource?.enableAnimation === "1";
            set({
                ...navAppearance(navSource),
                tabbarEnableAnimation: enableAnimation,
                // 背景与配色配置（老数据缺字段时用系统默认）
                tabbarBackgroundColorType: Number(navSource?.backgroundColorType) || 1,
                tabbarBackgroundColor: navSource?.backgroundColor || "",
                tabbarCornerStyle: Number(navSource?.cornerStyle) || 1,
                tabbarIconColorType: Number(navSource?.iconColorType) || 1,
                tabbarSelectedTextColor: navSource?.selectedTextColor || "",
                tabbarUnselectedTextColor: navSource?.unselectedTextColor || "",
                tabbarListDefault: navList.map((item: any) => {
                    const link = normalizeNavLink(item.picLink);
                    const icon = item.picThumb || item.picUrl;
                    const defaults = !icon && item.entryType !== "qrcode" ? builtInIcons[urlFormat(link)] : undefined;
                    return {
                        link,
                        image: icon || defaults?.[0] || "",
                        activeImage: item.picActiveThumb || item.picActiveUrl || icon || defaults?.[1] || "",
                        text: item.picTitle,
                        // 扫码入口（我方新增）：存量数据无此三字段时归一为普通链接，
                        // 行为与改造前逐字一致
                        entryType: item.entryType === "qrcode" ? "qrcode" : "link",
                        qrType: item.qrType === "official" ? "official" : "wecom",
                        qrImage: item.qrImage || ""
                    };
                })
            });
        } catch (error) {
            set({
                ...navAppearance({}),
                tabbarEnableAnimation: false,
                tabbarBackgroundColorType: 1,
                tabbarBackgroundColor: "",
                tabbarCornerStyle: 1,
                tabbarIconColorType: 1,
                tabbarSelectedTextColor: "",
                tabbarUnselectedTextColor: "",
                tabbarListDefault: [
                    {
                        link: "/pages/index/index",
                        image: ico1,
                        activeImage: ico1h,
                        text: t("首页"),
                        entryType: "link",
                        qrType: "wecom",
                        qrImage: ""
                    },
                    {
                        link: "/pages/productCate/index",
                        image: ico2,
                        activeImage: ico2h,
                        text: t("分类"),
                        entryType: "link",
                        qrType: "wecom",
                        qrImage: ""
                    },
                    {
                        link: "/pages/cart/index",
                        image: ico3,
                        activeImage: ico3h,
                        text: t("购物车"),
                        entryType: "link",
                        qrType: "wecom",
                        qrImage: ""
                    },
                    {
                        link: "/pages/member/index",
                        image: ico4,
                        activeImage: ico4h,
                        text: t("我的"),
                        entryType: "link",
                        qrType: "wecom",
                        qrImage: ""
                    }
                ]
            });
            console.error(error);
        }
    }
}));

/**
 * 自定义 tabBar 的派生数据。
 * 旧方案是 pinia computed；React 下做成组合两个 store 的 hook，
 * TigTabbar 只需订阅这一个 hook。
 */
export function useTabbarDerived() {
    const tabbarListDefault = useTabbarStore((s) => s.tabbarListDefault);
    const tabbarHeightNum = useTabbarStore((s) => s.tabbarHeightNum);
    const storedRoute = useTabbarStore((s) => s.currRoute);
    // 是否 tab 页 / 高亮判定同步取当前页面路由（首帧即正确），不再依赖
    // 各页 useSyncCurrRoute 在 effect 里同步——漏接的页面（如搜索页）会
    // 读到上一页残留路由、底部栏整段残留。store 仅作无路由上下文时兜底。
    const router = useRouter();
    const routerRoute = normalizeRoutePath(router?.path || "");
    const currRoute = routerRoute.startsWith("pages/") ? routerRoute : storedRoute;
    const backgroundColorType = useTabbarStore((s) => s.tabbarBackgroundColorType);
    const backgroundColor = useTabbarStore((s) => s.tabbarBackgroundColor);
    const cornerStyle = useTabbarStore((s) => s.tabbarCornerStyle);
    const tabbarEnableAnimation = useTabbarStore((s) => s.tabbarEnableAnimation);
    const tabbarIconColorType = useTabbarStore((s) => s.tabbarIconColorType);
    const tabbarSelectedTextColor = useTabbarStore((s) => s.tabbarSelectedTextColor);
    const tabbarUnselectedTextColor = useTabbarStore((s) => s.tabbarUnselectedTextColor);
    const buyerShowEnabled = useConfigStore((s) => s.buyerShowEnabled);
    const miniShopMode = useMiniShopStore((s) => s.mode);
    const miniShopId = useMiniShopStore((s) => s.shopId);

    const tabbarList = useMemo(() => {
        let list = tabbarListDefault;
        if (buyerShowEnabled !== 1) {
            list = list.filter((item) => {
                return item.entryType === "qrcode" || urlFormat(item.link)?.split("?")[0] !== "/pages/buyerShow/index";
            });
        }
        // 店铺独立绑定小程序（店铺模式）：首页项改指本店店铺页；跨店
        // 入口（店铺街、指向其他店铺的店铺页）隐藏。分类/购物车/我的
        // 保留——数据由服务端按 appid 作用域收口到本店。
        if (miniShopMode === "shop" && miniShopId > 0) {
            const shopHome = `/pages/shop/index?shopId=${miniShopId}`;
            list = list
                .map((item) => {
                    const url = urlFormat(item.link);
                    if (url?.split("?")[0] === "/pages/index/index") {
                        return { ...item, link: shopHome };
                    }
                    return item;
                })
                .filter((item) => {
                    const url = urlFormat(item.link);
                    const path = url?.split("?")[0];
                    if (path === "/pages/shop/list") return false;
                    if (path === "/pages/shop/index") {
                        const m = /[?&]shopId=(\d+)/.exec(url);
                        return m ? Number(m[1]) === miniShopId : true;
                    }
                    return true;
                });
        }
        return list;
    }, [tabbarListDefault, buyerShowEnabled, miniShopMode, miniShopId]);

    // 自定义背景色，系统色时返回空让组件走默认
    const tabbarBackground = backgroundColorType === 2 && backgroundColor ? backgroundColor : "";

    // 顶部圆角：直角/圆角/大圆角
    let tabbarRadius = "0";
    switch (cornerStyle) {
        case 2:
            tabbarRadius = "16rpx 16rpx 0 0";
            break;
        case 3:
            tabbarRadius = "32rpx 32rpx 0 0";
            break;
    }

    const formatTabarList = useMemo(() => {
        return tabbarList.map((item) => item.entryType === "qrcode" ? "" : (urlFormat(item.link) || "").split("?")[0]);
    }, [tabbarList]);

    const currentActiveValue = formatTabarList.findIndex((item) => {
        return `/${currRoute}` === item;
    });

    return {
        tabbarList,
        tabbarEnableAnimation,
        tabbarHeightNum,
        tabbarBackground,
        tabbarRadius,
        tabbarIconColorType,
        tabbarSelectedTextColor,
        tabbarUnselectedTextColor,
        formatTabarList,
        currentActiveValue,
        currRoute
    };
}
