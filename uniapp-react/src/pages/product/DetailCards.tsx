import { cloneElement, isValidElement, useEffect, useState, type ReactNode } from "react";
import { Image, ScrollView, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { getCategoryProduct } from "@/api/search/search";
import type { Record as SearchProduct } from "@/types/search/search";
import { productImage } from "@/utils/format";
import FormatPrice from "@/components/format-price/FormatPrice";
import { t } from "@/utils/i18n";
import { detailLabels, type DetailKey } from "../../../../shared/product-detail/layout";
import AfterSaleCard from "./src/afterSaleCard";
import "./detailCards.scss";

export function RelatedProducts({ id, category }: { id: number; category?: number }) {
    const [list, setList] = useState<SearchProduct[]>([]);
    useEffect(() => {
        let active = true;
        setList([]);
        if (category && id) {
            void getCategoryProduct({ page: 1, size: 9, cat: category, pageType: "search" }).then(result => {
                if (active) setList(result.records.filter(p => p.productId && Number(p.productId) !== Number(id)).slice(0, 8));
            }).catch(() => {});
        }
        return () => { active = false; };
    }, [id, category]);
    return <RelatedStrip list={list} />;
}

export function RelatedStrip({ list, preview }: { list: SearchProduct[]; preview?: boolean }) {
    if (!list.length) return null;
    return <View className="pd-related">
        <View className="pd-related-title">{t("商品推荐")}</View>
        <ScrollView scrollX className="pd-related-strip">
            {list.map(p => <View key={p.productId} className="pd-related-item"
                onClick={() => { if (!preview) Taro.navigateTo({ url: "/pages/product/index?id=" + p.productId }); }}>
                <Image className="pd-related-img" src={productImage(p)} mode="aspectFit" />
                <View className="pd-related-name">{p.productName}</View>
                <FormatPrice displayPrice priceData={p.productPrice} fontStyle={{ fontSize: "26rpx", fontWeight: "600" }} />
            </View>)}
        </ScrollView>
    </View>;
}

type Nodes = Record<DetailKey, ReactNode>;

function DetailTabs({ keys, nodes, id, preview, expandTabs }: { keys: DetailKey[]; nodes: Nodes; id: number; preview?: boolean; expandTabs?: boolean }) {
    const [selected, setSelected] = useState<DetailKey>("detail");
    const [hasSale, setHasSale] = useState(false);
    const tabs = keys.filter(key => expandTabs || key !== "afterSale" || hasSale);
    const active = tabs.includes(selected) ? selected : tabs[0];
    const choose = (key: DetailKey) => {
        setSelected(key);
        if (preview) return;
        Taro.createSelectorQuery().select(".pd-detail-tabs").boundingClientRect().selectViewport().scrollOffset(() => {}).exec(result => {
            if (!result?.[0] || !result[1]) return;
            const offset = result[0].top - Taro.getSystemInfoSync().windowWidth * 0.11;
            if (offset < 0) Taro.pageScrollTo({ scrollTop: result[1].scrollTop + offset, duration: 0 });
        });
    };
    const spec = nodes.spec;
    const expandedSpec = isValidElement<{ expanded?: boolean }>(spec) ? cloneElement(spec, { expanded: true }) : spec;
    return <View className="pd-detail-tabs" data-detail-block={preview && !expandTabs ? "detail" : undefined}>
        {tabs.length > 0 && <View className="pd-subnav">
            {tabs.map(key => <View key={key} className={`pd-tab-${key} ${active === key ? "pd-selected" : ""}`}
                onClick={() => choose(key)}>
                {t(key === "detail" ? "商品介绍" : detailLabels[key])}
            </View>)}
        </View>}
        {keys.map(key => <View key={key} data-detail-block={expandTabs ? key : undefined} style={{ display: expandTabs || key === active ? "block" : "none" }}>
            {!expandTabs && key === "afterSale" ? <AfterSaleCard id={id} expanded onAvailable={setHasSale} /> : key === "spec" ? expandedSpec : nodes[key]}
        </View>)}
    </View>;
}

function categoryOf(key: DetailKey) {
    if (["price", "coupon", "title", "brief"].includes(key)) return "intro";
    if (["sku", "delivery", "shop", "service"].includes(key)) return "trade";
    if (["review", "questions"].includes(key)) return "social";
    if (["detail", "spec", "afterSale"].includes(key)) return "tabs";
    return key;
}

/** Only combine adjacent items. A block dragged away from its group keeps its new position. */
export default function DetailCards({ keys, nodes, id, preview, expandTabs }: { keys: DetailKey[]; nodes: Nodes; id: number; preview?: boolean; expandTabs?: boolean }) {
    const groups: { kind: string; items: DetailKey[] }[] = [];
    for (const key of keys) {
        if (!nodes[key]) continue;
        const kind = categoryOf(key);
        const prev = groups[groups.length - 1];
        if (prev?.kind === kind) prev.items.push(key);
        else groups.push({ kind, items: [key] });
    }
    return <>{groups.map(({ kind, items }) => {
        if (kind === "tabs" && items.includes("detail")) {
            return <DetailTabs key="detail" keys={items} id={id} nodes={nodes} preview={preview} expandTabs={expandTabs} />;
        }
        return <View key={items[0]} className={"pd-group pd-group-" + kind}>
            {items.map(key => <View key={key} className={"pd-part pd-part-" + key} data-detail-block={preview ? key : undefined}>
                {nodes[key]}
            </View>)}
        </View>;
    })}</>;
}
