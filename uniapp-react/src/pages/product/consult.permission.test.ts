import { expect, it, vi } from "vitest";
import { hasPermission } from "@/utils/permission";

vi.mock("@/store/user", () => ({ useUserStore: { getState: () => ({ token: "" }) } }));
vi.mock("@/store/config", () => ({ useConfigStore: {} }));
vi.mock("@/utils/seo", () => ({}));
vi.mock("@tarojs/taro", () => ({ default: { getStorageSync: () => "" } }));

it("游客可直接打开商品问答页，私人留言仍受保护", () => {
    expect(hasPermission("pages/product/consult?id=9")).toBe(true);
    expect(hasPermission("/mobile/pages/product/consult?id=9")).toBe(true);
    expect(hasPermission("/pages/user/suggest/index")).toBe(false);
});
