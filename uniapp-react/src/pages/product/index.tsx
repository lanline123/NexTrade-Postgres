import { ownedContent } from "./src/PaidReading";
import { bannerKind, bannerStyle, type PriceBanners } from "../../../../shared/product-detail/priceBanner";
import DetailBody from "@/pages/product/DetailBody";
import { readBlocks, resolveDetailStyle } from "../../../../shared/product-detail/layout";
import { rpxToStyleLength } from "@/utils/styleLength";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Image, ScrollView, Text, View } from "@tarojs/components";
import Taro, { useDidHide, useDidShow, useRouter, useShareAppMessage, useShareTimeline, useUnload } from "@tarojs/taro";
import TigPopup from "@/components/tig/tig-popup/TigPopup";

import ProductGroupon from "./src/productGroupon";
import ProductNav from "./src/productNav";
import ProductImg from "./src/productImg";
import ProductImgDecorate from "./src/productImgDecorate";
import ProductTitleInfo, { type ProductTitleInfoRef } from "./src/productTitleInfo";
import WholesalePriceTable from "@/components/wholesale/WholesalePriceTable";
import WholesaleSkuPopup, { type WholesaleSkuPopupRef } from "@/components/wholesale/WholesaleSkuPopup";
import { useWholesale } from "./composables/useWholesale";
import { useWholesaleStore } from "@/store/wholesale";
import ProductComment from "./src/productComment";
import EvaluateCard from "./src/evaluateCard";
import MerchantShopInfo from "./src/merchantShopInfo";
import Specification, { type SpecificationRef, type SpecificationSendValuePayload } from "@/components/product/specification";
import { isActivityVisible } from "@/components/masonry/ActivityCard";
import ProductCoupon from "./src/productCoupon";
import { activityCard } from "./src/productCoupon/ActivityCard";
import ProductCouponEntry from "./src/productCouponEntry";
import ProductGrouponMore from "./src/productGrouponMore";
import ProductContent from "./src/productContent";
import AttrCard from "./src/attrCard";
import AfterSaleCard from "./src/afterSaleCard";
import ServiceCard from "./src/serviceCard";
import ProductDescription from "./src/productDescription";
import DescriptionCard from "./src/descriptionCard";
import { PD_PAGE_ORDER, resolvePdSortBlocks, sortPdBlocks, type PdSortKey } from "./sortBlocks";
import Animation from "./src/animation";
import ErrorComp from "./src/error";
import Recommend from "@/components/recommend";
import ProductActionBar, { type ProductActionBarRef } from "./components/ProductActionBar";
import InquiryForm from "./src/inquiryForm";
import { priceGateCopy, resolveInquiryState, skuIsInquiry } from "@/utils/inquiry";
import { usePageGuards } from "@/utils/pageMixin";
import TigLayout, { type TigLayoutRef } from "@/components/tig/tig-layout/TigLayout";
import MainHeader from "@/components/mainHeader";
import TigImage from "@/components/tig/tig-image/TigImage";
import TigBackTop from "@/components/tig/tig-back-top";
import TigLoadingPage from "@/components/tig/tig-loadingpage";
import type { SkuPromotion } from "@/types/product/product";
import { asyncGetCartCount } from "@/api/cart/cart";
import { getUpstreamSpecs, type UpstreamSpec } from "@/api/upstream";
import FormatPrice from "@/components/format-price/FormatPrice";
import { getH5ProductDetailDecorate } from "@/api/home/home";
import { parseDecorateModule } from "@/utils/decorateModuleData";
import { resolveMiniScene } from "@/api/common";
import { redirect, staticResource, isB2B, parseQueryString, isMerchant, isO2o, isOverseas, rpx2px } from "@/utils";
import { normalizeProductShareUrl, resolveProductShopId } from "@/utils/productShare";
import { productImage } from "@/utils/format";
import { clearJsonLd } from "@/utils/seo";
import { useConfigStore } from "@/store/config";
import { useUserStore } from "@/store/user";
import { useCartStore } from "@/store/cart";
import { t } from "@/utils/i18n";
import {
    useProductDetail,
    useProductAction,
    useProductStyle,
    useProductType,
    type ProductStyle
} from "./composables";
import { useProductRawImageDownload } from "./composables/useProductRawImageDownload";

import "./index.scss";

/**
 * 商品详情页（自旧 uniapp pages/product/index.vue 移植）
 * - 展示商品图片、标题、价格、规格、评论等完整信息
 * - 支持秒杀、拼团、周期购、预约服务等多种商品类型
 * - SKU选择、购物车、立即购买等核心交互
 * - 门店信息、优惠券领取、收藏分享等功能
 */

// ===== 商详装修配置（pageType=8）=====
interface ProductDecorateConfig {
    cardLayout?: boolean;
    cardSettings?: Record<string, unknown>;
    showCollect?: boolean;
    detailBlocks?: unknown;
    priceBanners?: PriceBanners;
    /** 展示风格：A1-标准 / A2-门店 / A3-跨境 */
    decorateStyle?: ProductStyle;
    /** 主图比例 */
    imageRatio?: "4:3" | "4:5" | "1:1";
    /** 轮播图左右边距（px） */
    imageMargin?: number | string;
    /** 主图显示模式：1-完整显示，2-铺满裁切 */
    imageMode?: number | string;
    /** 主图圆角 */
    imageRadiusStyle?: "square" | "round" | "large";
    /** 标题大小 */
    titleSize?: "large" | "medium" | "small";
    /** 标题颜色 */
    titleColor?: string;
    /** 标题最多显示行数 */
    titleMaxLines?: 1 | 2 | 3;
    /** 价格颜色 */
    priceColor?: string;
    /** 商品划线价颜色 */
    marketPriceColor?: string;
    /** 购买栏样式：1-圆润 2-直角 */
    buyBarStyle?: 1 | 2;
    /** 按钮圆角 */
    buttonRadius?: number;
    /** 底部是否显示首页入口 */
    showHome?: boolean;
    /** 底部是否显示客服入口 */
    showService?: boolean;
    /** 底部是否显示购物车入口 */
    showCart?: boolean;
    /** 是否显示店铺信息 */
    showShop?: boolean;
    /** 页面背景色 */
    backgroundColor?: string;
    /** 内容区块背景色 */
    contentBackgroundColor?: string;
    /** 是否显示 A3 顶部商城头部 */
    showHeader?: boolean;
    /** 五区块（活动/规格/评价/售后/领劵）排序与显隐，消费口径见 sortBlocks.ts */
    moduleSortList?: Array<{ key: string; label?: string; visible?: boolean | string | number }>;
}

/** 规格弹窗 sendValue 载荷（旧 Ival：discountEndTime/cycleInfo 在 React 规格组件载荷中可能缺省） */
type Ival = SpecificationSendValuePayload;

/** 状态双写（对应旧 ref 同步写语义）：state + ref 镜像 */
function useStateWithRef<T>(initial: T) {
    const [value, setValue] = useState<T>(initial);
    const valueRef = useRef<T>(initial);
    const setBoth = (next: T) => {
        valueRef.current = next;
        setValue(next);
    };
    return [value, valueRef, setBoth] as const;
}

