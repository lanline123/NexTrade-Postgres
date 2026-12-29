import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getProductsList } from "@/api/common";
import { redirect } from "@/utils";
import ProductA2 from "./index";
import Suggestions from "../../../search/suggestions";
import { readSuggestionConfig, suggestionUrl } from "./suggestionRoute";

const router = vi.hoisted(() => ({ params: { config: "" } }));
vi.mock("@tarojs/taro", () => ({ useRouter: () => router }));
vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: ({ className, src }: any) => <img className={className} src={src} alt="" /> }));
vi.mock("@/components/tig/tig-layout/TigLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: ({ priceData }: any) => priceData }));
vi.mock("@/api/common", () => ({ getProductsList: vi.fn() }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/format", () => ({ productImage: () => "/image", urlFormat: ({ data }: any) => "/product/" + data.id }));
vi.mock("@/utils/inquiry", () => ({ priceGateCopy: vi.fn() }));
vi.mock("@/utils/i18n", () => ({ t: (v: string) => v }));

const products = { productSelectType: 4, productNumber: 6 };
const suggestionProducts = { productSelectType: 5, productGroupId: 7, productNumber: 0 };
const records = Array.from({ length: 6 }, (_, n) => ({ productId: n + 1, productName: "商品" + n, productPrice: 18 }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("点击缩略图打开同一店铺的完整分组，点击列表商品进入详情", async () => {
    vi.mocked(getProductsList).mockImplementation(async (params: any) => ({ records: records.slice(0, params.size), total: 6 } as any));
    const feed = render(<ProductA2 shopId={9} module={{ products, showSuggestions: 1, suggestionProducts, suggestionAfter: 2 }} />);
    await screen.findByText("你可能在找");
    expect(feed.container.querySelectorAll(".sg-cell")[2].querySelectorAll(".sg-tile")).toHaveLength(4);
    fireEvent.click(feed.container.querySelector(".sg-tile-image")!);
    const url = vi.mocked(redirect).mock.calls[0][0].url;
    expect(url).toMatch(/^\/pages\/search\/suggestions[?]config=/);
    router.params.config = url.split("=")[1];
    feed.unmount();
    const list = render(<Suggestions />);
    await screen.findByText("商品5");
    expect(getProductsList).toHaveBeenLastCalledWith(expect.objectContaining({ shopId: 9, productGroupId: 7, size: 20 }));
    expect(list.container.querySelector(".sg-suggest")).toBeNull();
    fireEvent.click(screen.getByText("商品5"));
    expect(redirect).toHaveBeenLastCalledWith({ url: "/product/6" });
});

it("旧模块不开启额外请求，推荐商品不足四件隐藏", async () => {
    vi.mocked(getProductsList).mockResolvedValue({ records: records.slice(0, 3), total: 3 } as any);
    const feed = render(<ProductA2 module={{ products }} />);
    await screen.findByText("商品0");
    expect(getProductsList).toHaveBeenCalledTimes(1);
    feed.rerender(<ProductA2 module={{ products, suggestionProducts, showSuggestions: 1 }} />);
    await waitFor(() => expect(getProductsList).toHaveBeenCalledTimes(2));
    expect(feed.container.querySelector(".sg-suggest")).toBeNull();
});

it("兼容路由已解码的标签，忽略无效配置", () => {
    const source = { productSelectType: 3, productTag: "家电 & 50%", productNumber: 8 };
    const raw = suggestionUrl(source, -1, {}).split("=")[1];
    expect(readSuggestionConfig(decodeURIComponent(raw))?.products).toEqual(source);
    expect(readSuggestionConfig("%")).toBeNull();
});
