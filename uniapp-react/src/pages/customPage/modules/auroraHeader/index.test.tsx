import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { redirect } from "@/utils";
import { appearance, defaults, middle, newSlide, selectedIndex } from "../../../../../../shared/aurora-header/model";
import AuroraHeader from "./index";

vi.mock("@tarojs/components", () => ({
    View: "div", SwiperItem: "div",
    Image: ({ mode, ...props }: any) => <img {...props} />,
    Swiper: ({ children, onChange }: any) => <div>{children}
        <button onClick={() => onChange({ detail: { current: 1 } })}>下一张</button></div>
}));
vi.mock("@/hooks", () => ({ useSafeAreaInsets: () => ({ saveTop: 0 }) }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/format", () => ({
    imageFormat: (url: string) => url,
    urlFormat: (v: any) => v?.path === "product" ? "/product/" + v.data.id : v
}));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });

it.each(middle)("导航 %i 支持独立开关、文字、默认及深底动图、选中状态和下划线", i => {
    const config = defaults();
    const item = config.entries[i];
    Object.assign(item, { type: "image", image: "base.png", darkImage: "dark.gif",
        activeType: "image", activeImage: "on.gif", activeDarkImage: "on-dark.gif" });
    expect(appearance(item, false, false).image).toBe("base.png");
    expect(appearance(item, false, true).image).toBe("dark.gif");
    expect(appearance(item, true, false).image).toBe("on.gif");
    expect(appearance(item, true, true).image).toBe("on-dark.gif");
    item.activeType = "text";
    item.activeText = "已选";
    expect(appearance(item, true, true)).toMatchObject({ text: "已选", type: "text", line: "#ffffff" });
    item.enabled = false;
    expect(selectedIndex(config, i)).not.toBe(i);
    const page = render(<AuroraHeader module={config} />);
    expect(page.container.querySelectorAll(".aurora-mid .aurora-item")).toHaveLength(2);
    expect(page.queryByLabelText(item.text)).toBeNull();
});

it("禁用全部中间导航不占用选中状态，两侧保留", () => {
    const config = defaults();
    middle.forEach(i => { config.entries[i].enabled = false; });
    expect(selectedIndex(config, 1)).toBe(-1);
    const { container } = render(<AuroraHeader module={config} />);
    expect(container.querySelector(".aurora-line")).toBeNull();
    expect(container.querySelectorAll(".aurora-item")).toHaveLength(3);
});

it("轮播图切换同步更新文字、图标与下划线，吸顶后恢复黑字并避让频道栏", () => {
    const data = defaults();
    data.slides = [{ ...newSlide(), image: "one.jpg" }, { ...newSlide(), image: "two.jpg", lightText: true }];
    vi.useFakeTimers();
    let top = 45;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top, width: 375, left: 0 } as DOMRect));
    const p = render(<AuroraHeader module={data} channelStickyTop={45} />);
    const text = () => p.getByLabelText("首页").style.color;
    expect(text()).toBe("rgb(25, 25, 25)");
    fireEvent.click(p.getByText("下一张"));
    expect(text()).toBe("rgb(255, 255, 255)");
    expect(p.getByLabelText("消息").style.color).toBe(text());
    expect(p.container.querySelector<HTMLElement>(".aurora-line")?.style.backgroundColor).toBe(text());
    const scroll = (y: number) => {
        top = y;
        fireEvent.scroll(window);
        act(() => { vi.advanceTimersByTime(30); });
    };
    scroll(-80);
    expect(p.container.querySelector<HTMLElement>(".aurora-solid")?.style.top).toBe("45px");
    expect(text()).toBe("rgb(25, 25, 25)");
    scroll(45);
    expect(text()).toBe("rgb(255, 255, 255)");
});

it("切换选中图、保留抽屉商品参数，热词搜索正确编码，装修预览不跳转", () => {
    const data = defaults();
    data.words = [{ text: "手机 & 平板", badge: "新", target: {} }, { text: "音箱", badge: "热", target: {} }];
    Object.assign(data.entries[2], { activeType: "image", activeImage: "gift.gif", target: { path: "product", data: { id: 21 } } });
    vi.useFakeTimers();
    const p = render(<AuroraHeader module={data} />);
    fireEvent.click(p.getByText("送礼"));
    expect(p.getByLabelText("送礼").querySelector("img")?.getAttribute("src")).toBe("gift.gif");
    expect(redirect).toHaveBeenCalledWith({ url: "/product/21" });
    fireEvent.click(p.getByText("搜索"));
    expect(redirect).toHaveBeenCalledWith({ url: "/pages/search/result?keyWords=" + encodeURIComponent("手机 & 平板") });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(p.getByText("音箱")).toBeTruthy();
    p.rerender(<AuroraHeader module={data} editorPreview />);
    fireEvent.click(p.getByText("搜索"));
    expect(redirect).toHaveBeenCalledTimes(2);
});
