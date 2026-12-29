import { shopFetch } from './guest';
import i18n from '@/i18n';

function authHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('accessToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface ApiEnvelope<T> {
  code?: number;
  msg?: string;
  message?: string;
  data?: T;
}

/**
 * 双因素 step-up（原版有 · v6.0.1）：敏感接口回业务码 5010 时，
 * 由已挂载的二次验证弹窗收集动态/备用码，换取单次凭证后自动重试一次。
 */
export type StepUpHandler = () => Promise<{ code: string; codeType: 'totp' | 'backup' } | null>;

let stepUpHandler: StepUpHandler | null = null;

export function setStepUpHandler(handler: StepUpHandler | null) {
  stepUpHandler = handler;
}

export const TWO_FACTOR_REQUIRED_CODE = 5010;
export const TWO_FACTOR_STEP_UP_HEADER = 'X-Two-Factor-Token';

export async function apiGet<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const response = await shopFetch(`/api/${path}${suffix}`, { credentials: 'include', headers: authHeaders() });
  return read<T>(response);
}

export async function apiPost<T>(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const doFetch = (extra: Record<string, string>) =>
    shopFetch(`/api/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders(), ...headers, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let response = await doFetch({});
  // 先窥业务码：5010 且已挂载弹窗时走二次验证后重试一次。
  const peek = await response.clone().json().catch(() => null);
  if (peek?.code === TWO_FACTOR_REQUIRED_CODE && stepUpHandler) {
    const credential = await requestStepUpCredential();
    if (credential) {
      response = await doFetch({ [TWO_FACTOR_STEP_UP_HEADER]: credential });
    }
  }
  return read<T>(response);
}

/** 弹窗收集验证码并换取 step-up 凭证；用户取消返回 null。 */
async function requestStepUpCredential(): Promise<string | null> {
  if (!stepUpHandler) return null;
  const input = await stepUpHandler();
  if (!input) return null;
  const response = await fetch('/api/user/user/twoFactor/stepUp', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ code: input.code, codeType: input.codeType }),
  });
  const result = await read<{ stepUpToken: string }>(response);
  return result.stepUpToken || null;
}

async function read<T>(response: Response): Promise<T> {
  const text = await response.text();
  let json: ApiEnvelope<T> | T;
  try {
    json = text ? JSON.parse(text) : ({} as T);
  } catch {
    throw new Error(i18n.t('接口返回格式异常（HTTP {code}）', { code: response.status }) as string);
  }
  const envelope = json as ApiEnvelope<T>;
  if (!response.ok || (envelope.code !== undefined && envelope.code !== 0)) {
    throw new Error(envelope.msg || envelope.message || (i18n.t('请求失败（HTTP {code}）', { code: response.status }) as string));
  }
  return (envelope.data ?? json) as T;
}
