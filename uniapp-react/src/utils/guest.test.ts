import { afterEach, describe, expect, it, vi } from "vitest";
import Taro, { __clearStorage, __setRequestImpl } from "../../tests/mocks/taro";
import { guestCart, guestGrant, guestPage, guestRoute } from "./guest";
import request from "./request";
import { userRegist } from "@/api/user/regist";
import { configureRequestRuntime } from "./requestRuntime";

configureRequestRuntime({
    getClientType: () => "h5", getLocaleCode: () => "zh-CN",
    handleLogin: vi.fn(), initialize: vi.fn()
});

describe("游客购物权限", () => {
    afterEach(() => { __clearStorage(); __setRequestImpl(null); });
    it("查单无需登录，购物会话不授予付款或会员权限", () => {
        expect(guestPage("/pages/order/guestOrders")).toBe(true);
        expect(guestPage("/pages/order/check")).toBe(false);
        Taro.setStorageSync("nt.guest.cart", "cart");
        expect(guestPage("/pages/order/check")).toBe(true);
        expect(guestPage("/pages/address/list")).toBe(true);
        expect(guestPage("/pages/order/pay")).toBe(false);
        expect(guestPage("/pages/user/order/list")).toBe(false);
        expect(guestRoute("user/user/detail")).toBe("");
        expect(guestRoute("order/pay/index?id=123")).toBe("pay");
    });

    it("并发加购只创建一次会话，支付改用下单授权，登录后恢复原接口", async () => {
        const send = vi.fn(opts => {
            const data = opts.url.endsWith("/session") ? "cart-token" :
                opts.url.endsWith("/submit") ? { guestGrant: "order-token" } : {};
            opts.success({ statusCode: 200, data: { code: 0, data } });
            return { abort() {} };
        });
        __setRequestImpl(send);
        const add = () => request<any>({ url: "cart/cart/addToCart", method: "post", data: { id: 1 } });
        await Promise.all([add(), add()]);
        expect(send).toHaveBeenCalledTimes(3);
        expect(guestCart()).toBe("cart-token");
        expect(send.mock.calls[1][0].url).toContain("/guest/cart/cart/addToCart");
        expect(send.mock.calls[1][0].header.Authorization).toBe("Guest cart-token");
        await request<any>({ url: "order/check/submit", method: "post", data: { guest: { password: "123456" } } });
        expect(guestGrant()).toBe("order-token");
        await request<any>({ url: "order/pay/index?id=123" });
        expect(send.mock.calls[4][0].header.Authorization).toBe("Guest order-token");
        Taro.setStorageSync("token", "member-token");
        await add();
        expect(send.mock.calls[5][0].url).not.toContain("/guest/");
        expect(send.mock.calls[5][0].header.Authorization).toBe("Bearer member-token");
    });

    it("过期购物车只重试加购，提交订单不会自动重放", async () => {
        Taro.setStorageSync("nt.guest.cart", "expired");
        const send = vi.fn(opts => {
            const data = opts.header.Authorization === "Guest expired"
                ? { code: 4101 }
                : { code: 0, data: opts.url.endsWith("/session") ? "new" : {} };
            opts.success({ statusCode: 200, data });
            return { abort() {} };
        });
        __setRequestImpl(send);
        await request<any>({ url: "cart/cart/addToCart", method: "post" });
        expect(guestCart()).toBe("new");
        expect(send.mock.calls[2][0].header.Authorization).toBe("Guest new");
        Taro.setStorageSync("nt.guest.cart", "expired");
        await expect(request<any>({ url: "order/check/submit", method: "post" })).rejects.toMatchObject({ code: 4101 });
        expect(send).toHaveBeenCalledTimes(4);
        expect(guestCart()).toBe("");
    });

    it("注册只携带订单授权，不传购物车会话", async () => {
        Taro.setStorageSync("nt.guest.cart", "cart-token");
        Taro.setStorageSync("nt.guest.grant", "order-token");
        const send = vi.fn(opts => {
            opts.success({ statusCode: 200, data: { code: 0, data: 3 } });
            return { abort() {} };
        });
        __setRequestImpl(send);
        await userRegist({ email: "guest@example.com" });
        expect(send.mock.calls[0][0].data).toEqual({ email: "guest@example.com", guestGrant: "order-token" });
    });

    it("关闭游客购买后空购物车仍显示登录引导", async () => {
        __setRequestImpl(opts => {
            opts.success({ statusCode: 200, data: { code: 0, data: false } });
            return { abort() {} };
        });
        await expect(request<any>({ url: "cart/cart/list", noSkipLogin: true })).rejects.toMatchObject({ code: 401 });
        expect(guestCart()).toBe("");
    });
});
