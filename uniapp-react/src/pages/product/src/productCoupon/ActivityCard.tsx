import { Image, Text, View } from "@tarojs/components";
import type { ProductActivityNote, SkuPromotion } from "@/types/product/product";
import { imageFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import type { BannerKind, PriceBanners } from "../../../../../../shared/product-detail/priceBanner";
import { bannerActivity, eligibleNotes, isActivity, openActivityNote, promotionCopy } from "./activity";
import "./activityCard.scss";

interface Row {
    label: string;
    title: string;
    color?: string;
}

interface Props {
    promotions: SkuPromotion[];
    notes?: (Row & Partial<ProductActivityNote>)[];
    banner?: BannerKind;
    config?: PriceBanners;
    onOpen?: () => void;
}

// Return null before the layout groups adjacent blocks, so an empty card takes no space.
export function activityCard({ promotions, notes = [], banner, config, onOpen }: Props) {
    const extra = bannerActivity(banner, config);
    const matched = eligibleNotes(notes, promotions);
    const featured = matched.find(note => note.banner?.enabled);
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

    const entries: Row[] = [...matched];
    if (extra && !matched.some(note => note.label === extra.label)) {
        entries.splice(banner === "trade" ? 2 : 0, 0, extra);
    }
    for (const item of promotions.filter(isActivity)) {
        const { label, title, restriction } = promotionCopy(item);
        if (Number(item.type) === 8 && !restriction) tags.set(label, { label, title });
        else entries.push({ label, title: restriction || title });
    }
    entries.forEach(add);
    rows.forEach(row => tags.delete(row.label));
    if (!rows.length && !tags.size) return null;

    const style = featured?.banner;
    const badge = ({ label, color }: Row) => <Text key={label} className="pd-activity-badge" style={color ? { color } : undefined}>{label}</Text>;
    return <View className="pd-activity-card">
        {featured && style && <View className="pd-trade-in" style={{ backgroundColor: style.background }}
            onClick={onOpen && (() => openActivityNote(featured))}>
            <View className="pd-trade-brand" style={{ color: featured.color }}>
                {style.image ? <Image className="pd-banner-logo" mode="aspectFit" src={imageFormat(style.image)} />
                    : <View className="pd-trade-name">{featured.label}</View>}
                {!!style.badge && <View className="pd-trade-service">{style.badge}</View>}
            </View>
            <View className="pd-trade-copy">
                <View className="pd-trade-title">{featured.title}</View>
                {!!style.subtitle && <View className="pd-trade-note">{style.subtitle}</View>}
            </View>
            <View className="pd-trade-button" style={{ color: featured.color, borderColor: featured.color }}>{style.button || t("立即查看")}</View>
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
