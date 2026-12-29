import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Taro from "@tarojs/taro";
import { addToCart } from "@/api/product/product";
import Specification from "./index";

vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: "img", ScrollView: ({ children }: any) => <section>{children}</section> }));
vi.mock("@/components/tig/tig-popup/TigPopup", () => ({ default: ({ visible, children }: any) => visible ? children : null }));
vi.mock("@/components/tig/tig-image/TigImage", () => ({ default: () => null }));
vi.mock("@/components/tig/tig-number-box/TigNumberBox", () => ({
    default: ({ value, onChange }: any) => <button onClick={() => onChange(value + 1)}>+</button>
}));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: ({ priceData }: any) => <span>¥{priceData}</span> }));
vi.mock("@/store/config", () => ({ useConfigStore: Object.assign(() => 0, { getState: () => ({}) }) }));
vi.mock("@/store/cart", () => ({ useCartStore: { getState: () => ({ fetchCartCount: vi.fn() }) } }));
vi.mock("@/store/region", () => ({ useRegionStore: { getState: () => ({}) } }));
vi.mock("@/utils", () => ({ staticResource: () => "", isB2B: () => false }));
vi.mock("@/utils/format", () => ({ imageFormat: String }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils/b2bPrice", () => ({ isShowB2bPriceText: () => false }));
vi.mock("@/api/exchange/exchange", () => ({}));
vi.mock("./PurchaseAddress", () => ({ default: () => <div>选择收货地址</div> }));
vi.mock("@/api/upstream", () => ({}));
vi.mock("@/api/product/product", () => ({
    addToCart: vi.fn(async () => ({ flowType: 1 })),
    getProductDetail: async ({ id }: { id: number }) => ({
        item: { productName: "签字笔", productType: Number(id) === 33 ? 3 : 1, productStock: 8, isShopDelivery: 1, isShopPickup: 1 },
        attrList: { spe: [{ attrName: "颜色", attrList: ["黑", "红"].map((attrValue, i) => ({
            attrName: "颜色", attributesId: i + 1, attrValue
        })) }] },
        skuList: ["黑", "红"].map((color, i) => ({ skuId: i + 10, skuValue: "颜色:" + color, skuStock: 8, skuPrice: i + 1 }))
    }),
    getProductSkuDetail: async ({ skuId }: any) => ({ price: skuId === 11 ? 2 : 1, stock: 8 })
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

it.each([false, true])("保留规格、数量并进入对应结算模式，送礼 %s", async gift => {
    const navigate = vi.spyOn(Taro, "navigateTo");
    render(<Specification productId={5} purchaseSheet quickPurchase grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    fireEvent.click(await screen.findByText("红"));
    await screen.findByText("¥2");
    fireEvent.click(screen.getByText("+"));
    if (gift) fireEvent.click(screen.getByText(/送给TA/));
    fireEvent.click(screen.getByText("确定"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({
        url: "/pages/order/check?flowType=1" + (gift ? "&giftMode=gift" : "")
    }));
    expect(addToCart).toHaveBeenCalledWith(expect.objectContaining({ id: 5, skuId: 11, number: 2, isQuick: 1 }));
});

it("自动交付商品不显示送礼，缺货规格不能选中", async () => {
    render(<Specification productId={5} purchaseSheet quickPurchase grouponEnable={false}
        upstreamSpecs={[{ skuId: 11, bindingId: 1, displayName: "红", stock: 0, status: 2, salePrice: 2, fulfillmentType: "stock" }]}>
        打开
    </Specification>);
    fireEvent.click(screen.getByText("打开"));
    fireEvent.click(await screen.findByText("红"));
    expect(screen.queryByText(/送给TA/)).toBeNull();
    expect(screen.getByText("红").closest(".tag")?.classList.contains("disabled")).toBe(true);
    expect(screen.getByText("¥1")).toBeTruthy();
});

it("自购配送选项随结算跳转，送礼切换后隐藏配送方式", async () => {
    const navigate = vi.spyOn(Taro, "navigateTo");
    render(<Specification productId={5} purchaseSheet quickPurchase grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    fireEvent.click(await screen.findByText("到店自取"));
    fireEvent.click(screen.getByText(/送给TA/));
    expect(screen.queryByText("配送方式")).toBeNull();
    expect(screen.getByText(/好友领取时填写地址/)).toBeTruthy();
    fireEvent.click(screen.getByText("立即购买"));
    fireEvent.click(screen.getByText("确定"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ url: "/pages/order/check?flowType=1&deliveryType=2" }));
});

it("卡密商品按选中的规格和数量加购，不跳到立即结算", async () => {
    const navigate = vi.spyOn(Taro, "navigateTo");
    render(<Specification productId={33} purchaseSheet grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    fireEvent.click(await screen.findByText("红"));
    await screen.findByText("¥2");
    fireEvent.click(screen.getByText("+"));
    fireEvent.click(screen.getByText("加入购物车"));
    await waitFor(() => expect(addToCart).toHaveBeenCalledWith(expect.objectContaining({ id: 33, skuId: 11, number: 2, isQuick: 0 })));
    expect(navigate).not.toHaveBeenCalled();
});
