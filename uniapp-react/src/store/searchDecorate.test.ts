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
