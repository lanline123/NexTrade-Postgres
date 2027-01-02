const API_BASE = '/adminapi';

import { invalidateRefDataForApi } from './refData';
import { fetchWithUnavailableGuard } from './serviceUnavailable';

// 装饰资源加载失败不应触发全站不可用提示或中断登录。
export async function getLoginLogo(signal: AbortSignal): Promise<string | undefined> {
  const response = await fetch(`${API_BASE}/login/branding`, { signal, cache: 'no-store' });
  if (!response.ok) return;
  const result = await response.json();
  const logo = result.data?.adminLightLogo;
  if (result.code === 0 && typeof logo === 'string') return logo.trim();
}

export interface LoginResult {
  adminId?: number;
  token: string;
  adminType?: string;
  /** 双因素挑战（原版有 · v6.0.1）：为 true 时无 token，凭 ticket 完成第二步。 */
  needTwoFactor?: boolean;
  twoFactorTicket?: string;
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

/**
 * 根级契约路径（IM 客服域 `/im/**`）：原 Java 控制器 `@RequestMapping`
 * 不带 `/adminapi` 前缀，后端同样注册在根级（见 admin lib.rs 根级路由注释），
 * 生产 nginx 按 `X-Client-Type: admin` 头把 `/im` 分流到管理端 8080。
 *
 * 例外：管理域控制器 `AdminShopKefuConfigController`（客服接入规则）、
 * `AdminUserKefuController`（客服列表）原 Java `@RequestMapping` 挂
 * `/adminapi/im/**`（本地 Rust routes/im 同样挂在 /adminapi 下），
 * 必须走常规 `/adminapi` 通道，根级访问会 404。
 */
const ADMINAPI_IM_PREFIXES = ['/im/shopKefuConfig', '/im/adminUserKefu'];

function isRootContractPath(path: string): boolean {
  if (path !== '/im' && !path.startsWith('/im/')) return false;
  return !ADMINAPI_IM_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

function resolveBase(path: string): string {
  return isRootContractPath(path) ? '' : API_BASE;
}

function requestHeaders(path: string, extra: Record<string, string>): Record<string, string> {
  if (!isRootContractPath(path)) return extra;
  return { 'X-Client-Type': 'admin', ...extra };
}

async function readJson(res: Response) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(text || '接口返回格式异常');
  }
}

export async function getCsrfToken(): Promise<string> {
  const res = await fetchWithUnavailableGuard(`${API_BASE}/common/csrf/create`, {
    credentials: 'include',
  });
  const json = await readJson(res);
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '获取 CSRF Token 失败');
  }
  return json.data as string;
}

/** 带业务 code 的登录错误（code=1002 表示需要滑块行为验证后重试）。 */
export class LoginApiError extends Error {
  code?: number;

  constructor(message: string, code?: number) {
    super(message);
    this.name = 'LoginApiError';
    this.code = code;
  }
}

export async function login(username: string, password: string, captchaVerification?: string): Promise<LoginResult> {
  const csrf = await getCsrfToken();
  const res = await fetchWithUnavailableGuard(`${API_BASE}/login/signin`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({
      loginType: 'password',
      username,
      password,
      captchaUid: '',
      ...(captchaVerification ? { captchaVerification } : {}),
    }),
  });
  const json = await readJson(res);
  if (!res.ok || json.code !== 0) {
    throw new LoginApiError(json.msg || '登录失败', typeof json.code === 'number' ? json.code : undefined);
  }
  return json.data as LoginResult;
}

/** 发送后台登录短信验证码（event=login）。 */
export async function sendMobileCode(mobile: string): Promise<void> {
  const res = await fetchWithUnavailableGuard(`${API_BASE}/login/sendMobileCode`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'login', mobile }),
  });
  const json = await readJson(res);
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '验证码发送失败');
  }
}

/** 后台手机验证码登录。 */
export async function loginMobile(mobile: string, mobileCode: string): Promise<LoginResult> {
  const csrf = await getCsrfToken();
  const res = await fetchWithUnavailableGuard(`${API_BASE}/login/mobileSignin`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ mobile, mobileCode }),
  });
  const json = await readJson(res);
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '登录失败');
  }
  return json.data as LoginResult;
}

/** 登录第二步验证（动态码或备用码），成功返回正式登录结果。 */
export async function loginTwoFactorVerify(
  ticket: string,
  code: string,
  codeType: 'totp' | 'backup',
): Promise<LoginResult> {
  const csrf = await getCsrfToken();
  const res = await fetchWithUnavailableGuard(`${API_BASE}/login/twoFactorVerify`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ ticket, code, codeType }),
  });
  const json = await readJson(res);
  if (!res.ok || json.code !== 0) {
    throw new LoginApiError(json.msg || '验证失败', typeof json.code === 'number' ? json.code : undefined);
  }
  return json.data as LoginResult;
}

