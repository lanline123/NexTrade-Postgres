/**
 * 装修编辑器口径常量（与 view/admin editor/config/constants.ts 逐字段一致；
 * 工具栏分组 2026-12-24 用户裁定取消基础/高级、只按功能分类，见下方
 * FUNCTION_GROUP_TYPES【我方新增口径调整】，模块 url 契约字段不动）
 */

/** 装修类型 */
export const DecorateType = {
    /** 移动端 */
    MOBILE: 1,
    /** PC 首页 */
    PC_HOME: 2,
    /** PC 自定义页 */
    PC_CUSTOM: 3
} as const;

export type DecorateTypeValue = (typeof DecorateType)[keyof typeof DecorateType];

/** 移动端页面类型 */
export const PageType = {
    /** 首页 */
    HOME: 1,
    /** 会员中心 */
    MEMBER: 2,
    /** 分类中心 */
    CATE_CENTER: 4,
    /** 登录页 */
    LOGIN: 5,
    /** 搜索页 */
    SEARCH: 6,
    SEARCH_BOX: 10,
    /** 商品详情页 */
    PRODUCT_DETAIL: 8
} as const;

export type PageTypeValue = (typeof PageType)[keyof typeof PageType];

/** 模块分类目录（= 旧架构 url 六类，契约字段，写入模块实例并随保存持久化） */
export type ModuleUrl =
    | "mobile"
    | "mobilePro"
    | "mobilePromotion"
    | "mobileMember"
    | "mobileCateCenter"
    | "mobileProductDetail"
    | "mobileLogin"
    | "mobileSearch";

/**
 * 工具栏分组（2026-12-24 用户裁定【我方新增口径调整】）：
 * 首页类模块取消基础/高级，只按功能分 7 组——商品 / 营销活动 / 图文广告 /
 * 导航搜索 / 公告标题 / 店铺 / 辅助；会员中心 / 分类中心 / 商品详情 /
 * 登录页 / 搜索页保留上下文专属组。分组只决定模块库的展示归类，
 * 不动模块 url 契约字段，也不改变各上下文原有可见范围
 * （原范围由下方 LegacyToolbarGroup 内部标记继续实现）。
 */
export type ToolbarGroup =
    | "product"
    | "marketing"
    | "graphic"
    | "navigation"
    | "noticeTitle"
    | "shop"
    | "auxiliary"
    | "member"
    | "cateCenter"
    | "productDetail"
    | "search"
    | "searchResult"
    | "loginConfig";

/** 首页功能组（组序即模块库展示序） */
export const FUNCTION_GROUPS: ToolbarGroup[] = ["product", "marketing", "graphic", "navigation", "noticeTitle", "shop", "auxiliary"];

/**
 * 中央映射：首页模块 type → 功能组（组内序即模块库展示序）。
 * 注册表首页模块全集恰好各进一组、无遗漏无重复，由校验脚本核对；
 * 新增首页模块必须在此登记，否则落入 auxiliary 兜底组。
 */
export const FUNCTION_GROUP_TYPES: Partial<Record<ToolbarGroup, string[]>> = {
    // 商品（14）
    product: [
        "product",
        "productA2",
        "goodsShowcase",
        "starPicks",
        "product2",
        "productGrouping",
        "productSlide",
        "productCarousel",
        "groupSliding",
        "mixedProductDisplay",
        "comboSuggestions",
        "categoryRec",
        "categoryRecA1",
        "shopTips"
    ],
    // 营销活动（12）
    marketing: ["promoTrio", "newcomerBenefits", "coupon", "seckill", "seckill2", "specialOffer", "countdown", "limitedSpecial", "groupon", "newcomerCombo", "live", "videoNumber"],
    // 图文广告（11）
    graphic: [
        "banner",
        "bannerA2",
        "imageAd",
        "imageAd2",
        "imageSquareAd",
        "imageHotarea",
        "slideLargeImage",
        "slidingImage",
        "imageShowcase",
        "imageTextComponent",
        "article"
    ],
    // 导航搜索（12）
    navigation: [
        "auroraHeader",
        "imageNav",
        "catNav",
        "categoryNav",
        "categoryNavA1",
        "categoryNavA2",
        "categoryNavA3",
        "tagNav",
        "searchBar",
        "searchBar2",
        "storeNav",
        "storeOrderCard"
    ],
    // 公告标题（6）
    noticeTitle: ["notice", "noticeA2", "noticeA3", "mixedNotice", "titleAd", "commonTitle"],
    // 店铺（1）
    shop: ["shopInfo"],
    // 辅助（2）
    auxiliary: ["whiteLine", "whiteBlank"]
};

const MODULE_FUNCTION_GROUP: Record<string, ToolbarGroup> = {};
for (const group of FUNCTION_GROUPS) {
    for (const type of FUNCTION_GROUP_TYPES[group] ?? []) {
        MODULE_FUNCTION_GROUP[type] = group;
    }
}

