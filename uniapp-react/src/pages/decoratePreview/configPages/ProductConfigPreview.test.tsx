import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { detailKeys, makeBlocks } from "../../../../../shared/product-detail/layout";
import ProductConfigPreview from "./ProductConfigPreview";

const { fetchDetail, setPromotionList } = vi.hoisted(() => ({ fetchDetail: vi.fn(), setPromotionList: vi.fn() }));
vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: "img", ScrollView: "div" }));
vi.mock("@/store/config", () => ({ useConfigStore: () => 0 }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils", () => ({ isMerchant: () => false, staticResource: String }));
vi.mock("@/components/masonry/ActivityCard", () => ({ isActivityVisible: () => false }));
vi.mock("@/components/recommend", () => ({ default: () => null }));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: () => null }));
vi.mock("@/utils/format", () => ({ productImage: String }));
vi.mock("@/api/product/product", () => ({ getProductSkuDetail: vi.fn() }));
vi.mock("@/api/search/search", () => ({}));
vi.mock("@/pages/product/composables", () => ({
    useProductStyle: () => ({ productStyle: "A1", isVortmallStyle: true }),
    useProductType: () => ({}),
    useProductDetail: () => ({
        getProductDetail: fetchDetail, setPromotionList, product: {}, attrList: {}, promotionList: [], serviceList: []
    })
}));
vi.mock("@/pages/product/src/productNav", () => ({ default: () => null }));
vi.mock("@/pages/product/src/productImg", () => ({ default: () => null }));
vi.mock("@/pages/product/src/productImgDecorate", () => ({ default: () => "主图" }));
vi.mock("@/pages/product/src/productTitleInfo", () => ({ default: () => "价格" }));
vi.mock("@/pages/product/src/merchantShopInfo", () => ({ default: () => null }));
vi.mock("@/pages/product/src/evaluateCard", () => ({ default: () => null }));
vi.mock("@/pages/product/src/productComment", () => ({ default: () => null }));
vi.mock("@/pages/product/src/afterSaleCard", () => ({ default: () => null }));
vi.mock("@/pages/product/src/productDescription", () => ({ default: () => null }));
vi.mock("@/pages/product/src/descriptionCard", () => ({ default: () => "详情" }));
vi.mock("@/pages/product/src/productContent", () => ({ default: () => null }));
vi.mock("@/pages/product/src/serviceCard", () => ({ default: () => "保障" }));
vi.mock("@/pages/product/components/ProductActionBar", () => ({ default: () => "购买" }));

afterEach(cleanup);

it("完美商品展示全部已开启模块，切换真实商品后可恢复", () => {
    const props = { type: "productDetailA1", module: { cardLayout: true, detailBlocks: makeBlocks(detailKeys) } };
    const page = render(<ProductConfigPreview {...props} />);
    const keys = () => Array.from(page.container.querySelectorAll("[data-detail-block]"), n => n.getAttribute("data-detail-block"));
    expect(keys()).toEqual(detailKeys);
    expect(page.container.textContent).toContain("星曜 Pro");
    expect(fetchDetail).not.toHaveBeenCalled();
    page.rerender(<ProductConfigPreview {...props} previewProductId={42} />);
    expect(fetchDetail).toHaveBeenCalledWith(42);
    expect(page.container.textContent).not.toContain("星曜");
    page.rerender(<ProductConfigPreview {...props} previewProductId={0}
        module={{ cardLayout: true, detailBlocks: [...makeBlocks(["detail", "spec", "afterSale"]), { key: "title", visible: false }] }} />);
    expect(keys()).toEqual(["detail", "spec", "afterSale"]);
    expect(page.container.textContent).toContain("屏幕刷新率");
    expect(page.container.textContent).toContain("保修一年");
    expect(fetchDetail).toHaveBeenCalledTimes(1);
});
it("商品设置草稿只影响本次预览，关闭销量与评价后可恢复", () => {
    const module = { detailBlocks: makeBlocks(["title", "review"]) };
    const draft = { showSelledCount: false, productCommentEnabled: false };
    const page = render(<ProductConfigPreview type="productDetailA1" module={{ ...module, settingsPreview: draft }} />);
    expect(page.container.textContent).not.toContain("已售");
    expect(page.container.textContent).not.toContain("商品评价");
    page.rerender(<ProductConfigPreview type="productDetailA1" module={module} />);
    expect(page.container.textContent).toContain("已售");
    expect(page.container.textContent).toContain("商品评价");
});

it("装修示例按独立开关展示全款与定金预售", () => {
    const props = { type: "productDetailA1", module: { detailBlocks: makeBlocks(["price"]), priceBanners: {
        enabled: { fullPresale: true, depositPresale: false }
    } } };
    const page = render(<ProductConfigPreview {...props} />);
    expect(page.container.textContent).toContain("全款预售");
    expect(page.container.textContent).not.toContain("定金预售");
    page.rerender(<ProductConfigPreview {...props} module={{ ...props.module, priceBanners: {
        enabled: { fullPresale: false, depositPresale: true }, styles: { depositPresale: { label: "新品预订" } }
    } }} />);
    expect(page.container.textContent).toContain("新品预订");
    expect(page.container.textContent).not.toContain("全款预售");
});
