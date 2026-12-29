import DetailBody from "@/pages/product/DetailBody";
import { readBlocks, resolveDetailStyle } from "../../../../../shared/product-detail/layout";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { View, Text } from "@tarojs/components";

import ProductNav from "@/pages/product/src/productNav";
import { getProductSkuDetail } from "@/api/product/product";
import { getCategoryProduct } from "@/api/search/search";
import { useConfigStore } from "@/store/config";
import { isMerchant } from "@/utils";
import { t } from "@/utils/i18n";

import { useProductDetail, useProductStyle, useProductType } from "@/pages/product/composables";
import ProductImg from "@/pages/product/src/productImg";
import ProductImgDecorate from "@/pages/product/src/productImgDecorate";
import ProductTitleInfo from "@/pages/product/src/productTitleInfo";
import ServiceCard from "@/pages/product/src/serviceCard";
import MerchantShopInfo from "@/pages/product/src/merchantShopInfo";
import AttrCard from "@/pages/product/src/attrCard";
import EvaluateCard from "@/pages/product/src/evaluateCard";
import ProductComment from "@/pages/product/src/productComment";
import AfterSaleCard from "@/pages/product/src/afterSaleCard";
import ProductDescription from "@/pages/product/src/productDescription";
import DescriptionCard from "@/pages/product/src/descriptionCard";
import ProductContent from "@/pages/product/src/productContent";
import ProductActionBar from "@/pages/product/components/ProductActionBar";
import { resolvePdSortBlocks, sortPdBlocks, type PdSortKey } from "@/pages/product/sortBlocks";
import "@/pages/product/index.scss";

/**
 * 商品详情页（pageType=8）整页预览分支（2026-11-19）。
 *
 * 与真实商品页（pages/product/index.tsx）同一呈现路径：编辑器下发的
 * productDetailA1/A2/A3 module 作装修配置（type 决定 A 版式，口径同详情页
 * fetchDecorateConfig 的 decorateStyle 回填），商品本体用详情页自己的数据
 * Hook（useProductDetail）与子组件树（主图 / 标题价格 / 服务 / 店铺 / 规格 /
 * 评价 / 售后 / 详情 / 底部购买栏）拼装。详情页本体是整页组件（路由商品 id、
 * 页面生命周期、分享、规格弹窗、TigLayout 页壳），无法在嵌入预览里独立
 * 挂载，故按其渲染结构拼装（见报告差距说明）。
 *
 * 样例商品口径（确定性）：商品列表接口（与搜索页同一 getCategoryProduct）
 * 默认排序取第一条在售商品，再走详情接口取全量详情；取不到商品时渲染
 * 明确占位而非空白。admin 兼容渲染 Preview 的样例是写死演示数据（竖条纹
 * 衬衫），本分支取真实商品，口径差异见报告。
 *
 * 样例可选【我方新增】（2026-11-21 方案二）：编辑器可经 previewProductId
 * 指定样例商品（如秒杀/团购活动商品），活动态与价格门控得以验版；不指定
 * （0/缺省）时保持第一条在售商品的原口径不变。
 *
 * 区块排序【原版有·我方补齐】（2026-11-21 方案二）：本预览渲染的规格/
 * 评价/售后三区块同样消费 moduleSortList（与详情页本体共用
 * pages/product/sortBlocks 口径），编辑器里改的排序/显隐在预览即时可见；
 * 本预览无券条/活动卡锚点，该两键不在场、不参与填回。
 */

/** 装修字段归一（同详情页：布尔兼容 "false"/0/"0"，数字兼容字符串） */
const toDecorateBool = (val: unknown) => {
    if (val === undefined || val === null || val === "") return undefined;
    return !(val === false || val === "false" || val === 0 || val === "0");
};
const toDecorateNumber = (val: unknown) => {
    if (val === undefined || val === null || val === "") return undefined;
    const value = Number(val);
    return Number.isFinite(value) ? value : undefined;
};

