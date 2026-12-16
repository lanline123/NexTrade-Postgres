import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ScrollView, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import FormatPrice from "@/components/format-price/FormatPrice";
import TigImage from "@/components/tig/tig-image/TigImage";
import { shopCollection } from "@/api/shop/shop";
import { formatPadZero, pickPic } from "@/utils/format";
import { staticResource } from "@/utils";
import { t } from "@/utils/i18n";
import type { StoreSearchProduct, StoreSearchRecord } from "@/types/search/storeSearch";

import "./index.scss";

/**
 * 门店聚合搜索卡片（自旧 components/storeSearchCard/index.vue 等价移植）
 * - 门店头部：评分、起送价、预估配送费、距离、关注
 * - 商品横滑：命中关键词的商品在前，补齐商品在后
 * - 样式按原版 scss 平移；装修配置的 px 值统一 ×2 转 rpx
 *   （Taro 源码 1px ≡ 1rpx，原版配置单位为物理 px）
 */
export interface StoreSearchCardProps {
    store: StoreSearchRecord;
    /** 外层列表是否统一管理门店间距；开启时取消卡片自带的底部间距 */
    manageListGap?: boolean;
    /**
     * 去掉卡片自带的白底、圆角、内边距和底部间距，由外层控制（门店导航用）。
     * 用行内样式而不是外层覆盖：小程序里外层组件样式进不了本组件。
     */
    bare?: boolean;
    /** 是否已带上有效经纬度，未定位时接口返回的 distance 不可信 */
    hasLocation?: boolean;
    /** 是否显示门店评分，0 不显示 / 1 显示，默认显示 */
    showRating?: number;
    /** 是否显示起送价，0 不显示 / 1 显示，默认显示 */
    showMinOrder?: number;
    /** 是否显示配送费，0 不显示 / 1 显示，默认显示 */
    showDeliveryFee?: number;
    /** 是否显示距离，0 不显示 / 1 显示，默认显示 */
    showDistance?: number;
    /** 是否显示关注按钮，0 不显示 / 1 显示，默认显示 */
    showFollow?: number;
    /** 商品项间距（px），默认 8 */
    productGap?: number;
    /** 是否显示商品名称，0 不显示 / 1 显示，默认显示 */
    showProductName?: number;
    /** 商品名称行数 1/2，默认 1 */
    productNameRow?: number;
    /** 是否显示商品价格，0 不显示 / 1 显示，默认显示 */
    showProductPrice?: number;
    /** 门店标题颜色 */
    shopTitleColor?: string;
    /** 门店 Logo 圆角百分比（0-50），默认 50（圆形） */
    shopLogoRadius?: number;
    /** 门店卡片圆角（px），默认 8 */
    cardRadius?: number;
    /** 门店卡片上下内间距（px），默认 12 */
    cardPaddingTopBottom?: number;
    /** 门店卡片左右内间距（px），默认 12 */
    cardPaddingLeftRight?: number;
    /** 门店标题字号（px） */
    shopTitleFontSize?: number;
    /** 门店标题粗细 */
    shopTitleFontBold?: number;
    /** 门店卡片背景色 */
    itemBackgroundColor?: string;
    /** 主题色（关注按钮、评分、价格） */
    themeColor?: string;
    /** 商品图片圆角（px） */
    productImageRadius?: number;
    /** 是否应用搜索页门店卡片装修样式 */
    applyCardStyle?: boolean;
    /** 已定位时，送不到的门店标「超出配送范围」（门店导航使用；依赖接口返回的 inLocalDeliveryRange） */
    showRangeTag?: boolean;
}

const pxToRpx = (value: unknown, fallback: number) => {
    const num = Number(value);
    return `${(Number.isFinite(num) ? Math.max(0, num) : fallback) * 2}rpx`;
};

