import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import Taro from "@tarojs/taro";
import { addCoupon } from "@/api/coupon/coupon";
import { getProductCouponList } from "@/api/product/product";
import type { ProductCouponItem, SkuPromotion } from "@/types/product/product";
import ProductCoupon from "./index";

vi.mock("@tarojs/components", () => ({
    View: "div", Text: "span", ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>
}));
vi.mock("@/components/tig/tig-popup/TigPopup", () => ({
    TIG_POPUP_Z_INDEX: { high: 9999 },
    TigBottomSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? children : null
}));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: ({ priceData }: { priceData: string }) => <span>¥{priceData}</span> }));
vi.mock("@/components/tig/tig-image/TigImage", () => ({ default: () => null }));
vi.mock("@/utils/format", () => ({ pickPic: () => "" }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/store/config", () => ({ useConfigStore: (select: (s: { usePoints: number }) => unknown) => select({ usePoints: 1 }) }));
vi.mock("@/store/user", () => ({ useUserStore: (select: (s: { userInfo: { rankName: string; rankId: number } }) => unknown) => select({ userInfo: { rankName: "金卡会员", rankId: 2 } }) }));
vi.mock("@/api/product/product", () => ({ getProductCouponList: vi.fn(), getProductDetail: vi.fn() }));
vi.mock("@/api/coupon/coupon", () => ({ addCoupon: vi.fn() }));
vi.mock("@tarojs/taro", () => ({ default: { getStorageSync: () => "", showToast: vi.fn(), showModal: vi.fn(), navigateTo: vi.fn() } }));

const coupons = [
    { coupon_id: 1, coupon_money: "25", coupon_name: "好物券", is_new_user: 2, limit_user_rank: "[2]", min_order_amount: "200.00",
        send_type: 1, use_start_date: "2026-12-28 00:00:00", use_end_date: "2027-01-03 23:59:59", coupon_desc: "仅限部分商品", limit_num: 1, receivedCount: 101 },
    { couponId: 2, couponName: "店铺折扣", couponType: 2, couponDiscount: 9, couponDesc: "仅限本店", useDay: 7, delayDay: 1, limitNum: 2, isReceive: 1, receiveNum: 1 }
];
const promotions = [
    { promotionId: 1, type: 2, promotionName: "优惠券", data: {} },
    { promotionId: 2, type: 3, promotionName: "会员日", canJoin: false, restrictTip: "限指定会员", data: { promotionDesc: "满200减25" } },
    { promotionId: 3, type: 5, promotionName: "赠好礼", data: { rulesType: 1, promotionDesc: [
        { minAmount: 300, desc: "礼盒", gift: { productInfo: { productId: 99 } } }
    ] } }
] as SkuPromotion[];

beforeEach(() => {
    vi.mocked(getProductCouponList).mockResolvedValue(coupons as unknown as ProductCouponItem[]);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("按券展示门槛、有效期、会员样式和领取状态，规则独立展开", async () => {
    const view = render(<ProductCoupon modelValue productId={3} shopId={4} />);
    expect(await screen.findByText("满200元可用")).toBeTruthy();
    expect(getProductCouponList).toHaveBeenCalledWith({ id: 3, shopId: 4 });
    expect(screen.getByText("2026.12.28 - 2027.01.03")).toBeTruthy();
    expect(screen.getByText("领券1天后生效，有效期7天")).toBeTruthy();
    expect(view.container.querySelectorAll(".pd-ticket--member")).toHaveLength(1);
    expect(screen.getByText("再次领取")).toBeTruthy();
    expect(screen.getByText("金卡会员专享")).toBeTruthy();
    const rules = view.container.querySelectorAll(".pd-ticket-rule");
    fireEvent.click(rules[0]);
    expect(rules[0].getAttribute("aria-expanded")).toBe("true");
    expect(rules[1].getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(rules[0]);
    expect(rules[0].getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByText("立即领取"));
    fireEvent.click(await screen.findByText("已领取"));
    expect(addCoupon).toHaveBeenCalledTimes(1);
    expect(addCoupon).toHaveBeenCalledWith({ couponId: 1 });
});

it("活动页保留会员限制、活动说明和满赠商品入口，切换标签不会重复请求", async () => {
    const close = vi.fn();
    render(<ProductCoupon modelValue productId={3} promotionList={promotions} onUpdateModelValue={close} />);
    await screen.findByText("好物券");
    fireEvent.click(screen.getByText("活动"));
    expect(screen.queryByText("好物券")).toBeNull();
    expect(screen.getByText("限指定会员")).toBeTruthy();
    fireEvent.click(screen.getByText("会员日"));
    expect(Taro.showModal).toHaveBeenCalledWith(expect.objectContaining({ content: "满200减25\n限指定会员" }));
    fireEvent.click(screen.getByText("实付满300元赠礼盒"));
    expect(Taro.navigateTo).toHaveBeenCalledWith({ url: "/pages/product/index?id=99" });
    fireEvent.click(screen.getByText("优惠"));
    expect(screen.getByText("好物券")).toBeTruthy();
    expect(getProductCouponList).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("关闭"));
    expect(close).toHaveBeenCalledWith(false);
});

it("仅有促销时直接展示活动，补贴和积分仅按配置展示", async () => {
    vi.mocked(getProductCouponList).mockResolvedValue([]);
    const buy = vi.fn();
    const view = render(<ProductCoupon modelValue productId={1} promotionList={promotions} />);
    await screen.findByText("会员日");
    expect(screen.queryByText("领取补贴资格")).toBeNull();
    view.rerender(<ProductCoupon modelValue productId={2} points={78} banner="subsidy"
        config={{ styles: { subsidy: { label: "下单享补贴", action: "sku" } } }} onBuy={buy} />);
    await waitFor(() => expect(screen.getByText("金卡会员购买本商品预计可得")).toBeTruthy());
    expect(screen.getByText("78积分")).toBeTruthy();
    expect(screen.getByText("赠积分")).toBeTruthy();
    fireEvent.click(screen.getByText("下单立享"));
    expect(buy).toHaveBeenCalledOnce();
});

it("按后台等级范围识别专享券，未达等级可查看会员中心，普通券不受旧等级数据影响", async () => {
    vi.mocked(getProductCouponList).mockResolvedValue([
        { ...coupons[0], limit_user_rank: "[3,4]" },
        { ...coupons[0], coupon_id: 2, coupon_name: "会员日通用券", is_new_user: 0 }
    ] as unknown as ProductCouponItem[]);
    const view = render(<ProductCoupon modelValue productId={3} />);
    fireEvent.click(await screen.findByText("查看等级"));
    expect(Taro.navigateTo).toHaveBeenCalledWith({ url: "/pages/user/levelCenter/index" });
    expect(addCoupon).not.toHaveBeenCalled();
    expect(view.container.querySelectorAll(".pd-ticket--member")).toHaveLength(1);
    expect(screen.getByText("立即领取")).toBeTruthy();
});

it("从活动入口打开时优先展示活动，关闭再从优惠入口打开时恢复券列表", async () => {
    const props = { productId: 3, promotionList: promotions };
    const view = render(<ProductCoupon {...props} modelValue openActivities />);
    expect(await screen.findByText("会员日")).toBeTruthy();
    expect(screen.queryByText("好物券")).toBeNull();
    fireEvent.click(screen.getByText("优惠"));
    expect(await screen.findByText("好物券")).toBeTruthy();
    fireEvent.click(screen.getByText("活动"));
    view.rerender(<ProductCoupon {...props} modelValue={false} />);
    view.rerender(<ProductCoupon {...props} modelValue />);
    expect(await screen.findByText("好物券")).toBeTruthy();
});

it("领取失败可重试，成功后重新打开仍显示已领取", async () => {
    vi.mocked(addCoupon).mockRejectedValueOnce(new Error("请稍后再试"));
    const view = render(<ProductCoupon modelValue productId={3} />);
    fireEvent.click(await screen.findByText("立即领取"));
    await waitFor(() => expect(Taro.showToast).toHaveBeenCalledWith({ title: "请稍后再试", icon: "none" }));
    fireEvent.click(await screen.findByText("立即领取"));
    expect(await screen.findByText("已领取")).toBeTruthy();
    view.rerender(<ProductCoupon modelValue={false} productId={3} />);
    view.rerender(<ProductCoupon modelValue productId={3} />);
    await waitFor(() => expect(getProductCouponList).toHaveBeenCalledTimes(2));
    expect(screen.getByText("已领取")).toBeTruthy();
});

it("从活动入口查看后台说明后可以返回优惠页", async () => {
    const note = { id: "a", label: "活动规则", title: "会员周活动规则", description: "每位会员限领一张", link: "", color: "#df7432" };
    render(<ProductCoupon modelValue productId={3} openActivities activityNotes={[note]} />);
    fireEvent.click(await screen.findByText(note.title));
    expect(Taro.showModal).toHaveBeenCalledWith({ title: note.title, content: note.description, showCancel: false });
    fireEvent.click(screen.getByText("优惠"));
    expect(await screen.findByText("金卡会员专享")).toBeTruthy();
});
