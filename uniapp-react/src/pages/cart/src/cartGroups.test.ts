import { describe, expect, it } from "vitest";

import { groupCartLines, isInvalidCartLine } from "./cartGroups";

describe("H5 购物车分组", () => {
    it("保留原店铺顺序、赠品和商品引用，把跨店失效行合并到末尾", () => {
        const available = { cartId: 1, stock: 3 };
        const sold = { cartId: 2, stock: 0, disabledReason: "sold_out" };
        const offline = { cartId: 3, productStatus: 0 };
        const disabledSku = { cartId: 4, sku: { isEnabled: 0 } };
        const adjustable = { cartId: 5, stock: 1, isDisabled: true, disabledReason: "insufficient_stock" };
        const shops = [
            { shopId: 1, carts: [available, sold], gift: [{ giftId: 9 }] },
            { shopId: 2, carts: [offline], gift: [] },
            { shopId: 3, carts: [disabledSku, adjustable], gift: [] }
        ];
        const groups = groupCartLines(shops);

        expect(groups).toEqual([
            { shopId: 1, carts: [available], gift: [{ giftId: 9 }] },
            { shopId: 3, carts: [adjustable], gift: [] },
            { invalid: true, cartId: "invalid", carts: [sold, offline, disabledSku], gift: [] }
        ]);
        expect(groups[0].carts[0]).toBe(available);
        expect(shops[0].carts).toEqual([available, sold]);
    });

    it("空车或全部可购买时不产生失效分组", () => {
        expect(groupCartLines([])).toEqual([]);
        const shops = [{ carts: [{ stock: 0, isDisabled: false }, { stock: 4 }] }];
        expect(groupCartLines(shops)).toEqual(shops);
    });

    it("区分禁售、规格失效、旧接口售罄与询价商品", () => {
        expect(isInvalidCartLine({ saleStatus: 0 })).toBe(true);
        expect(isInvalidCartLine({ disabledReason: "sku_disabled" })).toBe(true);
        expect(isInvalidCartLine({ stock: 0, isDisabled: true })).toBe(true);
        expect(isInvalidCartLine({ stock: 0, isDisabled: true, disabledReason: "inquiry" })).toBe(false);
    });
});
