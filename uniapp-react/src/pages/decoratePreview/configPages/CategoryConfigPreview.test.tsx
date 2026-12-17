import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CategoryConfigPreview from "./CategoryConfigPreview";

vi.mock("@tarojs/components", () => ({
    View: ({ children, ...props }: { children?: ReactNode }) => <div {...props}>{children}</div>
}));
vi.mock("@/pages/productCate/styleOneCate", () => ({
    default: ({ module, catId }: any) => (
        <div data-testid="style-one">
            {catId}:{JSON.stringify(module)}
        </div>
    )
}));
vi.mock("@/pages/productCate/styleTwoCate", () => ({
    default: ({ module }: any) => <div data-testid="style-two">{JSON.stringify(module)}</div>
}));
vi.mock("@/pages/productCate/styleThreeCate", () => ({
    default: ({ module }: any) => <div data-testid="style-three">{JSON.stringify(module)}</div>
}));

afterEach(cleanup);

describe("CategoryConfigPreview", () => {
    it("分类 V1 预览归一字符串开关并渲染样式一", () => {
        const ui = render(
            <CategoryConfigPreview type="cateCenterV1" module={{ showCategoryName: "0", showRecommend: "false", recommendText: "123" }} />
        );
        const text = ui.getByTestId("style-one").textContent || "";
        expect(text).toContain('"showCategoryName":false');
        expect(text).toContain('"showRecommend":false');
        expect(text).toContain('"recommendText":"123"');
        expect(ui.queryByTestId("style-two")).toBeNull();
    });

    it.each([
        ["2", "style-two"],
        ["3", "style-three"]
    ])("分类 V2 styleType=%s 渲染对应真实布局", (styleType, testId) => {
        const ui = render(
            <CategoryConfigPreview
                type="cateCenterV2"
                module={{ styleType, showName: "0", buyBtnStyle: "3", textAlign: "2" }}
            />
        );
        const text = ui.getByTestId(testId).textContent || "";
        expect(text).toContain('"styleType":' + Number(styleType));
        expect(text).toContain('"showName":0');
        expect(text).toContain('"buyBtnStyle":3');
        expect(text).toContain('"textAlign":2');
    });

    it("分类 V2 非法 styleType 回退到样式二而不空白", () => {
        const ui = render(
            <CategoryConfigPreview type="cateCenterV2" module={{ styleType: "bad" }} />
        );
        expect(ui.getByTestId("style-two")).toBeTruthy();
    });
});
