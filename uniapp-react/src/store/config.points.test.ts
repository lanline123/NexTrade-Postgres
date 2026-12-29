import { expect, it, vi } from "vitest";
import { useConfigStore } from "./config";

const settings = vi.hoisted(() => vi.fn());
vi.mock("@/api/common", () => ({
    initConfigSettings: settings,
    getAuthGateConfig: async () => null,
    getPriceDisplayConfig: async () => null,
    getBuyStyleConfig: async () => null
}));
vi.mock("@/utils", () => ({ isWeixinBrowser: () => false, isO2o: () => false }));
vi.mock("@/api/home/home", () => ({ getIndex: vi.fn() }));

it.each([
    ["米金", "积分"],
    ["金币", "积分"],
    ["", "积分"],
    ["商城积分", "商城积分"]
])("移动端积分名称兼容旧配置 %s", async (integralName, expected) => {
    useConfigStore.setState({ integralName: "初始化" });
    settings.mockResolvedValueOnce({ integralName });
    await useConfigStore.getState().getBaseConfigData();
    expect(useConfigStore.getState().integralName).toBe(expected);
});