export default function StoreSearchCard({
    store,
    manageListGap = false,
    bare = false,
    hasLocation = false,
    showRating = 1,
    showMinOrder = 1,
    showDeliveryFee = 1,
    showDistance = 1,
    showFollow = 1,
    productGap = 8,
    showProductName = 1,
    productNameRow = 1,
    showProductPrice = 1,
    shopTitleColor = "#1a1a1a",
    shopLogoRadius = 50,
    cardRadius = 8,
    cardPaddingTopBottom = 12,
    cardPaddingLeftRight = 12,
    shopTitleFontSize = 15,
    shopTitleFontBold = 700,
    itemBackgroundColor = "#fff",
    themeColor = "",
    productImageRadius = 6,
    applyCardStyle = false,
    showRangeTag = false
}: StoreSearchCardProps) {
    // 已定位且接口明确返回不在同城配送范围内；平台自营占位（shopId 0）后端不计算范围，不标
    const outOfRange = !!showRangeTag && !!hasLocation && Number(store?.shopId) !== 0 && store?.inLocalDeliveryRange === false;

    // 装修配置项统一按 1 显示、其它值不显示
    const visible = useMemo(
        () => ({
            showRating: Number(showRating) === 1,
            showMinOrder: Number(showMinOrder) === 1,
            showDeliveryFee: Number(showDeliveryFee) === 1,
            showDistance: Number(showDistance) === 1,
            showFollow: Number(showFollow) === 1,
            showProductName: Number(showProductName) === 1,
            showProductPrice: Number(showProductPrice) === 1
        }),
        [showRating, showMinOrder, showDeliveryFee, showDistance, showFollow, showProductName, showProductPrice]
    );

    /** 商品间距：配置为 px，转 rpx 后与卡片其它尺寸口径一致 */
    const productGapStyle = useMemo(() => {
        const gap = Number(productGap);
        const px = Number.isFinite(gap) ? Math.max(0, gap) : 8;
        return `${px * 2}rpx`;
    }, [productGap]);

    const cardStyle = useMemo<Record<string, string>>(() => {
        const style: Record<string, string> = {};
        if (applyCardStyle) {
            style.padding = `${pxToRpx(cardPaddingTopBottom, 12)} ${pxToRpx(cardPaddingLeftRight, 12)}`;
            style.borderRadius = pxToRpx(cardRadius, 8);
            style.backgroundColor = itemBackgroundColor || "#fff";
            style.overflow = "hidden";
            style.boxSizing = "border-box";
        }
        if (manageListGap) style.marginBottom = "0rpx";
        if (bare) {
            Object.assign(style, {
                padding: "0",
                marginBottom: "0",
                borderRadius: "0",
                backgroundColor: "transparent"
            });
        }
        return style;
    }, [applyCardStyle, cardPaddingTopBottom, cardPaddingLeftRight, cardRadius, itemBackgroundColor, manageListGap, bare]);

    const logoStyle = useMemo<Record<string, string>>((): Record<string, string> => {
        if (!applyCardStyle) return {};
        const radius = Number(shopLogoRadius);
        return { borderRadius: `${Number.isFinite(radius) ? Math.min(50, Math.max(0, radius)) : 50}%` };
    }, [applyCardStyle, shopLogoRadius]);

    const productImageStyle = useMemo<Record<string, string>>((): Record<string, string> => {
        if (!applyCardStyle) return {};
        return { borderRadius: pxToRpx(productImageRadius, 6) };
    }, [applyCardStyle, productImageRadius]);

    /** 扩展设置主题色，未配置时回落站点 --general */
    const themeColorValue = themeColor || "var(--general)";
    const themeTextStyle = { color: themeColorValue };

    const productNameRowClass = Number(productNameRow) === 2 ? "store-search-card-line2" : "line1";

    const [isCollect, setIsCollect] = useState<boolean>(Boolean(store.collectShop));
    const [collectLoading, setCollectLoading] = useState(false);

    useEffect(() => {
        setIsCollect(Boolean(store.collectShop));
    }, [store.collectShop]);

    /** 关注按钮：未关注时用装修主题色，已关注走 .collected 样式 */
    const themeBtnStyle: Record<string, string> = isCollect ? {} : { backgroundColor: themeColorValue };

    const productList = store.productList ?? [];

    /** 配置关闭时不提供关注 */
    const showCollect = visible.showFollow;

    /** 门店标题样式：装修配置为 px，转 rpx 与卡片其它尺寸口径一致 */
    const shopTitleStyle = useMemo<Record<string, string>>(() => {
        const size = Number(shopTitleFontSize);
        const px = Number.isFinite(size) && size > 0 ? size : 15;
        return {
            fontSize: `${px * 2}rpx`,
            color: shopTitleColor || "#1a1a1a",
            fontWeight: String(shopTitleFontBold ?? 700)
        };
    }, [shopTitleFontSize, shopTitleColor, shopTitleFontBold]);

    const scoreText = useMemo(() => {
        const star = Number(store.shopStar);
        return formatPadZero(!star || star <= 0 ? 5 : star, 1);
    }, [store.shopStar]);

    const tagBgStyle = { backgroundImage: `url(${staticResource("store/tag-bg.png")})` };

    const distanceText = useMemo(() => {
        if (!hasLocation) return "";
        const num = Number(store.distance);
        if (store.distance == null || Number.isNaN(num) || num < 0) return "";
        if (num < 1000) return `${Math.round(num)}m`;
        return `${(num / 1000).toFixed(2)}km`;
    }, [hasLocation, store.distance]);

    /** 起送价与配送费沿用 meta 行的字号与颜色 */
    const metaPriceStyle = { fontSize: "22rpx", fontWeight: "normal", color: "#999" };

    /** 配送费为 0 时不展示金额，改为「免配送费」 */
    const isFreeDelivery = Number(store.deliveryFee ?? 0) === 0;

    const handleToStore = () => {
        void Taro.navigateTo({ url: `/pages/store/index?id=${store.shopId}` });
    };

    const handleToProduct = (item: StoreSearchProduct, e: any) => {
        e?.stopPropagation?.();
        if (!item.productId) return;
        void Taro.navigateTo({ url: `/pages/product/index?id=${item.productId}&shopId=${store.shopId}` });
    };

    const handleCollect = async (e: any) => {
        e?.stopPropagation?.();
        if (collectLoading) return;
        setCollectLoading(true);
        try {
            await shopCollection({ shopId: store.shopId });
            const next = !isCollect;
            setIsCollect(next);
            Taro.eventCenter.trigger("shopCollectionChanged", { shopId: store.shopId, collected: next });
            void Taro.showToast({ title: next ? t("关注成功") : t("取消关注成功"), icon: "none" });
        } catch (error: any) {
            void Taro.showToast({ title: error?.message || t("操作失败"), icon: "none" });
        } finally {
            setCollectLoading(false);
        }
    };

    return (
        <View className="store-search-card" style={cardStyle as CSSProperties} onClick={handleToStore}>
            <View className="card-header">
                <View className="shop-logo" style={logoStyle as CSSProperties}>
                    <TigImage src={store.shopLogo || ""} mode="widthFix" />
                </View>
                <View className="shop-main">
                    <View className="title-row">
                        {visible.showRating && (
                            <View className="store-tag" style={tagBgStyle as CSSProperties}>
                                {t("星级门店")}
                            </View>
                        )}
                        <Text className="shop-title line1" style={shopTitleStyle as CSSProperties}>
                            {store.shopTitle}
                        </Text>
                        {showCollect && (
                            <View className={`collect-btn${isCollect ? " collected" : ""}`} style={themeBtnStyle as CSSProperties} onClick={handleCollect}>
                                <Text className={`collect-icon iconfont-h5 ${isCollect ? "icon-yiguanzhu" : "icon-guanzhu"}`} />
                                <Text className="collect-text">{isCollect ? t("已关注") : t("关注")}</Text>
                            </View>
                        )}
                    </View>
                    {!!store.tipNames?.length && (
                        <View className="tipNames store-tags-NDIwMmVtYWM">
                            {store.tipNames.map((i: any) => (
                                <View className="tipName" key={String(i)}>
                                    {i}
                                </View>
                            ))}
                        </View>
                    )}
                    <View className="meta-row">
                        {visible.showRating && (
                            <Text className="shop-star" style={themeTextStyle as CSSProperties}>
                                {scoreText}
                                {t("分")}
                            </Text>
                        )}
                        {store.localDeliveryEnabled && (
                            <>
                                {visible.showMinOrder && (
                                    <View className="meta-item meta-price">
                                        <Text>{t("起送")}</Text>
                                        <FormatPrice
                                            priceData={store.minOrderAmount as any}
                                            fontStyle={metaPriceStyle}
                                            currencyStyle={metaPriceStyle}
                                            decimalsStyle={metaPriceStyle}
                                        />
                                    </View>
                                )}
                                {visible.showDeliveryFee &&
                                    (isFreeDelivery ? (
                                        <Text className="meta-item free-delivery">{t("免配送费")}</Text>
                                    ) : (
                                        <View className="meta-item meta-price">
                                            <Text>{t("配送费")}</Text>
                                            <FormatPrice
                                                priceData={store.deliveryFee as any}
                                                fontStyle={metaPriceStyle}
                                                currencyStyle={metaPriceStyle}
                                                decimalsStyle={metaPriceStyle}
                                            />
                                        </View>
                                    ))}
                            </>
                        )}
                        {visible.showDistance && distanceText && (
                            <Text className="meta-item">
                                {t("距离")} {distanceText}
                            </Text>
                        )}
                        {outOfRange && <Text className="meta-item out-of-range">{t("超出配送范围")}</Text>}
                    </View>
                </View>
            </View>

            {productList.length > 0 && (
                <ScrollView className={`product-scroll${bare ? " product-scroll--align-info" : ""}`} scrollX showScrollbar={false}>
                    <View className="product-row" style={{ columnGap: productGapStyle }}>
                        {productList.map((item) => (
                            <View className="store-search-card-product-item" key={item.productId} onClick={(e) => handleToProduct(item, e)}>
                                <View className="product-image" style={productImageStyle as CSSProperties}>
                                    <TigImage src={pickPic(item as any)} mode="aspectFill" />
                                </View>
                                {visible.showProductName && (
                                    <View className={`product-name ${productNameRowClass}`}>{item.productName}</View>
                                )}
                                {visible.showProductPrice && (
                                    <View className="product-price" style={themeTextStyle as CSSProperties}>
                                        <FormatPrice
                                            priceData={(item.price ?? item.productPrice) as any}
                                            fontStyle={{ fontSize: "26rpx", fontWeight: "bold", color: themeColorValue }}
                                            currencyStyle={{ fontSize: "20rpx", fontWeight: "bold", color: themeColorValue }}
                                            decimalsStyle={{ fontSize: "22rpx", fontWeight: "bold", color: themeColorValue }}
                                        />
                                    </View>
                                )}
                            </View>
                        ))}
                    </View>
                </ScrollView>
            )}
        </View>
    );
}
