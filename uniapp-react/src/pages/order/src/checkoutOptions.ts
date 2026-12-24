import type { CartList, PaymentTypeItem } from "@/types/order/check";

export function checkoutChannels(online: string[], types: PaymentTypeItem[]) {
    const onlineType = types.find((type) => type.typeId === 1);
    const channels = onlineType && (!onlineType.isShow || onlineType.disabled)
        ? [] : [...new Set(online.filter((item) => item && item !== "offline"))];
    if (types.some((item) => item.typeId === 3 && item.isShow && !item.disabled)) channels.push("offline");
    return channels;
}

export function giftRestriction(shops: CartList[], options: { express: boolean; special: boolean; presale: boolean }) {
    if (options.special || options.presale) return "当前订单暂不支持送礼";
    if (!options.express) return "送礼需要支持快递配送";
    if (shops.some((shop) => Number(shop.noShipping) === 1 || shop.carts.some((item) => Number(item.productType ?? 1) !== 1))) {
        return "仅支持赠送实物商品";
    }
    return "";
}
