import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdPictures from "./AdPictures";
import { adColumns, adHeight, adPages } from "./carousel";
import { redirect } from "@/utils";

vi.mock("@tarojs/components", async () => {
    const { forwardRef } = await import("react");
    const View = forwardRef<HTMLDivElement, any>(({ children, className, onClick }, ref) =>
        <div ref={ref} className={className} onClick={onClick}>{children}</div>);
    return {
        View, SwiperItem: View,
        Swiper: ({ children, style, current }: any) =>
            <div data-testid="swiper" data-current={current} style={style}>{children}</div>,
        Image: ({ src, onLoad }: any) => <img src={src} onLoad={e => onLoad?.({ currentTarget: e.currentTarget.parentElement, detail: {
            width: "400", height: src === "tall" ? "400" : "100"
        } })} />
    };
});
vi.mock("@tarojs/taro", () => ({
    default: { getSystemInfoSync: () => ({ windowWidth: 390 }), onWindowResize: vi.fn(), offWindowResize: vi.fn() }
}));
vi.mock("@/components/SwiperDots", () => ({
    default: ({ count, mode, current, onSelect }: any) => (
        <button data-testid="dots" data-mode={mode} data-current={current} onClick={() => onSelect?.(1)}>
            {count}
        </button>
    )
}));
vi.mock("@/utils", () => ({ getElementRect: async () => ({ width: 360 }), redirect: vi.fn() }));
vi.mock("@/utils/format", () => ({ imageFormat: (src: string) => src, urlFormat: (link: string) => link }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const pictures = [{ picUrl: "short", picLink: "first" }, { picUrl: "tall", picLink: "second" }, { picUrl: "last" }];

describe("图片广告轮播", () => {
    it("按列分页，旧数据中的异常列数回退为单列", () => {
        expect(adColumns("4", 2)).toBe(4);
        for (const n of [4, -1, 0, 1.5, "bad", Infinity]) expect(adColumns(n, 1)).toBe(1);
        expect(adPages([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
        expect(adPages([], 3)).toEqual([]);
    });

    it("从实际容器宽度中扣除每张图片的左右边距，再加回上下边距", () => {
        expect(adHeight(360, 2, 10, 0.5)).toBe(100);
        expect(adHeight(320, 2, 10, 0.5)).toBe(90);
    });

    it.each([1, 2] as const)("广告 %i 的多列链接跟随当前图片，指示器按页计算", variant => {
        const ui = render(<AdPictures module={{ picType: "2", swiperPreView: "2" }} pictures={pictures} innerPadding="" variant={variant} />);
        expect(ui.getByTestId("dots").textContent).toBe("2");
        fireEvent.click(ui.getAllByRole("img")[1]);
        expect(redirect).toHaveBeenCalledWith({ url: "second" });
        fireEvent.click(ui.getAllByRole("img")[2]);
        expect(redirect).toHaveBeenCalledTimes(1);
    });

    it("广告 1 取当前组最高比例，删除高图后可以缩小", async () => {
        const props = { module: { picType: 2 }, innerPadding: "", variant: 1 as const };
        const ui = render(<AdPictures {...props} pictures={pictures} />);
        ui.getAllByRole("img").forEach(el => fireEvent.load(el));
        await waitFor(() => expect(ui.getByTestId("swiper").style.height).toBe("360px"));
        ui.rerender(<AdPictures {...props} pictures={[pictures[0]]} />);
        fireEvent.load(ui.getByRole("img"));
        await waitFor(() => expect(ui.getByTestId("swiper").style.height).toBe("90px"));
    });

    it("广告 2 只取首图比例，支持关闭指示器", async () => {
        const ui = render(<AdPictures module={{ picType: 2, swiperPreView: 2, showIndicator: 0 }} pictures={pictures} innerPadding="" variant={2} />);
        const first = ui.getAllByRole("img")[0];
        Object.defineProperties(first, { naturalWidth: { value: 400 }, naturalHeight: { value: 200 } });
        ui.getAllByRole("img").forEach(el => fireEvent.load(el));
        await waitFor(() => expect(ui.getByTestId("swiper").style.height).toBe("90px"));
        expect(ui.queryByTestId("dots")).toBeNull();
    });

    it("图片广告 1 按三种设置传入正确指示器形态，点击后切换当前页", () => {
        const ui = render(<AdPictures module={{ picType: "2", picPageType: "1" }} pictures={pictures} innerPadding="" variant={1} />);
        expect(ui.getByTestId("dots").getAttribute("data-mode")).toBe("default");
        fireEvent.click(ui.getByTestId("dots"));
        expect(ui.getByTestId("swiper").getAttribute("data-current")).toBe("1");

        ui.rerender(<AdPictures module={{ picType: "2", picPageType: "2" }} pictures={pictures} innerPadding="" variant={1} />);
        expect(ui.getByTestId("dots").getAttribute("data-mode")).toBe("dot");

        ui.rerender(<AdPictures module={{ picType: "2", picPageType: "3" }} pictures={pictures} innerPadding="" variant={1} />);
        expect(ui.getByTestId("dots").getAttribute("data-mode")).toBe("dot");
    });
});
