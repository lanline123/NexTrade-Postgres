import { DigitalReceipt } from "@/pages/order/src/DigitalGift";
import "./giftReceived.scss";
import "../../styles/um-shared.scss";
import { useState } from "react";
import { View, Text, Image } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { getReceivedGifts, type GiftReceivedVO } from "@/api/order/gift";
import { t } from "@/utils/i18n";

/**
 * 我收到的礼物（我方新增，论坛帖 197742）。
 *
 * 领取人视角：只展示礼物与履约进度，**不显示任何价格**。
 * 领取后售后由领取人（收货人）发起，退款仍退回送礼人账户。
 */
export default function GiftReceivedPage() {
    const [list, setList] = useState<GiftReceivedVO[]>([]);
    const [loaded, setLoaded] = useState(false);

    const [failed, setFailed] = useState(false);
    const loadGifts = async () => {
        setLoaded(false);
        try {
            setList((await getReceivedGifts()) || []);
            setFailed(false);
        } catch {
            setFailed(true);
        } finally {
            setLoaded(true);
        }
    };
    useDidShow(() => { void loadGifts(); });

    const goAftersale = (orderId: number, itemId: number) => {
        Taro.navigateTo({
            url: `/pages/user/afterSale/edit?itemId=${itemId}&orderId=${orderId}`
        });
    };

    return (
        <TigLayout title={t("我收到的礼物")}>
            {loaded && failed && (
                <View className="received-retry" onClick={loadGifts}>{t("礼物加载失败，点击重试")}</View>
            )}
            {loaded && !failed && list.length === 0 && (
                <View className="received-empty">
                    <View className="received-art" aria-hidden="true">
                        <View className="received-box"><View className="received-lid" /></View>
                        <View className="received-bow" />
                        <Text className="received-spark">✦</Text><Text className="received-spark small">✦</Text>
                    </View>
                    <View className="received-heading">{t("留个位置，收藏心意")}</View>
                    <View className="received-hint">{t("通过好友分享的链接领取礼物后，")}</View>
                    <View className="received-hint">{t("就能在这里查看配送进度。")}</View>
                </View>
            )}
            {list.map((gift) => (
                <View key={gift.orderId} className="um-gift-card">
                    <Text className="um-shared-f24b38a6" >
                        {gift.buyerNameMasked} {t("送的礼物")}
                    </Text>
                    {gift.giftMessage ? (
                        <Text className="um-inline-dd574e6e" >
                            「{gift.giftMessage}」
                        </Text>
                    ) : null}
                    <Text className="um-inline-9685a2bd" >
                        {gift.giftStatusName}
                        {gift.claimTime ? ` · ${t("领取于")} ${gift.claimTime}` : ""}
                    </Text>
                    {gift.digital && <DigitalReceipt orderId={gift.orderId} claimed loggedIn />}
                    {gift.units.map((unit) => (
                        <View className="um-inline-0902de43" key={unit.orderId} >
                            <Text className="um-inline-b9db7371" >
                                {t("订单")} {unit.orderSn} · {unit.orderStatusName}
                                {unit.trackingNo ? ` · ${unit.logisticsName} ${unit.trackingNo}` : ""}
                            </Text>
                            {unit.items.map((item) => (
                                <View className="um-inline-668f8bb8"
                                    key={item.itemId}
                                >
                                    <Image className="um-inline-783ee66a"
                                        src={item.picThumb}
 />
                                    <View className="um-inline-d4dcbfb5" >
                                        <Text className="um-inline-d85e9d89" >{item.productName}</Text>
                                        <Text className="um-shared-765ad699" >
                                            ×{item.quantity}
                                        </Text>
                                    </View>
                                    {(unit.orderStatus === 1 || unit.orderStatus === 2 || unit.orderStatus === 5) && (
                                        <View className="um-inline-52dcbab3"
                                            onClick={() => goAftersale(unit.orderId, item.itemId)}
                                        >
                                            {t("申请售后")}
                                        </View>
                                    )}
                                </View>
                            ))}
                        </View>
                    ))}
                    <Text className="um-inline-c781cf27" >
                        {t("售后退款将原路退回送礼人的支付账户")}
                    </Text>
                </View>
            ))}
        </TigLayout>
    );
}
