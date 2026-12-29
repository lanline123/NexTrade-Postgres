import { useEffect, useState } from "react";
import { ScrollView, View } from "@tarojs/components";
import { getProductCouponList } from "@/api/product/product";
import { TigBottomSheet, TIG_POPUP_Z_INDEX } from "@/components/tig/tig-popup/TigPopup";
import { useConfigStore } from "@/store/config";
import { useUserStore } from "@/store/user";
import type { ProductActivityNote, SkuPromotion } from "@/types/product/product";
import Taro from "@tarojs/taro";
import { redirect } from "@/utils";
import { t } from "@/utils/i18n";
import { bannerStyle, type BannerKind, type PriceBanners } from "../../../../../../shared/product-detail/priceBanner";
import ActivityList, { ActivityRow } from "./ActivityList";
import { bannerActivity, isActivity } from "./activity";
import CouponTicket from "./CouponTicket";
import { normalizeCoupon, type Coupon } from "./coupon";
import "./index.scss";

interface Props {
    modelValue?: boolean;
    openActivities?: boolean;
    activityNotes?: ProductActivityNote[];
    onUpdateModelValue?: (val: boolean) => void;
    promotionList?: SkuPromotion[];
    productId?: number;
    shopId?: number;
    shopTitle?: string;
    points?: number;
    banner?: BannerKind;
    config?: PriceBanners;
    onBuy?: () => void;
}

export default function ProductCoupon({
    modelValue = false, onUpdateModelValue, promotionList = [], productId = 0, shopId = 0,
    shopTitle, points = 0, banner, config, onBuy, openActivities, activityNotes = []
}: Props) {
    const [tab, setTab] = useState<"offers" | "activities" | null>(null);
    const [coupons, setCoupons] = useState<Coupon[]>([]);
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [retry, setRetry] = useState(0);
    const platform = useConfigStore(s => s.baseInfo?.shopTitle);
    const pointsName = t("积分");
    const pointsEnabled = useConfigStore(s => s.usePoints);
    const rank = useUserStore(s => s.userInfo.rankName);
    const userId = useUserStore(s => s.userInfo.userId);
    const close = () => onUpdateModelValue?.(false);

    useEffect(() => {
        if (!modelValue || !productId) return;
        let active = true;
        setLoading(true);
        setFailed(false);
        getProductCouponList({ id: productId, shopId }).then(result => {
            if (!active) return;
            // 部分接口只返回全站领取量，在当前商品会话内保留成功领取的个人状态。
            setCoupons(previous => result.map(item => {
                const coupon = normalizeCoupon(item);
                const local = previous.find(c => c.id === coupon.id);
                return item.isReceive == null && !("is_receive" in item) && local?.received && local.count > coupon.count
                    ? { ...coupon, received: true, count: local.count } : coupon;
            }));
        }).catch(() => {
            if (active) setFailed(true);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [modelValue, productId, shopId, userId, retry]);

    useEffect(() => {
        if (!modelValue) setTab(null);
    }, [modelValue]);

    useEffect(() => {
        setCoupons([]);
    }, [productId, shopId, userId]);

    const claimed = (id: number) => setCoupons(list => list.map(coupon => coupon.id === id
        ? { ...coupon, received: true, count: coupon.count + 1 } : coupon));
    const style = banner && bannerStyle(banner, config);
    const link = style?.action === "link" && style.target?.link;
    const action = link ? () => { close(); redirect({ url: link }); } :
        style?.action === "sku" && onBuy ? () => { close(); onBuy(); } : undefined;
    const subsidy = banner === "subsidy" && style?.label ? style : null;
    const extra = bannerActivity(banner, config);
    const showPoints = Number(pointsEnabled) === 1 && points > 0;
    const activities = promotionList.filter(isActivity);
    const hasActivities = !!extra || activities.length > 0 || activityNotes.length > 0;
    const openNote = (note: ProductActivityNote) => {
        if (/^(?:\/pages\/|https:\/\/)\S+$/.test(note.link)) {
            close();
            redirect({ url: note.link });
        } else {
            void Taro.showModal({ title: note.title, content: note.description, showCancel: false });
        }
    };
    const onlyActivities = !loading && !failed && !coupons.length && !subsidy && !showPoints && hasActivities;
    const offers = tab ? tab === "offers" : !openActivities && !onlyActivities;

    return (
        <TigBottomSheet className="pd-offer-sheet" visible={modelValue} closeable={false}
            zIndex={TIG_POPUP_Z_INDEX.high} onClose={close} overlayStyle={{ backgroundColor: "rgba(0,0,0,0.5)" }}>
            <View className="product-coupon-popup-content">
                <View className="pd-offer-header">
                    <View className={`pd-offer-tab${offers ? " is-active" : ""}`} onClick={() => setTab("offers")}>{t("优惠")}</View>
                    <View className={`pd-offer-tab${!offers ? " is-active" : ""}`} onClick={() => setTab("activities")}>{t("活动")}</View>
                    <View className="pd-offer-close" aria-label={t("关闭")} onClick={close}><View className="pd-offer-cross" /></View>
                </View>
                <ScrollView key={offers ? "offers" : "activities"} className="pd-offer-scroll" scrollY>
                    {offers ? <View className="pd-offer-body">
                        {subsidy && <View className="pd-offer-block">
                            <View className="pd-offer-heading">{t("领取补贴资格")}</View>
                            <View className="pd-offer-subsidy">
                                <View className="pd-offer-copy">
                                    <View>{t(subsidy.label)}</View>
                                    {!!subsidy.note && <View className="pd-offer-note">{t(subsidy.note)}</View>}
                                </View>
                                {action && <View className="pd-offer-buy" onClick={action}>{link ? t("立即查看") : t("下单立享")}</View>}
                            </View>
                        </View>}
                        {showPoints && <View className="pd-offer-block pd-offer-points">
                            <View className="pd-offer-points-tag"><View className="pd-offer-mark" />{t("赠积分")}</View>
                            <View className="pd-offer-copy">
                                <View>{t("{0}购买本商品预计可得", { 0: rank || "" })}</View>
                                <View>{points}{pointsName}</View>
                            </View>
                        </View>}
                        {coupons.length > 0 && <View className="pd-offer-block">
                            <View className="pd-offer-heading">{t("可用优惠券")}</View>
                            {coupons.map(coupon => <CouponTicket key={coupon.id} coupon={coupon}
                                issuer={coupon.shopId ? (coupon.shopId === shopId ? shopTitle : undefined) : platform}
                                onClaimed={() => claimed(coupon.id)} />)}
                        </View>}
                        {failed ? <View className="pd-offer-empty" onClick={() => setRetry(n => n + 1)}>{t("优惠券加载失败，点击重试")}</View>
                            : !coupons.length && !subsidy && !showPoints && <View className="pd-offer-empty">
                                {loading ? t("加载中…") : t("暂无可用优惠券")}
                            </View>}
                    </View> : <View className="pd-offer-body pd-offer-activities">
                        {extra && <ActivityRow label={extra.label} title={extra.title}
                            summary={extra.description || (action ? t("立即查看>>") : "")} onClick={action} />}
                        {activityNotes.map(note => <ActivityRow key={note.id} color={note.color} label={note.label}
                            title={note.title} summary={note.link ? note.description : t("立即查看>>")} onClick={() => openNote(note)} />)}
                        <ActivityList items={activities} />
                        {!hasActivities && <View className="pd-offer-empty">{t("暂无活动")}</View>}
                    </View>}
                </ScrollView>
            </View>
        </TigBottomSheet>
    );
}
