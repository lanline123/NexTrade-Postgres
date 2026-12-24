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
