import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { redirect } from "@/utils";
import type { SkuPromotion } from "@/types/product/product";
import { activityCard } from "./ActivityCard";
import ProductCoupon from "./index";

vi.mock("@tarojs/components", () => ({
    Text: "span", View: "div", ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>
}));
vi.mock("@/components/tig/tig-popup/TigPopup", () => ({
    TIG_POPUP_Z_INDEX: { high: 9999 }, TigBottomSheet: ({ children }: { children: ReactNode }) => children
}));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/store/config", () => ({ useConfigStore: () => 0 }));
vi.mock("@/store/user", () => ({ useUserStore: () => 0 }));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: () => null }));
vi.mock("@/components/tig/tig-image/TigImage", () => ({ default: () => null }));
vi.mock("@/api/product/product", () => ({ getProductCouponList: async () => [] }));
vi.mock("./CouponTicket", () => ({ default: () => null }));

afterEach(cleanup);

const note = { id: "1", label: "换新", color: "#ab3322", title: "查看换新细则", description: "", link: "/pages/index/index" };

it.each([1, 6, 7, 8])("仅有活动类型 %i 时也能打开活动入口", type => {
    const onOpen = vi.fn();
    const promotions = [{ type, promotionName: "限时活动" }] as SkuPromotion[];
    render(activityCard({ promotions, onOpen }));
    fireEvent.click(screen.getByText("活动"));
    expect(onOpen).toHaveBeenCalledOnce();
});

it("仅有自定义说明时展示入口，打开后按后台配置跳转", async () => {
    const close = vi.fn();
    const view = render(activityCard({ promotions: [], notes: [note] }));
    expect(screen.getByText(note.title)).toBeTruthy();
    view.rerender(<ProductCoupon modelValue productId={10} activityNotes={[note]} onUpdateModelValue={close} />);
    fireEvent.click(await screen.findByText(note.title));
    expect(close).toHaveBeenCalledWith(false);
    expect(redirect).toHaveBeenCalledWith({ url: note.link });
});