export default function ProductIndex() {
    usePageGuards();
    const router = useRouter();

    const configStoreShowSelledCount = useConfigStore((s) => s.showSelledCount);
    const configStoreProductCommentEnabled = useConfigStore((s) => s.productCommentEnabled);
    const configStoreSafeBottom = useConfigStore((s) => s.safeAreaInsets.bottom);
    const userToken = useUserStore((s) => s.token);
    const userServiceConfigShow = useUserStore((s) => s.serviceConfig.show);
    const setCartCount = useCartStore((s) => s.setCartCount);

    // ===== 页面级状态 =====
    const [type, typeRef, setTypeBoth] = useStateWithRef("");
    const specificationRef = useRef<SpecificationRef | null>(null);
    const wholesaleSkuRef = useRef<WholesaleSkuPopupRef | null>(null);
    const titleInfoRef = useRef<ProductTitleInfoRef | null>(null);
    const layoutRef = useRef<TigLayoutRef | null>(null);
    const actionBarRef = useRef<ProductActionBarRef | null>(null);
    const [showAttrRef, setShowAttrRef] = useState(false);
    const [showCoupon, setShowCoupon] = useState<boolean | "activities">(false);
    const [, formTypeRef, setFormTypeBoth] = useStateWithRef(false);
    const [activeModule, setActiveModule] = useState(".product-area");
    const [animationPosition, setAnimationPosition] = useState({
        top: 0,
        left: 0
    });
    const [showAnimation, setShowAnimation] = useState(false);
    const [cartCount, setCartCountState] = useState<number>(0);
    const [isCollectState, setIsCollectState] = useState(false);

    // 页面滚动位置（对应旧 useScrollTop hook：onPageScroll 记录 scrollTop）
    const [scrollTop, setScrollTop] = useState(0);
    Taro.usePageScroll((e) => {
        setScrollTop(e.scrollTop);
    });

    // ===== 商详装修配置（pageType=8）=====
    const [decorateConfig, setDecorateConfig] = useState<ProductDecorateConfig>({});
    const [decorateModuleType, setDecorateModuleType] = useState<string | undefined>(undefined);
    // 装修配置是否已落地（成功或失败都算）：纳入 loading 闸，防首帧按兜底风格渲染后闪切
    // 【原版有·我方改口径】原版 loading 闸只等详情+规格，装修接口慢时先露兜底 A2 再切配置风格
    const [decorateLoaded, setDecorateLoaded] = useState(false);
    const decorateStyle = decorateConfig.decorateStyle;

    // ===== 商详风格决策（A1 / A2 / A3 三风格切换入口）=====
    const { productStyle, isVortmallStyle, isO2oStyle, isOverseasStyle } = useProductStyle({
        decorateStyle,
        moduleType: decorateModuleType
    });

    // A1 / A3 始终使用装修版轮播，配置异步到达时只更新属性，不切换整个组件。
    const cards = !!decorateConfig.cardLayout;
    const useDecorateImg = cards || isVortmallStyle || isOverseasStyle;

    // 页面底色覆盖模块间距；内容底色控制各内容卡片。旧数据未配置内容底色时保持白色。
    const pageStyle = useMemo<Record<string, string>>(() => {
        const configuredPageBackground = decorateConfig.backgroundColor;
        // A2 历史默认值为 transparent，会透出 tig-layout 的白底，看起来像“背景色无效”；统一迁移为门店风浅灰底。
        const pageBackground =
            productStyle === "A2" && (!configuredPageBackground || configuredPageBackground === "transparent") ? "#f5f5f5" : configuredPageBackground;
        const contentBackground = decorateConfig.contentBackgroundColor || "#ffffff";
        const fallbackPageBackground = isVortmallStyle ? "#f7f7f7" : "#f5f5f5";
        const style: Record<string, string> = {
            "--product-page-bg": pageBackground || fallbackPageBackground,
            "--product-content-bg": contentBackground,
            "--product-title-color": decorateConfig.titleColor || "#1a1a1a",
            "--product-price-color": decorateConfig.priceColor || "#2a3145",
            "--product-market-price-color": decorateConfig.marketPriceColor || "#999"
        };
        return pageBackground ? { ...style, backgroundColor: pageBackground } : style;
    }, [decorateConfig, productStyle, isVortmallStyle]);

    // 装修字段可能以字符串形式下发，统一归一：布尔（"false" 视为 false）、数字
    const toDecorateBool = (val: unknown) => {
        if (val === undefined || val === null || val === "") return undefined;
        return !(val === false || val === "false" || val === 0 || val === "0");
    };
    const toDecorateNumber = (val: unknown) => {
        if (val === undefined || val === null || val === "") return undefined;
        const value = Number(val);
        return Number.isFinite(value) ? value : undefined;
    };

    // A3 头部是否展示由运行环境、装修风格与显隐配置共同决定；兼容接口下发 false / 0 / "0"。
    const showMainHeader = isOverseas() && isOverseasStyle && toDecorateBool(decorateConfig.showHeader) !== false;

    // A1 / A2 / A3 功能区保持一致：O2O 普通商品均可查看当前门店并切换门店。
    // shopId 未落地时 productShopInfo 会显示商城兜底信息，仍可携带 productId 进入门店列表。
    const showStoreSwitch = isO2o() && type !== "exchange";

    // 详情五区块排序/显隐解析（moduleSortList；口径见 sortBlocks.ts）
    const blocks = useMemo(() => readBlocks(decorateConfig.detailBlocks), [decorateConfig.detailBlocks]);
    const hasBuy = !blocks || blocks.some(b => b.key === "buy" && b.visible);
    const hasPrice = !blocks || blocks.some(b => b.key === "price" && b.visible);
    const pdResolution = useMemo(() => resolvePdSortBlocks(decorateConfig.moduleSortList), [decorateConfig.moduleSortList]);

    // 底栏装修配置
    const actionBarDecorate = useMemo(
        () => ({
            buyBarStyle: toDecorateNumber(decorateConfig.buyBarStyle) as 1 | 2 | undefined,
            buttonRadius: toDecorateNumber(decorateConfig.buttonRadius),
            showCollect: toDecorateBool(decorateConfig.showCollect),
            showHome: toDecorateBool(decorateConfig.showHome),
            showService: toDecorateBool(decorateConfig.showService),
            showCart: toDecorateBool(decorateConfig.showCart)
        }),
        [decorateConfig]
    );

    /**
     * @description 拉取商详装修配置（pageType=8）
     * 匹配 productDetailA1/A2/A3；decorateStyle 缺失时按 type 回填，保证风格与模块一致
     */
    const fetchDecorateConfig = async (previewId?: string | number) => {
        try {
            const result: any = await getH5ProductDetailDecorate(previewId);
            const moduleList = Array.isArray(result?.moduleList)
                ? result.moduleList
                : Array.isArray(result?.data?.moduleList)
                  ? result.data.moduleList
                  : [];
            const item = moduleList.find((m: any) => ["productDetailA1", "productDetailA2", "productDetailA3"].includes(m.type ?? "")) ?? moduleList[0];
            const moduleData = parseDecorateModule(item?.module) as ProductDecorateConfig;
            const moduleType = item?.type ?? "";
            setDecorateModuleType(moduleType || undefined);
            // 接口未回 decorateStyle 时，按模块 type 回填，避免 A1 误落成门店风
            if (!moduleData.decorateStyle) {
                if (moduleType === "productDetailA1") moduleData.decorateStyle = "A1";
                else if (moduleType === "productDetailA2") moduleData.decorateStyle = "A2";
                else if (moduleType === "productDetailA3") moduleData.decorateStyle = "A3";
            }
            setDecorateConfig(resolveDetailStyle(moduleData));
        } catch (error) {
            console.error(error);
            setDecorateConfig({});
            setDecorateModuleType(undefined);
        } finally {
            setDecorateLoaded(true);
        }
    };

    // ===== 商品详情数据 =====
    // 批发状态在 useProductDetail 之后声明，onDetailLoaded 是异步回调，用 ref 桥接避免闭包 TDZ
    const wholesaleRef = useRef<any>(null);
    const detail = useProductDetail({
        type,
        onDetailLoaded: (result?: any) => {
            wholesaleRef.current?.populate(result);
            // 对应旧 nextTick(() => layoutRef.value?.handleLog())
            setTimeout(() => {
                layoutRef.current?.handleLog();
            }, 0);
            // 价格门控（第 2 期）：记录详情载荷的门控标记，供价格位/购买区渲染四态
            setDetailGate({
                visible: result?.priceVisible !== false,
                gate: result?.priceGate
            });
            // 卡片「询价」按钮跳入时带 ?inquiry=1：详情落地后自动打开留资表单
            if (String(router.params?.inquiry ?? "") === "1") {
                setInquiryOpen(true);
            }
        }
    });
    const {
        productId,
        specificationId,
        skuId,
        product,
        picList,
        videoList,
        attrList,
        serviceList,
        descArr,
        productPrice,
        productStock,
        exchangeIntegral,
        promotionList,
        shopId,
        shopInfo,
        cycleInfo,
        isCycleBuy,
        isSubCard,
        activityBgImage,
        loadEndStatus,
        detailLoaded,
        failLoad,
        productOffline,
        getProductDetail,
        getShopInfo,
        getLoadStatus,
        setSkuId,
        setProductStock,
        setPromotionList,
        setProductPrice,
        setProduct
    } = detail;

    // ===== B2B 批发能力（身份驱动，与零售 specification 互斥；弹层批次前的展示切片）=====
    const wholesale = useWholesale({ product, skuList: detail.skuList || [], productPrice });
    wholesaleRef.current = wholesale;
    const {
        wholesalePriceList,
        wholesaleProductPriceMode,
        wholesaleBuyRule,
        wholesaleBuyRuleLoaded,
        wholesaleDisplayModel,
        setWholesaleDisplayModel,
        wholesaleRetailMax,
        wholesaleMoq,
        onWholesaleAddSuccess
    } = wholesale;

    // 优惠行只按「能渲染出可见标签」的促销条目判定存在（与瀑布流卡 / productTitleInfo 同口径，
    // 见 components/masonry/ActivityCard 的 isActivityVisible）：无可见条目时整行不渲染，
    // 行文案取第一个可见条目的名称，不再显示不可见条目（type=0 等）的名称。
    const visiblePromotionList = useMemo(() => promotionList.filter((item) => isActivityVisible(item)), [promotionList]);

    const rawImageDownload = useProductRawImageDownload(detail.rawImageContext, detail.reloadRawImageDetail);

    // ===== 询价（第 3 期）+ 价格门控（第 2 期）=====
    /** 留资表单显隐 */
    const [inquiryOpen, setInquiryOpen] = useState(false);
    /** 详情载荷的价格门控标记（后端下发；visible=false 时价格已被置空） */
    const [detailGate, setDetailGate] = useState<{ visible: boolean; gate?: string }>({ visible: true });
    /** 当前所选 SKU 行（skuId 由规格组件/默认 SKU 维护） */
    const selectedSkuRow = (detail.skuList || []).find((s: any) => Number(s.skuId) === Number(skuId));

    // ===== 上游货源规格（我方新增）：详情只展示价格范围和交付提示 =====
    const [upstreamSpecs, setUpstreamSpecs] = useState<UpstreamSpec[]>([]);
    useEffect(() => {
        const pid = Number(productId || 0);
        if (!pid) return;
        let alive = true;
        setUpstreamSpecs([]);
        getUpstreamSpecs(pid)
            .then((rows) => {
                if (alive && Array.isArray(rows)) setUpstreamSpecs(rows);
            })
            .catch(() => {
                /* 无上游规格时保持现有规格渲染 */
            });
        return () => {
            alive = false;
        };
    }, [productId]);

    const selectableSpecs = detail.skuList?.length ? upstreamSpecs.filter(spec => Number(spec.skuId) > 0) : upstreamSpecs;

    const prices = selectableSpecs.map(spec => Number(spec.salePrice)).filter(Number.isFinite);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    const productIsInquiry = Number((product as any).isInquiry) === 1;
    /** 有效询价态：所选 SKU 询价，或未选规格且整品全询价（与 PC 同口径） */
    const inquiryActive =
        skuIsInquiry(selectedSkuRow as any, productIsInquiry) ||
        (!selectedSkuRow && resolveInquiryState(product as any) === "all");
    /** 门控生效（询价商品全员同态，不受门控影响） */
    const gateActive = !detailGate.visible && !inquiryActive;
    const gateCopy = gateActive ? priceGateCopy(detailGate.gate) : null;
    /** 价格位覆盖文案：询价态显示「询价」，门控态显示四态文案 */
    const priceOverrideText = inquiryActive ? t("询价") : gateCopy?.text;

    const showMerchantShop = useMemo(
        () =>
            isMerchant() &&
            type !== "exchange" &&
            toDecorateBool(decorateConfig.showShop) !== false &&
            Object.keys(shopInfo).length > 0 &&
            Number.isInteger(shopInfo.shopId) &&
            shopInfo.shopId > 0,
        [type, decorateConfig.showShop, shopInfo]
    );

    // 跨境风格（A3）商品详情卡展开态
    const [descShowMore, setDescShowMore] = useState(false);
    // 商品详情有内容时默认展开，无内容时保持收起
    useEffect(() => {
        setDescShowMore(!!descArr?.length);
    }, [descArr?.length]);

    const productContentBottomPadding = useMemo(() => {
        const actionBarHeight = isOverseasStyle ? 120 : 110;
        const hasProductStatus = detailLoaded && (product.productStatus === 0 || productStock === 0);
        const statusHeight = hasProductStatus ? 60 : 0;
        const safeInset = isOverseasStyle ? `max(0px, env(safe-area-inset-bottom, 0px) - ${rpxToStyleLength(35)})` : "env(safe-area-inset-bottom, 0px)";
        let paddingBottom = `calc(${rpxToStyleLength(actionBarHeight + statusHeight)} + ${safeInset})`;

        // 对应旧 #ifdef MP-WEIXIN：微信端底栏实际为 110rpx；安全区是 px。A3 内部已有 35rpx，仅补足超出的部分。
        if (process.env.TARO_ENV === "weapp") {
            const miniActionBarHeight = isOverseasStyle ? 120 : 110;
            const windowWidth = Taro.getSystemInfoSync().windowWidth || 375;
            const overseasBaseBottom = (35 * windowWidth) / 750;
            const safeBottom = isOverseasStyle ? Math.max(configStoreSafeBottom - overseasBaseBottom, 0) : configStoreSafeBottom;
            paddingBottom = `calc(${miniActionBarHeight + statusHeight}rpx + ${safeBottom}px)`;
        }

        return paddingBottom;
    }, [isOverseasStyle, detailLoaded, product.productStatus, productStock, configStoreSafeBottom]);

    // A3 标题装修：字号与 Admin 预览的 14 / 15 / 16px 对应为 28 / 30 / 32rpx。
    const overseasTitleSizeMap: Record<NonNullable<ProductDecorateConfig["titleSize"]>, number> = {
        small: 28,
        medium: 30,
        large: 32
    };
    const [isOverseasNameExpanded, setIsOverseasNameExpanded] = useState(false);
    const isOverseasNameExpandedRef = useRef(false);
    const setIsOverseasNameExpandedBoth = (val: boolean) => {
        isOverseasNameExpandedRef.current = val;
        setIsOverseasNameExpanded(val);
    };
    const [showOverseasNameExpandBtn, setShowOverseasNameExpandBtn] = useState(false);

    const overseasNameStyle = useMemo<Record<string, string | number>>(() => {
        const titleSize = overseasTitleSizeMap[decorateConfig.titleSize || "small"] || overseasTitleSizeMap.small;
        const configuredLines = toDecorateNumber(decorateConfig.titleMaxLines);
        const titleMaxLines = configuredLines && configuredLines >= 1 && configuredLines <= 3 ? configuredLines : 2;

        const style: Record<string, string | number> = {
            color: decorateConfig.titleColor || "#1a1a1a",
            fontSize: `${titleSize}rpx`,
            lineHeight: "1.45",
            wordBreak: "break-all"
        };
        if (!isOverseasNameExpanded) {
            style.display = "-webkit-box";
            style.WebkitBoxOrient = "vertical";
            style.WebkitLineClamp = String(titleMaxLines);
            style.overflow = "hidden";
        }
        return style;
    }, [decorateConfig.titleSize, decorateConfig.titleMaxLines, decorateConfig.titleColor, isOverseasNameExpanded]);

    const measureOverseasName = (retries = 3) => {
        if (blocks || !isOverseasStyle || !product?.productName) return;
        const titleSize = overseasTitleSizeMap[decorateConfig.titleSize || "small"] || overseasTitleSizeMap.small;
        const configuredLines = toDecorateNumber(decorateConfig.titleMaxLines);
        const titleMaxLines = configuredLines && configuredLines >= 1 && configuredLines <= 3 ? configuredLines : 2;
        const lineHeight = rpx2px(titleSize * 1.45);
        Taro.createSelectorQuery()
            .select(".overseas-head__name-inner")
            .boundingClientRect((rect: any) => {
                if (rect && rect.height > 0) {
                    const overflows = rect.height > lineHeight * (titleMaxLines + 0.25);
                    setShowOverseasNameExpandBtn(overflows);
                    if (overflows) setIsOverseasNameExpandedBoth(false);
                    else setIsOverseasNameExpandedBoth(false);
                } else if (retries > 0) {
                    setTimeout(() => measureOverseasName(retries - 1), 200);
                }
            })
            .exec();
    };

    const checkOverseasNameOverflow = () => {
        if (!isOverseasStyle || !product?.productName) return;
        // 先展开测量完整文本高度，再恢复到默认折叠状态。
        setIsOverseasNameExpandedBoth(true);
        setTimeout(() => measureOverseasName(), 150);
    };

    // 对应旧 watch([productName, productStyle, titleSize, titleMaxLines], ..., { flush: "post" })
    useEffect(() => {
        checkOverseasNameOverflow();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [product?.productName, productStyle, decorateConfig.titleSize, decorateConfig.titleMaxLines]);

    // ===== 商品类型判断 =====
    const { isReservation, isPresale, productPresale, isSubCardReservationProduct, reserveModeText, reserveTipText } = useProductType({
        product,
        isSubCard
    });

    // ===== 商品操作 / 拼团 =====
    const action = useProductAction({ specificationRef });
    const {
        showMoreGroupon,
        setShowMoreGroupon,
        grouponEnable,
        grouponRecordInfo,
        groupList,
        twoGroupList,
        totalGroupCount,
        showSpecification,
        showGrouponPopup,
        handleShowMore,
        handleJoinGroup,
        getGrouponRecords
    } = action;

    // 批发态（批发商身份 + 总开关 + 商品命中批发 wholesalePriceList 非空）
    const isWholesaleMode = wholesale.isWholesaleMode;
    const [quickPurchase, setQuickPurchase] = useState(false);

    /**
     * @description 规格入口（加购 / 立即购买 / 单独购买）：批发态短路唤起批发弹层，否则委托零售逻辑
     * @param isQuick true=立即购买（加车后进结算页）；其余（含点击事件对象）=加入购物车
     */
    const onShowSpecification = (_isQuick?: unknown) => {
        if (isWholesaleMode) {
            wholesaleSkuRef.current?.handleShowPopup(_isQuick === true);
            return;
        }
        setQuickPurchase(_isQuick === true);
        showSpecification();
    };

    /**
     * @description 开团入口：批发态短路唤起批发弹层（批发不参与拼团开团，退化为加购），否则委托零售开团
     */
    const onShowGrouponPopup = () => {
        if (isWholesaleMode) {
            wholesaleSkuRef.current?.handleShowPopup(false);
            return;
        }
        showGrouponPopup();
    };

    // ===== SKU 回传状态（number 语义，兼容 productTitleInfo / specification props）=====
    const [offerPromotions, setOfferPromotions] = useState<SkuPromotion[]>([]);
    const [skuStr, setSkuStr] = useState<string>("");
    const [productOriginPrice, setProductOriginPrice] = useState<string | number | null>(null);
    const [productNumber, setProductNumber] = useState<number>(1);
    const [isSeckill, setIsSeckill] = useState<number>(0);
    const [seckillValue, setSeckillValue] = useState<any>({});
    const [isDiscount, setIsDiscount] = useState<number>(0);
    const [discountValue, setDiscountValue] = useState<any>({});
    const [, discountEndTimeRef, setDiscountEndTimeBoth] = useStateWithRef<string>("");
    const [isGroupon, setIsGroupon] = useState<number>(0);
    const [grouponValue, setGrouponValue] = useState<any>({});

    // 秒杀属于活动资格购买；限时折扣不满足资格时仍可按普通价格购买
    const memberRestricted = useMemo(() => {
        if (isSeckill) return seckillValue?.canJoin === false;
        return false;
    }, [isSeckill, seckillValue]);

    const memberRestrictTip = useMemo(() => {
        return (isSeckill ? seckillValue?.restrictTip : discountValue?.restrictTip) || "";
    }, [isSeckill, seckillValue, discountValue]);

    /**
     * @description 显示规格参数弹窗
     */
    const showDrawer = () => {
        setShowAttrRef(true);
    };

    /**
     * @description 接收规格组件传递的商品信息
     * 包含价格、库存、促销活动、拼团信息等
     * @param val 商品规格相关数据
     */
    const getValue = (val: Ival) => {
        if (val.productSkuId && val.skuStr) {
            setSkuStr(val.skuStr);
        }
        // 规格组件回传的库存可能是 string/undefined，这里统一转 number，保证后续判断稳定
        setProductStock(Number((val as any)?.productStock ?? 0));
        setPromotionList(val.promotionList);
        setOfferPromotions(val.allPromotions ?? val.promotionList);
        setProductPrice(String(val.productPrice));
        setProductOriginPrice((val as any).cycleInfo?.originalPrice || val.productOriginPrice);
        setProduct((prev) => ({ ...prev, marketPrice: (val.marketPrice || val.productOriginPrice || prev.marketPrice) as any }));
        setProductNumber(val.productNumber);
        setIsSeckill(val.isSeckill);
        setSeckillValue(val.seckillValue);
        setIsDiscount(val.isDiscount);
        setDiscountValue(val.discountValue);
        setDiscountEndTimeBoth((val as any).discountEndTime ?? "");
        setGrouponValue(val.grouponValue);
        // 旧 ref 写入后同步读取，这里以本次载荷为据，避免读到上一次渲染的 state
        const nextIsGroupon = val.grouponValue?.productId ? 1 : 0;
        setIsGroupon(nextIsGroupon);

        // 预售优先：预售商品不再叠加秒杀/折扣/拼团活动，避免标题区同时显示秒杀价与预售价
        if (isPresale) {
            setIsSeckill(0);
            setIsDiscount(0);
            setIsGroupon(0);
        }

        if (nextIsGroupon) {
            void getGrouponRecords(product.productId as number);
        }

        // 预售（SKU 联动定金）
        if ((val as any).depositAmount !== undefined && (val as any).depositAmount !== null && isPresale) {
            setProduct((prev) => {
                if (!prev.presaleInfo) return prev;
                return { ...prev, presaleInfo: { ...prev.presaleInfo, depositAmount: Number((val as any).depositAmount) } };
            });
        }
    };

    // 定金预售：尾款时间文案
    const paymentTimeText = useMemo(() => {
        const info = productPresale;
        if (!info || Number(info.saleMode) !== 2) return "";

        if (Number(info.finalPaymentType) === 1) {
            const start = info.finalPaymentRelativeDays ? t("付定金{0}天后开始", { 0: info.finalPaymentRelativeDays }) : t("付定金后即可支付");
            const duration = (info.finalPaymentDurationDays ? info.finalPaymentDurationDays + t("天") : "") +
                (info.finalPaymentDurationHours ? info.finalPaymentDurationHours + t("小时") : "");
            return duration ? start + t("，限") + duration : start;
        }
        if (info.finalPaymentStartTime && info.finalPaymentEndTime) return info.finalPaymentStartTime + " – " + info.finalPaymentEndTime;
        return info.finalPaymentStartTime ? `${info.finalPaymentStartTime}${t("开始")}` : "";
    }, [productPresale]);

    // 预售：发货时间文案
    const deliverTimeText = useMemo(() => {
        const info = productPresale;
        if (!info) return "";

        if (Number(info.deliveryType) === 3) return t(Number(info.restockMode) === 2 ? '到货时间待定，补货后由商家确认发卡' : '到货即发，补货时间待定，按付清顺序发卡');
        if (Number(info.deliveryType) === 1) {
            const days = info.deliveryRelativeDays ? `${info.deliveryRelativeDays}${t("天")}` : "";
            const hours = info.deliveryRelativeHours ? `${info.deliveryRelativeHours}${t("小时")}` : "";
            return `${Number(info.saleMode) === 1 ? t("付全款") : t("付尾款")}${days}${hours}${t("后发货")}`;
        }
        return info.deliveryDate ? `${info.deliveryDate}${t("开始")}` : "";
    }, [productPresale]);

    /**
     * @description 获取购物车商品数量（用于底部栏角标显示）
     */
    const _getCartCount = async () => {
        try {
            const result = await asyncGetCartCount();
            const count = Number(result ?? 0);
            setCartCountState(count);
            // A3 跨境风格的顶部购物车使用全局 store 角标，需与详情页本地数量同步。
            setCartCount(count);
        } catch (error) {
            console.error(error);
        }
    };

    /**
     * @description 页面跳转
     * @param url 目标页面路径
     */
    const toPage = (url: string) => {
        redirect({ url });
    };

    /**
     * @description 计算商品参数名称展示文本
     */
    const shuxinText = useMemo(() => {
        if (attrList.normal && attrList.normal.length) {
            const names = attrList.normal.map((item: any) => item.attrName);
            return names.join("/");
        }
        return "";
    }, [attrList.normal]);

    /**
     * @description 跳转首页
     */
    const handleToHome = () => {
        Taro.switchTab({ url: "/pages/index/index" });
    };

    /**
     * @description 商品售罄/下架时跳转商品列表查看其他商品
     */
    const handleToProductList = () => {
        Taro.navigateTo({ url: "/pages/search/result" });
    };

    /**
     * @description 滚动到指定模块位置
     * @param module 模块选择器（如.product-area）
     */
    const handleScrollTo = (module: string) => {
        const query = Taro.createSelectorQuery();
        query.select(module).boundingClientRect();
        query.selectViewport().scrollOffset(() => {});
        query.exec((res: any) => {
            if (!res?.[0] || !res[1]) return;
            Taro.pageScrollTo({
                scrollTop: res[0].top + res[1].scrollTop - 50,
                duration: 0
            });
        });
    };

    const recommendEnabled = useConfigStore(s => s.isGuestLikeGoods);
    const anchors = useMemo(() => {
        const keys = blocks?.filter(b => b.visible).map(b => b.key) ?? ["image", "review", "detail"];
        const result: string[] = [];
        for (const key of keys) {
            if (key === "image") result.push(".product-area");
            if (key === "review" && configStoreProductCommentEnabled === 1 && (blocks || !pdResolution.hidden.has("review"))) result.push(".evaluate-area");
            if (key === "detail") result.push(cards ? ".pd-detail-tabs" : ".product-detail-area");
            if (key === "recommend" && recommendEnabled) result.push(".pd-recommend-area");
        }
        return result;
    }, [blocks, cards, configStoreProductCommentEnabled, pdResolution, recommendEnabled]);

    useEffect(() => {
        if (!decorateLoaded || loadEndStatus || failLoad) return;
        const page = (Taro.getCurrentInstance().page ?? {}) as any;
        const windowHeight = Taro.getSystemInfoSync().windowHeight || 667;
        setActiveModule(anchors[0] ?? "");
        const observers = anchors.map(selector => {
            const observer = Taro.createIntersectionObserver(page, { observeAll: false });
            observer.relativeToViewport({ bottom: -(windowHeight - 200) }).observe(selector, res => {
                if ((res.intersectionRatio ?? 0) > 0) setActiveModule(selector);
            });
            return observer;
        });
        return () => observers.forEach(observer => observer.disconnect());
    }, [anchors, decorateLoaded, loadEndStatus, failLoad]);

    useUnload(() => {
        rawImageDownload.onUnload();
        // 对应旧 #ifdef H5
        if (process.env.TARO_ENV === "h5") {
            clearJsonLd();
        }
        const pages = Taro.getCurrentPages();
        const index = pages.findIndex((item: any) => item.route === "pages/product/index");
        if (index === -1) {
            Taro.eventCenter.off("refreshStoreInfo");
        }

        // 对应旧 #ifdef H5 || APP（Taro 无 App 运行时，仅 H5 处理）
        if (process.env.TARO_ENV === "h5") {
            (Taro as any).closePreviewImage?.();
        }
    });

    /**
     * @description 保存分销员推广商品关系
     * 用于追踪分销员推广业绩
     * @param salesmanId 分销员ID
     * @param pid 商品ID
     */
    const saveSalesmanProducts = (salesmanId: string, pid: string) => {
        let salesmanProducts = Taro.getStorageSync("salesmanProducts") || [];
        if (salesmanProducts.length > 0) {
            const index = salesmanProducts.findIndex((item: any) => item.productId == pid);
            if (index !== -1) {
                salesmanProducts[index].salesmanId = salesmanId;
            }
        }
        salesmanProducts = [...salesmanProducts, { salesmanId, productId: pid }];
        Taro.setStorageSync("salesmanProducts", salesmanProducts);
    };

    const init = async (option: any) => {
        if (option) {
            // 对应旧 #ifdef MP-WEIXIN
            if (process.env.TARO_ENV === "weapp" && option.scene) {
                const sceneStr = decodeURIComponent(String(option.scene));
                Object.assign(option, parseQueryString(sceneStr));
                if (option.s && !option.salesmanId) {
                    option.salesmanId = option.s;
                }
                if (!option.id && sceneStr && !sceneStr.includes("=")) {
                    try {
                        const resolved = await resolveMiniScene(sceneStr);
                        if (resolved?.id) {
                            option.id = String(resolved.id);
                        }
                        if (resolved?.salesmanId) {
                            option.salesmanId = String(resolved.salesmanId);
                        }
                        if (resolved?.shopId !== undefined && resolved.shopId !== null) {
                            option.shopId = String(resolved.shopId);
                        }
                    } catch (error) {
                        console.error(error);
                    }
                }
                // 短码场景下若最终仍未解析出商品 ID，避免页面空白且无任何反馈
                if (!option.id && !option.sn) {
                    Taro.showToast({ title: t("商品参数无效，请重新进入"), icon: "none", duration: 2000 });
                    setTimeout(() => {
                        const pages = Taro.getCurrentPages();
                        if (pages.length > 1) {
                            Taro.navigateBack();
                        } else {
                            Taro.switchTab({ url: "/pages/index/index" });
                        }
                    }, 1500);
                    return;
                }
            }

            if (option.type) {
                // React 适配：旧 ref 写入同步生效；state 需等重渲染后 useProductDetail 的 typeRef 才更新，
                // 这里先写 ref 镜像，再等一拍（flushState）让 hook 读取到最新 type 后再发详情请求。
                typeRef.current = option.type;
                setTypeBoth(option.type);
            }
            const routeShopId = resolveProductShopId(option.shopId, isO2o());
            if (routeShopId !== undefined) {
                detail.setShopId(routeShopId);
                setFormTypeBoth(true);
            }

            const flushState = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
            if (option.type) {
                await flushState();
            }

            if (option.sn) {
                void getProductDetail({ sn: option.sn });
            } else if (option.id) {
                void getProductDetail(String(option.id));
            }
            if (option.skuId) {
                setSkuId(Number(option.skuId));
            }
            if (option.salesmanId) {
                const parsedSalesmanId = Number(option.salesmanId);
                if (Number.isInteger(parsedSalesmanId) && parsedSalesmanId > 0) {
                    saveSalesmanProducts(String(parsedSalesmanId), String(option.id));
                    Taro.setStorageSync("bindSalesmanId", parsedSalesmanId);
                }
            }
        }
    };

    // 对应旧 onLoad（uniapp onLoad 等价于 Taro React 页面首挂载 effect + useRouter.params）
    useEffect(() => {
        void (async () => {
            const option: any = router.params;
            void fetchDecorateConfig(option?.previewId);

            Taro.eventCenter.on("refreshStoreInfo", (id: number) => {
                if (id > -1) {
                    detail.setShopId(id);
                    setTimeout(() => {
                        if (option?.sn) {
                            void getProductDetail({ sn: option.sn });
                        } else if (option?.id) {
                            void getProductDetail(String(option.id));
                        }
                        specificationRef.current?.refresh();
                    }, 0);
                }
            });

            await init(option);
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 对应旧 onShow：购物车数量 + 原图下载生命周期（hook 生命周期外置）
    useDidShow(() => {
        void _getCartCount();
        rawImageDownload.onShow();
    });
    // 对应旧 hook 内部 onHide：切后台取消进行中的下载
    useDidHide(() => {
        rawImageDownload.onHide();
    });

    const [cartRect, setCartRect] = useState({
        left: 0,
        top: 0
    });

    /**
     * @description 触发加入购物车动画
     * 底部操作栏已抽为子组件，节点位置须通过子组件自身实例查询，
     * 以兼容小程序自定义组件的节点边界
     * @param val 是否显示动画
     */
    const getShowAnimation = async (val: boolean) => {
        // 购物车入口（飞入终点）
        const cartPos = await actionBarRef.current?.getCartPositionRect();
        if (cartPos) {
            setCartRect((prev) => ({ ...prev, top: cartPos.top - cartPos.height / 2, left: cartPos.left + cartPos.width / 2 }));
        }
        // 加购按钮（飞出起点）
        const cartBtn = await actionBarRef.current?.getCartBtnRect();
        if (cartBtn) {
            setAnimationPosition((prev) => ({ ...prev, top: cartBtn.top - cartBtn.height / 2, left: cartBtn.left + cartBtn.width / 2 }));
        }

        setShowAnimation(val);
        void _getCartCount();
    };

    const styleVariable = useMemo(() => {
        return {
            "--x": cartRect.left - animationPosition.left + "px",
            "--y": "8px"
        };
    }, [cartRect.left, animationPosition.left]);

    const getProductSharePath = () => {
        const pages = Taro.getCurrentPages();
        const options = (pages[pages.length - 1] as any)?.options || {};
        const params = { ...options, id: productId };
        const query = Object.entries(params)
            .filter(([key, value]) => key !== "scene" && value !== undefined && value !== null && value !== "")
            .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
            .join("&");
        return normalizeProductShareUrl(`/pages/product/index?${query}`, resolveProductShopId(product.shopId, isO2o()));
    };

    // 对应旧 onShareAppMessage / onShareTimeline（weapp 生效；H5 分享由 productShare 组件承载）
    useShareAppMessage(() => {
        return {
            title: product.productName,
            imageUrl: productImage(product),
            path: getProductSharePath()
        };
    });

    useShareTimeline(() => {
        return {
            title: product.productName,
            imageUrl: productImage(product),
            query: getProductSharePath().split("?")[1] || ""
        };
    });

    /**
     * @description 判断是否显示客服入口
     * 店铺配置了客服入口显示在商品详情页时显示
     */
    const showService = useMemo(() => {
        if (Object.keys(shopInfo).length > 0 && shopInfo.shopId !== 0) {
            if (shopInfo.kefuInlet && shopInfo.kefuInlet.length > 0 && shopInfo.kefuInlet.includes(1)) {
                return true;
            }
            return false;
        } else {
            return !!userServiceConfigShow;
        }
    }, [shopInfo, userServiceConfigShow]);

    // ===== 预约卡（A1 批发态与 before-store-switch 插槽复用）=====
    const renderReserveCard = () => (
        <View className="vortmall-reserve-card">
            <View className="reserve-row">
                <Text className="reserve-label">{t("预约方式")}</Text>
                <Text className="reserve-value">{t(reserveModeText)}</Text>
            </View>
            <View className="reserve-row">
                <Text className="reserve-label">{t("说明")}</Text>
                <Text className="reserve-value">{t(reserveTipText)}</Text>
            </View>
        </View>
    );

    // ===== 详情五区块节点（moduleSortList 排序/显隐，2026-11-21 方案二）=====
    // 区块 JSX 从原渲染位置抽为节点常量，再按生效顺序填回各区块的原锚点
    // （pdSlot）；未配置时填回结果与原位渲染逐字一致（见 sortBlocks.ts 口径）。
    // A3 活动优惠券条（紧跟价格活动条，对齐海外版商详）
    const pdCouponA3Node = !isWholesaleMode &&
            isOverseasStyle &&
            (isSeckill || isDiscount || isGroupon || isPresale || isCycleBuy) &&
            visiblePromotionList.length > 0 ? (
                <View className="overseas-activity-coupon-box">
                    <ProductCouponEntry
                        variant="overseas-activity"
                        title={visiblePromotionList[0]?.promotionName || t("优惠活动")}
                        onClick={() => setShowCoupon(true)}
                    />
                </View>
    ) : null;
    // A1 预售优惠券条（位于门店入口下方，对齐 vortmall 商详的信息顺序）
    const pdCouponA1Node = (() => {
            // 对应旧 computed showVortmallStandaloneCoupon
            const showVortmallStandaloneCoupon =
                isVortmallStyle &&
                visiblePromotionList.length > 0 &&
                !!(isSeckill || isDiscount || isGroupon || isCycleBuy || isSubCard || isPresale || activityBgImage);
            if (!showVortmallStandaloneCoupon) return null;
            return (
                <View className="vortmall-presale-coupon">
                    <ProductCouponEntry
                        variant="activity"
                        title={visiblePromotionList[0]?.promotionName || t("优惠活动")}
                        onClick={() => setShowCoupon(true)}
                    />
                </View>
            );
    })();
    // 活动卡和弹层共用当前规格的促销信息。
    const offerBanner = blocks && hasPrice && !priceOverrideText && !isPresale && !isSubCard && !isCycleBuy &&
        type !== "exchange" && !isGroupon && !isSeckill && !isDiscount && !(low < high && !type)
        ? bannerKind(decorateConfig.priceBanners, product.productId) : undefined;
    const groupTheme = blocks && bannerKind(decorateConfig.priceBanners, product.productId, "group")
        ? bannerStyle("group", decorateConfig.priceBanners) : undefined;
    const activityPromotions = isPresale ? promotionList : offerPromotions;
    const offerBuy = hasBuy && productStock > 0 ? () => onShowSpecification(true) : undefined;
    const activitySummary = !isWholesaleMode && type !== "exchange" ? activityCard({
        promotions: activityPromotions, notes: detail.activityNotes, banner: offerBanner,
        config: decorateConfig.priceBanners, onOpen: () => setShowCoupon("activities")
    }) : null;
    const groupCard = !isWholesaleMode && !!isGroupon && !!totalGroupCount ? (
            <View className={`group-card-row ${isVortmallStyle ? "group-card-row--vortmall" : ""} ${groupTheme ? "pd-team" : ""}`}
                style={groupTheme ? {
                    "--pd-team-color": groupTheme.accent,
                    "--pd-team-text": groupTheme.color,
                    "--pd-team-bg": `linear-gradient(110deg, ${groupTheme.start}, ${groupTheme.end})`
                } as React.CSSProperties : undefined}>
                <View className="flex justify-between align-center">
                    <View className="group-num">{grouponValue.joinNumCount > 0 ? grouponValue.joinNumCount + t("人在拼单，可直接参与") : t("正在拼团")}</View>
                    <View className="flex align-center group-desc" onClick={handleShowMore}>
                        {t("查看更多")}
                        {groupTheme ? <Text className="more">›</Text> : <View className="iconfont-h5 icon-gengduo1 more" />}
                    </View>
                </View>
                <View className="group">
                    <ProductGroupon groups={twoGroupList} padding="" vortmall={isVortmallStyle} onJoinClick={handleJoinGroup} />
                </View>
                <View className="instructions">
                    <Text className="">{t("拼团说明")}</Text>
                    <View className="process">
                        <View className="process-item">
                            <Image className="process-image" src={staticResource("groupon/groupon_open.png")} />
                            <Text className="process-text-nowrap">{t("1.开团/参加")}</Text>
                        </View>
                        <View className="process-item">
                            <Image className="process-image" src={staticResource("groupon/groupon_invite.png")} />
                            <Text>{t("2.邀友参团")}</Text>
                        </View>
                        <View className="process-item">
                            <Image className="process-image" src={staticResource("groupon/groupon_success.png")} />
                            <Text>{t("3.人满成团")}</Text>
                        </View>
                    </View>
                </View>
            </View>
    ) : null;
    const pdActivityNode = activitySummary && groupCard ? <>{activitySummary}{groupCard}</> : activitySummary || groupCard;
    const pdSpecA2Node = !isOverseasStyle && !isVortmallStyle ? (
            <View className="product-product-card-row">
                {!selectableSpecs.length && (
                    <View
                        className="cart-item flex align-center justify-between"
                        onClick={() => onShowSpecification()}
                    >
                        <View className="flex align-center">
                            <View className="product-title">{t("规格")}</View>
                            <View className="label">
                                {isB2B() && attrList.spe?.length > 0 ? (
                                    <>
                                        {attrList.spe.map((item: any, index: number) => (
                                            <Text key={String(item.attrName) + "-" + index}>
                                                {String(item.attrList.length) + t("种") + t(String(item.attrName))}
                                            </Text>
                                        ))}
                                    </>
                                ) : (
                                    <>
                                        {skuStr} {productNumber} {t("件")}
                                    </>
                                )}
                            </View>
                        </View>
                        <View>
                            <Image className="icon-image" src={staticResource("common/more.png")} />
                        </View>
                    </View>
                )}

                {isPresale && productPresale && (
                    <>
                        {productPresale.saleMode === 2 && (
                            <View className="cart-item flex align-center justify-between">
                                <View className="flex align-center">
                                    <View className="product-title">{t("尾款")}</View>
                                    <View className="label">{paymentTimeText}</View>
                                </View>
                            </View>
                        )}
                        <View className="cart-item flex align-center justify-between">
                            <View className="flex align-center">
                                <View className="product-title">{t("发货")}</View>
                                <View className="label">{deliverTimeText}</View>
                            </View>
                        </View>
                    </>
                )}

                {(configStoreShowSelledCount || attrList.normal?.length > 0 || product.fixedShippingType === 1 || serviceList.length > 0) && (
                    <View className="card-row-flex">
                        {!!configStoreShowSelledCount && (
                            <View className="cart-item flex align-center justify-between">
                                <View className="flex align-center">
                                    <View className="product-title">{t("销量")}</View>
                                    <View className="label">
                                        {product.virtualSales} {t("件")}
                                    </View>
                                </View>
                            </View>
                        )}

                        {attrList.normal?.length > 0 && !isOverseasStyle && (
                            <View className="cart-item flex align-center justify-between" onClick={showDrawer}>
                                <View className="flex align-center">
                                    <View className="product-title">{t("参数")}</View>
                                    <View className="label attr_text line1">
                                        <View className="shuxin">{t(shuxinText)}</View>
                                    </View>
                                </View>
                                <View>
                                    <Image className="icon-image" src={staticResource("common/more.png")} />
                                </View>
                            </View>
                        )}

                        {product.fixedShippingType === 1 &&
                            Number(product.fixedShippingFee) == 0 &&
                            ![2, 3, 4, 5, 6, 8].includes(product.productType as number) && (
                                <View className="cart-item flex align-center justify-between">
                                    <View className="flex align-center">
                                        <View className="product-title">{t("运费")}</View>
                                        <View className="label attr_text line1">
                                            <View className="shuxin">
                                                {/* 电子礼品卡、虚拟、付费、卡密商品详情页中运费为无需配送 */}
                                                {[2, 3, 4, 8].includes(product.productType as number) ? t("无需配送") : t("包邮")}
                                            </View>
                                        </View>
                                    </View>
                                    <View>
                                        <Image className="icon-image" src={staticResource("common/more.png")} />
                                    </View>
                                </View>
                            )}
                        {(product.productType === 7 || product.productType === 8) && (
                            <View className="cart-item flex align-center justify-between">
                                <View className="flex align-center">
                                    <View className="product-title">{t("说明")}</View>
                                    <View className="label attr_text line1">
                                        <View className="shuxin">{t("此商品不支持售后，如需售后请联系客服")}</View>
                                    </View>
                                </View>
                            </View>
                        )}
                        {serviceList.length > 0 && !isVortmallStyle && (
                            <View className="cart-item">
                                <View className="flex">
                                    <View className="product-title">{t("服务")}</View>
                                    <View className="label flex-wrap align-center servicelist">
                                        {serviceList.map((item: any, index: number) => (
                                            <View key={index} className="flex align-center service-item">
                                                {/* 旧 tig-image 内联 15px 尺寸 → 外层 View 承载（TigImage 无 style prop） */}
                                                {item.icoImg ? (
                                                    <View style={{ width: "15px", height: "15px" }}>
                                                        <TigImage src={item.icoImg} />
                                                    </View>
                                                ) : null}
                                                {item.productServiceName}
                                            </View>
                                        ))}
                                    </View>
                                </View>
                            </View>
                        )}
                    </View>
                )}
            </View>
    ) : null;
    // A1 / A3：规格参数使用独立折叠卡，对齐后台预览与 VortMall
    const pdSpecCardNode = (isVortmallStyle || isOverseasStyle) && attrList.normal?.length > 0 ? (
            <View className="attr-card-box">
                <AttrCard normal={attrList.normal} overseas={isOverseasStyle} />
            </View>
    ) : null;
    // A1 / A3 使用标准评价卡；A2 保留门店版评价与咨询入口
    const pdReviewNode = configStoreProductCommentEnabled === 1 && (isVortmallStyle || isOverseasStyle) ? (
            <View className="evaluate-area">
                <EvaluateCard productId={product.productId} overseas={isOverseasStyle} />
            </View>
        ) : configStoreProductCommentEnabled === 1 ? (
            <View className="evaluate-area">
                <ProductComment productId={product.productId} shopId={shopId > -1 ? shopId : undefined} />
            </View>
    ) : null;
    // 售后卡为 A3 专属区块：非 A3 时节点置空，不参与在场排序（锚点亦只在 A3 分支内）
    const pdAfterSaleNode = isOverseasStyle ? <AfterSaleCard id={product.productId} overseas={true} /> : null;
    const pdCouponNode = pdCouponA3Node ?? pdCouponA1Node;
    const pdSpecNode = pdSpecA2Node ?? pdSpecCardNode;
    const pdNodes: Record<PdSortKey, ReactNode> = {
        coupon: pdCouponNode,
        activity: pdActivityNode,
        spec: pdSpecNode,
        review: pdReviewNode,
        afterSale: pdAfterSaleNode,
    };
    const pdPresent = PD_PAGE_ORDER.filter((key) => pdNodes[key] != null && !pdResolution.hidden.has(key));
    const pdSorted = sortPdBlocks(pdResolution, pdPresent);
    const pdSlot = (anchor: PdSortKey): ReactNode => {
        const idx = pdPresent.indexOf(anchor);
        return idx >= 0 ? pdNodes[pdSorted[idx]] : null;
    };

    // loading 闸 = 详情/规格双闸（loadEndStatus）+ 装修配置落地；失败走 catch 兜底风格，不卡闸
    const pageLoading = loadEndStatus || !decorateLoaded;

    const wholesaleNode = isWholesaleMode && (
        <View className="wholesale-price-block">
            {/* 起批规则就绪前不渲染：首档「N件起批」文案依赖 buyRule 的 moq，过早渲染会先闪现「a-b件」区间文案再跳变 */}
            {wholesaleBuyRuleLoaded && (
                <WholesalePriceTable
                    model={wholesaleDisplayModel}
                    priceList={wholesalePriceList}
                    currentGradeId={useWholesaleStore.getState().identity.gradeId}
                    retailMaxPrice={wholesaleRetailMax}
                    moq={wholesaleMoq}
                />
            )}
            {!blocks && !isOverseasStyle && (
                <View className="wholesale-product-name">
                    <View className="wholesale-product-name-inner">{product?.productName}</View>
                </View>
            )}
        </View>
    );
    const imageNode = (
        <View className="product-area-wrapper">
            {/* A1 使用装修版主图；A2 使用 productV1 全宽主图；A3 按装修比例/圆角决定 */}
            {useDecorateImg ? (
                <View className="product-area">
                    <ProductImgDecorate cards={cards}
                        isSubCard={isSubCard}
                        videoList={videoList}
                        picList={picList}
                        productInfo={product}
                        seckillValue={seckillValue}
                        grouponValue={grouponValue}
                        productStock={productStock}
                        detailLoaded={detailLoaded}
                        imageRatio={decorateConfig.imageRatio}
                        imageMargin={decorateConfig.imageMargin}
                        imageMode={decorateConfig.imageMode}
                        imageRadiusStyle={decorateConfig.imageRadiusStyle}
                    />
                </View>
            ) : (
                <View className="product-area">
                    <ProductImg
                        isSubCard={isSubCard}
                        videoList={videoList}
                        picList={picList}
                        productInfo={product}
                        seckillValue={seckillValue}
                        grouponValue={grouponValue}
                        productStock={productStock}
                        detailLoaded={detailLoaded}
                        imageRatio={decorateConfig.imageRatio}
                        imageMargin={decorateConfig.imageMargin}
                        imageMode={decorateConfig.imageMode}
                        imageRadiusStyle={decorateConfig.imageRadiusStyle}
                    />
                </View>
            )}
        </View>
    );
    const titleNode = (
        <ProductTitleInfo
            priceBanners={decorateConfig.priceBanners}
            onBannerSku={() => onShowSpecification()}
            displayMode={!blocks ? "full" : hasPrice ? "price" : "share"}
            ref={titleInfoRef}
            layoutStyle={productStyle}
            titleColor={decorateConfig.titleColor || ""}
            priceColor={decorateConfig.priceColor || ""}
            marketPriceColor={decorateConfig.marketPriceColor || ""}
            titleSize={decorateConfig.titleSize || ""}
            titleMaxLines={decorateConfig.titleMaxLines || 0}
            isWholesaleMode={isWholesaleMode}
            isCycleBuy={isCycleBuy}
            isSubCard={isSubCard}
            // 旧 v-model:show-coupon / v-model:is-cycle-buy / v-model:is-sub-card：
            // React 规格组件为只读 props，showCoupon 走回调回写
            onUpdateShowCoupon={(val) => setShowCoupon(val)}
            onCollectChange={setIsCollectState}
            isSeckill={isSeckill}
            isGroupon={isGroupon}
            isPresale={isPresale ? 1 : 0}
            promotionList={promotionList}
            productInfo={product}
            productPrice={productPrice}
            priceOverrideText={priceOverrideText ?? (low < high && !isWholesaleMode && !isSeckill && !isDiscount && !isPresale && !isGroupon && !type ? (
                <View className="flex align-center">
                    <FormatPrice displayPrice priceData={low} /> ～ <FormatPrice displayPrice priceData={high} />
                </View>
            ) : undefined)}
            isDiscount={isDiscount}
            type={type}
            exchangeIntegral={exchangeIntegral}
            productOriginPrice={productOriginPrice as any}
            grouponValue={grouponValue}
            productStock={productStock}
            activityBgImage={activityBgImage}
            seckillValue={seckillValue}
            discountValue={discountValue}
            presaleInfo={productPresale || undefined}
            presalePaymentTimeText={paymentTimeText}
            presaleDeliveryTimeText={deliverTimeText}
            soldCount={product.virtualSales || 0}
            beforeStoreSwitchSlot={
                isVortmallStyle && isReservation ? (
                    renderReserveCard()
                ) : undefined
            }
            storeSwitchSlot={
                // 同一装修风格下门店卡统一使用 A1 标准样式；活动商品仅调整渲染位置，不改变卡片样式。
                null
            }
        />
    );
    const descriptionNode = (
        isOverseasStyle ? (
            <>
                {!blocks && pdSlot("afterSale")}
                {!blocks && <ProductDescription product={product} overseas={true} />}
                <View className="product-detail-area">
                    <DescriptionCard
                        modelValue={cards || descShowMore}
                        onUpdateModelValue={setDescShowMore}
                        skuId={Number(skuId)||undefined} isBuy={product.isBuy}
                        paidContent={product.paidContent as any}
                        deliveryFiles={(product as any).deliveryFiles}
                        productType={product.productType}
                        descArr={descArr as any}
                        productId={product.productId}
                        overseas={true}
                    />
                </View>
            </>
        ) : cards || isVortmallStyle ? (
            <View className="product-detail-area">
                <DescriptionCard
                    modelValue={cards || descShowMore}
                    onUpdateModelValue={setDescShowMore}
                    skuId={Number(skuId)||undefined} isBuy={product.isBuy}
                    paidContent={product.paidContent as any}
                    deliveryFiles={(product as any).deliveryFiles}
                    productType={product.productType}
                    descArr={descArr as any}
                    productId={product.productId}
                />
            </View>
        ) : (
            <View className="product-detail-area">
                <ProductContent
                    skuId={Number(skuId)||undefined} isBuy={product.isBuy}
                    paidContent={product.paidContent as any}
                    deliveryFiles={(product as any).deliveryFiles}
                    productType={product.productType}
                    descArr={descArr as any}
                    productId={product.productId}
                />
            </View>
        )
    );

    return (
        <View className={`product-detail-page product-detail-page--${productStyle} ${cards ? "pd-cards" : ""}`} style={pageStyle as any}>
            <TigLayout ref={layoutRef} immediateLog={false} overflow={!cards && !isOverseasStyle} productId={productId} shopId={product.shopId}>
                {!failLoad ? (
                    <View style={{ display: !pageLoading ? undefined : "none" }}>
                        {/* 旧 <mainHeader v-if="showMainHeader" position="sticky" background="var(--product-content-bg, #fff)" />
                            （B6 批次已移植，实挂；sticky 保持在文档流内，无需额外占位） */}
                        {showMainHeader && <MainHeader position="sticky" background="var(--product-content-bg, #fff)" />}
                        <ProductNav
                            cards={cards}
                            floating={cards && blocks?.find(b => b.visible)?.key === "image" && scrollTop < 55}
                            anchors={anchors}
                            modelValue={scrollTop}
                            activeModule={activeModule}
                            onUpdateActiveModule={setActiveModule}
                            event={handleScrollTo}
                            hasMainHeader={showMainHeader}
                            isCollect={isCollectState}
                            layoutStyle={productStyle}
                            showService={showService}
                            productId={productId}
                            shopInfo={shopInfo}
                            showDownload={rawImageDownload.visible}
                            downloadBusy={rawImageDownload.busy}
                            onDownload={rawImageDownload.download}
                            onShare={() => titleInfoRef.current?.handleShare()}
                            onCollect={() => titleInfoRef.current?.addCollect()}
                        />
                        {/* 跨境风格（A3）：标题与已售置于主图上方，标题样式跟随装修配置 */}
                        {!blocks && isOverseasStyle && (
                            <View className="overseas-head">
                                <View
                                    className="overseas-head__name"
                                    style={overseasNameStyle as any}
                                    onClick={() => {
                                        if (showOverseasNameExpandBtn) setIsOverseasNameExpandedBoth(!isOverseasNameExpandedRef.current);
                                    }}
                                >
                                    <View className="overseas-head__name-inner">
                                        {isPresale && <Text className="overseas-head__presale-tag">{t("预售")}</Text>}
                                        {product.productName}
                                    </View>
                                    {showOverseasNameExpandBtn && !isOverseasNameExpanded && (
                                        <View className="overseas-head__name-btn overseas-head__name-expand">
                                            <Text className="iconfont-h5 icon-a-gengduo20" />
                                        </View>
                                    )}
                                    {showOverseasNameExpandBtn && isOverseasNameExpanded && (
                                        <View className="overseas-head__name-btn overseas-head__name-collapse">
                                            <Text className="iconfont-h5 icon-a-gengduo20 iconTop" />
                                        </View>
                                    )}
                                </View>
                                {!isPresale && !!configStoreShowSelledCount && (
                                    <View className="overseas-head__sold">
                                        {t("已售")}
                                        {product.virtualSales || 0}
                                        {t("件")}
                                    </View>
                                )}
                            </View>
                        )}
                        {cards && blocks?.find(b => b.visible)?.key !== "image" && <View className="product-nav-placeholder" />}
                        {!blocks && imageNode}
                        <View
                            className={`productDetail-content ${isVortmallStyle ? "productDetail-content--vortmall" : ""} ${
                                isOverseasStyle ? "productDetail-content--overseas" : ""
                            }`}
                            style={{ paddingBottom: hasBuy ? productContentBottomPadding : 0 }}
                        >
                            {blocks ? (
                                <>
                                    {!hasPrice && titleNode}
                                    <DetailBody cards={cards} blocks={blocks} config={decorateConfig} style={productStyle} data={detail}
                                        image={imageNode} price={<>{wholesaleNode}{titleNode}</>} description={descriptionNode}
                                        activity={pdActivityNode} wholesale={isWholesaleMode} exchange={type === "exchange"}
                                        sku={skuStr ? skuStr + " × " + productNumber : undefined}
                                        onSku={() => onShowSpecification()} onCoupon={() => setShowCoupon(true)}
                                        delivery={isReservation ? renderReserveCard() : isPresale && (deliverTimeText || paymentTimeText) ? (
                                            <View className="pd-section">
                                                {paymentTimeText && <View>{t("尾款")} {paymentTimeText}</View>}
                                                {deliverTimeText && <View>{t("发货")} {deliverTimeText}</View>}
                                            </View>
                                        ) : selectableSpecs.length > 0 && selectableSpecs.every(spec => spec.fulfillmentType === "stock") ? (
                                            <View className="pd-section">{t("付款后自动交付")}</View>
                                        ) : null}
                                    />
                                </>
                            ) : (<>
                                {wholesaleNode}
                                {/* A1 批发态：标题组件会跳过内部插槽，预约信息和门店入口在价格块后独立渲染。 */}
                                {isVortmallStyle && isWholesaleMode && isReservation && renderReserveCard()}

                                {titleNode}

                                {isOverseasStyle ? pdSlot("coupon") : null}

                                {isVortmallStyle ? pdSlot("coupon") : null}

                                {/* A1 标准风：服务保障使用与后台预览一致的独立卡片 */}
                                {isVortmallStyle && serviceList.length > 0 && <ServiceCard serviceList={serviceList} separated={showStoreSwitch} />}

                                {showMerchantShop && isVortmallStyle && (
                                    <MerchantShopInfo shopInfo={shopInfo} variant="vortmall" onRefreshShopDetail={(id) => void getShopInfo(id)} />
                                )}

                                {pdSlot("activity")}

                                {pdSlot("spec")}

                                {showMerchantShop && isO2oStyle && (
                                    <MerchantShopInfo shopInfo={shopInfo} variant="o2o" onRefreshShopDetail={(id) => void getShopInfo(id)} />
                                )}

                                {showMerchantShop && isOverseasStyle && (
                                    <MerchantShopInfo shopInfo={shopInfo} variant="overseas" onRefreshShopDetail={(id) => void getShopInfo(id)} />
                                )}

                                {(isVortmallStyle || isOverseasStyle) ? pdSlot("spec") : null}

                                {selectableSpecs.length > 0 && selectableSpecs.every(spec => spec.fulfillmentType === "stock") && (
                                    <View style={{ padding: "10px 16px", fontSize: "13px", color: "#666", background: "#fff" }}>
                                        {t("付款后自动交付")}
                                    </View>
                                )}

                                {pdSlot("review")}

                                {/* 跨境风格（A3）：售后服务 / 商品描述 / 商品详情 三张可展开卡片，对齐 nextrade-overseas */}
                                {descriptionNode}
                            </>)}
                        </View>

                        {hasBuy && <ProductActionBar
                            cards={cards}
                            collected={isCollectState}
                            onCollect={() => titleInfoRef.current?.addCollect()}
                            ref={actionBarRef}
                            product={product.productType===4 && product.isBuy===1 && !ownedContent(product.paidContent as any, Number(skuId)).length ? {...product,isBuy:0} : product}
                            layoutStyle={productStyle}
                            decorateConfig={actionBarDecorate as any}
                            productStock={productStock}
                            type={type}
                            isGroupon={isGroupon}
                            isPresale={isPresale}
                            productPresale={productPresale}
                            isCycleBuy={isCycleBuy}
                            isSubCard={isSubCard}
                            isSubCardReservationProduct={isSubCardReservationProduct}
                            isReservation={isReservation}
                            detailLoaded={detailLoaded}
                            cartCount={cartCount}
                            showService={showService}
                            shopInfo={shopInfo}
                            productId={productId}
                            memberRestricted={memberRestricted}
                            memberRestrictTip={memberRestrictTip}
                            grouponRestricted={grouponValue?.canJoin === false}
                            inquiryMode={inquiryActive}
                            onInquiry={() => setInquiryOpen(true)}
                            priceGateText={gateCopy?.text}
                            onPriceGate={() => {
                                if (gateCopy) void Taro.navigateTo({ url: gateCopy.url }).catch(() => {});
                            }}
                            onShowSpecification={onShowSpecification}
                            onShowGrouponPopup={onShowGrouponPopup}
                            onToHome={handleToHome}
                            onToProductList={handleToProductList}
                            onToCart={() => toPage(userToken ? "/pages/cartJump/index" : "/pages/cart/index")}
                        />}

                        {isWholesaleMode && (
                            <WholesaleSkuPopup
                                ref={wholesaleSkuRef}
                                product={product}
                                skuList={detail.skuList || []}
                                attrList={attrList}
                                priceList={wholesalePriceList}
                                currentGradeId={useWholesaleStore.getState().identity.gradeId}
                                wholesalePriceMode={wholesaleProductPriceMode}
                                buyRule={wholesaleBuyRule}
                                onDisplayChange={setWholesaleDisplayModel}
                                onAddSuccess={onWholesaleAddSuccess}
                            />
                        )}

                        {!isWholesaleMode && (
                            <Specification
                                ref={specificationRef}
                                purchaseSheet
                                quickPurchase={quickPurchase}
                                upstreamSpecs={upstreamSpecs}
                                productId={Number(specificationId)}
                                skuId={skuId}
                                onSkuIdChange={setSkuId}
                                isCycleBuy={isCycleBuy}
                                isSubCard={isSubCard}
                                type={type}
                                grouponEnable={grouponEnable}
                                grouponRecordInfo={grouponRecordInfo}
                                layoutStyle={productStyle as any}
                                decorateConfig={actionBarDecorate as any}
                                onLoadEnd={getLoadStatus}
                                onAddCardSucceed={getShowAnimation}
                                onSendValue={getValue}
                                onClose={() => {
                                    // 对应旧 @close="grouponEnable = true"：
                                    // useProductAction 未暴露 setGrouponEnable，且每次打开入口（单独购买/开团/参团）
                                    // 都会显式设置 grouponEnable，此复位为冗余保护，暂以 TODO 记录。
                                    // TODO(MIGRATION)：useProductAction 增补 setGrouponEnable 后补齐 @close 复位。
                                }}
                            />
                        )}

                        {!isWholesaleMode && (
                            <ProductCoupon
                                modelValue={!!showCoupon}
                                openActivities={showCoupon === "activities"}
                                activityNotes={detail.activityNotes}
                                shopTitle={shopInfo?.shopTitle}
                                points={product.giveIntegral}
                                banner={offerBanner}
                                config={decorateConfig.priceBanners}
                                onBuy={offerBuy}
                                onUpdateModelValue={(val) => setShowCoupon(val)}
                                productId={Number(productId)}
                                promotionList={activityPromotions}
                                shopId={shopId}
                            />
                        )}

                        {/* 询价留资表单（第 3 期）：目标型号 = 当前所选 SKU */}
                        <InquiryForm
                            visible={inquiryOpen}
                            onClose={() => setInquiryOpen(false)}
                            productId={Number(productId)}
                            productName={product.productName}
                            skuId={selectedSkuRow ? Number((selectedSkuRow as any).skuId) : undefined}
                            skuValue={selectedSkuRow ? String((selectedSkuRow as any).skuValue ?? "").replace(/\|/g, "，") : undefined}
                        />
                        <TigPopup position="bottom" round closeable visible={showAttrRef} onClose={() => setShowAttrRef(false)}>
                            {/* 对应旧 tig-popup（up-popup 封装）→ NutUI Popup */}
                            <ScrollView scrollY className="attr_table-box">
                                <View className="popup-title product-title">{t("规格参数")}</View>
                                <View className="attr_table">
                                    {(attrList.normal || []).map((item: any, index: number) => (
                                        <View key={index} className="item flex">
                                            <View className="lable">{t(item.attrName)}</View>
                                            {item.attrList.map((attr: any, attrIndex: number) => (
                                                <View key={attrIndex} className="product-value">
                                                    {attr.attrValue}
                                                </View>
                                            ))}
                                        </View>
                                    ))}
                                </View>
                            </ScrollView>
                        </TigPopup>
                        {/*更多拼团列表*/}
                        {!isWholesaleMode && (
                            <ProductGrouponMore
                                modelValue={showMoreGroupon}
                                onUpdateModelValue={setShowMoreGroupon}
                                productId={product.productId}
                                groupList={groupList}
                                total={totalGroupCount}
                                onJoinClick={handleJoinGroup}
                            />
                        )}
                        {!cards && <TigBackTop scrollTop={scrollTop} />}
                        <Animation
                            modelValue={showAnimation}
                            onUpdateModelValue={setShowAnimation}
                            styleVariable={styleVariable as any}
                            animationPosition={animationPosition}
                        />
                    </View>
                ) : (
                    <>
                        <ErrorComp productOffline={productOffline} />
                        <Recommend titleBg="#fff" />
                    </>
                )}
            </TigLayout>
            <TigLoadingPage modelValue={pageLoading} />
        </View>
    );
}
