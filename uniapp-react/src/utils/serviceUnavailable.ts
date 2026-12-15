/**
 * 服务不可用提示（我方新增）：接口不可达（网络失败 / 502 / 503 / 504 / 超时）
 * 时由请求层通知，App 根部覆盖层整页提示；业务错误与未登录不走这里。
 * 仅 H5 端启用（/mobile/ 部署形态），小程序/App 保持原处理。
 */

type Listener = (visible: boolean) => void;

let visible = false;
const listeners = new Set<Listener>();

export function isServiceUnavailableVisible(): boolean {
    return visible;
}

export function subscribeServiceUnavailable(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function emit() {
    listeners.forEach((listener) => listener(visible));
}

/** 请求层判定不可达后调用；重复调用幂等，不叠加提示。 */
export function notifyServiceUnavailable() {
    if (process.env.TARO_ENV !== "h5") return;
    if (visible) return;
    visible = true;
    emit();
}

export function clearServiceUnavailable() {
    if (!visible) return;
    visible = false;
    emit();
}

/**
 * HTTP 状态是否属于「服务不可达」：网关层 502/503/504。
 * 业务错误（200 + code!=0）与未登录（401）不算，保持原处理。
 */
export function isUnavailableStatus(statusCode?: number): boolean {
    return statusCode === 502 || statusCode === 503 || statusCode === 504;
}
