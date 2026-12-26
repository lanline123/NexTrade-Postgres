import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/tabbar", () => ({
    getMobileNav: vi.fn()
}));

import { getMobileNav } from "@/api/tabbar";
import { useTabbarStore } from "../tabbar";
import { rpxToDevicePx } from "@/components/modules";

/**
 * 等价迁移自旧 store/__tests__/tabbarHeight.test.ts
 * （describe「底部导航高度与图标文字同步缩放」，旧版 Pinia+Vue）。
 * React 版状态层换成 Zustand：高度口径仍为 TABBAR_HEIGHT_RPX 经
 * rpxToDevicePx 按窗口宽（桩为 375）换算；导航数据拉取失败时
 * 回落默认四项（首页/分类/购物车/我的），成功时按新结构映射。
 */
describe("底部导航高度与数据回落（Zustand 版）", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useTabbarStore.setState({ tabbarListDefault: [], currRoute: "" });
    });

    it("tabbarHeightNum 按 rpx→px 换算（375 宽）", () => {
        const state = useTabbarStore.getState();
        expect(state.tabbarHeightNum).toBeCloseTo(rpxToDevicePx(120, 375), 5);
        expect(state.tabbarHeightNum).toBeGreaterThan(0);
    });

    it("setCurrRoute 同步当前路由（供 pageMixin/tabbar 高亮）", () => {
        useTabbarStore.getState().setCurrRoute("/pages/cart/index");
        // 归一化后恒为无前导斜杠的 pages/... 形式（tabbar 派生匹配时再补 /）
        expect(useTabbarStore.getState().currRoute).toBe("pages/cart/index");
    });

    it("setCurrRoute 剥掉 H5 basename 前缀与 stamp 查询串", () => {
        useTabbarStore.getState().setCurrRoute("/mobile/pages/index/index?stamp=AA");
        expect(useTabbarStore.getState().currRoute).toBe("pages/index/index");
    });

    it("导航接口失败时回落默认四项", async () => {
        (getMobileNav as any).mockRejectedValue(new Error("offline"));
        await useTabbarStore.getState().getTabbarList();
        const list = useTabbarStore.getState().tabbarListDefault;
        expect(list.length).toBe(4);
        expect(list.map((i: any) => i.link)).toEqual([
            "/pages/index/index",
            "/pages/productCate/index",
            "/pages/cart/index",
            "/pages/member/index"
        ]);
    });

    it("导航接口成功时按 picLink/picThumb/picTitle 映射", async () => {
        (getMobileNav as any).mockResolvedValue({
            navList: [{ picLink: "/pages/index/index", picThumb: "a.png", picActiveThumb: "b.png", picTitle: "首页" }],
            enableAnimation: 1
        });
        await useTabbarStore.getState().getTabbarList();
        const state = useTabbarStore.getState();
        // 存量数据无扫码字段 → 归一为普通链接（我方新增字段缺省口径）
        expect(state.tabbarListDefault).toEqual([
            { link: "/pages/index/index", image: "a.png", activeImage: "b.png", text: "首页", entryType: "link", qrType: "wecom", qrImage: "" }
        ]);
        expect(state.tabbarEnableAnimation).toBe(true);
    });

    it("扫码入口项透传 entryType/qrType/qrImage（我方新增）", async () => {
        (getMobileNav as any).mockResolvedValue({
            navList: [
                { picLink: "/pages/index/index", picThumb: "a.png", picActiveThumb: "b.png", picTitle: "首页" },
                {
                    picLink: { link: "" },
                    picThumb: "qr.png",
                    picActiveThumb: "qr.png",
                    picTitle: "联系我们",
                    entryType: "qrcode",
                    qrType: "official",
                    qrImage: "https://example.com/gzh.png"
                }
            ]
        });
        await useTabbarStore.getState().getTabbarList();
        const list = useTabbarStore.getState().tabbarListDefault;
        expect(list[1]).toEqual({
            link: { link: "" },
            image: "qr.png",
            activeImage: "qr.png",
            text: "联系我们",
            entryType: "qrcode",
            qrType: "official",
            qrImage: "https://example.com/gzh.png"
        });
    });
});

it("仅 H5 按配置开启 AI 悬浮栏，旧配置恢复经典尺寸并清空头像", async () => {
    vi.stubEnv("TARO_ENV", "h5");
    try {
        const load = useTabbarStore.getState().getTabbarList;
        const navList = [{ picLink: { link: "cart" }, picUrl: "cart.png", picTitle: "购物车" }];
        const config = { navList, navStyle: "aiFloating", aiAvatar: "bot.png" };
        vi.mocked(getMobileNav).mockResolvedValueOnce({ data: JSON.stringify(config) } as any);
        await load();
        expect(useTabbarStore.getState()).toMatchObject({
            floating: true, aiAvatar: "bot.png", tabbarHeightNum: 72,
            tabbarListDefault: [{ link: { path: "base", link: "cart" }, image: "cart.png", activeImage: "cart.png" }]
        });
        vi.mocked(getMobileNav).mockResolvedValueOnce({ navList } as any);
        await load();
        expect(useTabbarStore.getState()).toMatchObject({ floating: false, aiAvatar: "", tabbarHeightNum: 60 });
        vi.stubEnv("TARO_ENV", "weapp");
        vi.mocked(getMobileNav).mockResolvedValueOnce(config as any);
        await load();
        expect(useTabbarStore.getState().floating).toBe(false);
    } finally {
        vi.unstubAllEnvs();
    }
});
