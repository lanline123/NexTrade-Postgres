import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ImageNav from "./imageNav";
import CategoryTabs from "./catNav/CategoryTabs";
import { usecatnavStore } from "@/store/catnav";
import { redirect } from "@/utils";

vi.mock("@tarojs/components", async () => {
    const { forwardRef } = await import("react");
    const View = forwardRef<HTMLDivElement, any>(({ children, className, onClick, style }, ref) =>
        <div ref={ref} className={className} style={typeof style === "object" ? style : undefined} onClick={onClick}>{children}</div>);
    return {
        View, ScrollView: View, SwiperItem: View,
        Image: ({ src }: any) => <img src={src} />,
        Swiper: ({ children, style }: any) => <div data-testid="swiper" style={style}>{children}</div>
    };
});
vi.mock("@tarojs/taro", () => ({
    default: { getWindowInfo: () => ({ windowWidth: 375 }), onWindowResize: vi.fn(), offWindowResize: vi.fn() }
}));
vi.mock("@/utils/i18n", () => ({ t: (value: string) => value }));
vi.mock("@/utils", () => ({ getElementRect: async () => [{ height: 80 }, { height: 160 }], redirect: vi.fn() }));
vi.mock("@/utils/format", () => ({ imageFormat: (url: string) => url, urlFormat: (link: string) => link }));

afterEach(() => {
    cleanup();
    usecatnavStore.getState().reset();
    vi.clearAllMocks();
});

const picList = Array.from({ length: 7 }, (_, i) => ({ picTitle: "导航" + i, picUrl: "pic", picLink: "link" + i }));

it("元素边距在固定网格和滑动分页都转换为 H5 可用的 rem", () => {
    const previousEnv = process.env.TARO_ENV;
    process.env.TARO_ENV = "h5";
    try {
        const fixed = render(
            <ImageNav module={{ navType: "1", rowNum: "4", colNum: "2", imgPadding: "8", picList }} />
        );
        expect((fixed.container.querySelector(".imagenav-main") as HTMLElement).style.gridGap).toBe("0.4rem");
        fixed.rerender(<ImageNav module={{ navType: "1", rowNum: "4", colNum: "2", imgPadding: 0, picList }} />);
        expect((fixed.container.querySelector(".imagenav-main") as HTMLElement).style.gridGap).toBe("0rem");

        const paged = render(
            <ImageNav module={{ navType: "2", rowNum: "4", colNum: "2", imgPadding: "12", picList }} />
        );
        expect((paged.container.querySelector(".swiper-item") as HTMLElement).style.padding).toBe("0.6rem");
    } finally {
        process.env.TARO_ENV = previousEnv;
    }
});

it("滑动分页仅文字时保留链接，按最高一页定高", async () => {
    const ui = render(<ImageNav module={{ navType: "2", navStyle: "3", rowNum: "3", colNum: 2, picList }} />);
    expect(ui.container.querySelectorAll(".swiper-main")).toHaveLength(2);
    expect(ui.container.querySelector(".swiper-item-box")).toBeNull();
    fireEvent.click(ui.getByText("导航6"));
    expect(redirect).toHaveBeenCalledWith({ url: "link6" });
    await waitFor(() => expect(ui.getByTestId("swiper").style.height).toBe("160px"));
});

it("仅图片在分页和固定网格均隐藏标题，过滤空记录和无效行列值", () => {
    const module = { navStyle: "2", picList: [null, ...picList], rowNum: "bad", colNum: 0.1 };
    const ui = render(<ImageNav module={{ ...module, navType: 2 }} />);
    expect(ui.container.querySelectorAll(".swiper-item-box")).toHaveLength(7);
    expect(ui.queryByText("导航0")).toBeNull();
    ui.rerender(<ImageNav module={module} />);
    expect(ui.getAllByRole("img")).toHaveLength(7);
    expect(ui.queryByText("导航0")).toBeNull();
});

it("分类选中状态同步至吸顶栏，点击推荐整块重置滚动和分类", () => {
    const onChangeCatNav = vi.fn();
    const module = { navList: [null, { mobileCatNavId: "9", categoryId: "21", categoryName: "新品", catColor: "red", brandInfo: [1] }] };
    const tabs = <CategoryTabs module={module} onChangeCatNav={onChangeCatNav} />;
    const ui = render(<>{tabs}{tabs}</>);
    fireEvent.click(ui.getAllByText("新品")[0]);
    expect(ui.getAllByText("新品").every(el => el.parentElement?.classList.contains("current"))).toBe(true);
    expect(onChangeCatNav).toHaveBeenCalledWith(expect.objectContaining({ id: 9, categoryId: 21, brandInfo: [1], catColor: "red" }));
    fireEvent.click(ui.container.querySelectorAll(".nav-item")[2]);
    expect(usecatnavStore.getState()).toMatchObject({ currentCatnavId: 0, navLeft: 0, catColor: "", showCatNav: 0 });
    expect(onChangeCatNav).toHaveBeenLastCalledWith(expect.objectContaining({ id: 0, categoryId: 0, brandInfo: [] }));
});
