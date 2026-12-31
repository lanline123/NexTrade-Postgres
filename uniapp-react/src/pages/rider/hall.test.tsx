import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import RiderHall from "./hall";

const api = vi.hoisted(() => ({ list: vi.fn(), grab: vi.fn(), navigate: vi.fn() }));
vi.mock("@tarojs/components", () => ({ View: "div", Text: "span" }));
vi.mock("@tarojs/taro", async () => {
    const { useEffect } = await import("react");
    return {
        default: { showToast: vi.fn(), navigateTo: api.navigate },
        useDidShow: (show: () => void) => useEffect(show, []),
        usePullDownRefresh: vi.fn()
    };
});
vi.mock("@/api/rider/rider", () => ({ riderGrabList: api.list, riderGrab: api.grab }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: () => null }));
vi.mock("./location", () => ({ currentCoords: async () => ({}), fmtTime: () => "" }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("下线时不展示抢单操作", async () => {
    api.list.mockResolvedValue({ records: [], total: 0, canTakeOrders: false });
    render(<RiderHall/>);
    expect(await screen.findByText(/上线后才能抢单/)).toBeTruthy();
    expect(screen.queryByText("抢单")).toBeNull();
});

it("加载失败后可重试、翻页，并按当前派送单编号抢单", async () => {
    api.list.mockRejectedValueOnce(new Error("网络错误"))
        .mockResolvedValueOnce({ records: [{ deliveryOrderId: 7, type: 1 }], total: 21 })
        .mockResolvedValueOnce({ records: [{ deliveryOrderId: 8, type: 2, items: [{ name: "保洁", quantity: 1 }] }], total: 21 });
    render(<RiderHall/>);
    fireEvent.click(await screen.findByText("重试"));
    fireEvent.click(await screen.findByText("下一页"));
    expect(await screen.findByText("保洁 × 1")).toBeTruthy();
    expect(api.list).toHaveBeenLastCalledWith({ page: 2, size: 20 });
    fireEvent.click(screen.getByText("抢单"));
    await waitFor(() => expect(api.navigate).toHaveBeenCalledWith({ url: "/pages/rider/detail?id=8" }));
    expect(api.grab).toHaveBeenCalledWith({ deliveryOrderId: 8 });
});
