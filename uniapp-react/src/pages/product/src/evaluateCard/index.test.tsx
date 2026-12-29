import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import EvaluateCard from "./index";

vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: "img" }));
vi.mock("@/utils/format", () => ({ imageFormat: String }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils", () => ({ staticResource: String }));
vi.mock("../commentItem", () => ({ default: () => null }));
vi.mock("@/api/product/product", () => ({
    getComment: async (id: number) => ({ total: id === 1 ? 0 : 1 }),
    getCommentList: async (id: number) => ({
        records: id === 1 ? [] : [{ content: "体验不错", showPics: id === 3 ? [{ picThumb: "/photo.jpg" }] : [] }]
    })
}));
afterEach(cleanup);

it("按当前商品的晒图、纯文字、无评价状态切换标题和内容", async () => {
    const page = render(<EvaluateCard gallery productId={3} />);
    await screen.findByText("买家秀");
    expect(screen.getByRole("img").getAttribute("src")).toBe("/photo.jpg");
    page.rerender(<EvaluateCard gallery productId={2} />);
    await screen.findByText("体验不错");
    expect(screen.getByText("商品评价")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    page.rerender(<EvaluateCard gallery productId={1} />);
    await screen.findByText("暂无评价");
    expect(screen.queryByText("体验不错")).toBeNull();
});
