import { describe, expect, it } from "vitest";

import { resolvePcMobileUrl, shouldRedirectDesktop } from "../pcMobile";

const ORIGIN = "https://shop.recy.cc";

describe("PC 访问移动端自动跳 pcMobile", () => {
    it("移动端首页根路径跳 /pcMobile?path=/", () => {
        expect(
            resolvePcMobileUrl({ href: `${ORIGIN}/mobile/`, pathname: "/mobile/", search: "" }, ORIGIN, "")
        ).toBe(`${ORIGIN}/pcMobile?path=/`);
        expect(resolvePcMobileUrl({ href: `${ORIGIN}/mobile`, pathname: "/mobile", search: "" }, ORIGIN, "")).toBe(
            `${ORIGIN}/pcMobile?path=/`
        );
    });

    it("商品页去掉 /mobile 并把 id 查询参数带到预览壳", () => {
        expect(
            resolvePcMobileUrl(
                {
                    href: `${ORIGIN}/mobile/pages/product/index?id=1539`,
                    pathname: "/mobile/pages/product/index",
                    search: "?id=1539"
                },
                ORIGIN,
                ""
            )
        ).toBe(`${ORIGIN}/pcMobile?path=/pages/product/index&id=1539`);
    });

    it("pcDomain 运行时配置优先并去掉多余尾斜杠", () => {
        expect(
            resolvePcMobileUrl(
                { href: `${ORIGIN}/mobile/pages/cart/index`, pathname: "/mobile/pages/cart/index", search: "" },
                ORIGIN,
                "https://www.example.com///"
            )
        ).toBe("https://www.example.com/pcMobile?path=/pages/cart/index");
    });

    it("已经是根路径部署时保留原 pathname", () => {
        expect(
            resolvePcMobileUrl(
                { href: `${ORIGIN}/pages/search/result?keyword=a`, pathname: "/pages/search/result", search: "?keyword=a" },
                ORIGIN
            )
        ).toBe(`${ORIGIN}/pcMobile?path=/pages/search/result&keyword=a`);
    });

    it("清掉旧包裹参数 path/src，避免重定向套娃", () => {
        expect(
            resolvePcMobileUrl(
                { href: `${ORIGIN}/mobile/pages/cart/index`, pathname: "/mobile/pages/cart/index", search: "?src=x&path=/old&id=3" },
                ORIGIN
            )
        ).toBe(`${ORIGIN}/pcMobile?path=/pages/cart/index&id=3`);
    });

    it("聊天页白名单与 pcMobile 自身不再跳转，避免循环", () => {
        expect(
            resolvePcMobileUrl(
                { href: `${ORIGIN}/mobile/pages/im/index`, pathname: "/mobile/pages/im/index", search: "" },
                ORIGIN
            )
        ).toBeNull();
        expect(
            resolvePcMobileUrl({ href: `${ORIGIN}/pcMobile?path=/`, pathname: "/pcMobile", search: "?path=/" }, ORIGIN)
        ).toBeNull();
    });

    it("仅 H5 生产运行执行重定向，开发模式与小程序端跳过", () => {
        expect(shouldRedirectDesktop("h5", "development")).toBe(false);
        expect(shouldRedirectDesktop("weapp", "production")).toBe(false);
        expect(shouldRedirectDesktop("h5", "production")).toBe(true);
    });
});