export function getToken(): string {
  return localStorage.getItem('admin_access_token') || '';
}

/**
 * 证件私有文件展示地址（批次B）：存量字段里保存的是前台代理路径
 * `/api/cert/file/<name>`；后台展示时改走后台代理 `/adminapi/cert/file/<name>`
 * 并附带后台 token（<img> 无法带 Authorization 头，用 ?token= 传递）。
 * 非证件路径原样返回。
 */
export function certFileSrc(url: string): string {
  if (!url || !url.includes('/cert/file/')) return url;
  const name = url.split('/cert/file/')[1]?.split(/[?#]/)[0] || '';
  if (!name) return url;
  const token = getToken();
  const base = `/adminapi/cert/file/${name}`;
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

export function getContextHeaders(): Record<string, string> {
  const adminType = localStorage.getItem('adminType') || '';
  const shopId = localStorage.getItem('shopId') || '';
  if (!adminType || adminType === 'admin') return {};
  return { 'x-admin-type': adminType, ...(shopId ? { 'x-shop-id': shopId } : {}) };
}

export function setToken(token: string) {
  localStorage.setItem('admin_access_token', token);
}

// 启动校验由入口切换登录页，避免通用 apiGet 的 401 整页刷新。
export async function verifyAdminSession(token: string, signal: AbortSignal): Promise<boolean> {
  const res = await fetch(`${API_BASE}/authority/adminUser/mineDetail`, {
    headers: { Authorization: `Bearer ${token}`, ...getContextHeaders() },
    cache: 'no-store',
    signal,
  });
  if (res.status === 401) return false;
  const json = await readJson(res);
  if (json.code === 401) return false;
  if (!res.ok || json.code !== 0 || !json.data) throw new Error('登录状态校验失败');
  return true;
}

export function clearToken() {
  localStorage.removeItem('admin_access_token');
  localStorage.removeItem('admin_demo');
  localStorage.removeItem('adminType');
  localStorage.removeItem('shopId');
  localStorage.removeItem('shopTitle');
}

export function isDemo() {
  return localStorage.getItem('admin_demo') === '1';
}

export function enterDemo() {
  localStorage.setItem('admin_demo', '1');
}

export async function apiGet<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  // 如果 path 已含 ?xxx=yyy,先拆出已有的查询参数并与 params 合并
  // 路径容错：调用方漏写前导斜杠时补上（曾导致 H5 装修编辑器全部请求拼成 /adminapidecorate/... 而 404）
  const [rawBasePath, existingQs] = path.split('?');
  const basePath = rawBasePath.startsWith('/') ? rawBasePath : `/${rawBasePath}`;
  const query = new URLSearchParams(existingQs || '');
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      if (Array.isArray(value)) {
        value.forEach((item) => {
          if (item !== undefined && item !== null && item !== '') query.append(key, String(item));
        });
      } else {
        query.set(key, String(value));
      }
    }
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const res = await fetchWithUnavailableGuard(`${resolveBase(basePath)}${basePath}${suffix}`, {
    headers: requestHeaders(basePath, {
      Authorization: `Bearer ${getToken()}`,
      ...getContextHeaders(),
    }),
  });
  const json = await readJson(res);
  if (res.status === 401 || json.code === 401) {
    clearToken();
    window.location.reload();
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '请求失败');
  }
  return json.data as T;
}

/** 弹窗收集验证码并换取 step-up 凭证；用户取消返回 null。 */
async function requestStepUpCredential(): Promise<string | null> {
  if (!stepUpHandler) return null;
  const input = await stepUpHandler();
  if (!input) return null;
  const res = await fetchWithUnavailableGuard(`${API_BASE}/authority/adminUser/twoFactor/stepUp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
      ...getContextHeaders(),
    },
    body: JSON.stringify({ code: input.code, codeType: input.codeType }),
  });
  const json = await readJson(res);
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '二次验证失败');
  }
  return (json.data?.stepUpToken as string) || null;
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  if (!path.startsWith('/')) path = `/${path}`;
  const doFetch = (extra: Record<string, string>) =>
    fetchWithUnavailableGuard(`${resolveBase(path)}${path}`, {
      method: 'POST',
      headers: requestHeaders(path, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getToken()}`,
        ...getContextHeaders(),
        ...extra,
      }),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let res = await doFetch({});
  let json = await readJson(res);
  if (json.code === TWO_FACTOR_REQUIRED_CODE && stepUpHandler) {
    const credential = await requestStepUpCredential();
    if (credential) {
      res = await doFetch({ [TWO_FACTOR_STEP_UP_HEADER]: credential });
      json = await readJson(res);
    }
  }
  if (res.status === 401 || json.code === 401) {
    clearToken();
    window.location.reload();
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '请求失败');
  }
  invalidateRefDataForApi(path);
  return json.data as T;
}

