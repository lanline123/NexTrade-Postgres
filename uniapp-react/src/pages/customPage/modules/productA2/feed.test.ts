import { describe, expect, it } from "vitest";
import { background, cardInfo, defaults, gradientPresets, presetGradient, gradientStops, nextStop, orderProducts } from "../../../../../../shared/product-a2/feed";

describe("拾光好物", () => {
    it("默认三色，四色方案保持原有色标，修改副本不影响下次应用", () => {
        expect(background(defaults)).toBe("linear-gradient(180deg, #fff0e3 0%, #ffffff 18%, #f3f3f3 100%)");
        const four = presetGradient(gradientPresets[1]);
        expect(background(four)).toBe("linear-gradient(180deg, #fff3de 0%, #ffdabd 27%, #f5e8ff 60%, #d8eaff 100%)");
        four.colorStops[0].color = "#000000";
        expect(presetGradient(gradientPresets[1]).colorStops[0].color).toBe("#fff3de");
        expect(background(presetGradient(gradientPresets[2]))).toBe("linear-gradient(180deg, #ffffff 0%, #f4f4f4 16%, #f2f2f2 100%)");
    });

    it("多色渐变按位置绘制，移动色标不会改变选中索引", () => {
        const colorStops = [
            { color: "#fff", position: 100 }, { color: "#fed", position: 20 },
            { color: "#ffe", position: 0 }, { color: "#def", position: 90 }
        ];
        const d = { ...defaults, angle: 135, colorStops };
        expect(background(d)).toBe("linear-gradient(135deg, #ffe 0%, #fed 20%, #def 90%, #fff 100%)");
        expect(colorStops[0].position).toBe(100);
        expect(nextStop(colorStops).position).toBe(55);
        expect(background({ ...d, gradient: 0 })).toBe(d.backgroundColor);
        expect(gradientStops({ colorStops: [] })).toEqual(defaults.colorStops);
    });

    it("智能推荐优先有货，销量与原始顺序可单独选择", () => {
        const ordinary = { productStock: 3, sales: 5 };
        const featured = { productStock: 2, sales: 1, isBest: 1 };
        const empty = { productStock: 0, sales: 100 };
        const items = [ordinary, empty, featured];
        expect(orderProducts(items, "smart")).toEqual([featured, ordinary, empty]);
        expect(orderProducts(items, "sales")).toEqual([empty, ordinary, featured]);
        expect(orderProducts(items, "source")).toEqual([ordinary, empty, featured]);
    });

    it("优先使用接口匹配的券和活动，隐藏价格或全询价时不显示优惠", () => {
        const p = { productPrice: 2199, marketPrice: 2299, cardPromotion: { coupon: "满2000减200", discount: true } };
        expect(cardInfo(p, defaults)).toMatchObject({ coupon: "满2000减200", tags: ["折"], savings: 0 });
        expect(cardInfo({ ...p, cardPromotion: { discount: true, discountLabel: "下单享9折" } }, defaults).tags).toEqual(["下单享9折"]);
        expect(cardInfo({ ...p, cardPromotion: { gift: true } }, defaults).tags).toEqual(["限赠"]);
        expect(cardInfo(p, { ...defaults, showPromotions: 0 })).toMatchObject({ coupon: "", tags: [], savings: 100 });
        for (const flags of [{ priceVisible: false }, { inquiryState: "all" }]) {
            expect(cardInfo({ ...p, ...flags }, defaults)).toMatchObject({ coupon: "", tags: [], savings: 0 });
        }
    });

    it("仅明确降价时展示差价，保留询价和价格权限", () => {
        const item = { productPrice: "19.8", marketPrice: "29.9" };
        expect(cardInfo(item, defaults).savings).toBe(10.1);
        for (const patch of [{ priceVisible: false }, { inquiryState: "partial" }, { inquiryState: "all" }, { marketPrice: 18 }]) {
            expect(cardInfo({ ...item, ...patch }, defaults)).toMatchObject({ savings: 0, market: null });
        }
    });
});
