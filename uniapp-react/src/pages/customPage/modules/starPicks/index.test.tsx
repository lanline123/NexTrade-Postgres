import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { redirect } from "@/utils";
import { createStarPicks } from "../../../../../../shared/star-picks/model";
import StarPicks from "./index";

vi.mock("@tarojs/components", () => ({
    View: "div", Text: "span",
    Image: ({ src }: { src: string }) => <img src={src} />
}));
vi.mock("@/utils", () => ({ redirect: vi.fn(), staticResource: (path: string) => "/static/" + path }));
vi.mock("@/utils/format", () => ({
    imageFormat: (path: string) => "/media/" + path,
    urlFormat: (target: any) => target?.path === "product" ? "/product/" + target.data.id : target
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("装修展示两大三小和两枚徽章，空位不发布，预览不跳转", () => {
    const data = createStarPicks();
    data.moreLink.link = "/phones";
    data.cards[0].target.link = "/phone";
    const page = render(<StarPicks module={data} editorPreview />);
    expect(page.getByText("人气手机")).toBeTruthy();
    expect(page.container.querySelectorAll(".sp-featured .sp-example")).toHaveLength(2);
    expect(page.container.querySelectorAll(".sp-selected .sp-example")).toHaveLength(3);
    expect(page.getByText("新品").style.backgroundImage).toContain("star-picks-new.png");
    expect(page.getByText("热销").style.backgroundImage).toContain("star-picks-hot.png");
    fireEvent.click(page.getByText("更多"));
    fireEvent.click(page.getByText("满贯防水｜旗舰续航"));
    expect(redirect).not.toHaveBeenCalled();
    page.rerender(<StarPicks module={data} />);
    expect(page.container.childElementCount).toBe(0);
});

it("发布只保留已设置的商品，标题标红、图片、卖点和链接各自独立", () => {
    const data = createStarPicks();
    data.heading = "数码精选";
    data.moreLink.link = "/all";
    data.accent = "#334455";
    Object.assign(data.cards[1], {
        title: "手机 12 Pro", highlight: "12", badge: "hot", sellingPoint: "全天续航", offer: "限时优惠",
        target: { path: "product", data: { id: 42 }, link: "product" }
    });
    data.cards[3].picture.picUrl = "watch.png";
    data.cards[3].target.link = "/watch";
    const page = render(<StarPicks module={JSON.parse(JSON.stringify(data))} />);
    expect(page.container.querySelectorAll(".sp-card")).toHaveLength(2);
    expect(page.container.querySelector(".sp-example")).toBeNull();
    expect(page.container.querySelector(".sp-featured .sp-name")?.textContent).toBe("手机 12 Pro");
    expect(page.container.querySelector(".sp-highlight")?.textContent).toBe("12");
    expect(page.getByText("全天续航").style.color).toBe("rgb(51, 68, 85)");
    expect(page.getByText("热销")).toBeTruthy();
    expect(page.queryByText("新品")).toBeNull();
    expect(page.getByRole("img").getAttribute("src")).toBe("/media/watch.png");
    fireEvent.click(page.getByText("更多"));
    fireEvent.click(page.getByText("限时优惠"));
    fireEvent.click(page.getByRole("img"));
    expect(vi.mocked(redirect).mock.calls).toEqual([[{ url: "/all" }], [{ url: "/product/42" }], [{ url: "/watch" }]]);
});

it("只有下排时保留精选样式，不渲染空标题、无效链接或多余卡片", () => {
    const data = createStarPicks();
    data.heading = " ";
    data.cards[0].title = " ";
    data.cards[0].badge = "new";
    data.cards[4].offer = "到店体验";
    data.cards.push({ ...data.cards[4], title: "多余卡片" });
    const page = render(<StarPicks module={data} />);
    expect(page.container.querySelector(".sp-header, .sp-featured, .sp-arrow, .sp-badge")).toBeNull();
    expect(page.container.querySelectorAll(".sp-selected .sp-card")).toHaveLength(1);
    fireEvent.click(page.getByText("到店体验"));
    expect(redirect).not.toHaveBeenCalled();
    expect(createStarPicks().cards[4].offer).toBe("");
});
