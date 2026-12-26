import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { redirect } from "@/utils";
import { createPromoTrio, trioAppearance, trioBackground } from "../../../../../../shared/promo-trio/model";
import PromoTrio from "./index";

vi.mock("@tarojs/components", () => ({
    View: "div",
    Image: ({ src }: { src: string }) => <img src={src} />
}));
vi.mock("@/utils", () => ({ redirect: vi.fn(), staticResource: (file: string) => "/mobile/static/mini/images/" + file }));
vi.mock("@/utils/format", () => ({
    imageFormat: (src: string) => "/media/" + src,
    urlFormat: (value: any) => value?.path === "product" ? "/product/" + value.data.id : value
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("示例图和优惠文案仅在装修时出现，预览不会触发跳转", () => {
    const data = createPromoTrio();
    data.hero.target.link = "/sale";
    const page = render(<PromoTrio module={data} />);
    expect(page.container.childElementCount).toBe(0);
    page.rerender(<PromoTrio module={data} editorPreview />);
    expect(page.container.querySelectorAll(".pt-example")).toHaveLength(3);
    fireEvent.click(page.getByText("安防周年庆"));
    expect(redirect).not.toHaveBeenCalled();
});

it("三张卡独立跳转，商品链接保留参数，换色不改变内容", () => {
    const data = {
        theme: "red",
        hero: { title: "周年庆", description: "点击了解", target: { link: "/sale" } },
        middle: { title: "冬日精选", picture: { picUrl: "warm.png" }, target: { path: "product", data: { id: 103 } } },
        right: { title: "家电", target: { appLink: "/home" } }
    };
    const page = render(<PromoTrio module={data} />);
    expect(page.container.querySelector(".pt-hero .pt-arrow")).toBeTruthy();
    expect(page.getByText("周年庆").style.color).toBe("rgb(255, 255, 255)");
    expect(page.getByRole("img").getAttribute("src")).toBe("/media/warm.png");
    fireEvent.click(page.getByText("点击了解"));
    fireEvent.click(page.getByRole("img"));
    fireEvent.click(page.getByText("家电"));
    expect(vi.mocked(redirect).mock.calls).toEqual([[{ url: "/sale" }], [{ url: "/product/103" }], [{ url: "/home" }]]);
    page.rerender(<PromoTrio module={{ ...data, theme: "gold" }} />);
    expect(page.container.querySelectorAll(".pt-card")).toHaveLength(3);
    expect(page.getByText("周年庆").style.color).toBe("rgb(32, 29, 26)");
});

it("自定义渐变支持 0 度和透明色，切换背景图后保留渐变，移除图片可恢复", () => {
    const data = { ...createPromoTrio(), gradientStart: "rgba(0, 0, 0, 0.2)", gradientEnd: "#003755", gradientAngle: 0 };
    const background = () => trioBackground(trioAppearance(data), path => "/media/" + path);
    const gradient = "linear-gradient(0deg, rgba(0, 0, 0, 0.2), #003755)";
    data.backgroundImage.picUrl = "winter (2).png";
    expect(background()).toBe(gradient);
    data.backgroundType = "image";
    expect(background()).toBe('url("/media/winter (2).png"), ' + gradient);
    data.backgroundImage.picUrl = "";
    expect(background()).toBe(gradient);
});

it("前台只展示活动和配置的文字颜色，不显示背景编辑控件", () => {
    const data = { hero: { title: "上新", description: "限时体验" }, heroTitleColor: "#112233", heroDescColor: "#445566" };
    const page = render(<PromoTrio module={data} />);
    expect(page.getByText("上新").style.color).toBe("rgb(17, 34, 51)");
    expect(page.getByText("限时体验").style.color).toBe("rgb(68, 85, 102)");
    expect(page.container.querySelector("input,button,select")).toBeNull();
});

it("发布时忽略仅含空格的卡片，保留独立的纯图卡和无链接文案", () => {
    const data = createPromoTrio();
    data.hero.description = "全场上新";
    data.middle.title = "  ";
    data.right.picture.picUrl = "new.png";
    const page = render(<PromoTrio module={data} />);
    expect(page.container.querySelectorAll(".pt-card")).toHaveLength(2);
    expect(page.container.querySelector(".pt-arrow, .pt-example, .pt-middle")).toBeNull();
    fireEvent.click(page.getByText("全场上新"));
    fireEvent.click(page.getByRole("img"));
    expect(redirect).not.toHaveBeenCalled();
    expect(createPromoTrio().right.picture.picUrl).toBe("");
});
