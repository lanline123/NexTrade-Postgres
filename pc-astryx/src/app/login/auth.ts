// 登录域接口助手：口径移植 pc-semi src/components/LoginClient.tsx 的
// getCsrf / postJson / ApiError / safeInternalPath / isValidMobile。
// 与 @/lib/api 的区别：保留业务 code（code=1002 弹滑块、5010 step-up），
// lib/api 的 readData 只抛 msg，故登录链走本文件，不改其他线的 lib。
import { setToken } from '@/lib/api';

/** 登录接口错误（保留业务 code：1002 需滑块、5010 需二次验证）。 */
export class ApiError extends Error {
  code?: number;

  constructor(message: string, code?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export async function getCsrf(): Promise<string> {
  const response = await fetch('/api/common/csrf/create', { credentials: 'include' });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    throw new Error(json.msg || '获取 CSRF Token 失败');
  }
  return typeof json.data === 'string' ? json.data : json.data?.token || '';
}

/** POST JSON（同域 /api，信封 {code,msg,data}，code!==0 抛 ApiError 带 code）。 */
export async function postJson<T = any>(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : {};
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    const code = typeof json.code === 'number' ? json.code : undefined;
    throw new ApiError(json.msg || json.message || `请求失败（${response.status}）`, code);
  }
  return (json.data ?? json) as T;
}

/** 存令牌：localStorage accessToken（setToken 同步派发 pc2-auth-change）+ cookie 7 天（同 pc-semi）。 */
export function saveToken(token: string) {
  setToken(token);
  document.cookie = `accessToken=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
}

/** 只允许站内绝对路径回跳：拒绝 `//evil.com` 协议相对 URL 与反斜杠（防开放重定向，同 pc-semi）。 */
export function safeInternalPath(raw: string | null, fallback = '/member/order'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  return raw;
}

/** 登录后回跳：redirect / returnUrl / url（url 为 pc-astryx 首版已支持参数，保留兼容）。 */
export function redirectAfterLogin() {
  const params = new URLSearchParams(window.location.search);
  const target = safeInternalPath(params.get('redirect') || params.get('returnUrl') || params.get('url'));
  window.location.replace(target);
}

/**
 * 手机号校验按区号分流（同 pc-semi）：+86 中国大陆 11 位；
 * 其它区号（如 +61）只校验纯数字长度，与后端 validate_sms_mobile 6–20 位口径衔接。
 */
export function isValidMobile(mobile: string, areaCode: string): boolean {
  const value = mobile.trim();
  if (areaCode === '+86') return /^1\d{10}$/.test(value);
  return /^\d{6,15}$/.test(value);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * 密码强度校验（同 pc-semi Register/Reset/Bind 三处，与后端
 * validate_password_strength 逐条同规）：6–20 位、不含空白、不能全为
 * 数字/字母/符号、不能全为相同字符。合法返回 ''，否则返回提示文案。
 */
export function validatePassword(password: string): string {
  if (password.length < 6 || password.length > 20) return '密码应为6-20位字符';
  if (/\s/.test(password)) return '密码中不允许有空格';
  if (/^\d+$/.test(password)) return '密码不能全为数字';
  if (/^[a-zA-Z]+$/.test(password)) return '密码不能全为字母';
  if (/^[^0-9a-zA-Z_]+$/.test(password)) return '密码不能全为符号';
  if (/^(.)\1+$/.test(password)) return '密码不能全为相同字符或数字';
  return '';
}
