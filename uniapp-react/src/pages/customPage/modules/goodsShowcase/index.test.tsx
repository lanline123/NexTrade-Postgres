import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { redirect } from "@/utils";
import { createShowcase, newCard } from "../../../../../../shared/goods-showcase/model";
import GoodsShowcase from "./index";

vi.mock("@tarojs/components", () => ({
    View: "div", SwiperItem: "div",
    Swiper: ({ children, interval, autoplay, circular }: any) =>
        <div data-testid="swiper" data-delay={autoplay && circular && interval}>{children}</div>,
    Image: ({ src, onClick }: any) => <img src={src} onClick={onClick} />
}));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/format", () => ({
    imageFormat: (src: string) => src,
    urlFormat: (target: any) => target?.path === "product" ? "/product/" + target.data.id : target
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("空白商品位只在装修预览中显示", () => {
    const data = createShowcase();
    const page = render(<GoodsShowcase module={data} />);
    expect(page.container.childElementCount).toBe(0);
    page.rerender(<GoodsShowcase module={data} editorPreview />);
    expect(page.getAllByText("商品图")).toHaveLength(5);
});

it("横幅可替换、隐藏和恢复，更多与横幅独立跳转", () => {
    const data = createShowcase();
    data.banner.picUrl = "one.png";
    data.bannerLink.link = "/gift";
    data.moreLink.link = "/all";
    const page = render(<GoodsShowcase module={data} />);
    fireEvent.click(page.getByText("更多 ›"));
    fireEvent.click(page.getByRole("img"));
    expect(redirect).toHaveBeenNthCalledWith(1, { url: "/all" });
    expect(redirect).toHaveBeenNthCalledWith(2, { url: "/gift" });
    data.banner.picUrl = "two.png";
    page.rerender(<GoodsShowcase module={{ ...data, showBanner: 0 }} />);
    expect(page.queryByRole("img")).toBeNull();
    page.rerender(<GoodsShowcase module={data} />);
    expect(page.getByRole("img").getAttribute("src")).toBe("two.png");
});

it("单图静止，多图只轮播大卡内容，保留抽屉商品参数和小卡链接", () => {
    const data = createShowcase();
    data.slides[0].title = "主推";
    data.cards[0].title = "小卡";
    data.cards[0].target.link = "/watch";
    const page = render(<GoodsShowcase module={data} />);
    expect(page.queryByTestId("swiper")).toBeNull();
    const hero = page.container.querySelector(".gw-hero");
    const second = { ...newCard(), title: "第二张", target: { path: "product", data: { id: 42 } } };
    page.rerender(<GoodsShowcase module={{ ...data, slides: [...data.slides, second], seconds: 5 }} />);
    expect(page.getByTestId("swiper").getAttribute("data-delay")).toBe("5000");
    expect(page.container.querySelector(".gw-hero")).toBe(hero);
    expect(hero?.contains(page.getByText("小卡"))).toBe(false);
    fireEvent.click(page.getByText("第二张"));
    fireEvent.click(page.getByText("小卡"));
    expect(redirect).toHaveBeenNthCalledWith(1, { url: "/product/42" });
    expect(redirect).toHaveBeenNthCalledWith(2, { url: "/watch" });
});
