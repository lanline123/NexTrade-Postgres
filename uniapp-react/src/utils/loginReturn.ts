import Taro from "@tarojs/taro";

import { currFullPath, getTabbarPages } from "@/utils";

const home = "/pages/index/index";

// 认证流程页不是回跳目标：从注册/找回/绑定页进登录时保留此前存下的来源，无来源回首页（原版口径）
const authFlowPages = [
    "/pages/login/index",
    "/pages/login/mallAgreement",
    "/pages/oauth/callback",
    "/pages/register/index",
    "/pages/register/agreement",
    "/pages/reset/index",
    "/pages/user/bindMobilePhone/index"
];

export function loginReturnUrl(value: unknown): string {
    if (typeof value !== "string") return "";

    let url = value.trim();
    if (/^%2f/i.test(url)) {
        try {
            url = decodeURIComponent(url);
        } catch {
            return "";
        }
    }
    if (url.startsWith("/mobile/pages/")) url = url.slice("/mobile".length);
    if (url.startsWith("pages/")) url = `/${url}`;
    const path = url.split(/[?#]/)[0];
    if (!/^\/pages\/[\w/-]+$/.test(path) || authFlowPages.includes(path)) {
        return "";
    }
    // stamp 是 Taro H5 内部参数，不进回跳地址
    const [base, query = ""] = url.split("#")[0].split("?");
    const kept = query
        .split("&")
        .filter((pair) => pair && !pair.startsWith("stamp="))
        .join("&");
    return kept ? `${base}?${kept}` : base;
}

/**
 * 登录页在页面栈中的上一页即来源页（含参数）。
 * 原版靠权限拦截存目标页 + 登录 ?url= 存来源；我方大量入口直跳登录页未带 url
 * （拍卖/拼团/客服/礼品卡领取/分享门控/页头登录等），登录页统一从栈里补来源，
 * 覆盖全部入口。守卫拦截时上一页就是被拦的目标页，与存下的 URL 一致。
 */
export function loginSourceUrl(): string {
    return loginReturnUrl(currFullPath(1));
}

export function redirectAfterLogin(returnUrl?: unknown) {
    const url = loginReturnUrl(returnUrl) || loginReturnUrl(Taro.getStorageSync("URL")) || home;
    Taro.removeStorageSync("URL");
    const tabPage = getTabbarPages().includes(url.split(/[?#]/)[0]);
    const navigate = tabPage ? Taro.reLaunch({ url }) : Taro.redirectTo({ url });
    void navigate.catch(() => {
        if (url !== home) void Taro.reLaunch({ url: home }).catch(() => {});
    });
}
