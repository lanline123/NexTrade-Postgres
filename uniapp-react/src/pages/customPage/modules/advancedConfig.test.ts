import { describe, expect, it } from "vitest";
import { advancedConfig, advancedContentKey } from "./advancedConfig";
import { indicatorPosition } from "./categoryNav/useCategoryWidth";

describe("高级装修模块配置", () => {
    it("兼容后端 JSON 字符串并保留默认结构", () => {
        const d = advancedConfig("noticeA2", '{"noticeContent":"历史公告","nociceEffect":"still"}');
        expect(d).toMatchObject({ noticeContent: "历史公告", nociceEffect: "still" });
    });

    it.each(["banner", "bannerA2"])("%s 补齐轮播结构并保留旧版指示器", type => {
        const input = { picPageType: 3, bannerContent: { picList: [null, { picThumb: "thumb" }] } };
        const d = advancedConfig(type, input);
        expect(d.bannerContent).toMatchObject({ picPageType: 3, picList: [{ picUrl: "thumb" }] });
        expect(input.bannerContent.picList).toEqual([null, { picThumb: "thumb" }]);
        expect(advancedContentKey(type, d)).not.toEqual(advancedContentKey(type, advancedConfig(type, {})));
    });

    it.each(["categoryNav", "categoryNavA1", "categoryNavA2", "categoryNavA3", "shopTips", "imageShowcase", "countdown"])(
        "%s 非法列数回退到正整数", type => {
            for (const rowNum of [0, -1, "bad", 0.25]) {
                const d = advancedConfig(type, { rowNum });
                expect(Number.isSafeInteger(d.rowNum) && d.rowNum > 0).toBe(true);
            }
        });

    it("自定义分类宽度与滑动条同步，内容不足一屏时不产生 NaN", () => {
        expect(advancedConfig("categoryNavA2", { rowNum: "custom", rowPicPercent: 17 }).rowPicPercent).toBe(17);
        expect(indicatorPosition(100, 520, 320, 30)).toBe(35);
        expect(indicatorPosition(300, 520, 320, 30)).toBe(70);
        expect(indicatorPosition(0, 320, 320, 30)).toBe(0);
    });

    it.each(["categoryRec", "categoryRecA1", "shopTips", "slidingImage", "slideLargeImage", "imageShowcase"])(
        "%s 过滤损坏条目并使用缩略图兜底", type => {
            const key = type === "categoryRec" ? "categoryList" : "picList";
            const d = advancedConfig(type, { [key]: [null, { picThumb: "url" }] });
            expect(d[key]).toEqual([{ picThumb: "url", picUrl: "url" }]);
        });

    it("保留大图的半列效果，关闭自动播放并修复异常间隔", () => {
        expect(advancedConfig("slideLargeImage", { rowNum: 1.5 }).rowNum).toBe(1.5);
        expect(advancedConfig("slidingImage", { autoPlay: "0", interval: -2 })).toMatchObject({ autoPlay: 0, interval: 5 });
        expect(advancedConfig("slidingImage", { autoPlay: "false", interval: "5" })).toMatchObject({
            autoPlay: 0,
            interval: 5
        });
    });

    it("保留旧图文、标签和公告链接，清理空分组", () => {
        expect(advancedConfig("imageTextComponent", { picUrl: "photo", picLink: "link" }).picUrl.picLink).toBe("link");
        expect(advancedConfig("tagNav", { categoryColors: [null], groupList: [null] })).toMatchObject({ categoryColors: [{}], groupList: [] });
        expect(advancedConfig("noticeA2", { noticeLink: "link", noticeEffect: "still" })).toMatchObject({ nociceLink: "link", nociceEffect: "still" });
        expect(advancedConfig("noticeA3", { noticeList: [{}, { title: "公告" }] }).noticeList).toHaveLength(1);
        expect(advancedConfig("mixedNotice", { noticeGroups: [{ notices: [null] }] }).noticeGroups).toEqual([]);
    });

    it.each(["groupSliding", "comboSuggestions", "mixedProductDisplay", "productGrouping"])(
        "%s 仅请求有效商品，商品切换后更新内容", type => {
            const field = type === "comboSuggestions" ? "comboGroups" : type === "groupSliding" ? "groupList" : "productGroups";
            const d = advancedConfig(type, { [field]: [{ productList: [{ productId: 0 }, null, { productId: 8 }] }] });
            const group = d[field][0];
            expect(group.pruductList ?? group.productList).toEqual([{ productId: 8 }]);
            expect(advancedContentKey(type, d)).not.toBe(advancedContentKey(type, advancedConfig(type, {})));
        });

    it.each(["productA1", "productSlide", "limitedSpecial", "newcomerCombo"])(
        "%s 字符串开关不误显示，商品来源不变", type => {
            const products = { productSelectType: 2, productCategoryId: [2, 3] };
            const d = advancedConfig(type, { products, showProductName: "0", showPrice: "1" });
            expect(d).toMatchObject({ products, showProductName: 0, showPrice: 1 });
        });

    it.each(["specialOffer", "productGrouping"])("%s 缺失样式时仍提供有效配置", type => {
        const d = advancedConfig(type, { moduleStyle: null, contentStyle: null });
        expect(d.moduleStyle).toEqual({});
        expect(d.contentStyle).toEqual({});
        expect(d.frame).toEqual({});
    });

    it.each([
        ["productGrouping", ["groupTitle", "productColor"]],
        ["specialOffer", ["moduleColor", "moduleTitle"]],
        ["mixedProductDisplay", ["moduleColor", "rightPic"]],
        ["groupSliding", ["moduleColor"]],
        ["countdown", ["moduleColor", "moduleTitle", "countdownData"]]
    ] as const)(
        "%s 缺失颜色、标题和时间配置时仍可渲染",
        (type, fields) => {
            const d = advancedConfig(type, {
                moduleColor: null,
                moduleTitle: null,
                groupTitle: null,
                productColor: null,
                rightPic: null,
                timeContent: null,
                countdownData: null
            });
            fields.forEach(field => expect(d[field]).toEqual({}));
            expect(Array.isArray(d.timeContent ?? [])).toBe(true);
        }
    );

    it("占位商品不发起请求，旧版标题字段可用", () => {
        for (const type of ["productCarousel", "specialOffer"]) {
            expect(advancedConfig(type, { productList: [{ productId: 0 }] }).productList).toEqual([]);
        }
        expect(advancedConfig("specialOffer", { productTitles: [{ title1: "标题" }] }).prodcutTitles[0].title1).toBe("标题");
        expect(advancedConfig("countdown", { productList: [{ productId: 9 }] }).pruductList[0].productId).toBe(9);
    });

    it("门店配置兼容嵌套结构，自营门店和空卡位保留", () => {
        expect(advancedConfig("storeNav", { data: { storeList: [{ shopId: 0 }, null, {}] } }).storeList).toEqual([{ shopId: 0 }]);
        expect(advancedConfig("storeOrderCard", { data: { cardList: [null, { title: "到店" }] } }).cardList).toEqual([{}, { title: "到店" }]);
    });
});
