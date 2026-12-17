'use client';

/**
 * 联邦登录授权页（我方新增，路由 /federation/authorize?requestId=<id>）：
 * 逻辑口径移植 pc-semi src/components/FederationAuthorizeClient.tsx。
 * 中枢侧同意面：成员站发起联邦登录后会员浏览器跳到中枢本站本页，本人登录态下
 * 查看申请方并同意/拒绝；未登录先跳本站登录页、登录后按 redirect 回本页。
 * 接口：GET federation/sso/requestInfo?requestId=、POST federation/sso/consent
 * {requestId, agree} → {redirectUrl} 整页跳回成员站。
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiGet, apiPost, getToken } from '@/lib/api';

interface SsoRequestInfo {
  requestId: number;
  peerName: string;
  peerBaseUrl: string;
  /** 0 待同意 / 1 已同意 / 2 已拒绝 / 3 已过期 */
  status: number;
  addTime: number;
}

const FINAL_STATUS_TEXT: Record<number, string> = {
  1: '该授权请求已同意，无需重复操作',
  2: '该授权请求已被拒绝',
  3: '该授权请求已过期，请回到对方站点重新发起',
};

function formatTime(value: number): string {
  const num = Number(value || 0);
  if (!num) return '-';
  const date = new Date(num > 1e12 ? num : num * 1000);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN', { hour12: false });
}

export default function FederationAuthorizePage() {
  const [info, setInfo] = useState<SsoRequestInfo | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestId = Number(params.get('requestId') || 0);
    if (!requestId) {
      setError('授权请求参数缺失，请回到对方站点重新发起联邦登录');
      return;
    }
    if (!getToken()) {
      const back = `/federation/authorize?requestId=${requestId}`;
      window.location.replace(`/login?redirect=${encodeURIComponent(back)}`);
      return;
    }
    let alive = true;
    apiGet<SsoRequestInfo>('federation/sso/requestInfo', { requestId })
      .then((data) => { if (alive) setInfo(data); })
      .catch((reason) => {
        if (alive) setError(reason instanceof Error ? reason.message : '授权请求加载失败');
      });
    return () => { alive = false; };
  }, []);

  const consent = async (agree: boolean) => {
    if (!info || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const data = await apiPost<{ redirectUrl: string }>('federation/sso/consent', {
        requestId: info.requestId,
        agree,
      });
      if (!data?.redirectUrl) throw new Error('授权处理未返回回跳地址');
      window.location.href = data.redirectUrl;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '授权处理失败');
      setSubmitting(false);
    }
  };

  if (error && !info) {
    return (
      <section className="pc2-section" style={{ maxWidth: 560, margin: '40px auto' }}>
        <p style={{ marginTop: 0 }}><b>{error}</b></p>
        <p style={{ marginBottom: 0 }}><Link href="/">返回首页</Link></p>
      </section>
    );
  }
  if (!info) {
    return (
      <section className="pc2-section" style={{ maxWidth: 560, margin: '40px auto' }}>
        <b>正在加载授权请求...</b>
      </section>
    );
  }

  const pending = info.status === 0;
  return (
    <section className="pc2-section" style={{ maxWidth: 560, margin: '40px auto' }}>
      <h2>联邦登录授权</h2>
      <p>
        站点 <strong>{info.peerName || info.peerBaseUrl}</strong>
        正在请求使用你的平台账号登录。同意后，该站点将获得你的全局会员身份（手机号、昵称、头像），不包含密码等任何凭据。
      </p>
      <p style={{ color: '#475467', fontSize: 14 }}>
        申请方地址：{info.peerBaseUrl}
        <br />
        发起时间：{formatTime(info.addTime)}
      </p>
      {error ? (
        <p style={{ color: '#d92d20' }}>
          {error}
          {error.includes('手机号未验证') ? (
            <> <Link href="/member/bindmobilephone">去绑定/验证手机号</Link></>
          ) : null}
        </p>
      ) : null}
      {pending ? (
        <p style={{ display: 'flex', gap: 12 }}>
          <button type="button" className="pc2-btn" disabled={submitting} onClick={() => void consent(true)}>
            {submitting ? '处理中...' : '同意授权'}
          </button>
          <button type="button" className="pc2-btn pc2-btn-ghost" disabled={submitting} onClick={() => void consent(false)}>
            拒绝
          </button>
        </p>
      ) : (
        <p>{FINAL_STATUS_TEXT[info.status] || '该授权请求已处理'}</p>
      )}
    </section>
  );
}
