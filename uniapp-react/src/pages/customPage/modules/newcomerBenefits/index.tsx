import { useEffect, useRef, useState } from "react";
import { Image, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { addCoupon } from "@/api/coupon/coupon";
import { useCouponInfoMap } from "@/hooks/useCouponInfoMap";
import { useUserStore } from "@/store/user";
import { redirect, staticResource } from "@/utils";
import { productImage, urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import { benefitContent, benefitIds } from "../../../../../../shared/newcomer-benefits/model";
import type { DecorateModuleProps } from "../registry";
import "../../../../../../shared/newcomer-benefits/benefits.css";

function ClaimButton({ ids, label, style, preview }: { ids: number[]; label: string; style: { backgroundImage: string }; preview?: boolean }) {
    const token = useUserStore(s => s.token) || Taro.getStorageSync("token");
    const lock = useRef(false);
    const [busy, setBusy] = useState(false);
    const [claimed, setClaimed] = useState<number[]>([]);
    useEffect(() => setClaimed([]), [token]);
    const pending = ids.filter(id => !claimed.includes(id));
    const done = !preview && !pending.length;
    const claim = async () => {
        if (preview || lock.current || done) return;
        if (!token) return redirect({ url: "/pages/login/index" });
        lock.current = true;
        setBusy(true);
        const success: number[] = [];
        let reason = "";
        try {
            for (const couponId of pending) {
                try {
                    await addCoupon({ couponId });
                    success.push(couponId);
                } catch (error: any) {
                    reason ||= error?.message || t("领券失败，请稍后重试");
                    if (Number(error?.code) === 401) break;
                }
            }
            setClaimed(previous => [...previous, ...success]);
            const title = !reason ? t("领取成功") : !success.length ? reason : t("已领取") + success.length + t("张，部分券未领取");
            Taro.showToast({ title, icon: "none" });
        } finally {
            lock.current = false;
            setBusy(false);
        }
    };
    return <View className="nb-claim nb-line" style={style} role="button" aria-disabled={busy || done} onClick={claim}>
        {busy ? t("领取中…") : done ? t("已领取") : claimed.length ? t("领取剩余优惠券") : label}
    </View>;
}

export default function NewcomerBenefits({ module, shopId = -1, editorPreview }: DecorateModuleProps) {
    const { couponInfoMap, fetchCouponInfo } = useCouponInfoMap();
    const key = benefitIds(module).join(",");
    useEffect(() => {
        if (key) void fetchCouponInfo(key.split(",").map(Number));
    }, [key, fetchCouponInfo]);
    const card = benefitContent(module, couponInfoMap, editorPreview);
    if (!card.products.length && !card.tickets.length) return null;

    const target = module.moreLink;
    const more = urlFormat(target?.path ? target : target?.link || target?.appLink || "");
    const showMore = card.moreText && (more || editorPreview);
    const open = (url: string) => {
        if (!editorPreview && url) redirect({ url });
    };
    return <View className="newcomer-benefits">
        <View className="nb-panel" style={card.panelStyle}>
            {(card.title || showMore) && <View className="nb-head">
                {card.title && <View className="nb-title nb-line">{card.title}</View>}
                {showMore && <View className="nb-more" onClick={() => open(more)}><View className="nb-line">{card.moreText}</View></View>}
            </View>}
            {card.products.length > 0 && <View className="nb-products">
                {card.products.map(item => <View key={item.productId || item.example} className="nb-product"
                    onClick={() => open(urlFormat({ path: "product", data: { id: item.productId, ...(shopId > 0 ? { shopId } : {}) } }))}>
                    {item.example >= 0
                        ? <View className={`nb-photo nb-photo-${item.example}`} style={{ backgroundImage: `url(${staticResource("newcomer-benefits.webp")})` }} />
                        : <Image className="nb-photo" src={productImage(item)} mode="aspectFit" />}
                    <View className="nb-name nb-line">{item.name}</View>
                    {item.offer && <View className="nb-offer nb-line">{item.offer}</View>}
                </View>)}
            </View>}
            {card.tickets.length > 0 && <>
                <View className="nb-tickets">
                    {card.tickets.map(ticket => <View key={ticket.index} className={ticket.index ? "nb-ticket" : "nb-ticket nb-wide"}>
                        <View className="nb-amount nb-line" style={ticket.amountStyle}>{ticket.amount}</View>
                        <View className="nb-caption nb-line">{ticket.caption}</View>
                    </View>)}
                </View>
                <ClaimButton key={key} ids={card.ids} label={card.button} style={card.buttonStyle} preview={editorPreview} />
            </>}
        </View>
    </View>;
}
