import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { DigitalReceipt, GiftCover } from "./src/DigitalGift";
import "./giftClaim.scss";
import "../../styles/um-shared.scss";
import { useState } from "react";
import { View, Text, Image } from "@tarojs/components";
import Taro, { useDidShow, useRouter } from "@tarojs/taro";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { giftClaim, giftClaimPreview, type GiftClaimPreviewVO } from "@/api/order/gift";
import { getAddressList } from "@/api/user/address";
import { t } from "@/utils/i18n";

/**
 * 礼物领取页（我方新增，论坛帖 197742）。
 *
 * 买家付款后分享链接，好友打开本页：可匿名看礼物概要（商品/赠言，
 * **不显示任何价格**），虚拟礼物支持游客领取，实物礼物登录选择地址。
 * 领取成功后订单进入正常履约链，商家发货到领取人地址。
 */

interface AddressRecord {
    addressId: number;
    consignee: string;
    mobile: string;
    regionNames?: string | string[];
    address: string;
    isDefault?: number;
}

const regionText = (raw?: string | string[]): string => {
    if (Array.isArray(raw)) return raw.join(" ");
    if (typeof raw === "string") {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed.join(" ");
        } catch {
            return raw;
        }
        return raw;
    }
    return "";
};

export default function GiftClaimPage() {
    const router = useRouter();
    const token = String(router.params.token || "");
    const [preview, setPreview] = useState<GiftClaimPreviewVO | null>(null);
    const [loadError, setLoadError] = useState("");
    const [addresses, setAddresses] = useState<AddressRecord[]>([]);
    const [selectedAddressId, setSelectedAddressId] = useState(0);
    const [claiming, setClaiming] = useState(false);
    const loggedIn = !!Taro.getStorageSync("token");

    const load = async () => {
        if (!token) {
            setLoadError(t("领取链接无效"));
            return;
        }
        try {
            const data = await giftClaimPreview(token);
            setLoadError("");
            setPreview(data);
            if (data.digital) return;
        } catch (e: any) {
            setLoadError(e?.message || t("领取链接无效或已失效"));
            return;
        }
        if (loggedIn) {
            try {
                const list: any = await getAddressList({});
                const records: AddressRecord[] = list?.records || list || [];
                setAddresses(records);
                const def = records.find((r) => r.isDefault === 1) || records[0];
                if (def) setSelectedAddressId(def.addressId);
            } catch {
                // 地址加载失败不阻断预览，领取时再提示
            }
        }
    };

    useDidShow(() => {
        void load();
    });

    const doClaim = async () => {
        if (!selectedAddressId) {
            Taro.showToast({ title: t("请选择收货地址"), icon: "none" });
            return;
        }
        setClaiming(true);
        try {
            await giftClaim(token, selectedAddressId);
            Taro.showToast({ title: t("领取成功"), icon: "success" });
            await load();
        } catch (e: any) {
            Taro.showToast({ title: e?.message || t("领取失败"), icon: "none" });
            await load();
        } finally {
            setClaiming(false);
        }
    };

    const goLogin = () => {
        Taro.navigateTo({ url: "/pages/login/index?url=" + encodeURIComponent("/pages/order/giftClaim?token=" + encodeURIComponent(token)) });
    };

    const goAddAddress = () => {
        Taro.navigateTo({ url: "/pages/address/list" });
    };

    const goReceived = () => {
        Taro.redirectTo({ url: "/pages/user/giftReceived" });
    };

    return (
        <TigLayout title={t("领取礼物")}>
            {loadError && (
                <View className="um-gift-card">
                    <Text className="um-inline-34b2910f" >{loadError}</Text>
                </View>
            )}
            {preview?.digital && <>
                <GiftCover title={preview.buyerNameMasked + " 送你一份礼物"} subtitle={preview.giftMessage || "愿这份小小的心意，给你带来惊喜。"}>
                    <View className="dg-fine">{preview.giftStatusName}{preview.giftStatus === 1 && preview.expireTime ? " · 请在 " + preview.expireTime + " 前领取" : ""}</View>
                </GiftCover>
                <View className="um-gift-card">
                    {preview.items.map(item => <View className="um-inline-dfc143aa" key={item.itemId}>
                        <Image className="um-inline-82f4f456" src={item.picThumb} mode="aspectFill" />
                        <View className="um-inline-d5e9a23d">{item.productName} × {item.quantity}</View>
                    </View>)}
                    {preview.giftStatus === 1 && !preview.canClaim && <View>你是送礼人，请将链接发给好友领取。</View>}
                </View>
                {(preview.canClaim || preview.giftStatus === 2) && <DigitalReceipt token={token} claimed={preview.giftStatus === 2} loggedIn={loggedIn} onLogin={goLogin}
                    onReceived={() => setPreview({ ...preview, canClaim: false, giftStatus: 2, giftStatusName: t("已领取") })} />}
            </>}
            {preview && !preview.digital && (
                <>
                    <View className="um-gift-card">
                        <Text className="um-inline-a0ba8e71" >
                            {preview.buyerNameMasked} {t("送你一份礼物")}
                        </Text>
                        {preview.giftMessage ? (
                            <Text className="um-inline-73dbc4d8" >
                                「{preview.giftMessage}」
                            </Text>
                        ) : null}
                        <Text className="um-inline-90349340" >
                            {t("状态")}：{preview.giftStatusName}
                            {preview.giftStatus === 1 && preview.expireTime
                                ? ` · ${t("请在")} ${preview.expireTime} ${t("前领取")}`
                                : ""}
                        </Text>
                    </View>

                    <View className="um-gift-card">
                        {preview.items.map((item) => (
                            <View className="um-inline-dfc143aa"
                                key={item.itemId}
                            >
                                <Image className="um-inline-82f4f456"
                                    src={item.picThumb}
 />
                                <View className="um-inline-d5e9a23d" >
                                    <Text className="um-shared-1bc356bd" >{item.productName}</Text>
                                    <Text className="um-inline-9685a2bd" >
                                        ×{item.quantity}
                                    </Text>
                                </View>
                            </View>
                        ))}
                    </View>

                    {preview.giftStatus === 0 && (
                        <View className="um-gift-card">
                            <Text className="um-shared-f73ff62c" >{t("好友还没完成付款，付款后即可领取")}</Text>
                        </View>
                    )}

                    {preview.giftStatus === 1 && !loggedIn && (
                        <View className="um-gift-card">
                            <Text className="um-shared-f73ff62c" >{t("领取需要先登录，并填写你的收货地址")}</Text>
                            <View className="um-inline-205ce967"
                                onClick={goLogin}
                            >
                                {t("去登录")}
                            </View>
                        </View>
                    )}

                    {preview.giftStatus === 1 && loggedIn && (
                        <>
                            <View className="um-gift-card">
                                <Text className="um-inline-63fd0399" >{t("选择收货地址")}</Text>
                                {addresses.map((addr) => (
                                    <View className="um-inline-c4ce35dd"
                                        key={addr.addressId}
                                        style={{ border: selectedAddressId === addr.addressId ? convertInlineRpx("2rpx solid #65c4aa") : convertInlineRpx("2rpx solid #eee"), background: selectedAddressId === addr.addressId ? "#f2faf7" : "#fff" }}
                                        onClick={() => setSelectedAddressId(addr.addressId)}
                                    >
                                        <Text className="um-shared-1bc356bd" >
                                            {addr.consignee} {addr.mobile}
                                        </Text>
                                        <Text className="um-shared-765ad699" >
                                            {regionText(addr.regionNames)} {addr.address}
                                        </Text>
                                    </View>
                                ))}
                                <View className="um-inline-c7973412"  onClick={goAddAddress}>
                                    <Text className="um-shared-c05f25f1" >{t("＋ 管理收货地址")}</Text>
                                </View>
                            </View>
                            <View className="um-inline-c312dbb6"
                                style={{ background: claiming ? "#bfe3d7" : "#65c4aa" }}
                                onClick={() => !claiming && void doClaim()}
                            >
                                {claiming ? t("领取中…") : t("确认领取")}
                            </View>
                        </>
                    )}

                    {preview.giftStatus === 2 && (
                        <View className="um-gift-card">
                            <Text className="um-shared-f24b38a6" >{t("已领取")}</Text>
                            {preview.units.map((unit) => (
                                <View className="um-inline-07274bb1" key={unit.orderId} >
                                    <Text className="um-inline-b9db7371" >
                                        {t("订单")} {unit.orderSn} · {unit.orderStatusName}
                                        {unit.trackingNo ? ` · ${unit.logisticsName} ${unit.trackingNo}` : ""}
                                    </Text>
                                </View>
                            ))}
                            <View className="um-inline-205ce967"
                                onClick={goReceived}
                            >
                                {t("查看我收到的礼物")}
                            </View>
                        </View>
                    )}

                    {(preview.giftStatus === 3 || preview.giftStatus === 4) && (
                        <View className="um-gift-card">
                            <Text className="um-shared-f73ff62c" >
                                {preview.giftStatus === 3
                                    ? t("这份礼物已关闭，款项已原路退回送礼人")
                                    : t("这份礼物已被送礼人取消")}
                            </Text>
                        </View>
                    )}
                </>
            )}
        </TigLayout>
    );
}
