/**
 * 新建页模板库 · 内置模板定义与组装（原版有·我方补齐，数据层口径见下）
 *
 * 原版口径（v5.8.61 实证）：
 * - 模板库本体是 Tigshop 官网模板市场：admin `decorate/mobileDecorate/
 *   TemplateLibrary.vue` 经本站后端 `decorate/template/category|list|detail`
 *   转发官网 OpenTemplate Partner API（缺省 https://api.tigshop.com/index），
 *   靠站点授权码取数，模板数据（pageSn + 整页 JSON）存于官网云端、本站不可维护；
 * - 构成：按「页面」维度陈列，pageType 枚举映射 1→home / 2→member / 3→home
 *   （活动页复用首页模板）/ 4→category / 5→login / 6→search / 7→nav；
 *   筛选维度为行业（分类维度 6）/ 节日（19）/ 颜色（28 色点）三行 + 模板编码搜索；
 *   网格第一张卡恒为「新建空白模板」。
 *
 * 我方适配（形态同口径、数据自有）：
 * - 我方与官网无授权关系，不转发其商业模板数据；模板改为**内置定义**：
 *   每套模板只声明模块类型序列，套用时经注册表 createModuleInstance 以各模块
 *   演示默认值（module-defaults-fill 已充实、自有 OSS 已验资产）现组装整页
 *   { moduleList, pageModule }，与手工逐个添加模块所得完全同构；
 * - 分类维度沿用原版三行（行业 / 节日 / 颜色），选项集为我方内置小集合；
 * - pageType 映射沿用原版（3 活动页复用 home 模板）；原版映射表无 8（商品
 *   详情，落 home 兜底），我方改为映射到三风格模板（A1/A2/A3 本就是详情页的
 *   风格起点，比落首页模板更贴本页型语义）；pageType 7（底部导航）不在本
 *   编辑器页型集合内，无对应模板；
 * - 后台可维护层：原版亦非本站可维护（官网云端维护），我方本批为内置先行，
 *   模板增删改随版本发布；如需运营自助维护模板，另行立项（本地模板表 +
 *   管理页），不在本批。
 */

import { createModuleInstance } from "../../contract/moduleRegistry";
import type { DecorateModuleBase, PageModule } from "../../contract/types";

/** 模板适用范围（沿用原版官网 pageType 枚举命名，8 商品详情为我方映射，见文件头） */
export type TemplateScope = "home" | "member" | "category" | "login" | "search" | "detail" | "shop";

/** 编辑器 pageType → 模板范围（原版 PAGE_TYPE_MAP 同口径 + 8 的我方映射） */
const PAGE_TYPE_SCOPE: Record<number, TemplateScope> = {
    1: "home",
    2: "member",
    3: "home",
    4: "category",
    5: "login",
    6: "search",
    8: "detail"
};

export function templateScopeForPageType(pageType: number): TemplateScope {
    return PAGE_TYPE_SCOPE[pageType] ?? "home";
}

export interface BuiltinTemplate {
    /** 模板编码（搜索口径同原版：按编码/名称匹配） */
    sn: string;
    name: string;
    scopes: TemplateScope[];
    industry: string;
    festival: string;
    /** 主题色（颜色筛选维度，色点展示） */
    color: string;
    colorName: string;
    /** 模块类型序列：套用时按序以注册 defaults 组装 */
    modules: string[];
    /** 配送频道模块序列【原版有·v6.0.1 分频道模板】：与 pageModule.channel 配套 */
    deliveryModules?: string[];
    pageModule?: PageModule;
}

