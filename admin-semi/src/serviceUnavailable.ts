/**
 * 服务不可用判定与通知（我方新增，2026-12-15）。
 *
 * 后台接口（/adminapi）不可达时——网络失败、网关 502/503/504、请求超时——
 * 通知全屏提示页（components/ServiceUnavailableGate）接管整页，恢复后刷新回原页面。
 * 业务错误（4xx、业务 code 非 0、401 登录过期）不走这里，保持原有处理。
 */

export class ServiceUnavailableError extends Error {
  constructor() {
    super('服务暂时不可用');
    this.name = 'ServiceUnavailableError';
  }
}

const UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

export function isUnavailableStatus(status: number): boolean {
  return UNAVAILABLE_STATUSES.has(status);
}

type Listener = () => void;
const listeners = new Set<Listener>();
let notified = false;

export function onServiceUnavailable(listener: Listener): () => void {
  listeners.add(listener);
  if (notified) listener();
  return () => {
    listeners.delete(listener);
  };
}

export function notifyServiceUnavailable(): void {
  notified = true;
  listeners.forEach((listener) => listener());
}

/**
 * 带不可达守卫的 fetch：网络失败 / 超时 / 502·503·504 时通知提示页并抛
 * ServiceUnavailableError；其余响应原样返回，调用方按原逻辑处理。
 * timeoutMs <= 0 表示不设超时（导出/上传等长请求），仍做状态与网络守卫。
 */
export async function fetchWithUnavailableGuard(
  input: string,
  init: RequestInit = {},
  timeoutMs = 30000,
): Promise<Response> {
  let res: Response;
  try {
    if (timeoutMs > 0 && !init.signal) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        res = await fetch(input, { ...init, signal: controller.signal });
      } finally {
        window.clearTimeout(timer);
      }
    } else {
      res = await fetch(input, init);
    }
  } catch {
    notifyServiceUnavailable();
    throw new ServiceUnavailableError();
  }
  if (isUnavailableStatus(res.status)) {
    notifyServiceUnavailable();
    throw new ServiceUnavailableError();
  }
  return res;
}
