'use client';

/**
 * 联邦登录回调落地页（我方新增，路由 /federation/callback）：
 * 逻辑口径移植 pc-semi app/federation/callback/page.tsx。
 * 成员站发起时登记给中枢的 returnUrl 即本页；中枢同意后回跳带 ?code=&state=，
 * POST federation/sso/callback 换本站普通会员令牌（落号三级后端处理）；
 * 拒绝授权回带 ?federationSso=denied 如实提示；已绑定 TOTP 的既有账号只回挑战。
 * 成功去向 pc-semi 为 /member，pc-astryx 暂无此路由，落现有 /member/order。
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiPost } from '@/lib/api';
import { TwoFactorChallenge } from '../../login/TwoFactorChallenge';
import { saveToken } from '../../login/auth';

interface SsoCallbackResult {
  token?: string;
  accessToken?: string;
  userId?: number;
  created?: boolean;
  needTwoFactor?: boolean;
  twoFactorTicket?: string;
}

export default function FederationCallbackPage() {
  const [message, setMessage] = useState('正在完成联邦登录...');
  const [challengeTicket, setChallengeTicket] = useState('');

  useEffect(() => {
    const run = async () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('federationSso') === 'denied') {
        setMessage('你已拒绝联邦授权，可使用本站账号密码登录');
        return;
      }
      const code = params.get('code') || '';
      const state = params.get('state') || '';
      if (!code || !state) {
        setMessage('联邦登录参数缺失，请重新从登录页发起');
        return;
      }
      try {
        const data = await apiPost<SsoCallbackResult>('federation/sso/callback', { code, state });
        if (data?.needTwoFactor && data?.twoFactorTicket) {
          setChallengeTicket(data.twoFactorTicket);
          setMessage('需要完成双因素验证');
          return;
        }
        const token = data?.token || data?.accessToken;
        if (!token) throw new Error('联邦登录未返回令牌');
        saveToken(token);
        window.location.replace('/member/order');
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : '联邦登录失败');
      }
    };
    void run();
  }, []);

  return (
    <section className="pc2-section" style={{ maxWidth: 520, margin: '40px auto' }}>
      <p style={{ marginTop: 0 }}><b>{message}</b></p>
      {challengeTicket ? <TwoFactorChallenge ticket={challengeTicket} returnUrl="/member/order" /> : null}
      <p style={{ marginBottom: 0 }}><Link href="/login">返回登录</Link></p>
    </section>
  );
}
