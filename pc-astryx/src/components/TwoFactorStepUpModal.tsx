'use client';

/**
 * 双因素 step-up 二次验证弹窗（原版有 · v6.0.1）：移植 pc-semi
 * src/components/TwoFactorClient.tsx 的 TwoFactorStepUpModal +
 * src/lib/client-api.ts 的 step-up 拦截（去 Semi Modal / i18n，内联样式）。
 *
 * 口径：敏感接口回业务码 5010 时弹窗收集动态/备用码，调
 * POST /api/user/user/twoFactor/stepUp {code, codeType} 换单次凭证
 * {stepUpToken}，带请求头 X-Two-Factor-Token 自动重试原请求一次。
 *
 * 接线状态：本文件自带注册表与 apiPostWithStepUp 包装。pc-astryx 的
 * @/lib/api 目前不拦截 5010（该文件归其他线，本线不改）；主线合并时
 * 需二选一接通——把 5010 拦截并入 lib/api 的 apiPost，或让敏感操作
 * 改走本文件的 apiPostWithStepUp——并把 <TwoFactorStepUpModal/>
 * 挂到会员段 layout / providers（当前仅登录页挂载作演示，未登录态不触发）。
 */
import { useEffect, useRef, useState } from 'react';
import { getToken } from '@/lib/api';

export type TwoFactorCodeType = 'totp' | 'backup';
export type StepUpHandler = () => Promise<{ code: string; codeType: TwoFactorCodeType } | null>;

export const TWO_FACTOR_REQUIRED_CODE = 5010;
export const TWO_FACTOR_STEP_UP_HEADER = 'X-Two-Factor-Token';

let stepUpHandler: StepUpHandler | null = null;

export function setStepUpHandler(handler: StepUpHandler | null) {
  stepUpHandler = handler;
}

function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function readEnvelope<T>(response: Response): Promise<T> {
  const text = await response.text();
  const json = text ? JSON.parse(text) : {};
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    throw new Error(json.msg || json.message || `请求失败（HTTP ${response.status}）`);
  }
  return (json.data ?? json) as T;
}

/** 弹窗收集验证码并换取 step-up 凭证；用户取消返回 null（同 pc-semi requestStepUpCredential）。 */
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
  const result = await readEnvelope<{ stepUpToken: string }>(response);
  return result.stepUpToken || null;
}

/**
 * 带 step-up 自动重试的 POST（同 pc-semi client-api apiPost 的 5010 分支）。
 * 先窥业务码：5010 且已挂载弹窗时走二次验证后带 X-Two-Factor-Token 重试一次。
 */
export async function apiPostWithStepUp<T = any>(
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const doFetch = (extra: Record<string, string>) =>
    fetch(`/api/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders(), ...headers, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let response = await doFetch({});
  const peek = await response.clone().json().catch(() => null);
  if (peek?.code === TWO_FACTOR_REQUIRED_CODE && stepUpHandler) {
    const credential = await requestStepUpCredential();
    if (credential) {
      response = await doFetch({ [TWO_FACTOR_STEP_UP_HEADER]: credential });
    }
  }
  return readEnvelope<T>(response);
}

type Resolver = (value: { code: string; codeType: TwoFactorCodeType } | null) => void;

/** 敏感操作二次验证弹窗：挂载后注册 step-up handler，卸载时注销（同 pc-semi）。 */
export function TwoFactorStepUpModal() {
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState('');
  const [codeType, setCodeType] = useState<TwoFactorCodeType>('totp');
  const [error, setError] = useState('');
  const resolver = useRef<Resolver | null>(null);

  useEffect(() => {
    setStepUpHandler(
      () =>
        new Promise((resolve) => {
          resolver.current = resolve;
          setCode('');
          setCodeType('totp');
          setError('');
          setVisible(true);
        }),
    );
    return () => setStepUpHandler(null);
  }, []);

  const finish = (value: { code: string; codeType: TwoFactorCodeType } | null) => {
    setVisible(false);
    setCode('');
    setError('');
    resolver.current?.(value);
    resolver.current = null;
  };

  if (!visible) return null;

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1300, display: 'flex',
        alignItems: 'center', justifyContent: 'center', background: 'rgba(16,24,40,.45)',
      }}
      onClick={() => finish(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="两步验证"
        style={{
          width: 380, maxWidth: '94vw', padding: 24, borderRadius: 12, background: '#fff',
          boxShadow: '0 12px 40px rgba(16,24,40,.2)', boxSizing: 'border-box',
          display: 'flex', flexDirection: 'column', gap: 14,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 style={{ margin: 0, fontSize: 17 }}>两步验证</h3>
        <p style={{ margin: 0, fontSize: 14, color: '#475467' }}>
          该操作需要二次验证，请输入验证器动态码或备用码。
        </p>
        <div style={{ display: 'flex', gap: 16, fontSize: 14 }}>
          <label>
            <input type="radio" checked={codeType === 'totp'} onChange={() => setCodeType('totp')} /> 动态码
          </label>
          <label>
            <input type="radio" checked={codeType === 'backup'} onChange={() => setCodeType('backup')} /> 备用码
          </label>
        </div>
        <input
          className="pc2-input"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && code.trim()) finish({ code: code.trim(), codeType });
          }}
          placeholder={codeType === 'totp' ? '6 位动态码' : '备用码（XXXXX-XXXXX）'}
          maxLength={codeType === 'totp' ? 6 : 11}
          autoComplete="one-time-code"
          inputMode={codeType === 'totp' ? 'numeric' : 'text'}
        />
        {error ? (
          <div role="alert" style={{ color: '#e1251b', fontSize: 14 }}>
            {error}
          </div>
        ) : null}
        <div style={{ display: 'flex', gap: 12 }}>
          <button
            type="button"
            className="pc2-btn"
            style={{ flex: 1 }}
            onClick={() => {
              if (!code.trim()) return setError('请输入验证码');
              finish({ code: code.trim(), codeType });
            }}
          >
            验证
          </button>
          <button type="button" className="pc2-btn pc2-btn-ghost" style={{ flex: 1 }} onClick={() => finish(null)}>
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
