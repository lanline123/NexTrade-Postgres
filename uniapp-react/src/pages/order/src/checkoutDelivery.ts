export type GiftMode = "self" | "address" | "link";

interface CheckoutFields {
    addressId?: number;
    longitude?: number;
    latitude?: number;
    deliveryTimeSlot?: unknown;
    deliveryType?: number;
    buyerNote: string;
    giftMessage?: string;
}

// 后台 isGiftOrder 表示等待领取。指定地址的礼物走常规快递履约，无需生成领取链接。
export function checkoutDelivery<T extends CheckoutFields>(form: T, mode: GiftMode) {
    const data = { ...form, isGiftOrder: mode === "link" };
    if (mode !== "self") {
        data.deliveryType = 1;
        delete data.deliveryTimeSlot;
    }
    if (mode === "link") {
        delete data.addressId;
        delete data.longitude;
        delete data.latitude;
    } else {
        if (mode === "address") {
            const message = form.giftMessage?.trim();
            data.buyerNote = [message ? `【送礼】赠言：${message}` : "【送礼】", form.buyerNote].filter(Boolean).join("\n");
        }
        delete data.giftMessage;
    }
    return data;
}

export function giftClaimUrl(origin: string, token: string) {
    return `${origin.replace(/\/$/, "")}/mobile/pages/order/giftClaim?token=${encodeURIComponent(token)}`;
}
