'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { apiGet, setToken } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      // 口径同 pc-semi：先取 CSRF，再 POST user/login/signin（滑块 verifyToken 二期补）。
      const csrf: any = await apiGet('common/csrf/create').catch(() => null);
      const csrfToken = typeof csrf === 'string' ? csrf : csrf?.token || '';
      const r = await fetch('/api/user/login/signin', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
        body: JSON.stringify({ loginType: 'password', username, password, mobile: '', mobileCode: '', verifyToken: '' }),
      });
      const json: any = await r.json().catch(() => ({}));
      if (!r.ok || (json.code !== undefined && json.code !== 0)) {
        throw new Error(json.code === 1002 ? '需要滑块验证，请先在现网 PC 登录（滑块二期补）' : json.msg || json.message || '登录失败');
      }
      const data = json.data ?? json;
      const token = data?.token || data?.accessToken;
      if (!token) throw new Error('登录返回缺少 token');
      setToken(token);
      const q = new URLSearchParams(window.location.search);
      const back = q.get('redirect') || q.get('url');
      router.push(back && back.startsWith('/') && !back.startsWith('//') ? back : '/member/order');
    } catch (ex: any) {
      setErr(ex?.message || '登录失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="pc2-form" onSubmit={submit}>
      <h2 style={{ margin: 0 }}>登录</h2>
      <input className="pc2-input" placeholder="用户名/手机号/邮箱" value={username} onChange={(e) => setUsername(e.target.value)} required />
      <input className="pc2-input" type="password" placeholder="密码" value={password} onChange={(e) => setPassword(e.target.value)} required />
      {err && <div style={{ color: '#e1251b', fontSize: 14 }}>{err}</div>}
      <Button label={busy ? '登录中…' : '登录'} variant="primary" />
    </form>
  );
}
