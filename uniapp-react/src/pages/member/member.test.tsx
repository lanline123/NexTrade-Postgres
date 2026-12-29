import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import guestAvatar from "@/components/member-avatar/guest.jpg";
import memberAvatar from "@/components/member-avatar/member.jpg";
import { redirect } from "@/utils";
import { handleLogin } from "@/utils/handleLogin";
import MemberDecorate from "./components/decorate";
import Account from "./components/decorate/account";
import AdImage from "./components/decorate/adImage";
import MyWallet from "./components/decorate/myWallet";
import OrderEntry from "./components/decorate/orderEntry";
import UserInfo from "./components/decorate/userInfo";
import UserInfo3 from "./components/decorate/userInfo3";
import { memberConfig, memberFlag, memberLinkUrl } from "./decorateConfig";

const state = vi.hoisted(() => ({
    user: {
        token: "",
        userInfo: {} as Record<string, any>,
        orderNum: {} as Record<string, any>,
        getUserInfo: vi.fn(),
        getOrderNum: vi.fn()
    },
    config: {
        defaultAvatar: "https://cdn.example.com/default.jpg",
        closeAuth: 1,
        productCommentEnabled: 1,
        canInvoice: 1,
        buyerShowEnabled: 0,
        integralName: "积分"
    },
    flags: {
        isMerchant: false,
        isO2o: false,
        isPro: false,
        isB2B: true,
        isOverseas: false
    },
    credit: { showTermPay: false }
}));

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
        Text: ({ children }: any) => <span>{children}</span>,
        Image: ({ src, className, onClick, onError }: any) => <img className={className} src={src} onClick={onClick} onError={onError} />
    };
});
vi.mock("@tarojs/taro", () => ({
    default: {
        navigateTo: vi.fn().mockResolvedValue({}),
        getStorageSync: vi.fn(() => ""),
        eventCenter: { on: vi.fn(), off: vi.fn() },
        showToast: vi.fn(),
        showModal: vi.fn()
    }
}));
vi.mock("@/store/user", () => {
    const store = Object.assign((selector: any) => selector(state.user), { getState: () => state.user });
    return { useUserStore: store };
});
vi.mock("@/store/config", () => {
    const store = Object.assign((selector: any) => selector(state.config), { getState: () => state.config });
    return { useConfigStore: store };
});
vi.mock("@/hooks/useCreditInfo", () => ({ useCreditInfo: () => state.credit }));
vi.mock("@/utils", () => ({
    redirect: vi.fn(),
    staticResource: (path: string) => path,
    isMerchant: () => state.flags.isMerchant,
    isO2o: () => state.flags.isO2o,
    isPro: () => state.flags.isPro,
    isB2B: () => state.flags.isB2B,
    isOverseas: () => state.flags.isOverseas
}));
vi.mock("@/utils/format", () => {
    const baseLinks: Record<string, string> = {
        "member/premiumMember/index": "/pages/member/premiumMember/index"
    };
    return {
        imageFormat: (value: string) => value,
        pickPic: (item: any) => item?.picUrl || item?.picThumb || "",
        productImage: (item: any) => item?.picUrl || item?.picThumb || "",
        urlFormat: (params: any) => {
            if (!params) return "";
            if (typeof params === "string") return params;
            if (params.path === "product") return `/pages/product/index?id=${params.data?.id ?? params.id ?? ""}`;
            if (params.path === "base") return baseLinks[params.link] || "";
            if (params.path === "custom") return params.appLink || "";
            if (params.path === "default") return params.link || "";
            return "";
        }
    };
});
vi.mock("@/utils/i18n", () => ({ t: (value: string) => value }));
vi.mock("@/utils/handleLogin", () => ({ handleLogin: vi.fn() }));
vi.mock("@/api/user/levelCenter", () => ({ getUserLevelList: vi.fn(async () => ({ item: [] })) }));
vi.mock("@/components/tig/tig-image/TigImage", () => ({
    default: ({ src, className, onClick }: any) => <img className={className} src={src} onClick={onClick} />
}));
vi.mock("@/components/tig/tig-upload/TigUpload", () => ({ default: ({ children }: any) => <>{children}</> }));
vi.mock("@/components/tig/tig-auth-badge/TigAuthBadge", () => ({ default: () => <span>认证</span> }));
vi.mock("@/components/format-price/FormatPrice", () => ({
    default: ({ priceData }: any) => <span>￥{priceData}</span>
}));

function resetState() {
    state.user.token = "";
    state.user.userInfo = {};
    state.user.orderNum = {};
    state.config.closeAuth = 1;
    state.config.productCommentEnabled = 1;
    state.config.canInvoice = 1;
    state.config.buyerShowEnabled = 0;
    state.config.integralName = "积分";
    state.flags.isMerchant = false;
    state.flags.isO2o = false;
    state.flags.isPro = false;
    state.flags.isB2B = true;
    state.flags.isOverseas = false;
    state.credit.showTermPay = false;
}

