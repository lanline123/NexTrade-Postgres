import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SkuPromotion } from "@/types/product/product";
import { redirect } from "@/utils";
import { activityCard } from "./ActivityCard";

vi.mock("@tarojs/components", () => ({ View: "div", Text: "span" }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
afterEach(cleanup);

const promotions = [
    { type: 2, promotionName: "购物券" },
    { type: 8, promotionName: "抽奖送好礼" }
] as SkuPromotion[];

it("无活动或仅有优惠券时不占用布局，抽奖单独显示标签", () => {
    expect(activityCard({ promotions: [] })).toBeNull();
    expect(activityCard({ promotions: promotions.slice(0, 1) })).toBeNull();
    const view = render(activityCard({ promotions }));
    expect(view.container.querySelector(".pd-activity-line")).toBeNull();
    expect(screen.getByText("下单抽奖")).toBeTruthy();
    expect(screen.queryByText("购物券")).toBeNull();
});

it("换新、三行摘要和补充标签各自展示，换新按钮与查看活动分开响应", () => {
    const onOpen = vi.fn();
    const notes = [
        { label: "分期免息", title: "最高享3期免息" },
        { label: "活动规则", title: "手机系列活动规则" },
        { label: "以旧换新", title: "以旧换新补贴说明" },
        { label: "成长值", title: "下单享成长值" },
        { label: "签收提示", title: "请当面验货" }
    ];
    const view = render(activityCard({
        promotions, notes, banner: "trade", onOpen,
        config: { styles: { trade: { label: "换新补贴", note: "按机型估价", tradeService: "享上门服务",
            action: "link", target: { link: "/pages/trade/index", title: "换新" } } } }
    }));
    expect(view.container.querySelectorAll(".pd-activity-line")).toHaveLength(3);
    expect(screen.getByText("以旧换新补贴说明")).toBeTruthy();
    expect(view.container.querySelector(".pd-activity-tags")?.textContent).toBe("下单抽奖成长值签收提示");
    fireEvent.click(screen.getByText("立即换新"));
    expect(redirect).toHaveBeenCalledWith({ url: "/pages/trade/index" });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("签收提示"));
    expect(onOpen).toHaveBeenCalledOnce();
});

it("单条活动显示会员限制，分期不产生换新卡", () => {
    const restricted = [{ type: 3, promotionName: "满200减50", canJoin: false, restrictTip: "限金卡会员" }] as SkuPromotion[];
    const view = render(activityCard({ promotions: restricted, banner: "finance", config: { styles: { finance: { label: "3期免息" } } } }));
    expect(screen.getByText("分期免息")).toBeTruthy();
    expect(screen.getByText("限金卡会员")).toBeTruthy();
    expect(screen.queryByText("满200减50")).toBeNull();
    expect(view.container.querySelector(".pd-trade-in")).toBeNull();
});
