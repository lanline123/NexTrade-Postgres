import { useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { copy } from "@/utils";
import { guestGrant } from "@/utils/guest";
import { t } from "@/utils/i18n";
import request from "@/utils/request";
import UpstreamDelivery from "@/components/upstream/UpstreamDelivery";
import { DigitalPanel, type DigitalAccess } from "./DigitalGift";

interface DeliveryDetail {
    payStatus: number;
    orderStatus: number;
    digitalAccess?: DigitalAccess;
    items: Array<{
        itemId: number;
        productName: string;
        productType: number;
        eCard?: Array<{ cardNumber?: string; cardPwd?: string; cardPassword?: string; linkUrl?: string }>;
    }>;
}

function CardField({ label, value }: { label: string; value?: string }) {
    if (!value) return null;
    return <View className="pay-card-field">
        <Text className="pay-card-label">{label}</Text>
        <Text selectable className="pay-card-value">{value}</Text>
        <View className="pay-card-copy" onClick={() => copy(value, () => Taro.showToast({ title: t("已复制"), icon: "none" }))}>
            {t("复制")}
        </View>
    </View>;
}

export default function PayDelivery({ orderId }: { orderId: number }) {
    const [detail, setDetail] = useState<DeliveryDetail>();
    const [failed, setFailed] = useState(false);
    const [revision, setRevision] = useState(0);
    const grant = Taro.getStorageSync("token") ? "" : guestGrant();
    const refresh = () => setRevision(n => n + 1);

    useEffect(() => {
        let active = true;
        setFailed(false);
        setDetail(undefined);
        request<{ message: string; data: DeliveryDetail }>({
            url: (grant ? "guest/" : "") + "user/order/detail", params: { id: orderId },
            header: grant ? { Authorization: "Guest " + grant } : undefined, noSkipLogin: true
        }).then(data => {
            if (active) setDetail(data);
        }).catch(() => {
            if (active) setFailed(true);
        });
        return () => { active = false; };
    }, [orderId, grant, revision]);

    const retry = (message: string) => <View className="pay-delivery-retry" onClick={refresh}>{message} · {t("重新加载")}</View>;
    if (failed) return retry(t("订单详情加载失败"));
    // 订单详情的 2 表示已支付，支付流水的成功值则为 1。
    if (!detail || detail.payStatus !== 2 || ![1, 2, 5].includes(detail.orderStatus)) return null;
    const access = detail.digitalAccess;
    if (access && !access.paid) return null;
    if (access && access.mode !== "opened") {
        return <View className="pay-delivery">
            <DigitalPanel access={access} orderId={orderId} grant={grant || undefined} refresh={refresh} />
            {access.mode === "sealed" && !access.ready && retry(t("正在准备发放内容"))}
        </View>;
    }

    const items = detail.items.filter(item => item.productType === 3 || item.eCard?.length);
    if (!items.length) return null;
    const pending = items.some(item => !item.eCard?.length);
    return <View className="pay-delivery">
        {items.map(item => item.eCard?.length ? <View key={item.itemId} className="pay-card">
            <View className="pay-card-title">{item.productName}</View>
            {item.eCard.map((card, index) => <View key={index} className="pay-card-entry">
                <CardField label={t("发放内容")} value={card.linkUrl} />
                <CardField label={t("卡号")} value={card.cardNumber} />
                <CardField label={t("卡密")} value={card.cardPwd || card.cardPassword} />
            </View>)}
        </View> : null)}
        {pending && !grant && <UpstreamDelivery orderId={orderId} />}
        {pending && retry(t("未收到卡密？可刷新或查看订单"))}
    </View>;
}