beforeEach(() => {
    resetState();
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("memberConfig", () => {
    it("归一化布尔值、数字布局和旧链接结构", () => {
        expect(memberFlag("0", true)).toBe(false);
        expect(memberFlag(0, true)).toBe(false);
        expect(memberFlag("1", false)).toBe(true);
        expect(memberFlag("off", true)).toBe(false);
        expect(memberFlag(undefined, false)).toBe(false);
        expect(memberFlag(true, false)).toBe(true);
        expect(memberLinkUrl({ path: "product", data: { id: 7 }, link: "product" })).toBe("/pages/product/index?id=7");
        expect(memberLinkUrl({ link: "/pages/user/profile/index" })).toBe("/pages/user/profile/index");
        expect(memberLinkUrl({ link: { link: "/pages/address/list" } })).toBe("/pages/address/list");
        expect(memberLinkUrl({ path: "base", link: "member/premiumMember/index" })).toBe("/pages/member/premiumMember/index");
    });

    it("兼容 null 数组、字符串布局和历史开关", () => {
        expect(memberConfig("orderEntry", {
            layoutStyle: "2",
            showTitle: "0",
            showAllOrders: 0,
            entryList: [null, { picTitle: "订单" }]
        })).toMatchObject({ layoutStyle: 2, showTitle: false, showAllOrders: false });
        expect(memberConfig("orderEntry", { entryList: [null, { picTitle: "订单" }] }).entryList).toHaveLength(1);
        expect(memberConfig("orderEntryV2", { cardList: null, listItems: [null], showTitle: "0", showMore: 0 })).toMatchObject({
            cardList: [],
            listItems: [],
            showTitle: false,
            showMore: false
        });
        expect(memberConfig("myWallet", { layoutStyle: "2", walletIcon: "wallet.png" })).toMatchObject({
            layoutStyle: 2,
            walletIcon: { picUrl: "wallet.png", picThumb: "wallet.png" }
        });
        expect(memberConfig("myWalletV2", { items: [null, { key: "balance", label: "余额", icon: "b.png" }] }).items).toHaveLength(1);
        expect(memberConfig("account", { accountList: [null, { picTitle: "隐藏", isShow: "0" }, { picTitle: "显示", isShow: "1" }] }).accountList)
            .toHaveLength(2);
        expect(memberConfig("account", { accountList: [null, { picTitle: "隐藏", isShow: "0" }, { picTitle: "显示", isShow: "1" }] }).accountList[0].isShow)
            .toBe(false);
    });

    it("会员模块配置兼容 JSON 字符串", () => {
        expect(memberConfig("myWallet", '{"layoutStyle":"2","balance":"12.00"}')).toMatchObject({
            layoutStyle: 2,
            balance: "12.00"
        });
    });

    it("兼容 userInfo 与 userInfo3 旧字段", () => {
        expect(memberConfig("userInfo", { signIn: null, showSignIn: false, settings: null, showSettings: true })).toMatchObject({
            signIn: { show: false },
            settings: { show: true },
            gradient: {}
        });
        expect(memberConfig("userInfo3", {
            layoutStyle: "2",
            showEditIcon: "0",
            backgroundImageShow: "0",
            memberBar: null,
            stats: { show: "0", items: null }
        })).toMatchObject({
            layoutStyle: 2,
            showEditIcon: false,
            backgroundImageShow: false,
            memberBar: { show: true },
            stats: { show: false }
        });
        expect(memberConfig("myService", { layoutStyle: "2", iconRadius: "bad", serviceList: null })).toMatchObject({
            layoutStyle: 2,
            iconRadius: 50,
            serviceList: []
        });
    });
});

describe("会员模块渲染", () => {
    it.each(["myService", "menus"])("%s 宫格允许未登录用户查单，支持替换图标和隐藏", type => {
        const renderGrid = (items: object[]) => <MemberDecorate modules={[{ type, module: type === "menus"
            ? { menuType: 2, menuList: items }
            : { layoutStyle: 2, serviceList: items }
        }] as any} />;
        const ui = render(renderGrid([]));
        fireEvent.click(ui.getByText("游客查单"));
        expect(redirect).toHaveBeenCalledWith({ url: "/pages/order/guestOrders" });
        expect(handleLogin).not.toHaveBeenCalled();
        const custom = { picTitle: "找订单", picUrl: "orders.png", picLink: "/pages/order/guestOrders" };
        ui.rerender(renderGrid([custom]));
        expect(ui.queryByText("游客查单")).toBeNull();
        expect(ui.getByText("找订单")).toBeTruthy();
        expect(ui.container.querySelector('img[src="orders.png"]')).toBeTruthy();
        ui.rerender(renderGrid([{ ...custom, isShow: 0 }]));
        expect(ui.queryByText("找订单")).toBeNull();
        expect(ui.queryByText("游客查单")).toBeNull();
    });

    it("我的服务按装修顺序展示，隐藏项不会自动补回，全部隐藏时不占位", () => {
        state.config.buyerShowEnabled = 1;
        const services = [
            { picTitle: "收货地址" }, { picTitle: "我收到的礼物", isShow: 0 },
            { picTitle: "账号管理" }, { picTitle: "我的买家秀", isShow: "false" },
            { picTitle: "游客查单", isShow: 0 }
        ];
        const page = (serviceList: typeof services) => <MemberDecorate modules={[
            { type: "myService", module: memberConfig("myService", { serviceList }) }
        ] as any} />;
        const ui = render(page(services));
        expect(Array.from(ui.container.querySelectorAll(".dec-my-service__label"), el => el.textContent)).toEqual(["收货地址", "账号管理"]);
        ui.rerender(page(services.map(item => ({ ...item, isShow: 0 }))));
        expect(ui.container.querySelector(".dec-my-service")).toBeNull();
    });

    it("11 个会员模块使用脏旧配置时都能安全渲染", () => {
        const modules = [
            { type: "userInfo", module: { signIn: null, settings: null, showSignIn: false, showSettings: true, gradient: null } },
            { type: "userInfoV2", module: {} },
            { type: "userInfo3", module: { layoutStyle: "2", stats: { show: "0", items: null }, memberBar: null, settings: null, notification: null } },
            { type: "orderEntry", module: { layoutStyle: "2", showTitle: "0", showAllOrders: "0", entryList: null } },
            { type: "orderEntryV2", module: { cardList: null, listItems: [null], showTitle: "0", showMore: "0" } },
            { type: "myWallet", module: { layoutStyle: "2", walletIcon: null } },
            { type: "myWalletV2", module: { items: [null] } },
            { type: "adImage", module: { pic: null, picLink: null } },
            { type: "myService", module: { layoutStyle: "2", iconRadius: "bad", serviceList: null } },
            { type: "account", module: { moduleTitle: null, accountList: [null, { picTitle: "账号详情", isShow: "0" }] } },
            { type: "fixedFunctionalArea", module: {} }
        ];
        for (const item of modules) item.module = memberConfig(item.type, item.module);
        const ui = render(<MemberDecorate modules={modules as any} />);
        expect(document.body.textContent).not.toContain("渲染失败");
        expect(ui.container.querySelector(".dec-user-info-v3--style2")).toBeTruthy();
        expect(ui.container.querySelector(".dec-order-entry__header")).toBeNull();
        expect(ui.container.querySelector(".dec-my-wallet--style2")).toBeTruthy();
        expect(ui.getAllByText("余额").length).toBeGreaterThan(0);
    });

    it("组件直接收到旧字符串布局和 null 数据时也安全", () => {
        const wallet = render(<MyWallet data={{ layoutStyle: "1", walletIcon: null } as any} />);
        expect(wallet.container.querySelector(".dec-my-wallet--style1")).toBeTruthy();
        wallet.unmount();
        const info3 = render(<UserInfo3 data={{ layoutStyle: "2", stats: { show: "0", items: null }, memberBar: null } as any} />);
        expect(info3.container.querySelector(".dec-user-info-v3--style2")).toBeTruthy();
        info3.unmount();
        const orders = render(<OrderEntry data={{ layoutStyle: "2", showTitle: "0", entryList: null } as any} />);
        expect(orders.container.querySelector(".dec-order-entry__header")).toBeNull();
    });

    it("旧 picLink 结构仍能跳转，空链接回退默认入口", () => {
        const ui = render(
            <AdImage data={{ pic: { picUrl: "banner.png" }, picLink: { link: "/pages/user/profile/index" } } as any} />
        );
        fireEvent.click(ui.container.querySelector(".dec-ad-image__wrapper")!);
        expect(redirect).toHaveBeenCalledWith({ url: "/pages/user/profile/index" });
        ui.unmount();

        state.user.token = "token";
        const order = render(
            <OrderEntry
                data={memberConfig("orderEntry", {
                    layoutStyle: 1,
                    entryList: [{ picTitle: "自定义", picLink: { path: "product", data: { id: 7 }, link: "product" } }]
                })}
            />
        );
        fireEvent.click(order.container.querySelector(".dec-order-entry__item")!);
        expect(redirect).toHaveBeenLastCalledWith({ url: "/pages/product/index?id=7" });
    });

    it("访客不展示缓存的照片，登录后使用独立的会员默认头像", () => {
        state.user.userInfo = { avatar: "https://cdn.example.com/previous.jpg" };
        const data = memberConfig("userInfo", {});
        const ui = render(<UserInfo data={data} />);
        const avatar = () => ui.container.querySelector(".dec-user-info__avatar-img")!;
        expect(avatar().getAttribute("src")).toBe(guestAvatar);
        fireEvent.click(avatar());
        expect(handleLogin).toHaveBeenCalledOnce();

        state.user.token = "token";
        for (const value of [undefined, "  ", state.config.defaultAvatar]) {
            state.user.userInfo = { avatar: value };
            ui.rerender(<UserInfo data={data} />);
            expect(avatar().getAttribute("src")).toBe(memberAvatar);
        }
    });

    it("自定义头像加载失败后显示会员头像，换图后恢复显示新照片", () => {
        state.user.token = "token";
        state.user.userInfo = { avatar: "https://cdn.example.com/photo.jpg" };
        const data = memberConfig("userInfo", {});
        const ui = render(<UserInfo data={data} />);
        const avatar = () => ui.container.querySelector(".dec-user-info__avatar-img")!;
        expect(avatar().getAttribute("src")).toBe(state.user.userInfo.avatar);
        fireEvent.error(avatar());
        expect(avatar().getAttribute("src")).toBe(memberAvatar);
        state.user.userInfo = { avatar: "https://cdn.example.com/new.jpg" };
        ui.rerender(<UserInfo data={data} />);
        expect(avatar().getAttribute("src")).toBe(state.user.userInfo.avatar);
    });

    it("登录态下尊重签到、设置和评价开关", () => {
        state.user.token = "token";
        state.user.userInfo = { nickname: "会员", showSign: 1 };
        const ui = render(
            <UserInfo data={memberConfig("userInfo", { signIn: { show: "0", title: "签到有礼" }, settings: { show: "0" } })} />
        );
        expect(ui.queryByText("签到有礼")).toBeNull();
        expect(ui.container.querySelector(".dec-user-info__settings")).toBeNull();
        ui.rerender(
            <UserInfo data={memberConfig("userInfo", { signIn: { show: "1", title: "签到有礼" }, settings: { show: true } })} />
        );
        expect(ui.getByText("签到有礼")).toBeTruthy();
        expect(ui.container.querySelector(".dec-user-info__settings")).toBeTruthy();
    });

    it("账号项按 isShow 过滤，空图与隐藏项不会触发异常", () => {
        const ui = render(
            <Account
                data={memberConfig("account", {
                    accountList: [
                        null,
                        { picTitle: "隐藏项", isShow: "0", picUrl: "hidden.png" },
                        { picTitle: "账号详情", isShow: "1", picLink: { link: "/pages/user/profile/index" } }
                    ]
                })}
            />
        );
        expect(ui.queryByText("隐藏项")).toBeNull();
        fireEvent.click(ui.getByText("账号详情"));
        expect(redirect).toHaveBeenCalledWith({ url: "/pages/user/profile/index" });
    });

    it("userInfo3 直接接收字符串布局并兼容关闭开关", () => {
        state.user.token = "token";
        state.user.userInfo = { nickname: "会员", mobile: "13800138000", growthPoints: 12 };
        const ui = render(
            <UserInfo3
                data={{
                    layoutStyle: "3",
                    memberBar: { show: "0" },
                    stats: { show: "0" },
                    settings: null,
                    notification: null
                } as any}
            />
        );
        expect(ui.container.querySelector(".dec-user-info-v3--style3")).toBeTruthy();
        expect(ui.getByText("138****8000")).toBeTruthy();
        expect(ui.queryByText("成长值")).toBeNull();
    });

    it("orderEntry 关闭全部订单入口时隐藏更多按钮", () => {
        state.user.token = "token";
        const ui = render(
            <OrderEntry
                data={memberConfig("orderEntry", {
                    layoutStyle: 1,
                    showTitle: true,
                    showAllOrders: false,
                    entryList: [{ picTitle: "待付款" }]
                })}
            />
        );
        expect(ui.queryByText("全部订单")).toBeNull();
        expect(ui.getByText("待付款")).toBeTruthy();
    });

    it("未登录点击订单入口会触发登录流程", async () => {
        const ui = render(
            <OrderEntry
                data={memberConfig("orderEntry", {
                    layoutStyle: 1,
                    entryList: [{ picTitle: "待付款" }]
                })}
            />
        );
        fireEvent.click(ui.container.querySelector(".dec-order-entry__item")!);
        expect(handleLogin).toHaveBeenCalled();
        await waitFor(() => expect(state.user.getOrderNum).not.toHaveBeenCalled());
    });
});
