/**
 * 装修模块注册表（与 view/admin editor/config/module-registry.ts 对齐，
 * 仅移动端部分；preview/settings 为 React 懒加载组件）
 *
 * type 保留 camelCase（契约冻结）；url 字段随模块实例写入并保存（契约字段）。
 */

import type { ComponentType } from "react";
import type { ModuleDefinition } from "./types";
import { getLegacyToolbarGroup, getModuleToolbarGroup, resolveContextRule, type DecorateTypeValue } from "./constants";

const moduleRegistry = new Map<string, ModuleDefinition>();

const keyOf = (type: string, url: string) => `${type}@${url}`;

/** 组件库悬停提示与属性面板共用，模块自己的说明优先。 */
const moduleHints: Record<string, string> = {
    goodsShowcase: "左上大卡轮播搭配四张商品小卡，支持独立链接和可隐藏的省钱卡横幅。",
    imageAd: "添加广告图片，为每张图片设置跳转链接。",
    imageAd2: "选择轮播模板，设置图片和指示器样式。",
    imageSquareAd: "选择拼图布局，分别设置各区域的图片。",
    imageHotarea: "在图片上绘制可点击区域并设置跳转链接。",
    whiteLine: "用分割线区分上下两个内容区域。",
    whiteBlank: "调整相邻模块之间的留白高度。",
    imageNav: "设置导航图标、文字与跳转链接。",
    titleAd: "编辑标题文字和显示样式。",
    product: "选择展示商品，设置商品卡片和购买按钮。",
    productA2: "双列好物卡片，支持首图、瀑布流和智能推荐排序。",
    product2: "选择展示商品并调整商品列表样式。",
    searchBar: "设置商品搜索入口的提示文字与外观。",
    searchBar2: "调整商品搜索框的显示效果。",
    catNav: "选择要展示的商品分类并配置导航样式。",
    article: "选择展示的文章内容并调整列表样式。",
    mixedNotice: "组合图标、文字等公告内容。",
    coupon: "设置要展示的优惠券与领取入口。",
    seckill: "选择秒杀活动并设置商品展示样式。",
    seckill2: "设置限时活动与商品展示样式。",
    groupon: "设置拼团活动的商品展示。",
    live: "配置小程序直播入口。",
    videoNumber: "配置视频号展示内容。"
};

/** 注册模块 */
export function registerModule(definition: ModuleDefinition) {
    const key = keyOf(definition.type, definition.url);
    if (moduleRegistry.has(key)) {
        console.warn(`[ModuleRegistry] 模块 "${key}" 已存在，将被覆盖`);
    }
    moduleRegistry.set(key, {
        visible: true,
        order: 100,
        ...definition,
        desc: definition.desc || moduleHints[definition.type]
    });
}

/** 获取模块定义 */
export function getModuleDefinition(type: string, url?: string): ModuleDefinition | undefined {
    if (url) {
        const exact = moduleRegistry.get(keyOf(type, url));
        if (exact) return exact;
    }
    // 回退按 type 匹配（2026-11-17）：存量数据里的实例 url 并不可靠——前台数据
    // 统一写 "mobile"、原版页面新老混杂（如 productGrouping 实例 url=mobile，
    // 注册 url=mobilePro），精确匹配落空会让画布显示「待移植」、设置面板空白。
    // 注册表内 type 全局唯一（无同 type 多注册），按 type 回退无歧义，
    // 与前台分发器只认 type 的口径一致。
    for (const def of moduleRegistry.values()) {
        if (def.type === type) return def;
    }
    return undefined;
}

