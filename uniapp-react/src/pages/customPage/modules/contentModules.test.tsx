import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { redirect } from "@/utils";
import ImageHotarea from "./imageHotarea";
import ImageSquareAd from "./imageSquareAd";
import TitleAd from "./titleAd";
import Notice from "./notice";

vi.mock("@tarojs/components", () => {
    const View = ({ children, className, style, onClick }: any) =>
        <div className={className} data-css={style} onClick={onClick}>{children}</div>;
    return { View, Text: View };
});
vi.mock("@/components/tig/tig-image/TigImage", () => ({
    default: ({ src, onLoad }: any) => <img src={src} onLoad={() => onLoad?.({ detail: { width: 500, height: src === "wide" ? 250 : 500 } })} />
}));
vi.mock("./commonTitle", () => ({ default: () => null }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/i18n", () => ({ t: (s: string) => s }));
vi.mock("@/utils/format", () => ({ imageFormat: (s: string) => s, urlFormat: (s: any) => s?.path ?? s }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("热区换图时不沿用上一张图的比例，并保留旧版 position", () => {
    const hotarea = [null, { left: 50, top: 50, width: 100, height: 100, link: "shop" }, { position: "left:10px;" }];
    const view = (picUrl: string) => <ImageHotarea module={{ picList: [null, { picUrl, hotarea }] }} />;
    const ui = render(view("wide"));
    const first = () => ui.container.querySelector(".image-hotarea-link")!;
    fireEvent.load(ui.getByRole("img"));
    expect(first().getAttribute("data-css")).toContain("top:20%");
    fireEvent.click(first());
    expect(redirect).toHaveBeenCalledWith({ url: "shop" });
    ui.rerender(view("square"));
    expect(first().getAttribute("data-css")).toBe("left:20rpx;");
    fireEvent.load(ui.getByRole("img"));
    expect(first().getAttribute("data-css")).toContain("top:10%");
});

it.each([2, 3, 4, 4, 3, 4, 3].map((count, i) => [i + 1, count]))("魔方模板 %i 保留 %i 个格位，空位不跳转", (type, count) => {
    const picList = [null, { picUrl: "wide", picLink: "second" }, { picUrl: "", picLink: "old" }];
    const ui = render(<ImageSquareAd module={{ picType: String(type), picList }} />);
    const cells = ui.container.querySelectorAll(".item-content");
    expect(cells).toHaveLength(count);
    cells.forEach(el => fireEvent.click(el));
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith({ url: "second" });
});

it("标题更多链接兼容对象和旧数组", () => {
    for (const moreLink of [{ path: "shop" }, ["shop"]]) {
        const ui = render(<TitleAd module={{ title: { moreLink, showMore: 1 } }} />);
        fireEvent.click(ui.getByText("查看更多"));
        ui.unmount();
    }
    expect(redirect).toHaveBeenCalledTimes(2);
    expect(redirect).toHaveBeenNthCalledWith(1, { url: "shop" });
    expect(redirect).toHaveBeenNthCalledWith(2, { url: "shop" });
});

it("公告滚动两段内容相同，切换静止后只显示一份", () => {
    const ui = render(<Notice module={{ text: "通知" }} />);
    expect(ui.getAllByText("通知")).toHaveLength(2);
    ui.rerender(<Notice module={{ text: ["通知", "活动"], nociceEffect: "still" }} />);
    expect(ui.container.textContent).toBe("通知　活动");
    expect(ui.container.querySelector(".scroll-animation")).toBeNull();
});
