import type { CartList, PaymentTypeItem } from "@/types/order/check";

export function checkoutChannels(online: string[], types: PaymentTypeItem[]) {
    const onlineType = types.find((type) => type.typeId === 1);
    const channels = onlineType && (!onlineType.isShow || onlineType.disabled)
        ? [] : [...new Set(online.filter((item) => item && item !== "offline"))];
    if (types.some((item) => item.typeId === 3 && item.isShow && !item.disabled)) channels.push("offline");
    return channels;
}

export function digitalCart(shops: CartList[]) {
    return shops.length > 0 && shops.every(shop => shop.carts.length > 0 &&
        shop.carts.every(item => [2, 3].includes(Number(item.productType))));
}

export function giftRestriction(shops: CartList[], options: { express: boolean; special: boolean; presale: boolean }) {
    if (options.special || options.presale) return "当前订单暂不支持送礼";
    if (digitalCart(shops)) return "";
    if (shops.some(shop => shop.carts.some(item => [2, 3].includes(Number(item.productType))))) return "虚拟商品请单独下单送礼";
    if (!options.express) return "送礼需要支持快递配送";
    if (shops.some((shop) => Number(shop.noShipping) === 1 || shop.carts.some((item) => Number(item.productType ?? 1) !== 1))) {
        return "当前商品暂不支持送礼";
    }
    return "";
}
