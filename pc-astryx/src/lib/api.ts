// 接口层：口径移植 pc-semi src/lib/api.ts + client-api.ts。
// 服务端直连 PC_API_BASE（生产 127.0.0.1:8181），浏览器同域 /api（子路径部署亦走根 /api）。
// 信封 {code,msg,data}，code!==0 抛错；登录 token 存 localStorage accessToken（与 pc-semi 同键）。
// 双因素 step-up 全局拦截（原版有 · v6.0.1，口径移植 pc-semi src/lib/client-api.ts）：
// 浏览器 apiGet/apiPost 回业务码 5010 且已挂载二次验证弹窗（providers 全局挂载
// TwoFactorStepUpModal，挂载时经 setStepUpHandler 注册）时，弹窗收集动态/备用码，
// POST user/user/twoFactor/stepUp 换单次凭证，带 X-Two-Factor-Token 自动重试原请求一次。
// 注册表放本文件（而非弹窗组件）避免 lib/api ↔ 组件循环 import；弹窗只负责注册 handler。

export interface ApiEnvelope<T> {
code?: number;
msg?: string;
message?: string;
data?: T;
}

const SERVER_API_BASE = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');

export class ApiUnavailableError extends Error {
constructor(message = 'api unavailable') {
super(message);
this.name = 'ApiUnavailableError';
}
}

async function readData<T>(response: Response): Promise<T> {
const text = await response.text();
let json: any;
try {
json = text? JSON.parse(text): {};
} catch {
throw new Error(`接口返回不是 JSON（HTTP ${response.status}）`);
}
if (!response.ok || (json.code!== undefined && json.code!== 0)) {
throw new Error(json.msg || json.message || `请求失败（HTTP ${response.status}）`);
}
return (json.data?? json) as T;
}

function qs(params?: Record<string, unknown>): string {
const q = new URLSearchParams();
Object.entries(params || {}).forEach(([k, v]) => {
if (v!== undefined && v!== null && v!== '') q.set(k, String(v));
});
const s = q.toString();
return s? `?${s}`: '';
}

/** 服务端 GET（SSR 取数，默认 60s Data Cache，preview/noStore 时直连）。 */
export async function serverGet<T>(
path: string,
params?: Record<string, unknown>,
opts: { revalidate?: number; noStore?: boolean; headers?: Record<string, string>} = {},
): Promise<T> {
let response: Response;
try {
response = await fetch(`${SERVER_API_BASE}/api/${path}${qs(params)}`, {
headers: opts.headers,
signal: AbortSignal.timeout(6000),
...(opts.noStore? { cache: 'no-store' as const}: { next: { revalidate: opts.revalidate?? 60}}),
});
} catch (e) {
throw new ApiUnavailableError(e instanceof Error? e.message: 'network');
}
if ([502, 503, 504].includes(response.status)) throw new ApiUnavailableError(`gateway ${response.status}`);
return readData<T>(response);
}

/** 服务端容错 GET：失败返回 null，不拖垮整页。 */
export async function serverGetOrNull<T>(path: string, params?: Record<string, unknown>): Promise<T | null> {
try {
return await serverGet<T>(path, params);
} catch {
return null;
}
}

export function getToken(): string | null {
if (typeof window === 'undefined') return null;
return localStorage.getItem('accessToken');
}
export function setToken(token: string | null) {
if (typeof window === 'undefined') return;
if (token) localStorage.setItem('accessToken', token);
else localStorage.removeItem('accessToken');
window.dispatchEvent(new Event('pc2-auth-change'));
}

function authHeaders(): Record<string, string> {
const t = getToken();
return t? { Authorization: `Bearer ${t}`}: {};
}

export type TwoFactorCodeType = 'totp' | 'backup';
export type StepUpHandler = () => Promise<{ code: string; codeType: TwoFactorCodeType } | null>;
export const TWO_FACTOR_REQUIRED_CODE = 5010;
export const TWO_FACTOR_STEP_UP_HEADER = 'X-Two-Factor-Token';

let stepUpHandler: StepUpHandler | null = null;

/** 二次验证弹窗挂载/卸载时注册/注销 handler（同 pc-semi client-api setStepUpHandler）。 */
export function setStepUpHandler(handler: StepUpHandler | null) {
stepUpHandler = handler;
}

/** 弹窗收集验证码并换取 step-up 单次凭证；用户取消返回 null（同 pc-semi requestStepUpCredential）。 */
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
const result = await readData<{ stepUpToken: string }>(response);
return result.stepUpToken || null;
}

/**
 * 带 step-up 自动重试的浏览器请求：先窥业务码，5010 且已挂载弹窗时走二次验证后
 * 带 X-Two-Factor-Token 重试一次；未挂载/用户取消则原样返回 5010 响应（readData 抛 msg）。
 * pc-semi 只拦 apiPost；此处 GET/POST 同拦（敏感读接口同样可能回 5010，口径一致）。
 */
async function fetchWithStepUp(doFetch: (extra: Record<string, string>) => Promise<Response>): Promise<Response> {
let response = await doFetch({});
const peek = await response.clone().json().catch(() => null);
if (peek?.code === TWO_FACTOR_REQUIRED_CODE && stepUpHandler) {
const credential = await requestStepUpCredential();
if (credential) {
response = await doFetch({ [TWO_FACTOR_STEP_UP_HEADER]: credential });
}
}
return response;
}

/** 浏览器 GET（同域 /api，带登录态，5010 全局拦截）。 */
export async function apiGet<T>(path: string, params?: Record<string, unknown>): Promise<T> {
const r = await fetchWithStepUp((extra) =>
fetch(`/api/${path}${qs(params)}`, { credentials: 'include', headers: { ...authHeaders(), ...extra } }));
return readData<T>(r);
}

/** 浏览器 POST JSON（同域 /api，带登录态，5010 全局拦截）。 */
export async function apiPost<T>(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
const r = await fetchWithStepUp((extra) => fetch(`/api/${path}`, {
method: 'POST',
credentials: 'include',
headers: { 'Content-Type': 'application/json', ...authHeaders(), ...headers, ...extra },
body: body === undefined ? undefined : JSON.stringify(body),
}));
return readData<T>(r);
}

export function money(v: unknown): string {
const n = Number(v?? 0);
return Number.isFinite(n)? n.toFixed(2): '0.00';
}

/** 服务端 POST（搜索等 SSR 取数）。 */
export async function serverPost<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${SERVER_API_BASE}/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
    cache: 'no-store',
  });
  if ([502, 503, 504].includes(r.status)) throw new ApiUnavailableError(`gateway ${r.status}`);
  return readData<T>(r);
}
export async function serverPostOrNull<T>(path: string, body?: unknown): Promise<T | null> {
  try { return await serverPost<T>(path, body); } catch { return null; }
}