export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
    // ==================== 首页（活动页共用） ====================
    {
        sn: "NT-HOME-01",
        name: "通用商城首页",
        scopes: ["home"],
        industry: "综合百货",
        festival: "日常",
        color: "#65c4aa",
        colorName: "主题绿",
        modules: ["banner", "imageNav", "notice", "coupon", "productA2", "imageSquareAd", "productSlide"]
    },
    {
        sn: "NT-HOME-02",
        name: "生鲜果蔬首页",
        scopes: ["home"],
        industry: "生鲜食品",
        festival: "日常",
        color: "#3aa94c",
        colorName: "绿色",
        modules: ["banner", "catNav", "notice", "limitedSpecial", "productSlide", "imageAd", "product"]
    },
    {
        sn: "NT-HOME-03",
        name: "数码家电首页",
        scopes: ["home"],
        industry: "数码家电",
        festival: "日常",
        color: "#2b6cb0",
        colorName: "蓝色",
        modules: ["banner", "imageNav", "imageAd", "groupSliding", "product", "imageShowcase"]
    },
    {
        sn: "NT-HOME-04",
        name: "节日大促首页",
        scopes: ["home"],
        industry: "综合百货",
        festival: "双十一",
        color: "#d92c2c",
        colorName: "红色",
        modules: ["banner", "countdown", "coupon", "seckill", "whiteLine", "productGrouping", "groupon"],
        pageModule: { backgroundColor: "#faf3ee" }
    },
    {
        sn: "NT-HOME-05",
        name: "新人专享首页",
        scopes: ["home"],
        industry: "综合百货",
        festival: "日常",
        color: "#e8912d",
        colorName: "橙色",
        modules: ["banner", "newcomerCombo", "imageNav", "productA2", "imageAd", "productSlide"]
    },
    // ==================== 会员中心 ====================
    {
        sn: "NT-MEMBER-01",
        name: "会员中心 · 新版",
        scopes: ["member"],
        industry: "综合百货",
        festival: "日常",
        color: "#65c4aa",
        colorName: "主题绿",
        modules: ["userInfoV2", "myWalletV2", "myService", "adImage"]
    },
    {
        sn: "NT-MEMBER-02",
        name: "会员中心 · 经典",
        scopes: ["member"],
        industry: "综合百货",
        festival: "日常",
        color: "#2b6cb0",
        colorName: "蓝色",
        modules: ["userInfo", "myWallet", "orderEntry", "myService"]
    },
    // ==================== 分类中心 ====================
    {
        sn: "NT-CATEGORY-01",
        name: "分类中心 · 样式一",
        scopes: ["category"],
        industry: "综合百货",
        festival: "日常",
        color: "#65c4aa",
        colorName: "主题绿",
        modules: ["cateCenterV1"]
    },
    {
        sn: "NT-CATEGORY-02",
        name: "分类中心 · 样式二",
        scopes: ["category"],
        industry: "综合百货",
        festival: "日常",
        color: "#2b6cb0",
        colorName: "蓝色",
        modules: ["cateCenterV2"]
    },
    // ==================== 登录页 ====================
    {
        sn: "NT-LOGIN-01",
        name: "登录页 · 标准",
        scopes: ["login"],
        industry: "综合百货",
        festival: "日常",
        color: "#65c4aa",
        colorName: "主题绿",
        modules: ["mobileLogin"]
    },
    // ==================== 搜索页（搜索入口 + 搜索结果互补共存） ====================
    {
        sn: "NT-SEARCH-01",
        name: "搜索页 · 标准",
        scopes: ["search"],
        industry: "综合百货",
        festival: "日常",
        color: "#65c4aa",
        colorName: "主题绿",
        modules: ["searchPage", "mobileSearchResult"]
    },
    // ==================== 商品详情（三风格起点） ====================
    {
        sn: "NT-DETAIL-01",
        name: "商品详情 · 标准风",
        scopes: ["detail"],
        industry: "综合百货",
        festival: "日常",
        color: "#65c4aa",
        colorName: "主题绿",
        modules: ["productDetailA1"]
    },
    {
        sn: "NT-DETAIL-02",
        name: "商品详情 · 门店风",
        scopes: ["detail"],
        industry: "综合百货",
        festival: "日常",
        color: "#3aa94c",
        colorName: "绿色",
        modules: ["productDetailA2"]
    },
    // ==================== 店铺专属【原版有·v5.8.62 店铺模板档】 ====================
    {
        sn: "NT-SHOP-01",
        name: "店铺首页 · 通用",
        scopes: ["shop"],
        industry: "综合百货",
        festival: "日常",
        color: "#65c4aa",
        colorName: "主题绿",
        modules: ["shopInfo", "banner", "coupon", "productA2"]
    },
    {
        sn: "NT-SHOP-02",
        name: "店铺首页 · 门店配送",
        scopes: ["shop"],
        industry: "生鲜果蔬",
        festival: "日常",
        color: "#f26b1d",
        colorName: "活力橙",
        modules: ["shopInfo", "storeNav", "imageNav", "productSlide"]
    },
    {
        sn: "NT-SHOP-03",
        name: "店铺首页 · 活动促销",
        scopes: ["shop"],
        industry: "综合百货",
        festival: "大促",
        color: "#e8364f",
        colorName: "绯红",
        modules: ["shopInfo", "banner", "notice", "coupon", "productA2", "imageSquareAd"]
    },
    // ==================== 双频道首页【原版有·v6.0.1】 ====================
    {
        sn: "NT-HOME-CHANNEL-01",
        name: "商城配送双频道首页",
        scopes: ["home"],
        industry: "综合百货",
        festival: "日常",
        color: "#f26b1d",
        colorName: "活力橙",
        modules: ["banner", "imageNav", "notice", "coupon", "productA2"],
        deliveryModules: ["bannerA2", "storeNav"],
        pageModule: {
            channel: {
                enabled: 1,
                style: 1,
                first: 0,
                colorType: 1,
                gradientAngle: 180,
                list: [
                    { key: "mall", name: "商城", badge: "", color: "", color2: "" },
                    { key: "delivery", name: "配送", badge: "附近", color: "", color2: "" }
                ]
            }
        }
    },
    {
        sn: "NT-DETAIL-03",
        name: "商品详情 · 跨境风",
        scopes: ["detail"],
        industry: "综合百货",
        festival: "日常",
        color: "#2b6cb0",
        colorName: "蓝色",
        modules: ["productDetailA3"]
    }
];

