import { Text, View } from "@tarojs/components";
import type { SkuPromotion } from "@/types/product/product";
import { redirect } from "@/utils";
import { t } from "@/utils/i18n";
import type { BannerKind, PriceBanners } from "../../../../../../shared/product-detail/priceBanner";
import { bannerActivity, isActivity, promotionCopy } from "./activity";
import "./activityCard.scss";

interface Row {
    label: string;
    title: string;
    color?: string;
}

interface Props {
    promotions: SkuPromotion[];
    notes?: Row[];
    banner?: BannerKind;
    config?: PriceBanners;
    onOpen?: () => void;
    onBuy?: () => void;
}

// Return null before the layout groups adjacent blocks, so an empty card takes no space.
export function activityCard({ promotions, notes = [], banner, config, onOpen, onBuy }: Props) {
    const extra = bannerActivity(banner, config);
    const trade = banner === "trade" ? extra : undefined;
    const rows: Row[] = [];
    const tags = new Map<string, Row>();
    const add = (row: Row) => {
        if (rows.some(r => r.label === row.label && r.title === row.title)) return;
        if (rows.length < 3 && row.title && row.title !== row.label) {
            rows.push(row);
        } else {
            tags.set(row.label, row);
        }
    };

    const entries = [...notes];
    if (extra && !notes.some(note => note.label === extra.label)) {
        entries.splice(trade ? 2 : 0, 0, extra);
    }
    for (const item of promotions.filter(isActivity)) {
        const { label, title, restriction } = promotionCopy(item);
        if (Number(item.type) === 8 && !restriction) tags.set(label, { label, title });
        else entries.push({ label, title: restriction || title });
    }
    entries.forEach(add);
    rows.forEach(row => tags.delete(row.label));
    if (!rows.length && !tags.size) return null;

    const style = trade?.style;
    const link = style?.action === "link" && style.target?.link;
    const tradeAction = link ? () => redirect({ url: link }) : style?.action === "sku" ? onBuy : undefined;
    const badge = ({ label, color }: Row) => <Text key={label} className="pd-activity-badge" style={color ? { color } : undefined}>{label}</Text>;
    return <View className="pd-activity-card">
        {trade && <View className="pd-trade-in" onClick={onOpen && (tradeAction || onOpen)}>
            <View className="pd-trade-brand">
                <View className="pd-trade-name">{trade.label}</View>
                {!!style?.tradeService && <View className="pd-trade-service">{t(style.tradeService)}</View>}
            </View>
            <View className="pd-trade-copy">
                <View className="pd-trade-title">{trade.title}</View>
                {!!trade.description && <View className="pd-trade-note">{trade.description}</View>}
            </View>
            <View className="pd-trade-button">{t(tradeAction ? "立即换新" : "立即查看")}</View>
        </View>}
        <View className="pd-activity-main" onClick={onOpen}>
            <Text className="pd-activity-caption">{t("活动")}</Text>
            <View className="pd-activity-list">
                {rows.map((row, i) => <View className="pd-activity-line" key={i}>
                    {badge(row)}
                    <View className="pd-activity-title">{row.title}</View>
                </View>)}
                {!!tags.size && <View className="pd-activity-tags">{Array.from(tags.values()).slice(0, 6).map(badge)}</View>}
            </View>
            <View className="pd-activity-arrow" />
        </View>
    </View>;
}
