import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import ConfigPagePreview from "./index";
import type { ConfigPageBranch } from "./resolve";

/**
 * 整页配置型预览分发（2026-11-19）：分发器按 branch.pageType 只渲染对应真实
 * 页面分支，并把编辑器实时 module（pt8 另带 type）原样透传——未保存改动靠这
 * 条透传进预览。三个分支组件以替身代之（各自的重依赖不在本测试范围）。
 */
vi.mock("@tarojs/components", () => ({
    View: ({ children, ...props }: { children?: ReactNode }) => <div {...props}>{children}</div>
}));

vi.mock("./LoginConfigPreview", () => ({
    default: ({ module }: { module: any }) => <div data-testid="login-preview">{JSON.stringify(module)}</div>
}));
vi.mock("./CategoryConfigPreview", () => ({
    default: ({ module, type }: { module: any; type: string }) => (
        <div data-testid="category-preview">
            {type}:{JSON.stringify(module)}
        </div>
    )
}));
vi.mock("./SearchConfigPreview", () => ({
    default: ({ module }: { module: any }) => <div data-testid="search-preview">{JSON.stringify(module)}</div>
}));
vi.mock("./SearchPageConfigPreview", () => ({
    default: ({ module }: { module: any }) => <div data-testid="search-page-preview">{JSON.stringify(module)}</div>
}));
vi.mock("./ProductConfigPreview", () => ({
    default: ({ module, type }: { module: any; type: string }) => (
        <div data-testid="product-preview">
            {type}:{JSON.stringify(module)}
        </div>
    )
}));

afterEach(cleanup);

describe("ConfigPagePreview 整页分支分发", () => {
    it("pt4 渲染分类中心分支，版式 type 与 module 一并透传", async () => {
        const branch: ConfigPageBranch = { pageType: 4, index: 0, type: "cateCenterV2", module: { styleType: "3" }, slots: [{ index: 0, type: "cateCenterV2", module: { styleType: "3" } }] };
        const { findByTestId, queryByTestId } = render(<ConfigPagePreview branch={branch} />);
        const el = await findByTestId("category-preview");
        expect(el.textContent).toContain("cateCenterV2");
        expect(el.textContent).toContain('"styleType":"3"');
        expect(queryByTestId("login-preview")).toBeNull();
    });

    it("pt5 渲染登录分支，module 原样透传", async () => {
        const branch: ConfigPageBranch = { pageType: 5, index: 0, type: "mobileLogin", module: { titleColor: "#333333" }, slots: [{ index: 0, type: "mobileLogin", module: { titleColor: "#333333" } }] };
        const { findByTestId, queryByTestId } = render(<ConfigPagePreview branch={branch} />);
        const el = await findByTestId("login-preview");
        expect(el.textContent).toContain("#333333");
        expect(queryByTestId("search-preview")).toBeNull();
        expect(queryByTestId("product-preview")).toBeNull();
    });

    it("pt6 渲染搜索分支，module 原样透传", async () => {
        const branch: ConfigPageBranch = { pageType: 6, index: 0, type: "mobileSearchResult", module: { listStyle: 2 }, slots: [{ index: 0, type: "mobileSearchResult", module: { listStyle: 2 } }] };
        const { findByTestId, queryByTestId } = render(<ConfigPagePreview branch={branch} />);
        const el = await findByTestId("search-preview");
        expect(el.textContent).toContain('"listStyle":2');
        expect(queryByTestId("login-preview")).toBeNull();
    });

    it("pt6 双模块双槽位：searchPage 与 mobileSearchResult 按槽位顺序都渲染", async () => {
        const branch: ConfigPageBranch = {
            pageType: 6,
            index: 0,
            type: "searchPage",
            module: { placeholder: "蓝牙音箱" },
            slots: [
                { index: 0, type: "searchPage", module: { placeholder: "蓝牙音箱" } },
                { index: 1, type: "mobileSearchResult", module: { listStyle: 2 } }
            ]
        };
        const { findByTestId, container } = render(<ConfigPagePreview branch={branch} />);
        const page = await findByTestId("search-page-preview");
        const result = await findByTestId("search-preview");
        expect(page.textContent).toContain("蓝牙音箱");
        expect(result.textContent).toContain('"listStyle":2');
        // 槽位顺序即排布顺序（布局测量按子节点顺序映射槽位下标）
        const sections = container.querySelectorAll(".decorate-preview__config-section");
        expect(sections.length).toBe(2);
        expect(sections[0].contains(page)).toBe(true);
        expect(sections[1].contains(result)).toBe(true);
    });

    it("pt8 渲染商品详情分支，type 与 module 一并透传（A 版式判定靠 type）", async () => {
        const branch: ConfigPageBranch = { pageType: 8, index: 0, type: "productDetailA2", module: { buyBarStyle: 1 }, slots: [{ index: 0, type: "productDetailA2", module: { buyBarStyle: 1 } }] };
        const { findByTestId, queryByTestId } = render(<ConfigPagePreview branch={branch} />);
        const el = await findByTestId("product-preview");
        expect(el.textContent).toContain("productDetailA2");
        expect(el.textContent).toContain('"buyBarStyle":1');
        expect(queryByTestId("login-preview")).toBeNull();
    });
});
