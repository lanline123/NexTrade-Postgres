import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activityTime, bannerKind, bannerStyle, timerParts, type PriceBanners } from "../../../../shared/product-detail/priceBanner";
import PriceBanner from "./PriceBanner";

vi.mock("@tarojs/components", () => ({ View: "div", Text: "span" }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/components/format-price/FormatPrice", () => ({ default: ({ priceData }: { priceData: number }) => <span>¥{priceData}</span> }));

afterEach(() => { cleanup(); vi.useRealTimers(); });

const config: PriceBanners = { regular: "subsidy", enabled: { group: true, flash: true, discount: true } };
const props = { id: 2, price: 159, original: 199, config, children: "原价格区" };

describe("商品价格栏", () => {
    it("预售优先，切换规格按分拆款，全款显示发货安排", () => {
        const view = render(<PriceBanner {...props} group={{ grouponPrice: 99 }} presale={{ saleMode: 2, depositAmount: 31.8 }} />);
        expect(view.container.textContent).toContain("定金预售¥159¥199定金¥31.80+尾款¥127.20");
        view.rerender(<PriceBanner {...props} price="88.88" presale={{ saleMode: 2, depositAmount: 10.01 }} />);
        expect(view.container.textContent).toContain("尾款¥78.87");
        view.rerender(<PriceBanner {...props} presale={{ saleMode: 1 }} deliveryText="付全款2天后发货" />);
        expect(view.container.textContent).toContain("全款预售¥159¥199下单付全款付全款2天后发货");
        expect(view.container.textContent).not.toContain("尾款");
    });

    it("两个预售样式独立开关、限定商品，定金无效时回退", () => {
        const cfg: PriceBanners = { enabled: { fullPresale: false }, styles: { depositPresale: { limited: true, productIds: "2", label: "新品预订" } } };
        expect(bannerKind(cfg, 2, "fullPresale")).toBeUndefined();
        expect(bannerKind(cfg, 12, "depositPresale")).toBeUndefined();
        const view = render(<PriceBanner {...props} config={cfg} presale={{ saleMode: 2, depositAmount: 50 }} />);
        expect(view.container.textContent).toContain("新品预订");
        view.rerender(<PriceBanner {...props} config={cfg} presale={{ saleMode: 2, depositAmount: 159 }} />);
        expect(view.container.textContent).toBe("原价格区");
    });

    it("旧配置和未开启的活动继续走原组件，不串用普通商品文案", () => {
        expect(bannerKind(undefined, 2)).toBeUndefined();
        expect(bannerKind({ regular: "trade" }, 2, "group")).toBeUndefined();
        expect(bannerKind(config, 2, "flash")).toBe("flash");
        expect(bannerKind(config, 2, "discount")).toBe("discount");
        expect(bannerKind(config, 2)).toBe("subsidy");
    });

    it("限定商品按完整 ID 匹配，空名单不等于全店", () => {
        const limited: PriceBanners = { ...config, styles: { subsidy: { limited: true, productIds: "12，31, 45" } } };
        expect(bannerKind(limited, 2)).toBeUndefined();
        expect(bannerKind(limited, 31)).toBe("subsidy");
        expect(bannerKind({ ...config, styles: { subsidy: { limited: true } } }, 2)).toBeUndefined();
        expect(bannerStyle("subsidy", { styles: { subsidy: { fontSize: 999 } } }).fontSize).toBe(34);
    });

    it("展示所选阶梯的拼团价和人数，切换规格更新，受限或缺少价格时回退", () => {
        const view = render(<PriceBanner {...props} group={{ grouponPrice: 99, currentGroupNum: 3 }} />);
        expect(view.container.textContent).toContain("3人团¥99¥199");
        expect(screen.queryByText("下单享补贴")).toBeNull();
        view.rerender(<PriceBanner {...props} group={{ grouponPrice: 109, currentGroupNum: 2 }} />);
        expect(view.container.textContent).toContain("2人团¥109");
        view.rerender(<PriceBanner {...props} group={{ grouponPrice: 109, canJoin: false }} />);
        expect(view.container.textContent).toBe("原价格区");
        view.rerender(<PriceBanner {...props} group={{}} />);
        expect(view.container.textContent).toBe("原价格区");
    });

    it("按钮复用规格和优惠入口，不展示无效划线价或无优惠的按钮", () => {
        const onSku = vi.fn(), onCoupon = vi.fn();
        const view = render(<PriceBanner {...props} original={99} onSku={onSku} config={{ ...config, styles: { subsidy: { action: "sku" } } }} />);
        fireEvent.click(screen.getByText("下单享补贴"));
        expect(onSku).toHaveBeenCalledOnce();
        expect(screen.queryByText("¥99")).toBeNull();
        const linked: PriceBanners = { ...config, styles: { subsidy: { action: "coupon", label: "去领券", showOriginal: false } } };
        view.rerender(<PriceBanner {...props} config={linked} />);
        expect(screen.queryByText("去领券")).toBeNull();
        view.rerender(<PriceBanner {...props} config={linked} onCoupon={onCoupon} />);
        fireEvent.click(screen.getByText("去领券"));
        expect(onCoupon).toHaveBeenCalledOnce();
        expect(screen.queryByText("¥199")).toBeNull();
    });

    it("预告到时恢复原价格，拼团倒计时自动切换开始和结束", () => {
        vi.useFakeTimers();
        const now = Date.now();
        const view = render(<PriceBanner {...props} config={{ regular: "launch", styles: { launch: { launchAt: now + 1000 } } }} />);
        expect(screen.getByText("开售时间")).toBeTruthy();
        act(() => { vi.advanceTimersByTime(1100); });
        expect(view.container.textContent).toBe("原价格区");
        view.rerender(<PriceBanner {...props} group={{ grouponPrice: 50, startTime: now + 2000, endTime: now + 4000 }} />);
        expect(screen.getByText("距开始")).toBeTruthy();
        act(() => { vi.advanceTimersByTime(1000); });
        expect(screen.getByText("距结束")).toBeTruthy();
        act(() => { vi.advanceTimersByTime(2000); });
        expect(screen.getByText("活动已结束")).toBeTruthy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("兼容活动日期文本、秒及毫秒时间戳", () => {
        expect(activityTime("2026-12-31 10:00:00")).toBe(new Date(2026, 11, 31, 10).getTime());
        expect(activityTime(1700000000)).toBe(activityTime("1700000000000"));
        expect(activityTime("invalid")).toBe(0);
        expect(timerParts(90061000, 0)).toEqual({ days: 1, digits: ["01", "01", "01"] });
    });
});
