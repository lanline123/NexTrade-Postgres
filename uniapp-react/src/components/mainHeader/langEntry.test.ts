import { describe, expect, it } from "vitest";

import { currentCurrencyLabel, hasLangEntry, showHeaderLangIcon, showModuleLangEntry } from "./langEntry";

describe("hasLangEntry（入口存在性，v6 langEntry.test 口径）", () => {
    it("跨境多语言显示", () => {
        expect(hasLangEntry({ overseas: true, langCount: 2, currencyCount: 1 })).toBe(true);
    });

    it("只有多种货币、语言仅一种时同样显示", () => {
        expect(hasLangEntry({ overseas: true, langCount: 1, currencyCount: 2 })).toBe(true);
    });

    it("语言和货币都只有一种时不显示", () => {
        expect(hasLangEntry({ overseas: true, langCount: 1, currencyCount: 1 })).toBe(false);
    });

    it("列表未到达（计数 0）不显示，避免与模块入口闪烁重复", () => {
        expect(hasLangEntry({ overseas: true, langCount: 0, currencyCount: 0 })).toBe(false);
    });

    it("非跨境站点不显示", () => {
        expect(hasLangEntry({ overseas: false, langCount: 3, currencyCount: 3 })).toBe(false);
    });
});

describe("showHeaderLangIcon（顶部图标仅 showLang 页面）", () => {
    it("首页开启 showLang 且入口存在时显示", () => {
        expect(showHeaderLangIcon({ showLang: true, overseas: true, langCount: 2, currencyCount: 1 })).toBe(true);
    });

    it("没有开启 showLang 的页面不显示顶部图标（抽屉行另走 hasLangEntry）", () => {
        expect(showHeaderLangIcon({ showLang: false, overseas: true, langCount: 2, currencyCount: 2 })).toBe(false);
    });

    it("双单时即使开启 showLang 也不显示", () => {
        expect(showHeaderLangIcon({ showLang: true, overseas: true, langCount: 1, currencyCount: 1 })).toBe(false);
    });
});

describe("showModuleLangEntry（去重：顶部优先、模块让位）", () => {
    it("顶部入口占位时模块入口隐藏", () => {
        expect(showModuleLangEntry({ overseas: true, hasHeaderLangEntry: true })).toBe(false);
    });

    it("无顶部入口（默认 false）时模块入口照常", () => {
        expect(showModuleLangEntry({ overseas: true, hasHeaderLangEntry: false })).toBe(true);
    });

    it("非跨境模块入口不显示", () => {
        expect(showModuleLangEntry({ overseas: false, hasHeaderLangEntry: false })).toBe(false);
    });
});

describe("currentCurrencyLabel（货币栏显隐，v6 currencyEntry.test 口径）", () => {
    it("已初始化拼 symbol-name", () => {
        expect(currentCurrencyLabel({ symbol: "€", name: "欧元" })).toBe("€-欧元");
    });

    it("未初始化（空/缺失）返回空串，整栏不渲染", () => {
        expect(currentCurrencyLabel({ symbol: "", name: "" })).toBe("");
        expect(currentCurrencyLabel({})).toBe("");
        expect(currentCurrencyLabel({ symbol: "€" })).toBe("");
        expect(currentCurrencyLabel({ name: "欧元" })).toBe("");
    });
});
