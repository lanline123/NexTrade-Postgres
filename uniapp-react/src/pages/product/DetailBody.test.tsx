import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { detailPresets, insertBlock, makeBlocks, readBlocks, resolveDetailStyle } from "../../../../shared/product-detail/layout";
import DetailBody from "./DetailBody";
import { getProductConsultationList } from "@/api/product/product";

vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: "img", ScrollView: "div" }));
vi.mock("@/store/config", () => ({ useConfigStore: () => 0 }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils", () => ({ isMerchant: () => false }));
vi.mock("@/components/masonry/ActivityCard", () => ({ isActivityVisible: () => true }));
vi.mock("@/components/recommend", () => ({ default: () => null }));
vi.mock("@/api/search/search", () => ({ getCategoryProduct: vi.fn() }));
vi.mock("@/utils/format", () => ({ productImage: () => "", imageFormat: String }));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: () => null }));
vi.mock("@/api/product/product", () => ({ getProductConsultationList: vi.fn() }));
vi.mock("./src/merchantShopInfo", () => ({ default: () => null }));
vi.mock("./src/productCouponEntry", () => ({ default: () => null }));
vi.mock("./src/evaluateCard", () => ({ default: () => null }));
vi.mock("./src/afterSaleCard", () => ({ default: () => null }));
vi.mock("./src/serviceCard", () => ({ default: () => null }));

afterEach(cleanup);

