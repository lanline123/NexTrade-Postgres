import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Taro from "@tarojs/taro";
import { getHomeCoupon, getHomeGrouponList, getHomeSeckill, getWechatLiveRoomList } from "@/api/home/home";
import { getProductsList } from "@/api/common";
import { getConversation } from "@/api/videoNumber/videoNumber";
import { shopCollection } from "@/api/shop/shop";
import { redirect } from "@/utils";
import Coupon from "./coupon";
import Groupon from "./groupon";
import Live from "./live";
import Seckill from "./seckill";
import Seckill2 from "./seckill2";
import ShopInfo from "./shopInfo";
import VideoNumber from "./videoNumber";
import { promotionConfig } from "./promotionConfig";

vi.mock("@tarojs/components", async () => {
    const { forwardRef } = await import("react");
    const View = forwardRef<HTMLDivElement, any>(({ children, className, style, onClick, id }, ref) => (
        <div
            ref={ref}
            id={id}
            className={className}
            data-css={typeof style === "string" ? style : undefined}
            style={typeof style === "object" ? style : undefined}
            onClick={onClick}
        >
            {children}
        </div>
    ));
    return {
        View,
        SwiperItem: View,
        Text: ({ children, className }: any) => <span className={className}>{children}</span>,
        Image: ({ src, className }: any) => <img className={className} src={src} />,
        Input: (props: any) => <input {...props} />,
        Swiper: ({ children, style, circular, autoplay }: any) => (
            <div data-testid="swiper" style={style} data-circular={String(circular)} data-autoplay={String(autoplay)}>
                {children}
            </div>
        )
    };
});
vi.mock("@tarojs/taro", () => ({
    default: {
        navigateTo: vi.fn().mockResolvedValue({}),
        showToast: vi.fn(),
        showModal: vi.fn(),
        getSystemInfoSync: () => ({ windowWidth: 375 }),
        getWindowInfo: () => ({ windowWidth: 375 }),
        onWindowResize: vi.fn(),
        offWindowResize: vi.fn()
    }
}));
vi.mock("@/api/home/home", () => ({
    getHomeCoupon: vi.fn(),
    getHomeGrouponList: vi.fn(),
    getHomeSeckill: vi.fn(),
    getWechatLiveRoomList: vi.fn()
}));
vi.mock("@/api/videoNumber/videoNumber", () => ({ getConversation: vi.fn() }));
vi.mock("@/api/common", () => ({ getProductsList: vi.fn() }));
vi.mock("@/api/shop/shop", () => ({ shopCollection: vi.fn() }));
vi.mock("@/utils", () => ({
    redirect: vi.fn(),
    getElementRect: vi.fn(async () => [])
}));
vi.mock("@/utils/format", () => ({
    imageFormat: (value: string) => value,
    pickPic: (item: any) => item?.picUrl || item?.picThumb || "",
    productImage: (item: any) => item?.picUrl || item?.picThumb || "",
    urlFormat: (value: any) => (typeof value === "string" ? value : value?.path ?? "")
}));
vi.mock("@/utils/i18n", () => ({
    t: (value: string, params?: Record<string, any>) =>
        value.replace(/\{(\d+)\}/g, (_, index) => String(params?.[index] ?? ""))
}));
vi.mock("@/utils/inlineRpxH5", () => ({ convertInlineRpx: (value: string) => value }));
vi.mock("@/hooks/useProductStyle", () => ({ useProductStyle: () => ({ styleMap: {} }) }));
vi.mock("@/store/config", () => ({ useConfigStore: (selector: any) => selector({ buyStyle: 1 }) }));
vi.mock("@/utils/buyStyle", () => ({
    resolveH5BuyBtnStyle: (style: any) => ({ style: Number(style) === -1 ? 1 : Number(style) || 1 })
}));
vi.mock("@/utils/b2bPrice", () => ({ isShowB2bPriceText: () => false }));
vi.mock("@/components/SwiperDots", () => ({ default: ({ count }: any) => <span data-testid="dots">{count}</span> }));
vi.mock("@/components/tig/tig-image/TigImage", () => ({
    default: ({ src, className }: any) => <img className={className} data-tig="1" src={src} />
}));
vi.mock("@/components/format-price/FormatPrice", () => ({
    default: ({ priceData, displayPrice }: any) => <span data-price={String(priceData)}>{displayPrice ? `￥${priceData}` : "price"}</span>
}));
vi.mock("@/components/shop-label-chips/ShopLabelChips", () => ({ default: () => null }));
vi.mock("@/pages/customPage/modules/commonTitle/index", () => ({
    default: ({ module }: any) => (Number(module?.showTitle) === 1 ? <div data-testid="common-title">{module.titleText}</div> : null)
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

const future = "2099-01-01 00:00:00";
const groupItem = (productId: number, name: string, endTime = future) => ({
    productId,
    productName: name,
    minGrouponPrice: 19,
    productPrice: 29,
    endTime,
    groupNum: '[{"groupNum":3},{"groupNum":5}]',
    picUrl: "https://example.org/item.svg"
});

describe("promotionConfig", () => {
    it("归一 JSON 字符串布尔", () => {
        expect(promotionConfig("coupon", { showTitle: "true", colorStyle: "2" })).toMatchObject({
            showTitle: 1,
            colorStyle: 2
        });
        expect(promotionConfig("coupon", { showTitle: "false" }).showTitle).toBe(0);
    });

    it("归一化字符串开关、非法列数和缺失配置，且不修改输入对象", () => {
        const input = {
            style: "7",
            showName: "0",
            showPrice: "0",
            goodsNamePadding: "bad",
            title: null,
            grouponActivityItem: { grouponPromotionId: "0" }
        };
        const module = promotionConfig("groupon", input);
        expect(module).toMatchObject({ style: 7, showName: 0, showPrice: 0, goodsNamePadding: 1, title: { showTitle: 0 } });
        expect(module.grouponActivityItem).toBeUndefined();
        expect(module.frame).toMatchObject({ boxPadding: 0, boxPaddingTop: 0, boxPaddingBottom: 0 });
        expect(input.style).toBe("7");
    });

    it("兼容直播、视频号、优惠券、店铺信息和秒杀2的空值", () => {
        expect(promotionConfig("live", { autoLiveNum: 99, sourceType: "bad", selectedLiveList: [null] })).toMatchObject({
            autoLiveNum: 10,
            sourceType: "auto",
            selectedLiveList: [],
            frame: { innerPadding: 12, boxRadius: 8 }
        });
        expect(promotionConfig("videoNumber", { videoNumberId: 123, videoId: 456, productImages: [null] })).toMatchObject({
            videoNumberId: "123",
            videoId: "456",
            productImages: []
        });
        expect(promotionConfig("coupon", { showTitle: "1", colorStyle: "2" })).toMatchObject({ showTitle: 1, colorStyle: 2 });
        expect(promotionConfig("shopInfo", { backgroundDefault: "bad", customPic: null })).toMatchObject({
            backgroundDefault: 1,
            customPic: {}
        });
        expect(promotionConfig("seckill2", { showPrice: "0", style: "10", title: null })).toMatchObject({
            showPrice: 0,
            style: 10,
            title: { showTitle: 0 }
        });
        expect(promotionConfig("seckill", { goodsNamePadding: 0 })).toMatchObject({ goodsNamePadding: 0 });
    });
});

describe("营销模块数据刷新", () => {
    it("优惠券切换店铺后重新请求，旧请求不会覆盖新店铺结果", async () => {
        let resolveOld!: (value: any) => void;
        vi.mocked(getHomeCoupon)
            .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
            .mockResolvedValueOnce([{ couponId: 2, couponName: "NewCoupon", couponMoney: "8", couponType: 1 }] as any);
        const module = promotionConfig("coupon", { showTitle: 1, title: "CouponTitle" });
        const ui = render(<Coupon module={module} shopId={1} />);
        expect(getHomeCoupon).toHaveBeenCalledWith(1);
        ui.rerender(<Coupon module={module} shopId={2} />);
        await ui.findByText("NewCoupon");
        await act(async () => resolveOld([{ couponId: 1, couponName: "OldCoupon", couponMoney: "5", couponType: 1 }]));
        expect(ui.queryByText("OldCoupon")).toBeNull();
        fireEvent.click(ui.getByText("NewCoupon"));
        expect(redirect).toHaveBeenCalledWith({ url: "/pages/coupon/detail?id=2&shopId=2" });
        fireEvent.click(ui.getByText("更多"));
        expect(redirect).toHaveBeenLastCalledWith({ url: "/pages/coupon/index?shopId=2" });
    });

    it("拼团按活动刷新、过滤过期商品并忽略过期响应", async () => {
        let resolveOld!: (value: any) => void;
        vi.mocked(getHomeGrouponList)
            .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
            .mockResolvedValueOnce({
                records: [groupItem(32, "GroupNew"), groupItem(33, "Expired", "2000-01-01 00:00:00")],
                total: 2
            } as any);
        const ui = render(
            <Groupon module={promotionConfig("groupon", { style: "2", grouponActivityItem: { grouponPromotionId: 1 } })} shopId={4} />
        );
        expect(getHomeGrouponList).toHaveBeenLastCalledWith(expect.objectContaining({ grouponPromotionId: 1, size: 2, shopId: 4 }));
        ui.rerender(
            <Groupon module={promotionConfig("groupon", { style: "2", grouponActivityItem: { grouponPromotionId: 2 } })} shopId={4} />
        );
        await ui.findByText("GroupNew");
        await act(async () => resolveOld({ records: [groupItem(31, "GroupOld")], total: 1 }));
        expect(ui.queryByText("GroupOld")).toBeNull();
        expect(ui.queryByText("Expired")).toBeNull();
    });

    it("拼团无有效活动时不请求，接口异常时清空旧数据", async () => {
        const ui = render(<Groupon module={promotionConfig("groupon", { grouponActivityItem: { grouponPromotionId: 0 } })} />);
        expect(getHomeGrouponList).not.toHaveBeenCalled();
        ui.unmount();
        vi.mocked(getHomeGrouponList).mockRejectedValueOnce(new Error("network"));
        const errorUi = render(
            <Groupon module={promotionConfig("groupon", { grouponActivityItem: { grouponPromotionId: 5 } })} />
        );
        await waitFor(() => expect(getHomeGrouponList).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(errorUi.container.querySelector(".goods-ad-item")).toBeNull());
    });
});

describe("直播模块", () => {
    it("auto 模式自动拉取直播间，过滤禁播并遵守数量限制", async () => {
        vi.mocked(getWechatLiveRoomList).mockResolvedValue({
            records: [
                { wechatLiveId: 1, roomId: 1, name: "LiveA", coverImg: "coverA", liveStatus: 101, productData: [51] },
                { wechatLiveId: 2, roomId: 2, name: "Blocked", liveStatus: 4 },
                { wechatLiveId: 3, roomId: 3, name: "LiveB", thumbImg: "thumbB", liveStatus: 102 }
            ],
            total: 3
        } as any);
        vi.mocked(getProductsList).mockResolvedValue({ records: [{ productId: 51, picThumb: "goods51" }] } as any);
        const ui = render(<Live module={promotionConfig("live", { sourceType: "auto", autoLiveNum: 1 })} />);
        await ui.findByText("LiveA");
        await waitFor(() => expect(ui.container.querySelector('img[src="goods51"]')).toBeTruthy());
        expect(getWechatLiveRoomList).toHaveBeenCalledWith({ page: 1, size: 10, keyword: "" });
        expect(getProductsList).toHaveBeenCalledWith({ page: 1, ids: "51", size: 1 });
        expect(ui.queryByText("Blocked")).toBeNull();
        expect(ui.queryByText("LiveB")).toBeNull();
        expect(ui.container.querySelector("img")?.getAttribute("src")).toBe("coverA");
        ui.rerender(<Live module={promotionConfig("live", { sourceType: "auto", autoLiveNum: 2 })} />);
        await ui.findByText("LiveB");
        expect(getWechatLiveRoomList).toHaveBeenCalledTimes(1);
    });

    it("manual 模式不请求接口，异常自动模式显示空态", async () => {
        const manual = render(
            <Live
                module={promotionConfig("live", {
                    sourceType: "manual",
                    selectedLiveList: [{ roomId: 8, name: "ManualLive", coverImg: "manualCover", liveStatus: 101 }]
                })}
            />
        );
        expect(manual.getByText("ManualLive")).toBeTruthy();
        expect(getWechatLiveRoomList).not.toHaveBeenCalled();
        manual.unmount();
        vi.mocked(getWechatLiveRoomList).mockRejectedValueOnce(new Error("network"));
        const auto = render(<Live module={promotionConfig("live", { sourceType: "auto" })} />);
        await auto.findByText("暂无可展示直播间");
    });
});

describe("秒杀与商品详情配置", () => {
    it("秒杀四种模板都能渲染活动数据且倒计时保持横向数字节点", async () => {
        vi.mocked(getHomeSeckill).mockResolvedValue({
            list: [
                {
                    productId: 42,
                    productName: "FlatSeckill",
                    seckillPrice: 88,
                    seckillEndTime: 4102444800,
                    picUrl: "pic"
                }
            ],
            total: 1
        } as any);
        for (const style of [1, 2, 5, 6]) {
            const ui = render(<Seckill module={promotionConfig("seckill", { style: String(style) })} />);
            await ui.findByText("FlatSeckill");
            const root = ui.container.querySelector(`.decorate-seckill.ad-style__${style}`);
            expect(root).toBeTruthy();
            const countdown = root?.querySelector(".tig-countdown");
            expect(countdown).toBeTruthy();
            expect(countdown?.querySelectorAll(".uni-countdown__number")).toHaveLength(4);
            expect(countdown?.querySelectorAll(".tig-countdown__splitor")).toHaveLength(3);
            ui.unmount();
        }
    });

    it("秒杀切换店铺重新请求，过滤无效商品并按字符串开关隐藏名称价格", async () => {
        vi.mocked(getHomeSeckill).mockResolvedValue({
            records: [
                { productId: 41, productName: "SeckillOne", seckillPrice: 9, picUrl: "pic" },
                { productId: 0, productName: "Invalid" }
            ],
            total: 2
        } as any);
        const module = promotionConfig("seckill", { style: "2", showName: "0", showPrice: "0" });
        const ui = render(<Seckill module={module} shopId={5} />);
        await waitFor(() => expect(getHomeSeckill).toHaveBeenCalledWith(5));
        await waitFor(() => expect(ui.container.querySelectorAll(".goods-ad-item")).toHaveLength(1));
        expect(ui.queryByText("SeckillOne")).toBeNull();
        expect(ui.queryByText("Invalid")).toBeNull();
        ui.rerender(<Seckill module={module} shopId={6} />);
        await waitFor(() => expect(getHomeSeckill).toHaveBeenLastCalledWith(6));
    });

    it("秒杀2兼容 picThumb、非法价格和 showPrice=0，不因接口异常报错", async () => {
        vi.mocked(getHomeSeckill).mockResolvedValue({
            records: [
                { productId: 51, productName: "SecondSeckill", seckillPrice: 8, marketPrice: 0, picThumb: "thumb" }
            ],
            total: 1
        } as any);
        const ui = render(<Seckill2 module={promotionConfig("seckill2", { style: "10", showName: "1", showPrice: "1" })} />);
        await ui.findByText("SecondSeckill");
        expect(ui.container.querySelector("img")?.getAttribute("src")).toBe("thumb");
        expect(ui.getByText("优惠0%")).toBeTruthy();
        expect(ui.getByText("￥8")).toBeTruthy();
        ui.rerender(<Seckill2 module={promotionConfig("seckill2", { style: "10", showName: "1", showPrice: "0" })} />);
        expect(ui.queryByText("￥8")).toBeNull();
    });
});

describe("店铺信息与视频号", () => {
    it("店铺信息背景兜底、导航参数正确，收藏请求防重复", async () => {
        vi.mocked(shopCollection).mockResolvedValue({} as any);
        const ui = render(
            <ShopInfo
                module={promotionConfig("shopInfo", { backgroundDefault: 99, customPic: null })}
                shopInfo={{ shopId: 12, shopTitle: "TestShop", productCount: 2, newProductCount: 1, collectShop: false } as any}
            />
        );
        expect(ui.container.querySelector(".cap-store-banner__cover")?.getAttribute("data-css")).toContain("/static/mini/bg/1.jpg");
        fireEvent.click(ui.getByText("商品"));
        expect(Taro.navigateTo).toHaveBeenCalledWith({ url: "/pages/search/result?shopId=12" });
        fireEvent.click(ui.getByText("收藏"));
        fireEvent.click(ui.getByText("收藏"));
        await waitFor(() => expect(shopCollection).toHaveBeenCalledTimes(1));
        ui.rerender(
            <ShopInfo
                module={promotionConfig("shopInfo", { backgroundDefault: 0, customPic: { picThumb: "custom-cover" } })}
                shopInfo={{ shopId: 12, shopTitle: "TestShop", collectShop: true } as any}
            />
        );
        expect(ui.container.querySelector(".cap-store-banner__cover")?.getAttribute("data-css")).toContain("custom-cover");
    });

    it("视频号兼容数字ID，切换ID时忽略迟到响应并清空空配置", async () => {
        let resolveOld!: (value: any) => void;
        vi.mocked(getConversation)
            .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
            .mockResolvedValueOnce({ nickname: "Second", description: "SecondDesc" });
        const module = promotionConfig("videoNumber", {
            contentType: "live",
            videoNumberId: 123,
            videoId: 456,
            liveTitle: "LiveTitle"
        });
        const ui = render(<VideoNumber module={module} />);
        expect(getConversation).toHaveBeenCalledWith("123");
        ui.rerender(
            <VideoNumber
                module={promotionConfig("videoNumber", {
                    contentType: "live",
                    videoNumberId: "999",
                    videoId: "456",
                    liveTitle: "LiveTitle"
                })}
            />
        );
        await ui.findByText("SecondDesc");
        await act(async () => resolveOld({ nickname: "First", description: "FirstDesc" }));
        expect(ui.queryByText("FirstDesc")).toBeNull();
        expect(ui.getByText("SecondDesc")).toBeTruthy();
        ui.rerender(
            <VideoNumber
                module={promotionConfig("videoNumber", {
                    contentType: "live",
                    videoNumberId: "",
                    productImages: null
                })}
            />
        );
        await waitFor(() => expect(ui.queryByText("SecondDesc")).toBeNull());
        expect(ui.getByText("去观看")).toBeTruthy();
    });
});
