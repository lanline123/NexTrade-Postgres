import { act, cleanup, fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Taro from "@tarojs/taro";
import { redirect } from "@/utils";
import { getArticleList } from "@/api/article/article";
import { getProductsList } from "@/api/common";
import SearchBar from "./searchBar";
import SearchBar2 from "./searchBar2";
import WhiteBlank from "./whiteBlank";
import WhiteLine from "./whiteLine";
import CommonTitle from "./commonTitle";
import Article from "./article";
import { useModuleProducts } from "./product/useModuleProducts";

vi.mock("@tarojs/components", () => {
    const View = ({ children, className, style, onClick }: any) =>
        <div className={className} data-css={typeof style === "string" ? style : undefined}
            style={typeof style === "object" ? style : undefined} onClick={onClick}>{children}</div>;
    return { View, Text: View, Image: View };
});
vi.mock("@tarojs/taro", () => ({ default: { navigateTo: vi.fn().mockResolvedValue({}) } }));
vi.mock("@/components/imageSearchEntry", () => ({ default: () => <span>相机</span> }));
vi.mock("@/store/imageSearch", () => ({ useImageSearchStore: () => false }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/i18n", () => ({ t: (value: string) => value }));
vi.mock("@/utils/format", () => ({ productImage: () => "", imageFormat: (src: string) => src, urlFormat: (link: any) => link?.path ?? link }));
vi.mock("@/api/common", () => ({ getProductsList: vi.fn() }));
vi.mock("@/api/article/article", () => ({ getArticleList: vi.fn() }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("搜索栏无边框配置仍可按店铺或配送频道搜索", () => {
    const ui = render(<SearchBar module={{}} shopId={12} />);
    fireEvent.click(ui.getByText("搜索商品"));
    expect(Taro.navigateTo).toHaveBeenCalledWith({ url: "/pages/search/index?shopId=12" });
    ui.rerender(<SearchBar module={{ text: "搜门店" }} channelKey="delivery" />);
    expect(ui.queryByText("相机")).toBeNull();
    fireEvent.click(ui.getByText("搜门店"));
    expect(Taro.navigateTo).toHaveBeenCalledWith({ url: "/pages/search/index?searchType=store" });
});

it("跨境搜索栏使用配置的文字颜色", () => {
    const ui = render(<SearchBar2 module={{}} />);
    fireEvent.click(ui.getByText("搜索商品"));
    expect(redirect).toHaveBeenCalledWith({ url: "/pages/search/index" });
    ui.rerender(<SearchBar2 module={{ text: "查找", frame: { textColor: "red" } }} />);
    expect(ui.getByText("查找").style.color).toBe("red");
});

it.each([[undefined, 60], ["", 60], [0, 0], [-1, 0], ["25", 50]])("空白高度 %s 转为 %s rpx", (blankHeight, expected) => {
    const ui = render(<WhiteBlank module={{ blankHeight }} />);
    expect(ui.container.querySelector("[data-css]")?.getAttribute("data-css")).toContain("height: " + expected + "rpx");
});

it("分割线切换为空白后移除线条本身", () => {
    const ui = render(<WhiteLine module={{ lineStyle: "3" }} />);
    expect(ui.container.querySelector(".ad-line_style__3 .white-line-item")).toBeTruthy();
    ui.rerender(<WhiteLine module={{ lineType: "1" }} />);
    expect(ui.container.querySelector(".white-line-item")).toBeNull();
});

it("独立标题采用通用样式，单个渐变色和数组链接可用", () => {
    const ui = render(<CommonTitle standaloneTitle module={{ showTitle: 1, titleBackground2: "red", showMore: 1, moreLink: ["link"] }} />);
    expect(ui.container.querySelector(".module-ad-con .image-ad-title")?.getAttribute("data-css")).toContain("background-color:red");
    fireEvent.click(ui.getByText("查看更多"));
    expect(redirect).toHaveBeenCalledWith({ url: "link" });
});

it("文章按分类查询、去重分类并合并置顶排序，兼容毫秒时间", async () => {
    vi.mocked(getArticleList).mockImplementation(async (params: any): Promise<any> => {
        const id = params.articleCategoryId;
        return { records: [{ articleId: id, articleCategoryId: id, articleTitle: "文章" + id, isTop: id === 7 ? 1 : 0, addTime: 1700000000000 }] };
    });
    const ui = render(<Article module={{ articleCategoryId: [4, "7", 4], articleNum: 1 }} />);
    await ui.findByText("文章7");
    expect(ui.queryByText("文章4")).toBeNull();
    expect(ui.getByText(/^2023-/)).toBeTruthy();
    expect(getArticleList).toHaveBeenCalledTimes(2);
});

it("两种商品模块共用的请求保留手选顺序、数量和店铺，样式重渲染不重复请求", async () => {
    vi.mocked(getProductsList).mockResolvedValue({ records: [{ productId: 2 }] } as any);
    const ui = renderHook(() => useModuleProducts({ productSelectType: 1, productIds: [2, 4] }, 9));
    await waitFor(() => expect(ui.result.current).toHaveLength(1));
    ui.rerender();
    expect(getProductsList).toHaveBeenCalledTimes(1);
    expect(getProductsList).toHaveBeenCalledWith({ page: 1, ids: "2,4", size: 2, shopId: 9 });
});

it("分类用路径末级，切标签时丢弃延迟响应，清空手选不再请求", async () => {
    let finish!: (result: any) => void;
    vi.mocked(getProductsList).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
        .mockResolvedValue({ records: [{ productId: 9 }] } as any);
    const ui = renderHook((source: any) => useModuleProducts(source, -1), {
        initialProps: { productSelectType: 2, productCategoryId: [1, "8"] } as any
    });
    expect(getProductsList).toHaveBeenCalledWith({ page: 1, categoryId: 8 });
    ui.rerender({ productSelectType: 3, productTag: "hot", productNumber: 6 });
    await waitFor(() => expect(ui.result.current[0]?.productId).toBe(9));
    expect(getProductsList).toHaveBeenLastCalledWith({ page: 1, introType: "hot", size: 6 });
    await act(async () => finish({ records: [{ productId: 2 }] }));
    expect(ui.result.current[0].productId).toBe(9);
    ui.rerender({ productSelectType: 1, productIds: [] });
    expect(ui.result.current).toHaveLength(0);
    expect(getProductsList).toHaveBeenCalledTimes(2);
});
