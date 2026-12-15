import { useConfigStore } from "@/store/config";
import { useUserStore } from "@/store/user";
import { useI18nStore } from "@/store/i18n";
import { getSecret } from "@/utils/crypto";
import { TOKEN_KEY, ADMIN_TYPE_KEY, SHOP_ID_KEY } from "@/utils/storage";
import { currentFullPath } from "@/utils/index";
import { gotoServiceUnavailable, isUnavailableStatus } from "@/utils/serviceUnavailable";

export interface RequestOptions {
    url: string;
    method?: string;
    params?: Record<string, any>;
    data?: any;
    header?: Record<string, any>;
    prefix?: string;
    noSkipLogin?: boolean;
    cancelPrevious?: boolean;
    requestKey?: string;
}

// API base = location.origin（同源部署，无环境变量）
export const apiBase = typeof location !== "undefined" ? location.origin : "";

const pendingRequests = new Map<string, UniApp.RequestTask>();

// GET 参数过滤 null/空串/空对象/空数组
export function filterParams(params?: Record<string, any>): Record<string, any> {
    const result: Record<string, any> = {};
    if (typeof params === "object" && params) {
        for (const key of Object.keys(params)) {
            const value = params[key];
            if (value != null && value !== "") {
                if (typeof value === "object") {
                    if (Array.isArray(value) && value.length === 0) continue;
                    if (Object.keys(value).length === 0) continue;
                }
                result[key] = value;
            }
        }
    }
    return result;
}

function handleUnauthorized() {
    const configStore = useConfigStore();
    const userStore = useUserStore();
    if (configStore.openWechatOauth !== 1 || configStore.openWechatRegister !== 1 || (configStore.XClientType !== "miniProgram" && configStore.XClientType !== "wechat")) {
        userStore.clear();
        const current = currentFullPath();
        if (current.indexOf("login") > -1) return;
        const url = "/pages/login/index" + (current ? `?url=${encodeURIComponent(current)}` : "");
        setTimeout(() => {
            uni.navigateTo({ url });
            uni.showToast({ title: "请登录", icon: "none" });
        }, 200);
    } else {
        userStore.clear();
        userStore.setAuthType("wechatLogin");
    }
}

export function request<T = any>(options: RequestOptions): Promise<T> {
    useI18nStore();
    const configStore = useConfigStore();
    options.noSkipLogin = options.noSkipLogin || false;
    const method = (options.method || "GET").toUpperCase();
    const prefix = options.prefix || "/adminapi/";
    const url = `${apiBase}${prefix}${options.url}`;
    const header: Record<string, any> = {
        Authorization: "Bearer " + (uni.getStorageSync(TOKEN_KEY) ? uni.getStorageSync(TOKEN_KEY) : null),
        ...options.header,
        "X-Client-Type": (options.prefix || "").indexOf("/im") === 0 ? "admin" : configStore.XClientType,
        "X-ADMIN-TYPE": uni.getStorageSync(ADMIN_TYPE_KEY) || "admin",
        "X-Shop-Id": uni.getStorageSync(SHOP_ID_KEY) || 0,
        "X-Locale-Code": "",
        Secret: getSecret()
    };
    const data = method === "GET" ? filterParams(options.params) : options.data;
    if (options.cancelPrevious && options.requestKey) {
        const previous = pendingRequests.get(options.requestKey);
        if (previous) {
            previous.abort();
            pendingRequests.delete(options.requestKey);
        }
    }
    return new Promise<T>((resolve, reject) => {
        const task = uni.request({
            url,
            method: method as UniApp.RequestOptions["method"],
            data,
            header,
            success: (res: any) => {
                if (options.requestKey) pendingRequests.delete(options.requestKey);
                // 服务不可达（网关 502/503/504）：切独立提示页，业务错误不走这里
                if (isUnavailableStatus(res.statusCode)) {
                    gotoServiceUnavailable();
                    reject({ code: res.statusCode, message: "服务暂时不可用", data: null });
                    return;
                }
                const body = res.data;
                if (body.code !== 0) {
                    if (body.code === 401 && !options.noSkipLogin) {
                        handleUnauthorized();
                        reject({ message: "请登录" });
                    }
                    reject(body);
                } else {
                    resolve(body.data);
                }
            },
            fail: (err: any) => {
                if (options.requestKey) pendingRequests.delete(options.requestKey);
                if (err && err.errMsg && err.errMsg.indexOf("abort") !== -1) {
                    reject({ code: -1, message: "请求已取消", data: null });
                } else {
                    // 网络失败 / 超时：服务不可达，切独立提示页
                    gotoServiceUnavailable();
                    reject(err);
                }
            }
        });
        if (options.requestKey) pendingRequests.set(options.requestKey, task);
    });
}

export function cancelRequest(requestKey: string): boolean {
    const task = pendingRequests.get(requestKey);
    if (!task) return false;
    task.abort();
    pendingRequests.delete(requestKey);
    return true;
}

export default request;
