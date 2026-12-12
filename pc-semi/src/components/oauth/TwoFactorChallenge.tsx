'use client';

/**
 * 双因素第二步挑战（原版有 · v6.0.1）：第三方直登（九家 OAuth / 微信
 * 扫码 / 联邦 SSO / 绑手机合并）解析到已绑定 TOTP 的既有账号时，后端
 * 只回 `{needTwoFactor, twoFactorTicket}` 不签发令牌；本组件凭 ticket
 * 调 POST /api/user/login/twoFactorVerify（与密码/短信登录挑战同一
 * 兑换端点）完成登录，成功后存令牌并跳转。
 */
import { useState } from 'react';

import { useTranslation } from 'react-i18next';
import { apiPost } from '@/lib/client-api';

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
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [codeType, setCodeType] = useState<'totp' | 'backup'>('totp');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const value = code.trim();
    if (!value || loading) {
      if (!value) setError(t('请输入验证码'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiPost<TwoFactorVerifyResult>('user/login/twoFactorVerify', {
        ticket,
        code: value,
        codeType,
      });
      const token = data?.token || data?.accessToken;
      if (!token) throw new Error(t('验证失败'));
      localStorage.setItem('accessToken', token);
      document.cookie = `accessToken=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
      if (onSuccess) {
        onSuccess();
        return;
      }
      const safeReturn =
        returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.includes('\\')
          ? returnUrl
          : '/member';
      window.location.replace(safeReturn);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('验证失败'));
      setLoading(false);
    }
  };

  return (
    <div className="two-factor-challenge">
      <p>{t('该账号已开启双因素认证，请输入身份验证器中的动态验证码')}</p>
      <input
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder={codeType === 'totp' ? t('6 位动态验证码') : t('备用码')}
        autoComplete="one-time-code"
        inputMode={codeType === 'totp' ? 'numeric' : 'text'}
      />
      {error ? <p role="alert">{error}</p> : null}
      <button type="button" disabled={loading} onClick={() => void submit()}>
        {loading ? t('验证中...') : t('验证并登录')}
      </button>
      <button
        type="button"
        onClick={() => {
          setCodeType(codeType === 'totp' ? 'backup' : 'totp');
          setCode('');
          setError('');
        }}
      >
        {codeType === 'totp' ? t('使用备用码') : t('使用动态验证码')}
      </button>
    </div>
  );
}
