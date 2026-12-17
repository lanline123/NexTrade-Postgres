'use client';

/**
 * 第三方 OAuth 回调落地页（路由 /oauth/callback?code=&state=）：
 * 逻辑口径移植 pc-semi app/oauth/callback/page.tsx。
 * provider 编码在 state 前缀（provider:uuid），亦认 source/provider 参数；
 * POST user/oauth/callback/{source} {code,state} 换本站令牌；已绑定 TOTP 的
 * 既有账号只回双因素挑战；returnUrl 只允许站内路径（防开放重定向）。
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { TwoFactorChallenge } from '../../login/TwoFactorChallenge';
import { postJson, safeInternalPath, saveToken } from '../../login/auth';

export default function OAuthCallbackPage() {
  const [message, setMessage] = useState('正在完成第三方登录...');
  const [challenge, setChallenge] = useState<{ ticket: string; returnUrl?: string } | null>(null);

  useEffect(() => {
    const run = async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code') || '';
      const state = params.get('state') || '';
      const stateSource = state.includes(':') ? state.split(':')[0] : '';
      const source = (params.get('source') || params.get('provider') || stateSource || 'google').toLowerCase();
      if (!code) {
        setMessage('缺少第三方授权 code，请重新登录');
        return;
      }
      try {
        const data: any = await postJson(`user/oauth/callback/${source}`, { code, state });
        if (data?.needTwoFactor && data?.twoFactorTicket) {
          setChallenge({ ticket: data.twoFactorTicket, returnUrl: data.returnUrl });
          setMessage('需要完成双因素验证');
          return;
        }
        const token = data?.token || data?.accessToken;
        if (!token) throw new Error('第三方登录未返回 token');
        saveToken(token);
        window.location.replace(safeInternalPath(typeof data.returnUrl === 'string' ? data.returnUrl : null, '/'));
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : '第三方登录失败');
      }
    };
    void run();
  }, []);

  return (
    <section className="pc2-section" style={{ maxWidth: 520, margin: '40px auto' }}>
      <p style={{ marginTop: 0 }}><b>{message}</b></p>
      {challenge ? <TwoFactorChallenge ticket={challenge.ticket} returnUrl={challenge.returnUrl} /> : null}
      <p style={{ marginBottom: 0 }}><Link href="/login">返回登录</Link></p>
    </section>
  );
}
