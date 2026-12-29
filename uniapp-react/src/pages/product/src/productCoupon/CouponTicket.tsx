import { useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import FormatPrice from "@/components/format-price/FormatPrice";
import { addCoupon } from "@/api/coupon/coupon";
import { t } from "@/utils/i18n";
import { useUserStore } from "@/store/user";
import type { Coupon } from "./coupon";

interface Props {
    coupon: Coupon;
    issuer?: string;
    onClaimed: () => void;
}

export default function CouponTicket({ coupon, issuer, onClaimed }: Props) {
    const [expanded, setExpanded] = useState(false);
    const [claiming, setClaiming] = useState(false);
    const rankId = useUserStore(s => Number(s.userInfo.rankId));
    const rankName = useUserStore(s => s.userInfo.rankName);
    const restricted = coupon.member && rankId > 0 && coupon.ranks.length > 0 && !coupon.ranks.includes(rankId);
    const memberLabel = !restricted && rankName && coupon.ranks.includes(rankId)
        ? t("{0}专享", { 0: rankName }) : t("会员专享");
    const badge = coupon.newcomer ? t("新人专享") : coupon.member ? memberLabel : "";
    const issuerLabel = [issuer, badge].filter(Boolean).join(" · ") || (coupon.shopId ? t("店铺优惠券") : t("平台优惠券"));
    const claimed = coupon.received && (coupon.newcomer || !coupon.limit || coupon.count >= coupon.limit);
    const label = claimed ? t("已领取") : restricted ? t("查看等级") : claiming ? t("领取中…")
        : coupon.received || coupon.count > 0 ? t("再次领取") : t("立即领取");
    const claim = async () => {
        if (claimed || claiming || !coupon.id) return;
        if (restricted) {
            Taro.navigateTo({ url: "/pages/user/levelCenter/index" });
            return;
        }
        setClaiming(true);
        try {
            await addCoupon({ couponId: coupon.id });
            Taro.showToast({ title: t("领取成功"), duration: 1000 });
            onClaimed();
        } catch (error) {
            const message = error && typeof error === "object" && "message" in error ? String(error.message || "") : "";
            Taro.showToast({ title: message || t("领取失败"), icon: "none" });
        } finally {
            setClaiming(false);
        }
    };

    const value = coupon.discount ?? coupon.money;
    const digits = String(Number(value)).length;
    return (
        <View className={`pd-ticket${coupon.member ? " pd-ticket--member" : ""}`}>
            <View className="pd-ticket-badge">
                {coupon.member && <View className="pd-offer-mark" />}
                <Text className="pd-ticket-issuer">{issuerLabel}</Text>
            </View>
            <View className="pd-ticket-main">
                <View className="pd-ticket-value">
                    <View className="pd-ticket-amount" style={{ fontSize: digits >= 5 ? "1.35em" : digits >= 4 ? "1.7em" : "2.4em" }}>
                        {coupon.discount !== null ? <>
                            {coupon.discount}<Text className="pd-ticket-unit">{t("折")}</Text>
                        </> : <FormatPrice priceData={coupon.money} showText={false} hideZeroDecimals isBottom={false}
                            currencyStyle={{ fontSize: "0.44em" }} decimalsStyle={{ fontSize: "0.65em" }} />}
                    </View>
                    <View className="pd-ticket-condition">{coupon.threshold}</View>
                </View>
                <View className="pd-ticket-info">
                    <View className="pd-ticket-name">{coupon.name}</View>
                    {!!coupon.validity && <View className="pd-ticket-validity">{coupon.validity}</View>}
                </View>
                <View className={`pd-ticket-claim${claimed || claiming ? " is-disabled" : ""}`} onClick={claim}>
                    {label}
                </View>
            </View>
            {!!coupon.description && <View className={`pd-ticket-rule${expanded ? " is-open" : ""}`}
                onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
                <View className="pd-ticket-description">{coupon.description}</View>
                <View className="pd-ticket-toggle" />
            </View>}
        </View>
    );
}
