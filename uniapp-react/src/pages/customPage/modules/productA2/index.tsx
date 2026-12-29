import { useLayoutEffect, useRef } from "react";
import { Image, Text, View } from "@tarojs/components";
import FormatPrice from "@/components/format-price/FormatPrice";
import { redirect } from "@/utils";
import { productImage, urlFormat } from "@/utils/format";
import { priceGateCopy } from "@/utils/inquiry";
import { t } from "@/utils/i18n";
import { useModuleProducts } from "../product/useModuleProducts";
import { suggestionUrl } from "./suggestionRoute";
import { useProductFeed } from "./useProductFeed";
import { background, cardInfo, defaults, suggestionIndex, suggestionPreview, measureGrid } from "../../../../../../shared/product-a2/feed";
import "./index.scss";

export default function ProductA2({ module, shopId = -1, listing = false }: { listing?: boolean; module: Record<string, any>; shopId?: number }) {
    const d = { ...defaults, ...module };
    const { items, status, sentinel, loadMore } = useProductFeed(module.products, shopId, !!Number(d.showPromotions), d.sortMode);
    const suggestions = useModuleProducts(suggestionPreview(d), shopId);
    const grid = useRef<any>(null);
    const cover = Number(d.showCover) && productImage(d.cover);
    useLayoutEffect(() => measureGrid(grid.current, !!Number(d.waterfall)), [items, d.waterfall, d.sortMode, cover, suggestions, d.suggestionAfter, d.showSuggestions]);
    if (!items.length && status !== "error") {
        return listing ? <View className="sg-list-state">{t(status === "loading" ? "加载中…" : "暂无商品")}</View> : null;
    }
    const cards = items.map(p => {
        const info = cardInfo(p, d);
        return <View className="sg-cell" key={p.productId}>
            <View className="sg-card" style={{ background: d.cardColor }}
                onClick={() => redirect({ url: urlFormat({ path: "product", data: { id: p.productId } }) })}>
                <View className={Number(d.portrait) ? "sg-photo sg-portrait" : "sg-photo"}>
                    <Image className="sg-image" mode="aspectFill" lazyLoad src={productImage(p)} />
                </View>
                <View className="sg-body">
                    <View className="sg-name" style={{ color: d.nameColor }}>{!listing && info.badge ? <Text className="sg-badge" style={{ color: d.badgeTextColor, background: d.badgeColor }}>{t(info.badge)}</Text> : null}{t(p.productName)}</View>
                    {Number(d.showBrief) && p.productBrief ? <View className="sg-brief" style={{ color: d.briefColor }}>{t(p.productBrief)}</View> : null}
                    {!listing && (info.coupon || info.tags.length > 0) && (
                        <View className="sg-promos" style={{ color: d.savingsColor }}>
                            {info.coupon && <View className="sg-promo">
                                <Text className="sg-ticket" style={{ background: d.savingsColor }}>{t("券")}</Text>
                                <Text className="sg-copy">{info.coupon}</Text>
                            </View>}
                            {info.tags.map(tag => <View className="sg-promo" key={tag}>
                                <Text className="sg-copy">{t(tag)}</Text>
                            </View>)}
                        </View>
                    )}
                    {info.savings > 0 && <View className="sg-save" style={{ color: d.savingsColor }}>{t("省")} <FormatPrice priceData={info.savings}
                        showDecimals={!Number.isInteger(info.savings)} fontStyle={{ fontSize: "11px", color: d.savingsColor }} /></View>}
                    <View className="sg-price" style={{ color: d.priceColor }}>
                        {p.priceVisible === false ? t(priceGateCopy(p.priceGate).text) : info.inquiry ? t("询价") :
                            <FormatPrice displayPrice priceData={info.price} showDecimals={!Number.isInteger(Number(info.price))}
                                fontStyle={{ fontSize: "16px", color: d.priceColor }} />}
                        {info.partial && p.priceVisible !== false && t("起")}
                        {listing && (info.coupon || info.tags.length > 0 || !!info.badge) && <Text className="sg-list-label">
                            {t(info.coupon ? "券" : info.tags[0] || info.badge || "")}
                        </Text>}
                        {info.market != null && <View className="sg-market" style={{ color: d.marketColor }}><FormatPrice displayPrice priceData={info.market}
                            showDecimals={!Number.isInteger(Number(info.market))}
                            fontStyle={{ fontSize: "12px", color: d.marketColor, textDecoration: "line-through" }} /></View>}
                    </View>
                </View>
            </View>
        </View>;
    });
    if (items.length && Number(d.showSuggestions) && suggestions.length >= 4) {
        cards.splice(suggestionIndex(d, items.length), 0, <View key="suggestions" className="sg-cell">
            <View className="sg-suggest" onClick={() => redirect({ url: suggestionUrl(d.suggestionProducts, shopId, d) })}>
                <View className="sg-suggest-title">{t("你可能在找")}</View>
                <View className="sg-tiles">
                    {suggestions.slice(0, 4).map(p => <View className="sg-tile" key={p.productId}>
                        <Image className="sg-tile-image" mode="aspectFit" src={productImage(p)} />
                        <View className="sg-tile-name">{t(p.productName)}</View>
                    </View>)}
                </View>
            </View>
        </View>);
    }
    return <View className="sg-feed" style={{ background: background(d) }}>
        {d.title && <View className="sg-title" style={{ color: d.titleColor }}>{t(d.title)}</View>}
        <View className="sg-grid" ref={grid}>
            {cover ? <View className="sg-cell">
                <View className="sg-cover">
                    <Image className="sg-cover-image" mode={Number(d.waterfall) ? "widthFix" : "aspectFill"} src={cover} />
                </View>
            </View> : null}
            {cards}
        </View>
        {status !== "done" && <View className="sg-more" ref={sentinel as any} onClick={loadMore}>
            {t(status === "error" ? "加载失败，点击重试" : status === "loading" ? "加载中…" : "加载更多")}
        </View>}
    </View>;
}
