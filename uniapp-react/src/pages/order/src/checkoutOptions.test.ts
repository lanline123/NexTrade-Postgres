import { expect, it } from "vitest";
import { checkoutChannels, giftRestriction } from "./checkoutOptions";
import type { PaymentTypeItem } from "@/types/order/check";

it("只在明确启用时展示一次线下支付", () => {
    const channels = ["alipay", "offline", "alipay"];
    const offline = { typeId: 3, isShow: true, disabled: false } as PaymentTypeItem;
    expect(checkoutChannels(channels, [])).toEqual(["alipay"]);
    expect(checkoutChannels(channels, [offline])).toEqual(["alipay", "offline"]);
    expect(checkoutChannels(channels, [{ ...offline, disabled: true }])).toEqual(["alipay"]);
    expect(checkoutChannels(channels, [{ ...offline, isShow: false }])).toEqual(["alipay"]);
});

it("普通快递订单可以送礼，自提订单说明限制", () => {
    const options = { special: false, express: true, presale: false };
    expect(giftRestriction([], options)).toBe("");
    expect(giftRestriction([], { ...options, express: false })).toContain("快递");
});

it("虚拟和卡密无需快递，混合实物或特殊订单仍不可赠送", () => {
    const options = { special: false, express: false, presale: false };
    const cart = (...types: number[]) => [{ noShipping: 1, carts: types.map(productType => ({ productType })) }] as any;
    expect(giftRestriction(cart(2), options)).toBe("");
    expect(giftRestriction(cart(3), options)).toBe("");
    expect(giftRestriction(cart(2, 3), options)).toBe("");
    expect(giftRestriction(cart(1, 2), options)).toContain("单独");
    expect(giftRestriction(cart(2), { ...options, special: true })).toContain("不支持");
    expect(giftRestriction(cart(3), { ...options, presale: true })).toContain("不支持");
});
