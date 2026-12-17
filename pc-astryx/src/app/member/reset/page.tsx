'use client';

/**
 * 找回密码（路由 /member/reset）：逻辑口径移植 pc-semi
 * src/components/ResetPasswordClient.tsx，视觉沿用 pc2- 样式。
 * 两步：手机号 + 短信验证码（event=forgetPassword）→ checkMobile 换 mobileKey
 * → forgetPassword 设新密码 → 回登录页 ?reset=1 提示。
 * 接口均带 X-CSRF-Token（GET common/csrf/create）。
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getCsrf, postJson, validatePassword } from '../../login/auth';

export default function ResetPasswordPage() {
  const [step, setStep] = useState(1);
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [mobileKey, setMobileKey] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const sendCode = async () => {
    if (countdown > 0 || sending) return;
    if (!/^1\d{10}$/.test(mobile.trim())) return setErr('请输入正确的手机号');
    setSending(true);
    setErr('');
    try {
      const csrf = await getCsrf();
      await postJson('user/login/sendMobileCode', { mobile: mobile.trim(), event: 'forgetPassword' }, { 'X-CSRF-Token': csrf });
      setNotice('验证码已发送');
      setCountdown(60);
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : '验证码发送失败');
    } finally {
      setSending(false);
    }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!mobile.trim() || !code.trim()) return setErr('请输入手机号和验证码');
    setLoading(true);
    setErr('');
    try {
      const csrf = await getCsrf();
      const result: any = await postJson('user/login/checkMobile', { mobile: mobile.trim(), code: code.trim() }, { 'X-CSRF-Token': csrf });
      const key = typeof result === 'string' ? result : result?.mobileKey;
      if (!key) throw new Error('验证失败');
      setMobileKey(key);
      setStep(2);
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : '验证失败');
    } finally {
      setLoading(false);
    }
  };

  const reset = async (event: React.FormEvent) => {
    event.preventDefault();
    const pwdErr = validatePassword(password);
    if (pwdErr) return setErr(pwdErr);
    if (password !== password2) return setErr('两次密码输入不一致');
    setLoading(true);
    setErr('');
    try {
      const csrf = await getCsrf();
      await postJson('user/login/forgetPassword', { mobileKey, password }, { 'X-CSRF-Token': csrf });
      window.location.href = '/login?reset=1';
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : '重置密码失败');
      setLoading(false);
    }
  };

  return (
    <form className="pc2-form" onSubmit={(event) => void (step === 1 ? verify(event) : reset(event))}>
      <h2 style={{ margin: 0, textAlign: 'center' }}>找回密码</h2>
      {step === 1 ? (
        <>
          <input className="pc2-input" placeholder="手机号码" aria-label="手机号码" autoComplete="tel"
            maxLength={11} value={mobile} onChange={(event) => setMobile(event.target.value)} />
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="pc2-input" placeholder="验证码" aria-label="验证码" autoComplete="one-time-code"
              maxLength={8} value={code} onChange={(event) => setCode(event.target.value)} />
            <button type="button" className="pc2-btn pc2-btn-ghost" style={{ flexShrink: 0 }}
              disabled={countdown > 0 || sending} onClick={() => void sendCode()}>
              {countdown > 0 ? `${countdown}s` : '获取验证码'}
            </button>
          </div>
        </>
      ) : (
        <>
          <input className="pc2-input" type="password" placeholder="新密码" aria-label="新密码"
            autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          <input className="pc2-input" type="password" placeholder="确认新密码" aria-label="确认新密码"
            autoComplete="new-password" value={password2} onChange={(event) => setPassword2(event.target.value)} />
        </>
      )}
      {notice && step === 1 && <div style={{ color: '#1a9e54', fontSize: 14 }}>{notice}</div>}
      {err && <div role="alert" style={{ color: '#e1251b', fontSize: 14 }}>{err}</div>}
      <button type="submit" className="pc2-btn" disabled={loading}>
        {step === 1 ? (loading ? '验证中...' : '下一步') : loading ? '提交中...' : '确认'}
      </button>
      <div style={{ textAlign: 'center', fontSize: 14 }}>
        <Link href="/login">返回登录</Link>
      </div>
    </form>
  );
}
