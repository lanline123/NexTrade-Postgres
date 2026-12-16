// 接口层：口径移植 pc-semi src/lib/api.ts + client-api.ts。
// 服务端直连 PC_API_BASE（生产 127.0.0.1:8181），浏览器同域 /api（子路径部署亦走根 /api）。
// 信封 {code,msg,data}，code!==0 抛错；登录 token 存 localStorage accessToken（与 pc-semi 同键）。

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

/** 浏览器 GET（同域 /api，带登录态）。 */
export async function apiGet<T>(path: string, params?: Record<string, unknown>): Promise<T> {
const r = await fetch(`/api/${path}${qs(params)}`, { credentials: 'include', headers: authHeaders()});
return readData<T>(r);
}

/** 浏览器 POST JSON（同域 /api，带登录态）。 */
export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
const r = await fetch(`/api/${path}`, {
method: 'POST',
credentials: 'include',
headers: { 'Content-Type': 'application/json',...authHeaders()},
body: body === undefined? undefined: JSON.stringify(body),
});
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