/** 按范围取模板（保持定义顺序） */
export function templatesForScope(scope: TemplateScope): BuiltinTemplate[] {
    return BUILTIN_TEMPLATES.filter((tpl) => tpl.scopes.includes(scope));
}

/** 多范围合并（店铺上下文首页 = 店铺专属档 + 平台首页档，店铺档在前） */
export function templatesForScopes(scopes: TemplateScope[]): BuiltinTemplate[] {
    const seen = new Set<string>();
    const out: BuiltinTemplate[] = [];
    for (const scope of scopes) {
        for (const tpl of templatesForScope(scope)) {
            if (!seen.has(tpl.sn)) {
                seen.add(tpl.sn);
                out.push(tpl);
            }
        }
    }
    return out;
}

/**
 * 组装模板整页数据：逐个 createModuleInstance（注册 defaults 现取，含演示
 * 内容与自有 OSS 资产），未注册类型跳过；moduleIndex 在此预置（applyTemplate
 * 链不再分配），形态与手工添加一致。
 */
export function buildTemplateData(tpl: BuiltinTemplate): {
    moduleList: DecorateModuleBase[];
    deliveryModuleList: DecorateModuleBase[];
    pageModule: PageModule;
} {
    const base = Date.now();
    const build = (types: string[] | undefined, offset: number): DecorateModuleBase[] => {
        const list: DecorateModuleBase[] = [];
        (types ?? []).forEach((type, i) => {
            const instance = createModuleInstance(type);
            if (instance) {
                list.push({ ...instance, moduleIndex: base + offset + i } as DecorateModuleBase);
            }
        });
        return list;
    };
    return {
        moduleList: build(tpl.modules, 0),
        deliveryModuleList: build(tpl.deliveryModules, 1000),
        pageModule: tpl.pageModule ? JSON.parse(JSON.stringify(tpl.pageModule)) : {}
    };
}

/** 从模块数据里找第一张图（picList / bannerContent.picList / picUrl 对象或字符串） */
function firstPicInModule(moduleData: Record<string, any> | undefined): string {
    if (!moduleData) return "";
    const fromList = (list: any): string => {
        if (!Array.isArray(list) || !list.length) return "";
        const item = list[0];
        return item?.picUrl || item?.picThumb || "";
    };
    return (
        fromList(moduleData.picList) ||
        fromList(moduleData.bannerContent?.picList) ||
        (typeof moduleData.picUrl === "string" ? moduleData.picUrl : moduleData.picUrl?.picUrl || moduleData.picUrl?.picThumb || "") ||
        ""
    );
}

/**
 * 模板封面：取组装后第一个带图模块的首图——封面即模板自身内容的真实首图，
 * 资产均为各模块演示默认值（自有 OSS 已验），无图模板返回空串走占位块。
 */
export function templateCover(tpl: BuiltinTemplate): string {
    const { moduleList } = buildTemplateData(tpl);
    for (const item of moduleList) {
        const pic = firstPicInModule(item.module as Record<string, any>);
        if (pic) return pic;
    }
    return "";
}
