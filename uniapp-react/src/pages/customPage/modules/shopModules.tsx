import { Suspense, useMemo } from "react";
import type { ComponentType } from "react";
import { View } from "@tarojs/components";

import { MODULE_REGISTRY, STICKY_REGISTRY } from "./registry";
import ModuleErrorBoundary from "@/pages/customPage/components/ModuleErrorBoundary";
import type { ShopDetailItem } from "@/types/shop/shop";
import { decorateFlag, normalizeDecorateModuleData } from "@/utils/decorateModuleData";

/** 当前编辑器可投放的店铺模块，以及历史店铺装修使用的模块。 */
const SHOP_MODULE_TYPES = [
    "article",
    "commonTitle",
    "imageAd2",
    "product2",
    "live",
    "groupon",
    "seckill2",
    "videoNumber",
    "bannerA2",
    "searchBar",
    "catNav",
    "notice",
    "titleAd",
    "imageAd",
    "imageNav",
    "coupon",
    "whiteBlank",
    "whiteLine",
    "imageSquareAd",
    "imageHotarea",
    "shopInfo",
    "product",
    "productA2",
    "newcomerBenefits",
    "limitedSpecial",
    "productSlide",
    "categoryNav",
    "categoryNavA2",
    "banner",
    "slidingImage",
    "slideLargeImage",
    "comboSuggestions",
    "noticeA2",
    "specialOffer",
    "mixedProductDisplay",
    "categoryRec",
    "categoryRecA1",
    "noticeA3",
    "shopTips",
    "countdown",
    "groupSliding",
    "productGrouping",
    "imageTextComponent",
    "imageShowcase",
    "tagNav",
    "productCarousel",
    "categoryNavA1",
    "seckill",
    // storeNav/storeOrderCard：原版 uniapp 两个分发器都没有这两个 type（原版前端从未渲染，
    // 只有编辑器定义）；2026-11-18 补齐批次已按原版编辑器契约重建渲染器，
    // 店铺装修是这两个模块的放置主场，故补进白名单（超出原版的补齐项）。
    "storeNav",
    "storeOrderCard"
];

const SHOP_MODULE_TYPE_SET = new Set(SHOP_MODULE_TYPES);

/** 旧模板里带 :shop-id="props.shopInfo.shopId" 的模块 */
const SHOP_ID_MODULE_TYPES = new Set(["searchBar", "catNav", "coupon", "product", "product2", "productA2", "limitedSpecial", "productSlide", "productCarousel", "shopInfo", "storeNav", "storeOrderCard", "seckill", "newcomerCombo", "newcomerBenefits", "comboSuggestions", "specialOffer", "mixedProductDisplay", "countdown", "groupSliding", "productGrouping", "groupon"]);

interface Props {
    modules: any[];
    shopInfo: ShopDetailItem;
    /** 页面滚动距离（Java shopModules 给 catNav/sticky 透传 props.scrollTop） */
    scrollTop?: number;
    /** 对应旧 @refresh-shop-detail（shopInfo 模块收藏后触发，页面重拉店铺详情） */
    onRefreshShopDetail?: (shopId?: number) => void;
    /** 模块渲染失败时显示占位提示块；默认静默空占位（线上店铺页口径） */
    moduleErrorPlaceholder?: boolean;
}

export default function ShopModules({ modules, shopInfo, scrollTop = 0, onRefreshShopDetail, moduleErrorPlaceholder }: Props) {
    const normalizedModules = useMemo(
        () => (modules ?? []).map((mod: any) => ({ ...mod, module: normalizeDecorateModuleData(mod?.module) })),
        [modules]
    );
    return (
        <View>
            {normalizedModules.map((mod: any, index: number) => {
                if (!decorateFlag(mod.isShow, true) || !SHOP_MODULE_TYPE_SET.has(mod.type)) return null;
                const Registered = MODULE_REGISTRY[mod.type] as ComponentType<any> | undefined;
                if (!Registered) {
                    console.warn(`[ShopModules] 模块类型 ${mod.type} 尚未迁移`);
                    return null;
                }
                // 旧模板只有 seckill 分支判 isShow，其余类型无 isShow 过滤
                if (mod.type === "seckill" && !decorateFlag(mod?.isShow, false)) return null;

                const moduleData = mod.module;
                const props: Record<string, any> = {
                    module: moduleData,
                    moduleIndex: mod.moduleIndex,
                    index,
                    scrollTop
                };
                if (SHOP_ID_MODULE_TYPES.has(mod.type)) {
                    props.shopId = shopInfo?.shopId;
                }
                if (mod.type === "newcomerBenefits" && moduleErrorPlaceholder) props.editorPreview = true;
                if (mod.type === "shopInfo") {
                    props.shopInfo = shopInfo;
                    props.onRefreshShopDetail = onRefreshShopDetail;
                }
                // 贴附标题条独立分发标记（与 DecorateModules 同口径，2026-11-21）：
                // 店铺页顶层分发的 commonTitle 同为独立模块形态；内嵌直引不经此处。
                if (mod.type === "commonTitle") {
                    props.standaloneTitle = true;
                    if (moduleErrorPlaceholder) props.editorPreview = true;
                }
                // Java shopModules 的 catNav 分支同时渲染主分类导航与 sticky 吸顶变体
                // （两者都带 shopId 与 scrollTop）。此前白名单漏掉 catNav/searchBar，
                // 店铺装修顶部的搜索/分类模块被整段过滤掉。
                if (mod.type === "catNav") {
                    const Sticky = STICKY_REGISTRY.catNav as ComponentType<any>;
                    return (
                        <ModuleErrorBoundary key={mod.moduleIndex ?? index} moduleType={mod.type} moduleIndex={index} resetKey={mod} placeholder={moduleErrorPlaceholder}>
                            <View>
                                <Suspense fallback={null}>
                                    <Registered {...props} />
                                </Suspense>
                                <Suspense fallback={null}>
                                    <Sticky {...props} />
                                </Suspense>
                            </View>
                        </ModuleErrorBoundary>
                    );
                }
                return (
                    <ModuleErrorBoundary key={mod.moduleIndex ?? index} moduleType={mod.type} moduleIndex={index} resetKey={mod} placeholder={moduleErrorPlaceholder}>
                        <Suspense fallback={null}>
                            <Registered {...props} />
                        </Suspense>
                    </ModuleErrorBoundary>
                );
            })}
        </View>
    );
}
