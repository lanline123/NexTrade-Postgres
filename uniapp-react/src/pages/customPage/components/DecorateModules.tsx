import { Suspense, memo, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { View, Image, Swiper, SwiperItem } from "@tarojs/components";

import { MODULE_REGISTRY, STICKY_REGISTRY, type DecorateModuleProps } from "@/pages/customPage/modules/registry";
import type { ShopDetailItem } from "@/types/shop/shop";
import { redirect, getElementRect } from "@/utils";
import { imageFormat } from "@/utils/format";
import { decorateFlag, normalizeDecorateModuleData } from "@/utils/decorateModuleData";

import ModuleErrorBoundary from "./ModuleErrorBoundary";
import EditorEmptyShell from "./EditorEmptyShell";
import "./DecorateModules.scss";

/** 与 shopModules.tsx 的 SHOP_ID_MODULE_TYPES 保持一致（原版店铺页分发口径：这些模块带 shopId） */
const SHOP_ID_MODULE_TYPES = new Set(["coupon", "product", "product2", "productA2", "limitedSpecial", "productSlide", "productCarousel", "comboSuggestions", "countdown", "groupSliding", "mixedProductDisplay", "newcomerCombo", "newcomerBenefits", "productGrouping", "specialOffer", "storeOrderCard", "shopInfo", "storeNav"]);

interface CatNavData {
    id: number;
    categoryId: number;
    showCatNav: number;
    catColor: string;
    childCatInfo: any[];
    brandInfo: any[];
    imgUrl: any[];
}

interface Props {
    modules: any[];
    pageModles: any;
    scrollTop: number;
    onLoadGoodsList?: (categoryId: number) => void;
    /**
     * 店铺上下文（可选）：由店铺相关页面/编辑器嵌入预览传入，镜像 ShopModules
     * 口径分发给 SHOP_ID 类模块（shopId）与 shopInfo 模块（shopInfo+刷新回调）。
     * 首页/自定义页不传时行为与此前完全一致。
     */
    shopInfo?: ShopDetailItem;
    shopId?: number;
    /** 首页频道上下文（可选）：分频道首页传入，转发给模块（当前仅 bannerA2 跟随频道栏消费） */
    channelContext?: {
        key: string;
        barColor: string;
        barEdge: { color: string; gradient: string } | null;
        pageBg: string;
        /** 频道栏底边到视口顶部距离（px），首焦A2 stickyHead 的 top */
        stickyTop?: number;
    } | null;
    onRefreshShopDetail?: (shopId?: number) => void;
    /** 模块渲染失败时显示占位提示块（编辑器嵌入预览用）；默认静默空占位（线上口径） */
    moduleErrorPlaceholder?: boolean;
    /**
     * 模块无内容时显示编辑占位块（编辑器嵌入预览用）：空模块前台口径渲染为
     * 0 高，编辑器里不可见不可点；开启后由 EditorEmptyShell 量测内容高度，
     * 为空时在槽位内补可见占位。默认关闭（线上口径，DOM 不变）。
     */
    moduleEmptyPlaceholder?: boolean;
    /**
     * Editor preview only: bumped when the admin-supplied real-price table
     * changes. Only price-bearing (SHOP_ID) module slots remount to refetch
     * with repaired prices; every other module keeps its subtree. Previously
     * the preview page keyed the whole dispatcher on this version, remounting
     * the entire canvas whenever product data arrived.
     */
    priceDataVersion?: number;
}

/**
 * Normalized-module cache keyed by the raw module object identity.
 * The editor preview reuses unchanged module objects across edits
 * (patch/reconcile), but normalization used to rebuild every wrapper and
 * module object on every list change, destroying that identity so every
 * module re-rendered (and effect deps on `module` refired) on any edit.
 */
const normalizedModuleCache = new WeakMap<object, any>();
function normalizeModule(mod: any): any {
    if (!mod || typeof mod !== "object") return { ...mod, module: normalizeDecorateModuleData(mod?.module) };
    let cached = normalizedModuleCache.get(mod);
    if (!cached) {
        cached = { ...mod, module: normalizeDecorateModuleData(mod?.module) };
        normalizedModuleCache.set(mod, cached);
    }
    return cached;
}

/** Editor empty-state shell wrapper (see DecorateModules doc); off = node as-is. */
function wrapEditorSlot(enabled: boolean | undefined, type: string, resetKey: unknown, node: ReactNode, key?: string | number): ReactNode {
    return enabled ? (
        <EditorEmptyShell key={key} moduleType={type} resetKey={resetKey}>
            {node}
        </EditorEmptyShell>
    ) : (
        node
    );
}

/**
 * 装修模块分发器（自旧 pages/customPage/modules/index.vue 移植）：
 * - navbar（页面标题装修）+ 按 moduleIndex 顺序渲染已注册模块
 * - catNav 选中分类后的二级展示（banner 轮播 / 子分类 / 品牌）
 */
export default function DecorateModules({ modules, pageModles, scrollTop, onLoadGoodsList, shopInfo, shopId, onRefreshShopDetail, moduleErrorPlaceholder, moduleEmptyPlaceholder, channelContext, priceDataVersion }: Props) {
    const pageModuleData = useMemo(() => normalizeDecorateModuleData(pageModles), [pageModles]);
    const normalizedModules = useMemo(() => (modules ?? []).map(normalizeModule), [modules]);
    const effectiveShopId = shopId ?? shopInfo?.shopId;
    /** 首个可见模块下标（会员页 MemberDecorate 同口径：isShow !== false 即可见，供 userInfo3 沉浸式判定） */
    const firstVisibleModuleIndex = normalizedModules.findIndex((m: any) => decorateFlag(m?.isShow, true));
    // 流光首屏接管页头，避免固定的页面标题遮住导航和搜索框。
    const showPageTitle = !!pageModuleData.title && normalizedModules[firstVisibleModuleIndex]?.type !== "auroraHeader";
    // Java stickyHeadIndex：频道首个可见模块是带频道跟随、无轮播图的 ceiling A2 时整块吸顶。
    const stickyHeadIndex = (() => {
        if (!channelContext?.barColor) return -1;
        const idx = normalizedModules.findIndex((m: any) => decorateFlag(m?.isShow, false));
        const item = idx >= 0 ? normalizedModules[idx] : null;
        if (!item || item.type !== "bannerA2") return -1;
        const mod = item.module;
        if (mod.bannerStyle?.effectType !== "ceiling" || Number(mod.bgType) === 1) return -1;
        const pics = mod.bannerContent?.picList;
        if (Array.isArray(pics) && pics.some((pic: any) => pic?.picUrl || pic?.picThumb)) return -1;
        return idx;
    })();
    const [showCatNav, setShowCatNav] = useState(0);
    const [show, setShow] = useState(false);
    const catIdRef = useRef(0);
    const [childCatInfoData, setChildCatInfoData] = useState<any[]>([]);
    const [brandInfoData, setBrandInfoData] = useState<any[]>([]);
    const [imgUrlData, setImgUrlData] = useState<any[]>([]);
    const [currentColor, setCurrentColor] = useState("");
    const [swiperHeight, setSwiperHeight] = useState(0);
    const instanceRef = useRef<any>(null);

    const onChangeCatNav = useCallback((data: CatNavData) => {
        const { categoryId, catColor, imgUrl, childCatInfo, brandInfo } = data;
        setChildCatInfoData(childCatInfo);
        setBrandInfoData(brandInfo);
        setImgUrlData(imgUrl);
        setCurrentColor(catColor);
        if (categoryId === catIdRef.current) return;
        catIdRef.current = categoryId; //  记录当前分类id
        // 对应旧 nextTick：状态批量更新后回调父级
        setTimeout(() => {
            if (catIdRef.current > 0) {
                setShowCatNav(1);
            } else {
                setShowCatNav(0);
            }
            setShow(true);
            onLoadGoodsList?.(categoryId);
        }, 0);
    }, [onLoadGoodsList]);

    const computeImgHeight = () => {
        setTimeout(async () => {
            const res = await getElementRect(".swiper-image", instanceRef.current);
            setSwiperHeight(res?.height ?? 0);
        }, 0);
    };

    return (
        <View ref={instanceRef as any}>
            {showPageTitle && (
                <ModuleErrorBoundary moduleType="navbar" resetKey={pageModles} placeholder={moduleErrorPlaceholder}>
                    <ModuleById type="navbar" module={pageModuleData} />
                </ModuleErrorBoundary>
            )}

            {normalizedModules.map((mod: any, index: number) => (
                <ModuleSlot
                    key={
                        SHOP_ID_MODULE_TYPES.has(mod.type) && priceDataVersion
                            ? `${mod.moduleIndex}:price${priceDataVersion}`
                            : mod.moduleIndex
                    }
                    mod={mod}
                    index={index}
                    show={show}
                    showCatNav={showCatNav}
                    scrollTop={mod.type === "catNav" ? scrollTop : 0}
                    effectiveShopId={effectiveShopId}
                    shopInfo={shopInfo}
                    onRefreshShopDetail={onRefreshShopDetail}
                    channelContext={channelContext}
                    isFirstVisible={index === firstVisibleModuleIndex}
                    isStickyHead={index === stickyHeadIndex}
                    needStatusBar={!showPageTitle}
                    immersive={!!pageModuleData.immersive && index === firstVisibleModuleIndex}
                    moduleErrorPlaceholder={moduleErrorPlaceholder}
                    moduleEmptyPlaceholder={moduleEmptyPlaceholder}
                    onChangeCatNav={onChangeCatNav}
                    onIsCut={setShow}
                />
            ))}

            {showCatNav === 1 && (
                <View className="decorate-category-panel">
                    {imgUrlData.length > 0 && (
                        <View className="bannerBox" style={`background: ${currentColor};`}>
                            <View className={`bannerWrap ${show ? "show" : ""}`}>
                                <Swiper
                                    current={0}
                                    indicatorDots={false}
                                    autoplay
                                    circular
                                    interval={3000}
                                    duration={500}
                                    indicatorColor="rgba(255,255,255,0.6)"
                                    indicatorActiveColor="#fff"
                                    style={{ height: swiperHeight + "px" }}
                                >
                                    {imgUrlData.map((item: any, index: number) => (
                                        <SwiperItem key={index}>
                                            <View className="swiper-slide">
                                                <Image
                                                    className="swiper-image"
                                                    mode="widthFix"
                                                    src={imageFormat(item.picUrl)}
                                                    onLoad={computeImgHeight}
                                                />
                                            </View>
                                        </SwiperItem>
                                    ))}
                                </Swiper>
                            </View>
                        </View>
                    )}

                    {childCatInfoData.length > 0 && (
                        <View className="categoryBox" style={`background: ${currentColor};`}>
                            <View className={`categoryWrap ${show ? "show" : ""}`}>
                                {childCatInfoData.map((item: any, index: number) =>
                                    index < 10 ? (
                                        <View
                                            key={index}
                                            className="item"
                                            onClick={() => redirect({ url: "/pages/search/result", param: { categoryId: item.categoryId } })}
                                        >
                                            <View className="item-img">
                                                <Image src={item.categoryPic} mode="widthFix" />
                                            </View>
                                            <View className="txt">{item.categoryName}</View>
                                        </View>
                                    ) : null
                                )}
                            </View>
                        </View>
                    )}

                    {brandInfoData.length > 0 && (
                        <View className="brandBox">
                            <View className={`brandWrap ${show ? "show" : ""}`}>
                                {brandInfoData.map((brand: any, index: number) =>
                                    index < 8 ? (
                                        <View key={index} className="item">
                                            <View
                                                className="itemWrap"
                                                onClick={() => redirect({ url: "/pages/search/result", param: { brandId: brand.brandId } })}
                                            >
                                                <Image src={brand.brandLogo} mode="widthFix" />
                                                <View className="txt">{brand.brandName}</View>
                                            </View>
                                        </View>
                                    ) : null
                                )}
                            </View>
                        </View>
                    )}
                </View>
            )}
        </View>
    );
}


interface ModuleSlotProps {
    mod: any;
    index: number;
    show: boolean;
    showCatNav: number;
    scrollTop: number;
    effectiveShopId?: number;
    shopInfo?: ShopDetailItem;
    onRefreshShopDetail?: (shopId?: number) => void;
    channelContext?: Props["channelContext"];
    isFirstVisible: boolean;
    isStickyHead: boolean;
    needStatusBar: boolean;
    immersive: boolean;
    moduleErrorPlaceholder?: boolean;
    moduleEmptyPlaceholder?: boolean;
    onChangeCatNav: (data: CatNavData) => void;
    onIsCut: (v: boolean) => void;
}

/**
 * One canvas module slot, memoized: an edit that leaves this module object
 * and its context primitives untouched skips rendering entirely, matching
 * the original editor where Vue reactivity only updates the edited module's
 * preview. Without memo every keystroke/slider tick re-rendered all modules
 * (swipers reset, product effects refired) and felt like a full refresh.
 */
const ModuleSlot = memo(function ModuleSlot({
    mod, index, show, showCatNav, scrollTop, effectiveShopId, shopInfo, onRefreshShopDetail,
    channelContext, isFirstVisible, isStickyHead, needStatusBar, immersive,
    moduleErrorPlaceholder, moduleEmptyPlaceholder, onChangeCatNav, onIsCut
}: ModuleSlotProps) {
    // navbar（页面导航）不是列表模块：标题栏配置走页面设置 pageModule，列表内不渲染。
    if (mod.type === "navbar") return null;
    const moduleData = mod.module;
    if (mod.type === "searchBar" && decorateFlag(mod?.isShow, false)) {
        return wrapEditorSlot(
            moduleEmptyPlaceholder,
            mod.type,
            mod,
            <ModuleErrorBoundary key={mod.moduleIndex} moduleType={mod.type} moduleIndex={index} resetKey={mod} placeholder={moduleErrorPlaceholder}>
                <ModuleById type="searchBar" module={moduleData} channelKey={channelContext?.key} />
            </ModuleErrorBoundary>,
            mod.moduleIndex
        );
    }
    if (mod.type === "searchBar2" && decorateFlag(mod?.isShow, false)) {
        return wrapEditorSlot(
            moduleEmptyPlaceholder,
            mod.type,
            mod,
            <ModuleErrorBoundary key={mod.moduleIndex} moduleType={mod.type} moduleIndex={index} resetKey={mod} placeholder={moduleErrorPlaceholder}>
                <ModuleById type="searchBar2" module={moduleData} />
            </ModuleErrorBoundary>,
            mod.moduleIndex
        );
    }
    if (mod.type === "catNav" && decorateFlag(mod?.isShow, false)) {
        return wrapEditorSlot(
            moduleEmptyPlaceholder,
            mod.type,
            mod,
            <ModuleErrorBoundary key={mod.moduleIndex} moduleType={mod.type} moduleIndex={index} resetKey={mod} placeholder={moduleErrorPlaceholder}>
                <View>
                    <ModuleById
                        type="catNav"
                        module={moduleData}
                        scrollTop={scrollTop}
                        shopId={effectiveShopId}
                        onChangeCatNav={onChangeCatNav}
                        onIsCut={onIsCut}
                    />
                    <ModuleById
                        type="catNavSticky"
                        module={moduleData}
                        scrollTop={scrollTop}
                        shopId={effectiveShopId}
                        onChangeCatNav={onChangeCatNav}
                        onIsCut={onIsCut}
                    />
                </View>
            </ModuleErrorBoundary>,
            mod.moduleIndex
        );
    }

    const Registered = MODULE_REGISTRY[mod.type];
    if (Registered && decorateFlag(mod?.isShow, false) && showCatNav === 0) {
        const props: DecorateModuleProps = { module: moduleData, moduleIndex: mod.moduleIndex, index };
        if (mod.type === "auroraHeader") {
            props.needStatusBar = needStatusBar;
            props.editorPreview = moduleEmptyPlaceholder;
            props.isFirstVisible = isFirstVisible;
        }
        if (mod.type === "bannerA2") {
            props.needStatusBar = needStatusBar;
            props.stickyHead = isStickyHead;
        }
        if (channelContext) {
            props.channelKey = channelContext.key;
            props.channelBarColor = channelContext.barColor;
            props.channelBarEdge = channelContext.barEdge;
            props.channelPageBg = channelContext.pageBg;
            props.channelStickyTop = channelContext.stickyTop;
            props.isFirstVisible = isFirstVisible;
        }
        if (SHOP_ID_MODULE_TYPES.has(mod.type) && effectiveShopId) {
            props.shopId = effectiveShopId;
        }
        if (mod.type === "shopInfo" && shopInfo) {
            props.shopInfo = shopInfo;
            props.onRefreshShopDetail = onRefreshShopDetail;
        }
        if (mod.type === "userInfo3" || mod.type === "user-info3") {
            props.immersive = immersive;
        }
        if (moduleEmptyPlaceholder && ["storeNav", "goodsShowcase", "starPicks", "promoTrio", "newcomerBenefits"].includes(mod.type)) props.editorPreview = true;
        if (mod.type === "commonTitle") {
            props.standaloneTitle = true;
            if (moduleErrorPlaceholder) props.editorPreview = true;
        }
        return (
            <View
                className={show ? "show" : ""}
                style={isStickyHead ? { position: "sticky", top: channelContext?.stickyTop ?? 0, zIndex: 98 } : undefined}
            >
                {wrapEditorSlot(
                    moduleEmptyPlaceholder,
                    mod.type,
                    mod,
                    <ModuleErrorBoundary moduleType={mod.type} moduleIndex={index} resetKey={mod} placeholder={moduleErrorPlaceholder}>
                        <Suspense fallback={null}>
                            <Registered {...props} />
                        </Suspense>
                    </ModuleErrorBoundary>
                )}
            </View>
        );
    }
    if (decorateFlag(mod?.isShow, false) && !Registered && showCatNav === 0) {
        console.warn(`[DecorateModules] 模块类型 ${mod.type} 尚未迁移（TODO B1-B6）`);
    }
    return null;
});

/** 从注册表取模块；navbar/catNavSticky 等特殊 key 走各自注册表 */
function ModuleById({ type, ...props }: { type: string } & DecorateModuleProps) {
    const Cmp = type === "catNavSticky" ? STICKY_REGISTRY["catNav"] : MODULE_REGISTRY[type];
    if (!Cmp) {
        console.warn(`[DecorateModules] 模块类型 ${type} 尚未迁移（TODO B1-B6）`);
        return null;
    }
    return (
        <Suspense fallback={null}>
            <Cmp {...props} />
        </Suspense>
    );
}
