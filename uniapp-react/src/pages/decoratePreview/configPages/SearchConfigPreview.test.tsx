import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SearchConfigPreview from "./SearchConfigPreview";

const state = vi.hoisted(() => ({
    listOptions: [] as any[]
}));

vi.mock("@tarojs/components", () => ({
    View: ({ children, ...props }: { children?: ReactNode }) => <div {...props}>{children}</div>
}));
vi.mock("@/api/search/search", () => ({
    getCategoryProduct: vi.fn(),
    getStoreProduct: vi.fn()
}));
vi.mock("@/hooks/useList", () => ({
    default: (_api: unknown, options: any) => {
        state.listOptions.push(options);
        return {
            data: [],
            promotionList: [],
            total: 0,
            isLoading: false
        };
    }
}));
vi.mock("@/hooks", () => ({ useProductStyle: () => ({ styleMap: {} }) }));
vi.mock("@/store/config", () => ({
    useConfigStore: (selector: any) => selector({ commonHeaderHeight: 0 })
}));
vi.mock("@/utils/i18n", () => ({ t: (value: string) => value }));
vi.mock("@/components/mainHeader", () => ({ default: () => <div data-testid="main-header" /> }));
vi.mock("@/components/masonry/ProductItem", () => ({ default: () => <div data-testid="product-card" /> }));
vi.mock("@/components/storeSearchCard", () => ({ default: () => <div data-testid="store-card" /> }));
vi.mock("@/components/empty-box/EmptyBox", () => ({ default: () => <div data-testid="empty" /> }));
vi.mock("@/pages/search/components/search-result/HeaderDomestic", () => ({
    default: () => <div data-testid="header-domestic" />
}));
vi.mock("@/pages/search/components/search-result/header-overseas", () => ({
    default: () => <div data-testid="header-overseas" />
}));
vi.mock("@/pages/search/components/search-result/filter-domestic", () => ({
    default: () => <div data-testid="filter-domestic" />
}));
vi.mock("@/pages/search/components/search-result/FilterOverseas", () => ({
    default: () => <div data-testid="filter-overseas" />
}));
vi.mock("@/pages/search/components/search-result/List", () => ({
    default: () => <div data-testid="single-list" />
}));

beforeEach(() => {
    state.listOptions = [];
});
afterEach(cleanup);

describe("SearchConfigPreview 整页配置预览", () => {
    it("国内商品搜索渲染固定头部与国内筛选栏", () => {
        const ui = render(
            <SearchConfigPreview module={{ searchResultType: 1, layoutStyle: 1, listStyle: 1 }} />
        );
        expect(ui.getByTestId("header-domestic")).toBeTruthy();
        expect(ui.getByTestId("filter-domestic")).toBeTruthy();
        expect(ui.queryByTestId("filter-overseas")).toBeNull();
    });

    it("海外版渲染海外头部与海外筛选栏", () => {
        const ui = render(
            <SearchConfigPreview module={{ searchResultType: 1, layoutStyle: "2" }} />
        );
        expect(ui.getByTestId("main-header")).toBeTruthy();
        expect(ui.getByTestId("header-overseas")).toBeTruthy();
        expect(ui.getByTestId("filter-overseas")).toBeTruthy();
    });

    it("切换商品/门店搜索类型会重建列表请求，不只切换空布局", () => {
        const ui = render(
            <SearchConfigPreview module={{ searchResultType: "1" }} />
        );
        expect(ui.queryByTestId("filter-domestic")).toBeTruthy();
        expect(state.listOptions.some(option => option.immediate === true)).toBe(true);

        const previousCalls = state.listOptions.length;
        ui.rerender(<SearchConfigPreview module={{ searchResultType: "2" }} />);
        expect(ui.queryByTestId("filter-domestic")).toBeNull();
        const nextCalls = state.listOptions.slice(previousCalls);
        expect(nextCalls.some(option => option.immediate === true)).toBe(true);
    });
});
