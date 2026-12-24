import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getH5SearchDecorate: vi.fn() }));
vi.mock("@/api/home/home", () => api);
vi.mock("@/store/i18n", () => ({ useI18nStore: { subscribe: vi.fn() } }));

import { useSearchDecorateStore } from "./searchDecorate";

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(r => {
        resolve = r;
    });
    return { promise, resolve };
}

beforeEach(() => {
    useSearchDecorateStore.getState().reset();
    vi.clearAllMocks();
});

describe("searchDecorate", () => {
    it("预览连续请求时旧响应不会覆盖新配置", async () => {
        const oldRequest = deferred<any>();
        const newRequest = deferred<any>();
        api.getH5SearchDecorate
            .mockImplementationOnce(() => oldRequest.promise)
            .mockImplementationOnce(() => newRequest.promise);

        const oldTask = useSearchDecorateStore.getState().fetchConfig(101);
        const newTask = useSearchDecorateStore.getState().fetchConfig(102);
        newRequest.resolve({ moduleList: [{ type: "mobileSearchResult", module: { themeColor: "#222222" } }] });
        await newTask;
        oldRequest.resolve({ moduleList: [{ type: "mobileSearchResult", module: { themeColor: "#111111" } }] });
        await oldTask;

        expect(useSearchDecorateStore.getState().config.themeColor).toBe("#222222");
        expect(useSearchDecorateStore.getState().hasDecorate).toBe(true);
        expect(useSearchDecorateStore.getState().isLoaded).toBe(true);
    });

    it("解析 JSON 字符串配置并归一化历史布尔和数字", async () => {
        api.getH5SearchDecorate.mockResolvedValueOnce({
            moduleList: [{
                type: "mobileSearchResult",
                module: JSON.stringify({ showCoupon: "false", layoutStyle: "2", themeColor: "#ff0000" })
            }]
        });

        await useSearchDecorateStore.getState().fetchConfig(201);
        expect(useSearchDecorateStore.getState().config).toMatchObject({
            showCoupon: false,
            layoutStyle: 2,
            themeColor: "#ff0000"
        });
    });
});

describe("searchDecorate 双模块（searchPage + mobileSearchResult）", () => {
    it("两模块同页共存时各取各的，互不串扰", async () => {
        api.getH5SearchDecorate.mockResolvedValueOnce({
            moduleList: [
                { type: "searchPage", module: { placeholder: "蓝牙音箱", accentColor: "", guessWords: [] } },
                { type: "mobileSearchResult", module: { themeColor: "#123456" } }
            ]
        });
        await useSearchDecorateStore.getState().fetchConfig(301);
        const state = useSearchDecorateStore.getState();
        expect(state.config.themeColor).toBe("#123456");
        expect(state.hasDecorate).toBe(true);
        expect(state.searchPageConfig.placeholder).toBe("蓝牙音箱");
        // accentColor 空串 = 跟随主题 --general，normalize 保留空串不回退默认橙
        expect(state.searchPageConfig.accentColor).toBe("");
        // 空数组 = 用户已清空，尊重清空不回填默认猜词
        expect(state.searchPageConfig.guessWords).toEqual([]);
        expect(state.hasSearchPageDecorate).toBe(true);
    });

    it("只有 searchPage 时结果页配置走 defaults，不再回退 moduleList[0] 误消费", async () => {
        api.getH5SearchDecorate.mockResolvedValueOnce({
            moduleList: [{ type: "searchPage", module: { placeholder: "保温杯", themeColor: "#ff0000" } }]
        });
        await useSearchDecorateStore.getState().fetchConfig(302);
        const state = useSearchDecorateStore.getState();
        expect(state.hasDecorate).toBe(false);
        expect(state.config.themeColor).not.toBe("#ff0000");
        expect(state.searchPageConfig.placeholder).toBe("保温杯");
    });

    it("只有 mobileSearchResult 时 searchPageConfig 为 defaults 兜底", async () => {
        api.getH5SearchDecorate.mockResolvedValueOnce({
            moduleList: [{ type: "mobileSearchResult", module: { themeColor: "#654321" } }]
        });
        await useSearchDecorateStore.getState().fetchConfig(303);
        const state = useSearchDecorateStore.getState();
        expect(state.hasSearchPageDecorate).toBe(false);
        expect(state.searchPageConfig.placeholder).toBe("搜索商品");
        expect(state.searchPageConfig.accentColor).toBe("#ff6900");
        expect(state.searchPageConfig.rankCount).toBe(10);
        expect(state.searchPageConfig.rankTabs.map(tab => tab.source)).toEqual(["sale", "new", "best"]);
    });

    it("searchPage 的 JSON 字符串配置可解析，reset 回 defaults", async () => {
        api.getH5SearchDecorate.mockResolvedValueOnce({
            moduleList: [{
                type: "searchPage",
                module: JSON.stringify({ aiDefaultOn: true, rankCount: 99, showBanner: false })
            }]
        });
        await useSearchDecorateStore.getState().fetchConfig(304);
        expect(useSearchDecorateStore.getState().searchPageConfig.aiDefaultOn).toBe(true);
        expect(useSearchDecorateStore.getState().searchPageConfig.rankCount).toBe(30);
        expect(useSearchDecorateStore.getState().searchPageConfig.showBanner).toBe(false);

        useSearchDecorateStore.getState().reset();
        const state = useSearchDecorateStore.getState();
        expect(state.searchPageConfig.aiDefaultOn).toBe(false);
        expect(state.hasSearchPageDecorate).toBe(false);
        expect(state.hasDecorate).toBe(false);
    });
});
