import { guestRoute, guestCart, guestGrant, openCart, forgetCart, saveGrant } from "./guest";
import Taro from "@tarojs/taro";

import { t } from "@/utils/i18n";
import { KEY, aesEncrypt } from "@/utils/crypto";
import { baseUrl } from "@/utils/requestBaseUrl";
import { formatArguments } from "@/utils/requestArguments";
import { getRequestRuntime } from "@/utils/requestRuntime";
import { useMiniShopStore } from "@/store/miniShop";
import {
    getStepUpHandler,
    TWO_FACTOR_REQUIRED_CODE,
    TWO_FACTOR_STEP_UP_HEADER
} from "@/utils/twoFactorStepUp";
import { isUnavailableStatus, notifyServiceUnavailable } from "@/utils/serviceUnavailable";

export { baseUrl };

/**
 * @description 获取加密密钥
 * @returns 基于时间戳的加密密钥
 */
export const getSecret = () => {
    const currentTimeStamp = Math.floor(Date.now() / 1000);
    return aesEncrypt(currentTimeStamp, KEY);
};

export function requestHeader(customHeaders: Record<string, string> = {}): Record<string, string> {
    const runtime = getRequestRuntime();
    const headers: Record<string, string> = {
        Authorization: "Bearer " + (Taro.getStorageSync("token") ? Taro.getStorageSync("token") : null),
        ...customHeaders,
        "X-Client-Type": runtime.getClientType(),
        "X-Locale-Code": runtime.getLocaleCode(),
        Secret: getSecret()
    };
    // 店铺独立绑定小程序：上报自身 appid，服务端按绑定表强制店铺作用域
    // （平台小程序上报平台 appid = 平台作用域；H5/App 无 appid 不带此头）
    const miniAppId = useMiniShopStore.getState().appId;
    if (miniAppId) {
        headers["X-Mini-App-Id"] = miniAppId;
    }
    return headers;
}

/**
 * 请求配置接口
 */
interface RequestConfig {
    /** 请求URL */
    url: string;
    /** 请求方法 */
    method?: "GET" | "POST" | "post" | "get";
    /** POST请求体数据 */
    data?: any;
    /** GET请求参数 */
    params?: any;
    /** 自定义请求头 */
    header?: any;
    /** 401时是否跳过登录跳转 */
    noSkipLogin?: boolean;
    /** API前缀 */
    prefix?: string;
    /** 是否取消前一个相同key的请求 */
    cancelPrevious?: boolean;
    /** 请求唯一标识，用于取消请求 */
    requestKey?: string;
    /** 内部：双因素 step-up 已重试过，避免循环弹窗 */
    twoFactorRetried?: boolean;
    guestRetried?: boolean;
}

/**
 * 响应数据结构
 */
interface ResponseData {
    code?: number;
    message: string;
    data: any;
}

/** 存储活跃的请求任务，用于请求取消 */
const activeRequests: Map<string, Taro.RequestTask<any>> = new Map();

let isIniting = false;

/**
 * @description 设置初始化状态
 * @param value 是否正在初始化
 */
export const setIsInit = (value: boolean) => {
    isIniting = value;
};

/**
 * @description 发送网络请求
 * @param config 请求配置
 * @returns Promise，解析为响应数据
 * @throws 错误信息，如请求失败、未登录(401)等
 */
