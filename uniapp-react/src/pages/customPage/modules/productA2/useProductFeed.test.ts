import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getProductsList } from "@/api/common";
import { useProductFeed } from "./useProductFeed";

vi.mock("@/api/common", () => ({ getProductsList: vi.fn() }));
const fetchPage = vi.mocked(getProductsList);
const page = (start: number, count: number, total: number) => ({
    records: Array.from({ length: count }, (_, n) => ({ productId: start + n, sales: start + n })), total
} as any);
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

it("按分组不限量，靠近底部追加、去重，重复触发只请求一次，末页停止", async () => {
    let enter!: () => void;
    vi.stubGlobal("IntersectionObserver", class {
        constructor(callback: Function) { enter = () => callback([{ isIntersecting: true }]); }
        observe() {}
        disconnect() {}
    });
    fetchPage.mockResolvedValueOnce(page(1, 20, 23)).mockResolvedValueOnce(page(20, 3, 23));
    const { result } = renderHook(() => useProductFeed({ productSelectType: 5, productGroupId: 7, productNumber: "0" }, 3, true, "sales"));
    result.current.sentinel.current = document.createElement("div");
    await waitFor(() => expect(result.current.status).toBe("more"));
    const first = result.current.items;
    act(() => { enter(); enter(); });
    await waitFor(() => expect(result.current.status).toBe("done"));
    expect(fetchPage).toHaveBeenLastCalledWith({ page: 2, size: 20, productGroupId: 7, shopId: 3, includeCardPromotions: "true" });
    expect(result.current.items.slice(0,20)).toEqual(first);
    expect(result.current.items).toHaveLength(22);
    await act(async () => { await result.current.loadMore(); });
    expect(fetchPage).toHaveBeenCalledTimes(2);
});

it("正数上限跨页保持偏移，失败重试同一页", async () => {
    fetchPage.mockResolvedValueOnce(page(1, 100, 300)).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(page(101, 100, 300));
    const { result } = renderHook(() => useProductFeed({ productSelectType: 4, productNumber: 107 }, -1, false, "source"));
    await waitFor(() => expect(result.current.status).toBe("more"));
    await act(async () => { await result.current.loadMore(); });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.items).toHaveLength(100);
    await act(async () => { await result.current.loadMore(); });
    await waitFor(() => expect(result.current.status).toBe("done"));
    expect(fetchPage).toHaveBeenLastCalledWith({ page: 2, size: 100 });
    expect(result.current.items).toHaveLength(107);
});

it("空分组不请求全部商品，切换来源后忽略旧响应", async () => {
    let finish!: (value: any) => void;
    fetchPage.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(page(51, 1, 1));
    const { result, rerender } = renderHook((id: number) => useProductFeed({ productSelectType: 5, productGroupId: id, productNumber: 0 }, -1, false, "source"), { initialProps: 0 });
    expect(fetchPage).not.toHaveBeenCalled();
    rerender(2);
    rerender(3);
    await waitFor(() => expect(result.current.items[0]?.productId).toBe(51));
    await act(async () => finish(page(1, 20, 200)));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].productId).toBe(51);
});
