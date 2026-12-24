import { describe, expect, it } from "vitest";
import { checkoutDelivery, giftClaimUrl } from "./checkoutDelivery";

const form = {
    addressId: 12, latitude: 31, longitude: 121, deliveryType: 3, deliveryTimeSlot: { date: "2026-12-24" },
    buyerNote: "周末发货", giftMessage: "生日快乐", useBalance: 20
};

describe("结算配送与送礼", () => {
    it("链接领取不传买家地址和同城时段，保留赠言与余额选择", () => {
        expect(checkoutDelivery(form, "link")).toEqual({
            isGiftOrder: true, deliveryType: 1, buyerNote: "周末发货", giftMessage: "生日快乐", useBalance: 20
        });
    });
    it("指定地址按快递发货，切回自购不会带入赠言或改变原始配送", () => {
        const direct = checkoutDelivery(form, "address");
        expect(direct).toMatchObject({ isGiftOrder: false, deliveryType: 1, addressId: 12, buyerNote: "【送礼】赠言：生日快乐\n周末发货" });
        expect(direct).not.toHaveProperty("deliveryTimeSlot");
        expect(direct).not.toHaveProperty("giftMessage");
        const personal = checkoutDelivery(form, "self");
        expect(personal).toMatchObject({ isGiftOrder: false, deliveryType: 3, addressId: 12, buyerNote: "周末发货", deliveryTimeSlot: form.deliveryTimeSlot });
        expect(personal).not.toHaveProperty("giftMessage");
    });
    it("分享链接指向 H5 的领取页并保留完整 token", () => {
        const link = new URL(giftClaimUrl("https://shop.example/", "a+b/c="));
        expect(link.pathname).toBe("/mobile/pages/order/giftClaim");
        expect(link.searchParams.get("token")).toBe("a+b/c=");
        expect(link.hash).toBe("");
    });
});
