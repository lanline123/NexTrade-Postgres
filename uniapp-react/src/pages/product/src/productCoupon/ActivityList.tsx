import { useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { getProductDetail } from "@/api/product/product";
import FormatPrice from "@/components/format-price/FormatPrice";
import TigImage from "@/components/tig/tig-image/TigImage";
import type { ProductItem, SkuPromotion } from "@/types/product/product";
import { pickPic } from "@/utils/format";
import { t } from "@/utils/i18n";
import { offerDate } from "./coupon";
import { promotionCopy } from "./activity";

function Gift({ id, info, text }: { id: number; info?: ProductItem; text: string }) {
    const [product, setProduct] = useState(info);
    useEffect(() => {
        if (info || !id) return;
        let active = true;
        getProductDetail(id).then(result => {
            if (active) setProduct(result.item);
        }).catch(() => { /* 缺少商品详情时仍展示赠品规则和名称。 */ });
        return () => { active = false; };
    }, [id, info]);
    return <View className="pd-offer-gift" onClick={() => {
        if (id) Taro.navigateTo({ url: `/pages/product/index?id=${id}` });
    }}>
        {product && pickPic(product) && <View className="pd-offer-gift-image"><TigImage src={pickPic(product)} /></View>}
        <View>
            <View>{text}</View>
            {product?.productPrice != null && <FormatPrice priceData={product.productPrice} showText={false} hideZeroDecimals />}
        </View>
    </View>;
}

function Gifts({ data }: { data: SkuPromotion["data"] }) {
    const rules = Array.isArray(data?.promotionDesc) && data.promotionDesc.length ? data.promotionDesc : data?.promotionTypeData;
    if (!Array.isArray(rules)) return null;
    return <>{rules.map((rule, index) => {
        const gift = rule.gift ?? data.productGift?.find(item => Number(item.id) === Number(rule.giftId));
        const info = gift?.productInfo;
        const id = Number(info?.productId || gift?.productId);
        const threshold = t(Number(data.rulesType) === 1 ? "实付满{0}元赠" : "实付每满{0}元赠", { 0: rule.minAmount });
        return <Gift key={`${id}-${index}`} id={id} info={info} text={threshold + (rule.desc || gift?.giftName || info?.productName || "")} />;
    })}</>;
}

interface RowProps {
    color?: string;
    label: string;
    title: string;
    summary: string;
    onClick?: () => void;
}

export function ActivityRow({ label, title, summary, color, onClick }: RowProps) {
    return <View className="pd-offer-activity" onClick={onClick}>
        <Text className="pd-offer-label" style={color ? { color, borderColor: color } : undefined}>{label}</Text>
        <View className="pd-offer-copy">
            <View>{title}</View>
            {!!summary && <View className="pd-offer-summary">{summary}</View>}
        </View>
        {onClick && <View className="pd-offer-chevron" />}
    </View>;
}

export default function ActivityList({ items }: { items: SkuPromotion[] }) {
    return <>{items.map(item => {
        const { data, type } = item;
        const { label, title, restriction } = promotionCopy(item);
        const desc = typeof data?.promotionDesc === "string" ? data.promotionDesc : "";
        const dates = [offerDate(data?.startTime || item.startTime, true), offerDate(data?.endTime || item.endTime, true)]
            .filter(Boolean).join(" - ");
        const detail = [desc !== title && desc !== label && desc, dates, restriction].filter(Boolean).join("\n");
        const summary = restriction || (desc !== title && desc !== label && desc) || (detail ? t("立即查看>>") : "");
        return <View className="pd-offer-activity-item" key={item.promotionId}>
            <ActivityRow label={label} title={title} summary={summary}
                onClick={detail ? () => Taro.showModal({ title, content: detail, showCancel: false }) : undefined} />
            {Number(type) === 5 && <Gifts data={data} />}
        </View>;
    })}</>;
}
