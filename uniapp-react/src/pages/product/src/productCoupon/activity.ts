import type { SkuPromotion } from "@/types/product/product";
import { t } from "@/utils/i18n";
import { bannerStyle, type BannerKind, type PriceBanners } from "../../../../../../shared/product-detail/priceBanner";

const labels: Record<number, string> = {
    1: "秒杀", 3: "满减", 4: "满折", 5: "满赠", 6: "限时折扣", 7: "拼团", 8: "下单抽奖"
};

export function isActivity(item: SkuPromotion) {
    return !!labels[item.type] && !!(item.promotionName || item.data?.promotionName || item.data?.seckillName || item.data?.promotionDesc);
}

export function promotionCopy(item: SkuPromotion) {
    const label = t(labels[item.type]);
    const title = item.data?.promotionName || item.data?.seckillName || item.promotionName || label;
    const restriction = item.canJoin === false ? item.restrictTip || t("该活动仅限指定会员参与") : "";
    return { label, title, restriction };
}

export function bannerActivity(kind?: BannerKind, config?: PriceBanners) {
    if (kind !== "trade" && kind !== "finance") return;
    const style = bannerStyle(kind, config);
    if (!style.label?.trim() || style.action === "none") return;
    const label = kind === "trade" ? t("以旧换新") : t(style.label.includes("免息") ? "分期免息" : "分期购");
    return { label, title: t(style.label), description: style.note ? t(style.note) : "", style };
}