/** 模块在功能组内的展示序（未登记返回极大值，排组尾） */
export function getFunctionGroupOrder(type: string): number {
    const group = MODULE_FUNCTION_GROUP[type];
    if (!group) return Number.MAX_SAFE_INTEGER;
    const index = (FUNCTION_GROUP_TYPES[group] ?? []).indexOf(type);
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

/**
 * 旧分组内部标记（不对外展示）：原基础 basic / 营销 other / 直播 live /
 * 高级 advanced 及各上下文专属组。仅用于保持原有可见范围——
 * 活动页与默认上下文只见原 basic+other(+live)，店铺账号不见原 advanced
 * （shopOnly / shopVisible 豁免，见 moduleRegistry.getModulesByContext）。
 * 由模块 url 与注册 toolbarGroup（live / loginConfig / search / searchResult
 * 四个标记在用；search 与 searchResult 同 url 靠标记分流）派生，
 * 与功能组展示归类互不影响。
 */
export type LegacyToolbarGroup = "basic" | "other" | "live" | "advanced" | "member" | "cateCenter" | "productDetail" | "search" | "searchResult" | "loginConfig";

export function getLegacyToolbarGroup(url: string, toolbarGroup?: string): LegacyToolbarGroup {
    // search 与 searchResult 同 url=mobileSearch，必须靠 toolbarGroup 分流，
    // 否则搜索页模块会串进搜索结果的旧分组口径（反之亦然）。
    if (toolbarGroup === "live" || toolbarGroup === "loginConfig" || toolbarGroup === "search" || toolbarGroup === "searchResult") {
        return toolbarGroup;
    }
    switch (url) {
        case "mobile":
            return "basic";
        case "mobilePromotion":
            return "other";
        case "mobilePro":
            return "advanced";
        case "mobileMember":
            return "member";
        case "mobileCateCenter":
            return "cateCenter";
        case "mobileProductDetail":
            return "productDetail";
        case "mobileLogin":
            return "loginConfig";
        case "mobileSearch":
            return "searchResult";
        default:
            return "basic";
    }
}

/** 页面上下文规则：key = `${decorateType}-${pageType}`，对应旧 ToolBar 的硬编码面板 */
export interface PageContextRule {
    /** 该上下文展示的功能组 / 上下文专属组 */
    allowedGroups: ToolbarGroup[];
    /** 原可见范围内部标记：给定则模块旧分组必须在其中（活动页/默认上下文保持原范围） */
    legacyGroups?: LegacyToolbarGroup[];
}

const PAGE_CONTEXT_RULES: Record<string, PageContextRule> = {
    // 首页：7 功能组全量
    "1-1": { allowedGroups: FUNCTION_GROUPS },
    "1-2": { allowedGroups: ["member"] },
    // 活动页：原范围 basic+other+live，展示仍按功能组归类
    "1-3": { allowedGroups: FUNCTION_GROUPS, legacyGroups: ["basic", "other", "live"] },
    "1-4": { allowedGroups: ["cateCenter"] },
    "1-8": { allowedGroups: ["productDetail"] },
    "1-5": { allowedGroups: ["loginConfig"] },
    // 搜索页：搜索（searchPage）+ 搜索结果（mobileSearchResult）两组并存，页签序搜索在前
    "1-10": { allowedGroups: ["search"] },
    "1-6": { allowedGroups: ["search", "searchResult"] }
};

const DEFAULT_RULE: PageContextRule = { allowedGroups: FUNCTION_GROUPS, legacyGroups: ["basic", "other"] };

export function resolveContextRule(decorateType: DecorateTypeValue, pageType: number): PageContextRule {
    const rule = PAGE_CONTEXT_RULES[`${decorateType}-${pageType}`];
    if (rule) return rule;
    if (decorateType !== DecorateType.MOBILE) return DEFAULT_RULE;
    return DEFAULT_RULE;
}

/**
 * 获取模块的工具栏分组：首页模块按中央映射进功能组；上下文专属模块
 * （会员/分类中心/商品详情/登录/搜索）按 url 进其专属组；
 * 未登记的首页 type 兜底 auxiliary（新增模块请登记 FUNCTION_GROUP_TYPES）。
 */
export function getModuleToolbarGroup(type: string, url: string, toolbarGroup?: string): ToolbarGroup {
    const functional = MODULE_FUNCTION_GROUP[type];
    if (functional) return functional;
    // searchPage 与 mobileSearchResult 同 url=mobileSearch，url 分不开：
    // 先按 type / toolbarGroup 分流，再走 url 兜底（存量实例无 toolbarGroup 时
    // 靠 type 仍能归对组）。
    if (type === "searchPage" || toolbarGroup === "search") return "search";
    if (toolbarGroup === "loginConfig" || toolbarGroup === "searchResult") return toolbarGroup;
    switch (url) {
        case "mobileMember":
            return "member";
        case "mobileCateCenter":
            return "cateCenter";
        case "mobileProductDetail":
            return "productDetail";
        case "mobileLogin":
            return "loginConfig";
        case "mobileSearch":
            return "searchResult";
        default:
            return "auxiliary";
    }
}

/** 获取当前上下文可用的工具栏分组 */
export function getAvailableToolbarGroups(decorateType: DecorateTypeValue, pageType: number): ToolbarGroup[] {
    return resolveContextRule(decorateType, pageType).allowedGroups;
}
