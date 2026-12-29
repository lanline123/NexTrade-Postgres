import type { ProductActivityNote, SkuPromotion } from "@/types/product/product";
import Taro from "@tarojs/taro";
import { redirect } from "@/utils";
import { t } from "@/utils/i18n";
import { bannerStyle, type BannerKind, type PriceBanners } from "../../../../../../shared/product-detail/priceBanner";

const labels: Record<number, string> = {
    1: "秒杀", 3: "满减", 4: "满折", 5: "满赠", 6: "限时折扣", 7: "拼团", 8: "下单抽奖"
};

// The server already filtered scope/time and sorted by priority. Preserve that order across SKU changes.
export function eligibleNotes<T extends { promotionId?: number }>(notes: T[], promotions: SkuPromotion[]) {
    const ids = new Set(promotions.filter(p => p.canJoin !== false).map(p => Number(p.promotionId)));
    return notes.filter(n => n.promotionId == null || ids.has(n.promotionId));
}

export function openActivityNote(note: Pick<ProductActivityNote, "title"> & Partial<Pick<ProductActivityNote, "link" | "description">>, close?: () => void) {
    if (note.link && /^(?:\/pages\/|https:\/\/)\S+$/.test(note.link)) {
        close?.();
        redirect({ url: note.link });
    } else {
        void Taro.showModal({ title: note.title, content: note.description || "", showCancel: false });
    }
}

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
