import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { addCoupon, getCouponListByIds } from "@/api/coupon/coupon";
import { redirect } from "@/utils";
import { benefitContent, createBenefits } from "../../../../../../shared/newcomer-benefits/model";
import NewcomerBenefits from "./index";

const user = vi.hoisted(() => ({ token: "" }));
vi.mock("@tarojs/components", () => ({
    View: "div", Image: ({ src }: { src: string }) => <img src={src} />
}));
vi.mock("@tarojs/taro", () => ({ default: { getStorageSync: () => "", showToast: vi.fn() } }));
vi.mock("@/store/user", () => ({ useUserStore: (read: (s: typeof user) => string) => read(user) }));
vi.mock("@/api/coupon/coupon", () => ({ addCoupon: vi.fn(), getCouponListByIds: vi.fn() }));
vi.mock("@/utils", () => ({ redirect: vi.fn(), staticResource: (file: string) => file }));
vi.mock("@/utils/format", () => ({
    productImage: (item: any) => item.picUrl,
    urlFormat: (value: any) => value?.path === "product" ? "/product/" + value.data.id + "?shop=" + value.data.shopId : value
}));
vi.mock("@/utils/i18n", () => ({ t: (s: string) => s }));

afterEach(() => { cleanup(); vi.clearAllMocks(); user.token = ""; });

it("空配置只在装修中展示示例，不允许跳转或领券", () => {
    const data = createBenefits();
    data.moreLink.link = "/offers";
    const page = render(<NewcomerBenefits module={data} />);
    expect(page.container.childElementCount).toBe(0);
    page.rerender(<NewcomerBenefits module={data} editorPreview />);
    expect(page.container.querySelectorAll(".nb-product")).toHaveLength(4);
    expect(page.container.querySelectorAll(".nb-ticket")).toHaveLength(4);
    fireEvent.click(page.getByText("更多商品等你来"));
    fireEvent.click(page.getByText("快充数据线"));
    fireEvent.click(page.getByText("一键领取 ¥1118券包"));
    expect(redirect).not.toHaveBeenCalled();
    expect(addCoupon).not.toHaveBeenCalled();
});

it("只发布配置的商品，按店铺跳转，无券时隐藏领取入口", () => {
    const data = createBenefits();
    data.productList.push({ productId: 34, productName: "测试商品全名", shortName: "商品简称", offer: "满减8元", picUrl: "a.webp" });
    data.moreLink.link = "/offers";
    const page = render(<NewcomerBenefits module={data} shopId={21} />);
    expect(page.container.querySelectorAll(".nb-product")).toHaveLength(1);
    expect(page.queryByRole("button")).toBeNull();
    fireEvent.click(page.getByText("商品简称"));
    fireEvent.click(page.getByText("更多商品等你来"));
    expect(vi.mocked(redirect).mock.calls).toEqual([[{ url: "/product/34?shop=21" }], [{ url: "/offers" }]]);
});

it("券面按配置排序，过滤重复、缺失、隐藏或不可领取的券", () => {
    const data = createBenefits();
    data.tickets[0].coupons = [2, 1, 7, 3].map(couponId => ({ couponId }));
    data.tickets[1].coupons = [{ couponId: 2 }];
    data.tickets[2].coupons = [{ couponId: 4 }];
    data.tickets[3].coupons = [{ couponId: 5 }];
    const card = benefitContent(data, new Map([
        [1, { couponMoney: 8 }], [2, { couponMoney: 60 }], [3, { couponMoney: 30, isShow: 0 }],
        [4, { couponType: 2, couponDiscount: 9.6 }], [5, { couponMoney: 50, enabledClickGet: 0 }]
    ]));
    expect(card.tickets.map(item => item.amount)).toEqual(["¥60/8", "9.6折"]);
    expect(card.ids).toEqual([2, 1, 4]);
    expect(card.button).toBe("一键领取新人券包");
});

it("访客先登录，连点只提交一次，部分失败只重试剩余券", async () => {
    const data = createBenefits();
    data.tickets[0].coupons = [{ couponId: 11 }, { couponId: 12 }];
    vi.mocked(getCouponListByIds).mockResolvedValueOnce([
        { couponId: 12, couponMoney: 20 }, { couponId: 11, couponMoney: 50 }
    ] as any);
    vi.mocked(addCoupon).mockResolvedValueOnce(1).mockRejectedValueOnce({ message: "暂不可用" }).mockResolvedValueOnce(2);
    const page = render(<NewcomerBenefits module={data} />);
    const button = await page.findByText("一键领取新人券包");
    expect(page.getByText("¥50/20")).toBeTruthy();
    fireEvent.click(button);
    expect(redirect).toHaveBeenCalledWith({ url: "/pages/login/index" });
    expect(addCoupon).not.toHaveBeenCalled();
    user.token = "test";
    page.rerender(<NewcomerBenefits module={data} />);
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(page.getByText("领取剩余优惠券")).toBeTruthy());
    fireEvent.click(button);
    await page.findByText("已领取");
    fireEvent.click(button);
    expect(vi.mocked(addCoupon).mock.calls).toEqual([[{ couponId: 11 }], [{ couponId: 12 }], [{ couponId: 12 }]]);
});