/** PUT 请求（与 apiPost 同信封/同鉴权头）。 */
export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  if (!path.startsWith('/')) path = `/${path}`;
  const doFetch = (extra: Record<string, string>) =>
    fetchWithUnavailableGuard(`${resolveBase(path)}${path}`, {
      method: 'PUT',
      headers: requestHeaders(path, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getToken()}`,
        ...getContextHeaders(),
        ...extra,
      }),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let res = await doFetch({});
  let json = await readJson(res);
  if (json.code === TWO_FACTOR_REQUIRED_CODE && stepUpHandler) {
    const credential = await requestStepUpCredential();
    if (credential) {
      res = await doFetch({ [TWO_FACTOR_STEP_UP_HEADER]: credential });
      json = await readJson(res);
    }
  }
  if (res.status === 401 || json.code === 401) {
    clearToken();
    window.location.reload();
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '请求失败');
  }
  invalidateRefDataForApi(path);
  return json.data as T;
}

/** DELETE 请求（与 apiPost 同信封/同鉴权头）。 */
export async function apiDelete<T>(path: string): Promise<T> {
  if (!path.startsWith('/')) path = `/${path}`;
  const doFetch = (extra: Record<string, string>) =>
    fetchWithUnavailableGuard(`${resolveBase(path)}${path}`, {
      method: 'DELETE',
      headers: requestHeaders(path, {
        Authorization: `Bearer ${getToken()}`,
        ...getContextHeaders(),
        ...extra,
      }),
    });
  let res = await doFetch({});
  let json = await readJson(res);
  if (json.code === TWO_FACTOR_REQUIRED_CODE && stepUpHandler) {
    const credential = await requestStepUpCredential();
    if (credential) {
      res = await doFetch({ [TWO_FACTOR_STEP_UP_HEADER]: credential });
      json = await readJson(res);
    }
  }
  if (res.status === 401 || json.code === 401) {
    clearToken();
    window.location.reload();
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '请求失败');
  }
  invalidateRefDataForApi(path);
  return json.data as T;
}

/** GET 下载（导出 Excel 等 arraybuffer 接口），filename 不含扩展名时后端 Content-Type 决定。 */
export async function apiDownload(path: string, params?: Record<string, unknown>, filename?: string) {
  const [rawBasePath, existingQs] = path.split('?');
  const basePath = rawBasePath.startsWith('/') ? rawBasePath : `/${rawBasePath}`;
  const query = new URLSearchParams(existingQs || '');
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const res = await fetchWithUnavailableGuard(
    `${resolveBase(basePath)}${basePath}${suffix}`,
    {
      headers: requestHeaders(basePath, {
        Authorization: `Bearer ${getToken()}`,
        ...getContextHeaders(),
      }),
    },
    0,
  );
  if (res.status === 401) {
    clearToken();
    window.location.reload();
    throw new Error('登录已过期，请重新登录');
  }
  if (isRootContractPath(basePath) && /json|text\/html/i.test(res.headers.get('content-type') || '')) {
    const error = await res.json().catch(() => null);
    throw new Error(error?.msg || error?.message || '下载失败');
  }
  if (!res.ok) throw new Error('导出失败');
  const disposition = res.headers.get('Content-Disposition') || '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/);
  const plainMatch = disposition.match(/filename="?([^";]+)"?/);
  const serverName = utf8Match
    ? decodeURIComponent(utf8Match[1])
    : plainMatch
      ? plainMatch[1]
      : '';
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || serverName || '导出文件';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function apiUpload<T>(
  path: string,
  file: File,
  fields?: Record<string, string>,
): Promise<T> {
  if (!path.startsWith('/')) path = `/${path}`;
  const form = new FormData();
  form.append('file', file);
  Object.entries(fields || {}).forEach(([key, value]) => form.append(key, value));
  const res = await fetchWithUnavailableGuard(
    `${resolveBase(path)}${path}`,
    {
      method: 'POST',
      headers: requestHeaders(path, {
        Authorization: `Bearer ${getToken()}`,
        ...getContextHeaders(),
      }),
      body: form,
    },
    0,
  );
  const json = await readJson(res);
  if (res.status === 401 || json.code === 401) {
    clearToken();
    window.location.reload();
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok || json.code !== 0) {
    throw new Error(json.msg || '上传失败');
  }
  return json.data as T;
}
