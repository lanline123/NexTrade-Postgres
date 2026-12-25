/**
 * 整页配置型页型的分支判定（2026-11-19 登录/搜索/商品详情真实渲染空白修复）。
 *
 * 分类中心（4）/ 登录页（5）/ 搜索页（6）/ 商品详情页（8）的装修模块与首页积木模块
 * 本质不同：它们是「整页配置型」——真实前台页面（pages/login、pages/search/result、
 * pages/product）把 module 当整页配置消费（登录配色边距、搜索结果样式、详情
 * A1/A2/A3 版式与底栏），没有可注册进 MODULE_REGISTRY 的积木渲染器。此前
 * decoratePreview 只走通用分发器 DecorateModules，这三类 type 一律未注册被
 * 跳过（0 槽位），且编辑器下发的 decorate-data 不带 pageType、预览页无从分支，
 * 导致三类页在编辑器真实渲染下整页空白（10103/10104/10105 浏览器实证）。
 *
 * 本文件只做纯判定：pageType ∈ {4,5,6,8} 且 moduleList 含对应配置型模块（可见）
 * 时命中整页分支，预览页改渲染真实页面组件（配置用编辑器实时下发数据，不走
 * 接口取已发布版，口径与 shopInfo 的 shopId 上下文下发先例一致）。不命中
 * （其它页型、配置模块缺失/隐藏）一律返回 null，预览页回退现有通用分发，
 * pt1/2/3 等既有路径行为不变。
 *
 * 搜索页（6）双模块：入口页 searchPage 与结果页 mobileSearchResult 互补共存、
 * 各自单例，预览认双 type、占双槽位（按 moduleList 顺序上下排布），编辑器
 * 覆盖层可分别点选两个模块；只配其一时单槽位，行为与此前一致。
 */

import { decorateFlag, normalizeDecorateModuleData } from "@/utils/decorateModuleData";

/** 页型 → 该页型的整页配置模块 type 集合（一页一配置，编辑器侧同口径限定） */
export const CONFIG_PAGE_MODULE_TYPES: Record<number, readonly string[]> = {
    4: ["cateCenterV1", "cateCenterV2"],
    5: ["mobileLogin"],
    10: ["searchPage"],
    6: ["searchPage", "mobileSearchResult"],
    8: ["productDetailA1", "productDetailA2", "productDetailA3"]
};

export interface ConfigPageSlot {
    /** 配置模块在 moduleList 中的下标（预览槽位） */
    index: number;
    type: string;
    /** 配置模块的 module 数据（编辑器实时数据，原样透传给页面组件作配置） */
    module: any;
}

export interface ConfigPageBranch {
    /** 命中的页型（4 分类 / 5 登录 / 6 搜索 / 8 商品详情） */
    pageType: number;
    /** 首个配置模块在 moduleList 中的下标（兼容单槽位口径） */
    index: number;
    /** 首个配置模块的 type（pt8 据此区分 A1/A2/A3 版式） */
    type: string;
    /** 首个配置模块的 module 数据（原样透传给页面组件作配置） */
    module: any;
    /**
     * 全部配置槽位（按 moduleList 顺序）：一般页型恒 1 个；
     * pt6 双模块共存时 2 个（searchPage + mobileSearchResult 各一）。
     */
    slots: ConfigPageSlot[];
}

/**
 * 分支判定：找到 moduleList 中第一个可见的本页型配置模块即命中。
 * 可见口径与 decoratePreview 既有槽位计算（visibleSlotIndices）一致：isShow 为真。
 */
export function resolveConfigPageBranch(pageType: number, modules: any[] | undefined | null): ConfigPageBranch | null {
    const types = CONFIG_PAGE_MODULE_TYPES[pageType];
    if (!types || !Array.isArray(modules)) return null;
    // pt6 双 type 各取第一个可见模块（各自单例）；其余页型只取第一个命中的配置模块
    const slots: ConfigPageSlot[] = [];
    const seenTypes = new Set<string>();
    for (let i = 0; i < modules.length; i++) {
        const mod = modules[i];
        if (!decorateFlag(mod?.isShow, false)) continue;
        if (!types.includes(mod.type) || seenTypes.has(mod.type)) continue;
        seenTypes.add(mod.type);
        slots.push({ index: i, type: mod.type, module: normalizeDecorateModuleData(mod.module) });
        if (pageType !== 6) break;
    }
    if (slots.length === 0) return null;
    const first = slots[0];
    return { pageType, index: first.index, type: first.type, module: first.module, slots };
}

/**
 * 整页分支命中时的槽位下标集合：对应配置模块下标（pt6 双模块时两个），
 * 使编辑器覆盖层点选能选中该模块、右侧设置照常绑定。不命中返回 null，
 * 调用方回退常规槽位计算。顺序与预览排布一致（moduleList 顺序）。
 */
export function configPageSlotIndices(pageType: number, modules: any[] | undefined | null): number[] | null {
    const branch = resolveConfigPageBranch(pageType, modules);
    return branch ? branch.slots.map((slot) => slot.index) : null;
}
