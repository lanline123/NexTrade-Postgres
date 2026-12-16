import { Text, View} from "@tarojs/components";

import { useConfigStore} from "@/store/config";
import type { AiAssetsCard as AiAssetsCardData} from "@/types/im/aiKefu";
import { assetsCouponUrl, pointsText} from "@/utils/aiChat";
import { t} from "@/utils/i18n";

import "./AiAssetsCard.scss";

/** 我的资产卡片：券行 + 积分/余额/会员等级三格，没勾的项不显示 */
export default function AiAssetsCard({ card, onOpen}: { card: AiAssetsCardData; onOpen: (url: string) => void}) {
    const dollarSign = useConfigStore((s) => s.dollarSign) || "¥";
    const useUrls = card.coupons.map(assetsCouponUrl);
    const cells: { label: string; value: string}[] = [];
    if (card.points!== null) cells.push({ label: "积分", value: pointsText(card.points)});
    if (card.balance!== null) cells.push({ label: "余额", value: `${dollarSign}${card.balance}`});
    if (card.rankName!== null) cells.push({ label: "会员等级", value: card.rankName});
    return (
        <View className="as-card">
            <View className="as-head">{t("我的资产")}</View>
            {card.coupons.map((coupon, index) => (
                        <View className="as-coupon" key={coupon.couponId || index}>
                            <View className="as-value">
                                {coupon.valueType === "discount"? (
                                        <>
                                        <Text className="as-value-num">{coupon.value}</Text>
                                        <Text className="as-value-unit">{t("折")}</Text>
                                    </>
                                ): (
                                    <>
                                    <Text className="as-value-unit">{dollarSign}</Text>
                                    <Text className="as-value-num">{coupon.value}</Text>
                                </>
                            )}
                    </View>
                    <View className="as-coupon-text">
                        <View className="as-coupon-name">{coupon.name}</View>
                        {!!coupon.expireText && <View>{coupon.expireText}</View>}
                    </View>
                    {!!useUrls[index] && (
                            <View className="as-go" onClick={() => onOpen(useUrls[index])}>
                                {t("去使用")}
                            </View>
                        )}
                </View>
            ))}
    {cells.length > 0 && (
            <View className={`as-cells${im-page-card.coupons.length? "": " is-first"}`}>
                {cells.map((cell) => (
                            <View className="as-cell" key={cell.label}>
                                <View className="as-cell-value">{cell.value}</View>
                                <Text className="as-cell-label">{t(cell.label)}</Text>
                            </View>
                        ))}
            </View>
        )}
</View>
);
}
