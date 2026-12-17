'use client';

/**
 * 双因素 step-up 二次验证弹窗（原版有 · v6.0.1）：移植 pc-semi
 * src/components/TwoFactorClient.tsx 的 TwoFactorStepUpModal（去 Semi Modal / i18n，内联样式）。
 *
 * 接线（已接通）：5010 全局拦截在 @/lib/api 的 apiGet/apiPost（口径同 pc-semi
 * src/lib/client-api.ts）；本组件由 providers 全局挂载，挂载时经 setStepUpHandler
 * 注册 handler、卸载注销。敏感接口回 5010 → 本弹窗收集动态/备用码 → lib/api 调
 * POST /api/user/user/twoFactor/stepUp 换单次凭证并带 X-Two-Factor-Token 重试一次。
 * 注册表与拦截逻辑在 lib/api（避免循环 import），本文件只保留弹窗 UI 与兼容 re-export。
 */
import { useEffect, useRef, useState } from 'react';
import {
  apiPost,
  setStepUpHandler,
  TWO_FACTOR_REQUIRED_CODE,
  TWO_FACTOR_STEP_UP_HEADER,
  type StepUpHandler,
  type TwoFactorCodeType,
} from '@/lib/api';

export { setStepUpHandler, TWO_FACTOR_REQUIRED_CODE, TWO_FACTOR_STEP_UP_HEADER };
export type { StepUpHandler, TwoFactorCodeType };

/** 兼容旧调用名：lib/api 的 apiPost 已内置 5010 拦截，直接转发。 */
export async function apiPostWithStepUp<T = any>(
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  return apiPost<T>(path, body, headers);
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