export default function request<T extends ResponseData>(config: RequestConfig): Promise<T["data"]> {
    const runtime = getRequestRuntime();
    config.noSkipLogin = config.noSkipLogin || false;
    const method = (config.method || "GET").toUpperCase();
    const prefix = config.prefix || process.env.TARO_APP_API_PREFIX || "/api/";
    const path = config.url.split("?")[0];
    const scope = !config.prefix && !Taro.getStorageSync("token") ? guestRoute(path) : "";
    const guestToken = scope === "cart" ? guestCart() : scope === "pay" ? guestGrant() : "";
    if (scope === "cart" && !guestToken) {
        if (path === "cart/cart/getCount") return Promise.resolve(0 as T["data"]);
        if (path === "cart/cart/list") {
            return request<any>({ url: "guest/enabled" }).then(enabled => {
                if (!enabled) throw { code: 401, message: t("请登录") };
                return { cartList: [], total: { totalCount: 0, checkedCount: 0 } } as T["data"];
            });
        }
        if (path === "cart/cart/addToCart") {
            return openCart(() => request<any>({ url: "guest/session", method: "post" })).then(
                () => request<T>(config),
                err => {
                    if ((err?.msg || err?.message) === "请先登录" && !config.noSkipLogin) runtime.handleLogin();
                    throw { ...err, message: err?.msg || err?.message };
                }
            );
        }
    }
    const url = baseUrl + prefix + (guestToken ? "guest/" : "") + config.url;
    const header = requestHeader(config.header);
    if (guestToken) header.Authorization = "Guest " + guestToken;
    const data = method === "GET" ? formatArguments(config.params) : config.data;

    if (config.cancelPrevious && config.requestKey) {
        const previousRequest = activeRequests.get(config.requestKey);
        if (previousRequest) {
            previousRequest.abort();
            activeRequests.delete(config.requestKey);
        }
    }

    return new Promise<T["data"]>((resolve, reject) => {
        const requestTask = Taro.request({
            url,
            method: method as "GET" | "POST",
            data,
            header,
            success: (response) => {
                if (config.requestKey) {
                    activeRequests.delete(config.requestKey);
                }
                // 服务不可达（网关 502/503/504）：整页提示，业务错误不走这里
                if (isUnavailableStatus(response.statusCode)) {
                    notifyServiceUnavailable();
                    reject({ code: response.statusCode, message: t("服务暂时不可用"), data: null });
                    return;
                }
                const data = response.data as T;
                if (guestToken && scope === "cart" && data.code === 4101) {
                    forgetCart();
                    if (!config.guestRetried && ["cart/cart/addToCart", "cart/cart/list"].includes(path)) {
                        resolve(request<T>({ ...config, guestRetried: true }));
                        return;
                    }
                }
                if (guestToken && data.code === 0 && path === "order/check/submit" && data.data?.guestGrant) {
                    saveGrant(data.data.guestGrant);
                }
                if (guestToken && scope === "cart" && data.code !== 0 && data.message === "请先登录") {
                    if (!config.noSkipLogin) runtime.handleLogin();
                    reject({ code: 401, message: t("请登录") });
                    return;
                }
                // 双因素 step-up（原版有 · v6.0.1）：5010 时弹窗收集验证码，
                // 换取单次凭证后带头重试原请求一次；取消则按原错误拒绝。
                if (
                    data.code === TWO_FACTOR_REQUIRED_CODE &&
                    !config.twoFactorRetried &&
                    getStepUpHandler()
                ) {
                    void (async () => {
                        try {
                            const input = await getStepUpHandler()!();
                            if (!input) {
                                reject(data);
                                return;
                            }
                            const stepUp = await request<any>({
                                url: "user/user/twoFactor/stepUp",
                                method: "post",
                                data: { code: input.code, codeType: input.codeType },
                                twoFactorRetried: true
                            });
                            const retried = await request<T>({
                                ...config,
                                header: {
                                    ...(config.header || {}),
                                    [TWO_FACTOR_STEP_UP_HEADER]: stepUp.stepUpToken
                                },
                                twoFactorRetried: true
                            });
                            resolve(retried as T["data"]);
                        } catch (error) {
                            reject(error);
                        }
                    })();
                    return;
                }
                if (data.code !== 0) {
                    if (data.code === 401 && !config.noSkipLogin) {
                        runtime.handleLogin();

                        if (!isIniting) {
                            setIsInit(true);
                            void runtime.initialize();
                        }

                        reject({ message: t("请登录") });
                        return;
                    }
                    reject(data);
                } else {
                    resolve(data.data);
                }
            },
            fail: (err) => {
                if (config.requestKey) {
                    activeRequests.delete(config.requestKey);
                }
                if (err && err.errMsg && err.errMsg.indexOf("abort") !== -1) {
                    reject({ code: -1, message: t("请求已取消"), data: null });
                } else {
                    // 网络失败 / 超时：服务不可达，整页提示
                    notifyServiceUnavailable();
                    reject(err);
                }
            }
        }) as unknown as Taro.RequestTask<any>;

        if (config.requestKey) {
            activeRequests.set(config.requestKey, requestTask);
        }
    });
}

/**
 * @description 取消指定请求
 * @param requestKey 请求唯一标识
 * @returns 是否成功取消
 */
export function abortRequest(requestKey: string): boolean {
    const request = activeRequests.get(requestKey);
    if (request) {
        request.abort();
        activeRequests.delete(requestKey);
        return true;
    }
    return false;
}

/**
 * @description 取消所有进行中的请求
 */
export function abortAllRequests(): void {
    activeRequests.forEach((request) => request.abort());
    activeRequests.clear();
}
