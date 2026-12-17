'use client';

/**
 * 双因素第二步挑战（原版有 · v6.0.1）：移植 pc-semi
 * src/components/oauth/TwoFactorChallenge.tsx，去 i18n。
 * 密码/短信/微信扫码登录解析到已绑定 TOTP 的账号时，后端只回
 * {needTwoFactor, twoFactorTicket} 不签发令牌；本组件凭 ticket 调
 * POST /api/user/login/twoFactorVerify {ticket, code, codeType} 完成登录。
 */
import { useState } from 'react';
import { postJson, redirectAfterLogin, saveToken, safeInternalPath } from './auth';

interface TwoFactorVerifyResult {
  token?: string;
  accessToken?: string;
}

export function TwoFactorChallenge({
  ticket,
  returnUrl,
  onSuccess,
}: {
  ticket: string;
  returnUrl?: string;
  onSuccess?: () => void;
}) {
  const [code, setCode] = useState('');
  const [codeType, setCodeType] = useState<'totp' | 'backup'>('totp');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const value = code.trim();
    if (!value || loading) {
      if (!value) setError('请输入验证码');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await postJson<TwoFactorVerifyResult>('user/login/twoFactorVerify', {
        ticket,
        code: value,
        codeType,
      });
      const token = data?.token || data?.accessToken;
      if (!token) throw new Error('验证失败');
      saveToken(token);
      if (onSuccess) {
        onSuccess();
        return;
      }
      if (returnUrl) {
        window.location.replace(safeInternalPath(returnUrl));
        return;
      }
      redirectAfterLogin();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '验证失败');
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p style={{ margin: 0, fontSize: 14, color: '#475467' }}>
        该账号已开启双因素认证，请输入身份验证器中的动态验证码
      </p>
      <input
        className="pc2-input"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void submit();
        }}
        placeholder={codeType === 'totp' ? '6 位动态验证码' : '备用码'}
        autoComplete="one-time-code"
        inputMode={codeType === 'totp' ? 'numeric' : 'text'}
        maxLength={codeType === 'totp' ? 6 : 11}
      />
      {error ? (
        <div role="alert" style={{ color: '#e1251b', fontSize: 14 }}>
          {error}
        </div>
      ) : null}
      <button type="button" className="pc2-btn" disabled={loading} onClick={() => void submit()}>
        {loading ? '验证中...' : '验证并登录'}
      </button>
      <button
        type="button"
        className="pc2-btn pc2-btn-ghost"
        onClick={() => {
          setCodeType(codeType === 'totp' ? 'backup' : 'totp');
          setCode('');
          setError('');
        }}
      >
        {codeType === 'totp' ? '使用备用码' : '使用动态验证码'}
      </button>
    </div>
  );
}
