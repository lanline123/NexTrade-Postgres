import { describe, expect, it } from "vitest";
import {
    decorateFlag,
    normalizeCategoryModuleValues,
    normalizeCategoryStyleType,
    normalizeDecorateModuleData,
    parseDecorateModule
} from "./decorateModuleData";

describe("decorateModuleData", () => {
    it("解析接口返回的 JSON 字符串并过滤非法结构", () => {
        expect(parseDecorateModule('{"showName":"0","titleColor":"#333"}')).toEqual({ showName: "0", titleColor: "#333" });
        expect(parseDecorateModule("[1,2]")).toEqual({});
        expect(parseDecorateModule("{bad json")).toEqual({});
        expect(parseDecorateModule(null)).toEqual({});
        const source = { showName: 0 };
        const parsed = parseDecorateModule(source);
        expect(parsed).toEqual(source);
        expect(parsed).not.toBe(source);
    });

    it("统一归一后端布尔脏值，同时保持各分发器的缺省口径", () => {
        for (const value of [true, 1, "1", "true"]) expect(decorateFlag(value, false)).toBe(true);
        for (const value of [false, 0, "0", "false"]) expect(decorateFlag(value, true)).toBe(false);
        expect(decorateFlag(undefined, true)).toBe(true);
        expect(decorateFlag(null, false)).toBe(false);
        expect(decorateFlag("bad", true)).toBe(true);
    });

    it("递归归一开关字符串，不误改数字文案", () => {
        expect(normalizeDecorateModuleData({
            showTitle: "true",
            showPrice: "0",
            recommendText: "123",
            title: { showMore: "1" },
            groups: [{ visible: "false", title: "456" }]
        })).toEqual({
            showTitle: true,
            showPrice: false,
            recommendText: "123",
            title: { showMore: true },
            groups: [{ visible: false, title: "456" }]
        });
    });

    it("分类 V1 只转换布尔字段，纯数字推荐文案保持字符串", () => {
        expect(normalizeCategoryModuleValues("v1", {
            showCategoryName: "0",
            showRecommend: "false",
            recommendText: "123",
            searchPlaceholder: "456"
        })).toEqual({
            showCategoryName: false,
            showRecommend: false,
            recommendText: "123",
            searchPlaceholder: "456"
        });
    });

    it("分类 V2 转换已知数值字段，文本与颜色保持原类型", () => {
        expect(normalizeCategoryModuleValues("v2", {
            styleType: "3",
            showName: "0",
            buyBtnStyle: "2",
            searchPlaceholder: "789",
            themeColor: "#ff0000"
        })).toEqual({
            styleType: 3,
            showName: 0,
            buyBtnStyle: 2,
            searchPlaceholder: "789",
            themeColor: "#ff0000"
        });
    });

    it("分类页样式只接受 1/2/3，脏值按调用方兜底且不会渲染空白", () => {
        expect(normalizeCategoryStyleType("3")).toBe(3);
        expect(normalizeCategoryStyleType(2)).toBe(2);
        expect(normalizeCategoryStyleType("bad", 2)).toBe(2);
        expect(normalizeCategoryStyleType(9, 1)).toBe(1);
        expect(normalizeCategoryStyleType(null, 2)).toBe(2);
    });
});
