import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Taro from "@tarojs/taro";
import { addToCart, getProductSkuDetail } from "@/api/product/product";
import Specification from "./index";

vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: "img", ScrollView: ({ children }: any) => <section>{children}</section> }));
vi.mock("@/components/tig/tig-popup/TigPopup", () => ({ default: ({ visible, children }: any) => visible ? children : null }));
vi.mock("@/components/tig/tig-image/TigImage", () => ({ default: () => null }));
vi.mock("@/components/tig/tig-number-box/TigNumberBox", () => ({
    default: ({ value, onChange, disabled }: any) => <button disabled={disabled} data-count={value} onClick={() => onChange(value + 1)}>+</button>
}));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: ({ priceData }: any) => <span>¥{priceData}</span> }));
const config = vi.hoisted(() => ({ showSkuStock: 1, stock: 100 as number | undefined }));
vi.mock("@/store/config", () => ({
    useConfigStore: Object.assign((select: (state: typeof config) => unknown) => select(config), { getState: () => config })
}));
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
    getProductSkuDetail: vi.fn(async ({ skuId }: any) => ({ price: skuId === 11 ? 2 : 1, stock: skuId === 11 ? 8 : config.stock }))
}));

afterEach(() => { config.showSkuStock = 1; config.stock = 100; cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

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

it("切换规格等待报价时保留同一个数量控件，报价返回后再按库存调整", async () => {
    render(<Specification productId={5} purchaseSheet quickPurchase grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    await screen.findByText("库存 100 件");
    const plus = screen.getByText("+") as HTMLButtonElement;
    fireEvent.click(plus);
    let finish!: () => void;
    vi.mocked(getProductSkuDetail).mockImplementationOnce(() => new Promise(resolve => {
        finish = () => resolve({ price: 2, stock: 1 } as Awaited<ReturnType<typeof getProductSkuDetail>>);
    }));
    fireEvent.click(screen.getByText("红"));
    expect(screen.getByText("+")).toBe(plus);
    expect(plus.disabled).toBe(true);
    expect(plus.dataset.count).toBe("2");
    finish();
    await screen.findByText("库存 1 件");
    expect(screen.getByText("+")).toBe(plus);
    expect(plus.disabled).toBe(false);
    expect(plus.dataset.count).toBe("1");
});

it("开启库存显示后，充足库存和切换规格后的数量都可见", async () => {
    render(<Specification productId={5} purchaseSheet quickPurchase grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    await screen.findByText("库存 100 件");
    fireEvent.click(screen.getByText("红"));
    await screen.findByText("库存 8 件");
    expect(screen.queryByText("库存 100 件")).toBeNull();
});

it.each([5, 33])("关闭库存显示时商品 %s 不展示数量，缺货仍禁止购买", async id => {
    config.showSkuStock = 0;
    config.stock = 0;
    render(<Specification productId={id} purchaseSheet quickPurchase grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    await screen.findByText("库存不足");
    expect(document.querySelector(".purchase-stock")).toBeNull();
    fireEvent.click(screen.getByText("红"));
    await screen.findByText("¥2");
    expect(document.querySelector(".purchase-stock")).toBeNull();
});

it.each([
    [5, 9, true], [5, 10, false], [5, 100, false], [33, 100, true]
] as const)("自动策略：商品 %i 库存 %i，显示 %s", async (id, stock, visible) => {
    config.showSkuStock = 2;
    config.stock = stock;
    render(<Specification productId={id} purchaseSheet quickPurchase grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    await screen.findByText("¥1");
    expect(Boolean(screen.queryByText(`库存 ${stock} 件`))).toBe(visible);
});

it("接口没有库存时不展示虚构的零库存", async () => {
    config.stock = undefined;
    render(<Specification productId={33} purchaseSheet quickPurchase grouponEnable={false}>打开</Specification>);
    fireEvent.click(screen.getByText("打开"));
    await screen.findByText("库存不足");
    expect(document.querySelector(".purchase-stock")).toBeNull();
});