describe("商品详情版式", () => {
    it("预设默认包含核心模块，每个模块只出现一次", () => {
        for (const { keys } of detailPresets) {
            expect(keys).toEqual(expect.arrayContaining(["image", "title", "price", "detail"]));
            expect(new Set(keys).size).toBe(keys.length);
            expect(keys[keys.length - 1]).toBe("buy");
        }
    });

    it("标准版的卡片样式独立保存，不覆盖其他版式", () => {
        const config = { cardLayout: true, cardSettings: { priceColor: "#e86529" }, imageMargin: 16, priceColor: "#222" };
        expect(resolveDetailStyle(config)).toMatchObject({ imageMargin: 0, imageRatio: "1:1", priceColor: "#e86529", showCollect: true });
        expect(resolveDetailStyle({ ...config, cardLayout: false })).toMatchObject({ imageMargin: 16, priceColor: "#222" });
    });

    it("标准版合并相邻信息卡，移开或删除模块后同步重排详情页签", () => {
        const data = {
            product: { productId: 1, productName: "测试商品" }, attrList: { normal: [{ attrName: "材质", attrList: [{ attrValue: "棉" }] }] }, promotionList: [], serviceList: []
        } as unknown as React.ComponentProps<typeof DetailBody>["data"];
        const props = { data, cards: true, config: {}, style: "A1", image: "主图", description: "详情", price: "价格", preview: true };
        const page = render(<DetailBody {...props} blocks={makeBlocks(["price", "title", "detail", "spec"])} />);
        expect(page.container.querySelectorAll(".pd-group-intro")).toHaveLength(1);
        expect(page.container.querySelector(".pd-subnav")?.textContent).toBe("商品介绍规格参数");
        page.rerender(<DetailBody {...props} blocks={makeBlocks(["price", "detail", "title"])} />);
        expect(page.container.querySelectorAll(".pd-group-intro")).toHaveLength(2);
        expect(page.container.querySelector(".pd-subnav")?.textContent).toBe("商品介绍");
    });

    it("规格参数支持仅展示长图、图表混排及清空后隐藏页签", () => {
        const data = (specImages: string[], normal: unknown[]) => ({
            product: { productId: 1, productName: "几何光 L100" },
            attrList: { normal, specImages }, promotionList: [], serviceList: []
        } as unknown as React.ComponentProps<typeof DetailBody>["data"]);
        const props = { cards: true, config: {}, style: "A1", image: null, description: "介绍", price: null,
            preview: true, interactiveTabs: true, previewNodes: {}, blocks: makeBlocks(["detail", "spec"]) };
        const images = ["size.png", "drawing.png"];
        const page = render(<DetailBody {...props} data={data(images, [])} />);
        fireEvent.click(screen.getByText("规格参数"));
        expect(page.container.querySelector(".pd-tab-spec")?.classList.contains("pd-selected")).toBe(true);
        expect(Array.from(page.container.querySelectorAll(".spec-diagram"), n => n.getAttribute("src"))).toEqual(images);
        expect(screen.queryByText("产品参数")).toBeNull();
        page.rerender(<DetailBody {...props} data={data(images, [{ attrName: "色温", attrList: [{ attrValue: "2700K" }, { attrValue: "5700K" }] }])} />);
        expect(screen.getByText("2700K、5700K")).toBeTruthy();
        expect(page.container.querySelector(".spec-diagrams + .spec-table-title")).toBeTruthy();
        page.rerender(<DetailBody {...props} data={data([], [])} />);
        expect(screen.queryByText("规格参数")).toBeNull();
    });

    it("标准版没有问答时保留提问入口，有问答时展示总数和前两项", async () => {
        const fetch = vi.mocked(getProductConsultationList);
        fetch.mockResolvedValueOnce({ total: 0, records: [] }).mockResolvedValueOnce({
            total: 3, records: ["问题一", "问题二", "问题三"].map((content, id) => ({ content, id, answerCount: id }))
        });
        const props = { cards: true, blocks: makeBlocks(["questions"]), config: {}, style: "A1", image: null, description: null, price: null };
        const data = (productId: number) => ({
            product: { productId, shopId: 0 }, attrList: {}, promotionList: [], serviceList: []
        } as unknown as React.ComponentProps<typeof DetailBody>["data"]);
        const page = render(<DetailBody {...props} data={data(1)} />);
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
        expect(await screen.findByText("去提问 ›")).toBeTruthy();
        page.rerender(<DetailBody {...props} data={data(2)} />);
        expect(await screen.findByText("共3个问答 ›")).toBeTruthy();
        expect(screen.getByText("1个回答")).toBeTruthy();
        expect(page.container.textContent).toContain("问题二");
        expect(page.container.textContent).not.toContain("问题三");
    });

    it("区分历史数据和空白页，过滤重复与无效模块，保留隐藏项", () => {
        expect(readBlocks(undefined)).toBeUndefined();
        expect(readBlocks([])).toEqual([]);
        expect(readBlocks([null, { key: "old" }, { key: "price", visible: "0" }, { key: "price" }]))
            .toEqual([{ key: "price", visible: false }]);
    });

    it("重新添加隐藏项恢复显示，拖入时尊重落点，购买栏始终在底部", () => {
        const blocks = makeBlocks(["image", "buy"]);
        blocks[0].visible = false;
        const restored = insertBlock(blocks, "image");
        expect(blocks[0].visible).toBe(false);
        expect(insertBlock(insertBlock(restored, "price", 0), "title")).toEqual(makeBlocks(["price", "image", "title", "buy"]));
    });

    it("预览和前台遵循相同顺序，移除主图、标题、价格、详情后不回填", () => {
        const data = {
            product: { productId: 1, productName: "测试商品" }, attrList: {}, promotionList: [], serviceList: []
        } as unknown as React.ComponentProps<typeof DetailBody>["data"];
        const props = { data, config: {}, style: "A1", image: "主图", description: "详情", price: "价格", onSku: vi.fn() };
        const blocks = makeBlocks(["detail", "title", "price", "image", "sku"]);
        blocks[2].visible = false;
        const page = render(<DetailBody {...props} blocks={blocks} preview />);
        expect(Array.from(page.container.querySelectorAll("[data-detail-block]"), el => el.getAttribute("data-detail-block")))
            .toEqual(["detail", "title", "image", "sku"]);
        const text = page.container.textContent;
        expect(text).toContain("详情测试商品主图");
        expect(text).not.toContain("价格");
        page.rerender(<DetailBody {...props} blocks={blocks} />);
        expect(page.container.textContent).toBe(text);
        fireEvent.click(screen.getByText("选择规格"));
        expect(props.onSku).toHaveBeenCalledOnce();
        page.rerender(<DetailBody {...props} blocks={[]} />);
        expect(page.container.textContent).toBe("");
    });
});
