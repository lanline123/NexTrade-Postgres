/**
 * 服务不可用提示（我方新增）：接口不可达（网络失败 / 502 / 503 / 504 / 超时）
 * 时由请求层切到独立提示页；业务错误与未登录不走这里。
 */

export const SERVICE_UNAVAILABLE_PAGE = "/pages/serviceUnavailable/index";

let lastRedirectAt = 0;

/**
 * HTTP 状态是否属于「服务不可达」：网关层 502/503/504。
 * 业务错误（200 + code!=0）与未登录（401）不算，保持原处理。
 */
export function isUnavailableStatus(statusCode?: number): boolean {
    return statusCode === 502 || statusCode === 503 || statusCode === 504;
}

function currentRoute(): string {
    try {
        const pages = getCurrentPages();
        if (pages.length) return pages[pages.length - 1].route || "";
    } catch {}
    return "";
}

/** 请求层判定不可达后调用；已在提示页或刚跳转过则不重复跳转。 */
export function gotoServiceUnavailable() {
    if (currentRoute() === "pages/serviceUnavailable/index") return;
    const now = Date.now();
    if (now - lastRedirectAt < 3000) return;
    lastRedirectAt = now;
    uni.reLaunch({ url: SERVICE_UNAVAILABLE_PAGE });
}