/** 获取所有模块定义（按 order 升序） */
export function getAllModules(): ModuleDefinition[] {
    return Array.from(moduleRegistry.values()).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/** 创建新模块实例（moduleIndex 由 store.addModule 写入；url 写入实例并随保存持久化，契约） */
export function createModuleInstance(type: string, url?: string): Omit<import("./types").DecorateModuleBase, "moduleIndex"> | null {
    const definition = getModuleDefinition(type, url);
    if (!definition) {
        console.error(`[ModuleRegistry] 未找到模块类型: ${type}`);
        return null;
    }
    return {
        type: definition.type,
        url: definition.url,
        label: definition.label,
        isShow: true,
        module: definition.getDefaultValue() as Record<string, any>
    };
}

/** 获取预览组件 */
export async function getPreviewComponent(type: string, url?: string): Promise<ComponentType<any> | null> {
    const definition = getModuleDefinition(type, url);
    if (!definition) return null;
    try {
        const mod = await definition.preview();
        return mod.default;
    } catch (error) {
        console.error(`[ModuleRegistry] 加载预览组件失败: ${type}`, error);
        return null;
    }
}

/** 获取设置组件 */
export async function getSettingsComponent(type: string, url?: string): Promise<ComponentType<any> | null> {
    const definition = getModuleDefinition(type, url);
    if (!definition) return null;
    try {
        const mod = await definition.settings();
        return mod.default;
    } catch (error) {
        console.error(`[ModuleRegistry] 加载设置组件失败: ${type}`, error);
        return null;
    }
}

/**
 * 按上下文获取模块列表（统一入口，对应旧 ToolBar 的硬编码面板）
 * @param decorateType 1=移动端
 * @param pageType 移动端页面类型：1=首页，2=会员中心，3=活动页，4=分类中心，5=登录页，6=搜索页，8=商品详情
 * @param options.isShop 是否店铺端
 */
export function getModulesByContext(decorateType: DecorateTypeValue, pageType: number, options?: { isShop?: boolean }): ModuleDefinition[] {
    const rule = resolveContextRule(decorateType, pageType);
    const isShop = options?.isShop ?? false;
    return getAllModules().filter((m) => {
        if (m.visible === false) return false;
        if (m.enabled && !m.enabled()) return false;
        if (m.shopOnly && !isShop) return false;
        const group = getModuleToolbarGroup(m.type, m.url, m.toolbarGroup);
        if (!rule.allowedGroups.includes(group)) return false;
        // 原可见范围内部标记（2026-12-24 功能组重组后保留，展示归类与可见
        // 范围解耦）：活动页/默认上下文只见原 basic+other(+live)。
        const legacyGroup = getLegacyToolbarGroup(m.url, m.toolbarGroup);
        if (rule.legacyGroups && !rule.legacyGroups.includes(legacyGroup)) return false;
        // 店铺账号不见原 advanced 组（原版口径），仅两类显式豁免：
        // ① shopOnly 店铺专属模块（原 advanced 组内目前无此组合——唯一的
        //    shopInfo 在原 other 组，其店铺可见靠上方 shopOnly 条、平台端已滤除）；
        // ② shopVisible 注册显式标示「店铺端亦可见」者——目前仅点单卡片/
        //    门店导航/首焦轮播A2，用户 2026-11-21 裁决「全部的都可见」
        //    （原版有·我方改口径，偏离原版店铺端不见高级组，见
        //    storeordercard-audit/REPORT2.md）。未标示的默认行为不变，
        //    店铺账号保持原可见范围（原基础+营销+直播+上述豁免）。
        if (isShop && legacyGroup === "advanced" && !m.shopOnly && !m.shopVisible) return false;
        return true;
    });
}

// ==================== 模块约束查询 ====================

/** 获取模块的位置约束 */
export function getModulePlacement(type: string): "top" | "bottom" | undefined {
    return getModuleDefinition(type)?.placement;
}

/** 是否独占模块 */
export function isExclusiveModule(type: string): boolean {
    return getModuleDefinition(type)?.exclusive === true;
}

/** 是否置顶模块 */
export function isTopModule(type: string): boolean {
    return getModulePlacement(type) === "top";
}

/** 是否置底模块 */
export function isBottomModule(type: string): boolean {
    return getModulePlacement(type) === "bottom";
}