export default function ProductConfigPreview({ module, type, previewProductId }: { module: any; type: string; previewProductId?: number }) {
    const config = useMemo<Record<string, any>>(() => resolveDetailStyle(module ?? {}), [module]);
    const cards = !!config.cardLayout;
    // 接口/编辑器未回 decorateStyle 时按模块 type 回填（同详情页 fetchDecorateConfig）
    const decorateStyle = config.decorateStyle || (type === "productDetailA1" ? "A1" : type === "productDetailA2" ? "A2" : type === "productDetailA3" ? "A3" : undefined);
    const { productStyle, isVortmallStyle, isOverseasStyle } = useProductStyle({ decorateStyle, moduleType: type });
    /** A1 / A3 使用装修版主图，A2 使用全宽主图（同详情页） */
    const useDecorateImg = cards || isVortmallStyle || isOverseasStyle;

    const productCommentEnabled = useConfigStore((s) => s.productCommentEnabled);
    const showSelledCount = useConfigStore((s) => s.showSelledCount);

    // ===== 样例商品：编辑器指定优先，否则列表默认排序第一条在售商品 =====
    const [sampleId, setSampleId] = useState(0);
    const [sampleEmpty, setSampleEmpty] = useState(false);
    useEffect(() => {
        // 编辑器指定样例商品时直接采用（活动态/门控验版），不走列表口径
        if (previewProductId && previewProductId > 0) {
            setSampleEmpty(false);
            setSampleId(previewProductId);
            return;
        }
        let alive = true;
        void (async () => {
            try {
                // 参数口径对齐搜索结果页的实际请求：brand 为逗号拼接字符串
                // （传数组后端反序列化 400）；max/min 空串同样 400，故不传。
                const res: any = await getCategoryProduct({
                    page: 1,
                    size: 1,
                    sort: "",
                    order: "asc",
                    keyword: "",
                    cat: 0,
                    couponId: 0,
                    brand: "",
                    intro: "",
                    pageType: "search"
                } as any);
                if (!alive) return;
                const first = (res?.records ?? [])[0];
                if (first?.productId) setSampleId(Number(first.productId));
                else setSampleEmpty(true);
            } catch {
                if (alive) setSampleEmpty(true);
            }
        })();
        return () => {
            alive = false;
        };
    }, [previewProductId]);

    const detail = useProductDetail({});
    const { product, picList, videoList, attrList, serviceList, descArr, productPrice, productStock, promotionList, shopInfo, shopId, activityBgImage, detailLoaded, failLoad } = detail;
    useEffect(() => {
        if (sampleId > 0) void detail.getProductDetail(sampleId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sampleId]);

    const [descShowMore, setDescShowMore] = useState(false);
    useEffect(() => { setDescShowMore(!!config.detailBlocks && !!descArr?.length); }, [config.detailBlocks, descArr?.length]);

    // 页面底色 / 内容底色 / 标题与价格色变量（同详情页 pageStyle）
    const pageStyle = useMemo<Record<string, string>>(() => {
        const configuredPageBackground = config.backgroundColor as string | undefined;
        const pageBackground =
            productStyle === "A2" && (!configuredPageBackground || configuredPageBackground === "transparent") ? "#f5f5f5" : configuredPageBackground;
        const contentBackground = config.contentBackgroundColor || "#ffffff";
        const fallbackPageBackground = isVortmallStyle ? "#f7f7f7" : "#f5f5f5";
        const style: Record<string, string> = {
            "--product-page-bg": pageBackground || fallbackPageBackground,
            "--product-content-bg": contentBackground,
            "--product-title-color": config.titleColor || "#1a1a1a",
            "--product-price-color": config.priceColor || "#2a3145",
            "--product-market-price-color": config.marketPriceColor || "#999"
        };
        return pageBackground ? { ...style, backgroundColor: pageBackground } : style;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config, productStyle, isVortmallStyle]);

    /** 底栏装修配置（同详情页 actionBarDecorate） */
    const actionBarDecorate = useMemo(
        () => ({
            buyBarStyle: toDecorateNumber(config.buyBarStyle) as 1 | 2 | undefined,
            buttonRadius: toDecorateNumber(config.buttonRadius),
            showCollect: toDecorateBool(config.showCollect),
            showHome: toDecorateBool(config.showHome),
            showService: toDecorateBool(config.showService),
            showCart: toDecorateBool(config.showCart)
        }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [config]
    );

    const showMerchantShop =
        isMerchant() &&
        toDecorateBool(config.showShop) !== false &&
        !!shopInfo &&
        Object.keys(shopInfo).length > 0 &&
        Number.isInteger(shopInfo.shopId) &&
        shopInfo.shopId > 0;

    // ===== 详情区块排序/显隐（moduleSortList；与详情页本体共用 sortBlocks 口径）=====
    // 本预览只有规格/评价/售后三个锚点，在场集合按此三者计（页面自然序）。
    const blocks = readBlocks(config.detailBlocks);
    const hasBuy = !blocks || blocks.some(b => b.key === "buy" && b.visible);
    const showOffers = blocks?.some(b => b.key === "coupon" && b.visible);
    const { skuId, setPromotionList, grouponDetail } = detail;
    const { isPresale } = useProductType({ product, isSubCard: detail.isSubCard });
    const showBanner = !!config.priceBanners && !isPresale && !detail.isSubCard && !detail.isCycleBuy && blocks?.some(b => b.key === "price" && b.visible);
    const [skuPrice, setSkuPrice] = useState<Awaited<ReturnType<typeof getProductSkuDetail>>>();
    const group = useMemo(() => {
        if (!showBanner || !grouponDetail?.productId) return;
        // The purchase sheet prefers the cheapest eligible tier for the selected SKU.
        const available = grouponDetail.grouponPromotionDetails?.filter(item => Number(item.isJoin) === 1) ?? [];
        const chosen = available.filter(item => Number(item.skuId) === Number(skuId));
        const tiers = (chosen.length ? chosen : available).flatMap(item => {
            try {
                const values = JSON.parse(item.groupPrice || "[]");
                return Array.isArray(values) ? values : [];
            } catch { return []; }
        }).filter(item => item?.price != null && Number.isFinite(Number(item.price)));
        const tier = tiers.sort((a, b) => Number(a.price) - Number(b.price))[0];
        if (!tier) return grouponDetail.grouponPrice != null ? grouponDetail : undefined;
        const count = grouponDetail.groupNums?.find(n => n.groupNumKey === tier.groupNumKey)?.groupNum;
        return { ...grouponDetail, grouponPrice: tier.price, currentGroupNum: count ?? grouponDetail.currentGroupNum };
    }, [showBanner, grouponDetail, skuId]);
    const flash = showBanner && skuPrice?.promotion?.find(p => Number(p.type) === 1 && p.canJoin !== false);
    const discount = showBanner && skuPrice?.promotion?.find(p => Number(p.type) === 6 && p.canJoin !== false);
    useEffect(() => {
        let active = true;
        setPromotionList([]);
        setSkuPrice(undefined);
        if ((showOffers || showBanner) && detailLoaded && product.productId) {
            void getProductSkuDetail({ id: product.productId, skuId: skuId || undefined, shopId: shopId >= 0 ? shopId : undefined })
                .then(res => {
                    if (!active) return;
                    setSkuPrice(res);
                    setPromotionList(group ? [] : (res.promotion || []).filter(p => ![1, 6, 7, 8].includes(Number(p.type))));
                }).catch(() => {});
        }
        return () => { active = false; };
    }, [showOffers, showBanner, group, detailLoaded, product.productId, skuId, shopId, setPromotionList]);
    const pdResolution = resolvePdSortBlocks(config.moduleSortList);
    const pdSpecNode =
        (isVortmallStyle || isOverseasStyle) && attrList.normal?.length > 0 ? (
            <View className="attr-card-box">
                <AttrCard normal={attrList.normal} overseas={isOverseasStyle} />
            </View>
        ) : null;
    const pdReviewNode =
        productCommentEnabled === 1 ? (
            isVortmallStyle || isOverseasStyle ? (
                <View className="evaluate-area">
                    <EvaluateCard productId={product.productId} overseas={isOverseasStyle} />
                </View>
            ) : (
                <View className="evaluate-area">
                    <ProductComment productId={product.productId} shopId={shopId > -1 ? shopId : undefined} />
                </View>
            )
        ) : null;
    const pdAfterSaleNode = isOverseasStyle ? <AfterSaleCard id={product.productId} overseas={true} /> : null;
    const pdNodes: Partial<Record<PdSortKey, ReactNode>> = { spec: pdSpecNode, review: pdReviewNode, afterSale: pdAfterSaleNode };
    const pdPresent = (["spec", "review", "afterSale"] as PdSortKey[]).filter((key) => pdNodes[key] != null && !pdResolution.hidden.has(key));
    const pdSorted = sortPdBlocks(pdResolution, pdPresent);
    const pdSlot = (anchor: PdSortKey): ReactNode => {
        const idx = pdPresent.indexOf(anchor);
        return idx >= 0 ? pdNodes[pdSorted[idx]] : null;
    };

    if (blocks && !blocks.some(b => b.visible)) {
        return <View className="decorate-preview__config-note">{t("暂无显示模块，请从左侧模块库添加或在右侧开启显示")}</View>;
    }
    if (sampleEmpty) {
        return (
            <View className="decorate-preview__config-note">
                <Text>{t("暂无可预览的在售商品")}</Text>
            </View>
        );
    }
    if (failLoad) {
        return (
            <View className="decorate-preview__config-note">
                <Text>{t("样例商品加载失败")}</Text>
            </View>
        );
    }
    if (!detailLoaded) {
        return (
            <View className="decorate-preview__config-note">
                <Text>{t("正在加载样例商品…")}</Text>
            </View>
        );
    }

    const imageNode = (
        <View className="product-area-wrapper">
            <View className="product-area">
                {useDecorateImg ? (
                    <ProductImgDecorate cards={cards}
                        videoList={videoList}
                        picList={picList}
                        productInfo={product}
                        productStock={productStock}
                        detailLoaded={detailLoaded}
                        imageRatio={config.imageRatio}
                        imageMargin={config.imageMargin}
                        imageMode={config.imageMode}
                        imageRadiusStyle={config.imageRadiusStyle}
                    />
                ) : (
                    <ProductImg
                        videoList={videoList}
                        picList={picList}
                        productInfo={product}
                        productStock={productStock}
                        detailLoaded={detailLoaded}
                        imageRatio={config.imageRatio}
                        imageMargin={config.imageMargin}
                        imageMode={config.imageMode}
                        imageRadiusStyle={config.imageRadiusStyle}
                    />
                )}
            </View>
        </View>
    );
    const titleNode = (
        <ProductTitleInfo
            priceBanners={showBanner ? config.priceBanners : undefined}
            onBannerSku={() => {}}
            isGroupon={group ? 1 : 0}
            grouponValue={group}
            isSeckill={!group && flash ? 1 : 0}
            seckillValue={flash ? flash.data : undefined}
            isDiscount={!group && !flash && discount ? 1 : 0}
            discountValue={discount ? { discountEndTime: discount.data?.item?.endTime, discountPrice: discount.data?.item?.discountPrice } : undefined}
            productOriginPrice={group ? productPrice : showBanner ? skuPrice?.sku?.marketPrice ?? skuPrice?.marketPrice ?? skuPrice?.originPrice ?? product.marketPrice ?? undefined : undefined}
            displayMode={blocks ? "price" : "full"}
            layoutStyle={productStyle}
            titleColor={config.titleColor || ""}
            priceColor={config.priceColor || ""}
            marketPriceColor={config.marketPriceColor || ""}
            titleSize={config.titleSize || ""}
            titleMaxLines={config.titleMaxLines || 0}
            promotionList={promotionList}
            productInfo={product}
            productPrice={showBanner ? skuPrice?.price ?? productPrice : productPrice}
            productStock={productStock}
            activityBgImage={activityBgImage}
            soldCount={product.virtualSales || 0}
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
                        isBuy={product.isBuy}
                        paidContent={product.paidContent as any}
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
                    isBuy={product.isBuy}
                    paidContent={product.paidContent as any}
                    productType={product.productType}
                    descArr={descArr as any}
                    productId={product.productId}
                />
            </View>
        ) : (
            <View className="product-detail-area">
                <ProductContent
                    isBuy={product.isBuy}
                    paidContent={product.paidContent as any}
                    productType={product.productType}
                    descArr={descArr as any}
                    productId={product.productId}
                />
            </View>
        )
    );

    return (
        <View className={`product-detail-page product-detail-page--${productStyle} ${cards ? "pd-cards" : ""}`} style={pageStyle as any}>
            {cards && blocks?.find(b => b.visible)?.key === "image" && <ProductNav cards floating layoutStyle={productStyle} />}
            {/* 跨境风格（A3）：标题与已售置于主图上方（同详情页 overseas-head，预览从简：不做展开/预售态） */}
            {!blocks && isOverseasStyle && (
                <View className="overseas-head">
                    <View className="overseas-head__name">
                        <View className="overseas-head__name-inner">{product.productName}</View>
                    </View>
                    {!!showSelledCount && (
                        <View className="overseas-head__sold">
                            {t("已售")}
                            {product.virtualSales || 0}
                            {t("件")}
                        </View>
                    )}
                </View>
            )}

            {!blocks && imageNode}
            <View className={`productDetail-content ${isVortmallStyle ? "productDetail-content--vortmall" : ""} ${isOverseasStyle ? "productDetail-content--overseas" : ""}`}>
                {blocks ? (
                    <DetailBody cards={cards} preview blocks={blocks} config={config} style={productStyle} data={detail}
                        image={imageNode} price={titleNode} description={descriptionNode} />
                ) : (<>
                    {titleNode}

                    {isVortmallStyle && serviceList.length > 0 && <ServiceCard serviceList={serviceList} />}

                    {showMerchantShop && (
                        <MerchantShopInfo
                            shopInfo={shopInfo}
                            variant={isVortmallStyle ? "vortmall" : isOverseasStyle ? "overseas" : "o2o"}
                            onRefreshShopDetail={(id) => void detail.getShopInfo(id)}
                        />
                    )}

                    {pdSlot("spec")}

                    {pdSlot("review")}

                    {descriptionNode}
                </>)}
            </View>

            {/* 底部购买栏：fixed 定位在预览 scss 中改回文档流（见 decoratePreview/index.scss） */}
            {hasBuy && <View data-detail-block={blocks ? "buy" : undefined}><ProductActionBar
                cards={cards}
                showService={cards}
                product={product}
                shopInfo={shopInfo}
                productStock={productStock}
                type=""
                detailLoaded={detailLoaded}
                cartCount={0}
                productId={String(product.productId ?? "")}
                layoutStyle={productStyle}
                decorateConfig={actionBarDecorate as any}
                onShowSpecification={() => {}}
                onToHome={() => {}}
                onToProductList={() => {}}
                onToCart={() => {}}
            /></View>}
        </View>
    );
}
