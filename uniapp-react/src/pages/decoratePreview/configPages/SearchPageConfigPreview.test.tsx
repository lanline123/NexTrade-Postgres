import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import SearchPageConfigPreview, { SEARCH_PAGE_PREVIEW_HISTORY } from "./SearchPageConfigPreview";

/**
 * 搜索入口页（searchPage）预览分支：与前台同一 SearchPageView 静态版，
 * 历史示例词、猜词角标、榜单页签真实取数、无 banner 不渲染轮播。
 */
const api = vi.hoisted(() => ({ getCategoryProduct: vi.fn() }));

vi.mock("@tarojs/components", () => ({
    View: ({ children, ...props }: { children?: ReactNode }) => <div {...props}>{children}</div>,
    Text: ({ children, ...props }: { children?: ReactNode }) => <span {...props}>{children}</span>,
    Input: (props: any) => <input placeholder={props.placeholder} defaultValue={props.value} />,
    Image: (props: any) => <img src={props.src} alt="" />,
    Swiper: ({ children }: { children?: ReactNode }) => <div data-testid="swiper">{children}</div>,
    SwiperItem: ({ children }: { children?: ReactNode }) => <div>{children}</div>
}));
vi.mock("@/api/search/search", () => api);
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/format", () => ({
    imageFormat: (path: string) => path,
    urlFormat: (path: string) => path
}));
vi.mock("@/utils/i18n", () => ({ t: (value: string) => value }));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("SearchPageConfigPreview 入口页预览", () => {
    it("渲染搜索卡/历史示例/猜词角标/榜单，榜单走真实接口 sale 排序", async () => {
        api.getCategoryProduct.mockResolvedValue({
            records: [
                { productId: 11, productName: "蓝牙音箱 Pro", picThumb: "/a.jpg", isNew: 1 },
                { productId: 12, productName: "无线耳机", picThumb: "/b.jpg", isHot: 1 }
            ]
        });
        const ui = render(
            <SearchPageConfigPreview
                module={{
                    placeholder: "蓝牙音箱新色开售",
                    guessWords: [{ text: "新品平板", badge: "新品" }, { text: "快充充电宝", badge: "荐" }],
                    banners: []
                }}
            />
        );
        expect(ui.getByPlaceholderText("蓝牙音箱新色开售")).toBeTruthy();
        expect(ui.getByText("搜索历史")).toBeTruthy();
        expect(ui.getByText(SEARCH_PAGE_PREVIEW_HISTORY[0])).toBeTruthy();
        expect(ui.getByText("猜你想搜")).toBeTruthy();
        expect(ui.getByText("新品平板")).toBeTruthy();
        // 无 banner 整块不渲染
        expect(ui.queryByTestId("swiper")).toBeNull();
        // 榜单页签 defaults + 真实行
        expect(ui.getByText("热销榜")).toBeTruthy();
        expect(await ui.findByText("蓝牙音箱 Pro")).toBeTruthy();
        expect(api.getCategoryProduct).toHaveBeenCalledWith(
            expect.objectContaining({ page: 1, size: 10, sort: "sale" })
        );
    });

    it("manual 榜单用快照不请求接口，banner 有图渲染轮播", async () => {
        const ui = render(
            <SearchPageConfigPreview
                module={{
                    banners: [{ picUrl: "/banner.jpg", picTitle: "新品上市" }],
                    rankTabs: [
                        {
                            title: "精选榜",
                            source: "manual",
                            products: [{ productId: 21, productName: "手选商品", picThumb: "/c.jpg", badge: "荐" }]
                        }
                    ]
                }}
            />
        );
        expect(ui.getByTestId("swiper")).toBeTruthy();
        expect(ui.getByText("新品上市")).toBeTruthy();
        expect(await ui.findByText("手选商品")).toBeTruthy();
        expect(api.getCategoryProduct).not.toHaveBeenCalled();
    });

    it("榜单接口失败整块隐藏不报错", async () => {
        api.getCategoryProduct.mockRejectedValue(new Error("network"));
        const ui = render(<SearchPageConfigPreview module={{}} />);
        expect(ui.getByText("热销榜")).toBeTruthy();
        await vi.waitFor(() => expect(ui.queryByText("热销榜")).toBeNull());
    });
});
