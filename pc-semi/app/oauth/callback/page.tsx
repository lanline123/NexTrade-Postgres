'use client';

import { useEffect, useState } from 'react';

import { useTranslation } from 'react-i18next';
import { TwoFactorChallenge } from '@/components/oauth/TwoFactorChallenge';
export default function OAuthCallbackPage() {
    const { t } = useTranslation();
  const [message, setMessage] = useState('正在完成第三方登录...');
  const [challenge, setChallenge] = useState<{ ticket: string; returnUrl?: string } | null>(null);

  useEffect(() => {
    const run = async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code') || '';
      const state = params.get('state') || '';
      // 后端把 provider 编码进 state 前缀（provider:uuid）。
      const stateSource = state.includes(':') ? state.split(':')[0] : '';
      const source = (params.get('source') || params.get('provider') || stateSource || 'google').toLowerCase();
      if (!code) {
        setMessage('缺少第三方授权 code，请重新登录');
        return;
      }
      try {
        const response = await fetch(`/api/user/oauth/callback/${source}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, state }),
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok || (json.code !== undefined && json.code !== 0)) {
          throw new Error(json.msg || json.message || t('第三方登录失败'));
        }
        const data = json.data || {};
        // 已绑定 TOTP 的既有账号：后端只回第二步挑战，不签发令牌。
        if (data.needTwoFactor && data.twoFactorTicket) {
          setChallenge({ ticket: data.twoFactorTicket, returnUrl: data.returnUrl });
          setMessage('需要完成双因素验证');
          return;
        }
        const token = data.token || data.accessToken;
        if (!token) throw new Error('第三方登录未返回 token');
        localStorage.setItem('accessToken', token);
        document.cookie = `accessToken=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
        const returnUrl = data.returnUrl || '/';
        // 只允许站内路径：startsWith('/') 拦不住协议相对 URL（//evil.com 会被
        // 浏览器解析为外站），必须同时排除 '//' 开头与反斜杠。
        const safeReturn =
          typeof returnUrl === 'string' && returnUrl.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.includes('\\')
            ? returnUrl
            : '/';
        window.location.replace(safeReturn);
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : '第三方登录失败');
      }
    };
    run();
  }, []);

  return (
    <main className="pc-static-page">
      <div className="pc-container">
        <div className="pc-static-card">
          <b>{message}</b>
          {challenge ? (
            <TwoFactorChallenge ticket={challenge.ticket} returnUrl={challenge.returnUrl} />
          ) : null}
          <p><a href="/login">{t('返回登录')}</a></p>
        </div>
      </div>
    </main>
  );
}
