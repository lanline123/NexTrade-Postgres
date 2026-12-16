import { beforeEach, expect, it, vi } from "vitest";
import { useCurrencyStore } from "./currency";

const list = vi.hoisted(() => vi.fn());
vi.mock("@/api/common", () => ({ getCurrencyList: list }));
vi.mock("@tarojs/taro", () => ({ default: { getStorageSync: () => "", setStorageSync: vi.fn() } }));

beforeEach(() => {
    useCurrencyStore.setState({ currentCurrencyData: { symbol: "￥" } as any });
});

it("空列表保留有效的价格显示配置", async () => {
    list.mockResolvedValueOnce([]);
    await useCurrencyStore.getState().fetchCurrencyList();
    expect(useCurrencyStore.getState().currentCurrencyData.symbol).toBe("￥");
});

it("未设置默认货币时使用列表首项", async () => {
    list.mockResolvedValueOnce([{ id: 1, symbol: "€" }]);
    await useCurrencyStore.getState().fetchCurrencyList();
    expect(useCurrencyStore.getState().currentCurrencyData.symbol).toBe("€");
});
