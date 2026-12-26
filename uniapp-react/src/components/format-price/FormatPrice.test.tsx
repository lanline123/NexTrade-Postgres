import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import FormatPrice from "./FormatPrice";

vi.mock("@tarojs/components", () => ({ View: "div" }));
vi.mock("@/utils", () => ({ isOverseas: () => false, isB2B: () => false }));
vi.mock("@/utils/i18n", () => ({ t: (s: string) => s }));
vi.mock("@/store/config", () => ({ useConfigStore: (select: (state: { dollarSign: string }) => unknown) => select({ dollarSign: "￥" }) }));
vi.mock("@/store/currency", () => ({ useCurrencyStore: (select: (state: { currentCurrencyData: object }) => unknown) => select({ currentCurrencyData: {} }) }));
vi.mock("@/store/user", () => ({ useUserStore: (select: (state: { userInfo: object }) => unknown) => select({ userInfo: {} }) }));
afterEach(cleanup);

it("uses the smaller currency size for cents and honors an explicit decimal size", () => {
    const props = { fontStyle: { fontSize: "16px" }, currencyStyle: { fontSize: "12px", top: "-2px" } };
    const { getByText, rerender } = render(<FormatPrice {...props} priceData={100} />);
    expect(getByText(".00").style.fontSize).toBe("12px");
    expect(getByText(".00").style.top).toBe("");
    expect(getByText("100").style.fontSize).toBe("16px");
    rerender(<FormatPrice {...props} priceData="0.05" decimalsStyle={{ fontSize: "13px" }} />);
    expect(getByText("0")).toBeTruthy();
    expect(getByText(".05").style.fontSize).toBe("13px");
});

it("购物车只展示缩写，订单保留精确金额，普通价格仍显示到分", () => {
    const { container, rerender } = render(<FormatPrice displayPrice priceData={2000000} />);
    expect(container.textContent).toBe("￥200万");
    rerender(<FormatPrice withExact priceData={2000000} />);
    expect(container.textContent).toBe("￥200万（￥2000000.00）");
    rerender(<FormatPrice displayPrice priceData={89.9} />);
    expect(container.textContent).toBe("￥89.90");
});

it("省略整价尾零时保留分币与缩写后的小数", () => {
    const { container, rerender } = render(<FormatPrice hideZeroDecimals displayPrice priceData="299.00" />);
    expect(container.textContent).toBe("￥299");
    rerender(<FormatPrice hideZeroDecimals displayPrice priceData="0.05" />);
    expect(container.textContent).toBe("￥0.05");
    rerender(<FormatPrice hideZeroDecimals displayPrice priceData={12500} />);
    expect(container.textContent).toBe("￥1.25万");
});
