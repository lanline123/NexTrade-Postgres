import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSyncCurrRoute } from "./pageMixin";
import { useTabbarStore } from "@/store/tabbar";

const page = vi.hoisted(() => ({ path: "", onShow: () => {} }));
vi.mock("@tarojs/taro", async (original) => {
    const taro = await original<{ default: typeof import("@tarojs/taro") }>();
    return {
        ...taro,
        default: { ...taro.default, getCurrentPages: () => [{ path: page.path }] },
        useRouter: () => ({ path: page.path }),
        useDidShow: (cb: () => void) => { page.onShow = cb; }
    };
});
vi.mock("@/utils/permission", () => ({}));
vi.mock("@/api/tabbar", () => ({ getMobileNav: vi.fn() }));
afterEach(cleanup);

it("从购物车首次进入商详时清除导航选中态，返回缓存页时恢复购物车导航", () => {
    const cart = "/mobile/pages/cart/index?stamp=AA";
    page.path = cart;
    renderHook(useSyncCurrRoute);
    const showCart = page.onShow;
    expect(useTabbarStore.getState().currRoute).toBe("pages/cart/index");
    page.path = "/mobile/pages/product/index?id=1&stamp=BB";
    const detail = renderHook(useSyncCurrRoute);
    expect(useTabbarStore.getState().currRoute).toBe("pages/product/index");
    detail.unmount();
    page.path = cart;
    act(showCart);
    expect(useTabbarStore.getState().currRoute).toBe("pages/cart/index");
});
