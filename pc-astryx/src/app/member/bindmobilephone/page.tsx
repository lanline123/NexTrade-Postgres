'use client';

/**
 * 绑定手机（路由 /member/bindmobilephone）：逻辑口径移植 pc-semi
 * src/components/BindMobilePhoneClient.tsx，视觉沿用 pc2- 样式。
 * - 微信首登模式：扫码登录 type=2 时登录/注册页把后端 openData（含一次性
 *   bindTicket）存 sessionStorage.wechatBindOpenData；提交带 openData，
 *   后端走「授权归属到手机号账号 / 以手机号建号」并返回登录 JWT；
 *   合并到已绑定 TOTP 的既有账号时只回双因素挑战，不签发令牌。
 * - 无 openData 时为已登录用户换绑手机（原版邮箱验证切换 v-if=false 不渲染，
 *   此处同口径只做手机验证）。
 * 接口：POST user/login/sendMobileCode、POST user/login/bindMobile。
 * 成功去向：pc-semi 为 /member 与 /member/security，pc-astryx 暂无此二路由，
 * 落现有 /member/order（会员首页/安全页补齐后可改回）。
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { TwoFactorChallenge } from '../../login/TwoFactorChallenge';
import { isValidMobile, postJson, saveToken, validatePassword } from '../../login/auth';

export default function BindMobilePhonePage() {
  const [areaCode, setAreaCode] = useState('+86');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [wechatOpenData, setWechatOpenData] = useState<Record<string, unknown> | null>(null);
  const [twoFactorTicket, setTwoFactorTicket] = useState('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('wechatBindOpenData');
      if (raw) setWechatOpenData(JSON.parse(raw) as Record<string, unknown>);
    } catch {
      /* 解析失败按普通换绑处理 */
    }
  }, []);

  const startCountdown = () => {
    setCountdown(60);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setCountdown((value) => {
        if (value <= 1) {
          if (timer.current) clearInterval(timer.current);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
  };

  const sendCode = async () => {
    if (countdown > 0 || sending) return;
    if (!isValidMobile(mobile, areaCode)) {
      return setErr('请填写正确的手机号码，以便接收订单通知，找回密码等');
    }
    setSending(true);
    setErr('');
    try {
      await postJson('user/login/sendMobileCode', { mobile: mobile.trim(), areaCode });
      setNotice('验证码已发送');
      startCountdown();
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : '验证码发送失败');
    } finally {
      setSending(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isValidMobile(mobile, areaCode)) return setErr('请填写正确的手机号码');
    if (!code.trim()) return setErr('请输入验证码');
    const pwdErr = validatePassword(password);
    if (pwdErr) return setErr(pwdErr);
    setSaving(true);
    setErr('');
    try {
      const data: any = await postJson('user/login/bindMobile', {
        mobile: mobile.trim(),
        email: '',
        mobileCode: code.trim(),
        password,
        areaCode,
        // 微信首登模式才带 openData（内含 bindTicket）；普通换绑不带，后端走旧口径。
        ...(wechatOpenData ? { openData: wechatOpenData } : {}),
      });
      if (data?.needTwoFactor && data?.twoFactorTicket) {
        try { sessionStorage.removeItem('wechatBindOpenData'); } catch { /* 忽略 */ }
        setTwoFactorTicket(data.twoFactorTicket);
        setSaving(false);
        return;
      }
      setNotice('绑定成功');
      if (wechatOpenData) {
        const token = typeof data === 'string' ? data : data?.token || data?.accessToken || '';
        if (token) saveToken(token);
        try { sessionStorage.removeItem('wechatBindOpenData'); } catch { /* 忽略 */ }
      }
      setTimeout(() => window.location.replace('/member/order'), 600);
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : '绑定失败');
      setSaving(false);
    }
  };

  if (twoFactorTicket) {
    return (
      <div className="pc2-form">
        <h2 style={{ margin: 0, textAlign: 'center' }}>双因素验证</h2>
        <TwoFactorChallenge ticket={twoFactorTicket} returnUrl="/member/order" />
      </div>
    );
  }

  return (
    <form className="pc2-form" onSubmit={(event) => void submit(event)}>
      <h2 style={{ margin: 0, textAlign: 'center' }}>绑定手机</h2>
        <aside role="note" style={{ padding: '12px 14px', marginBottom: 14, fontSize: 13, lineHeight: 1.65, textAlign: 'left', color: '#315475', background: '#eff6ff', borderRadius: 10 }}>
          <strong>账号合并说明</strong><br />若手机号已注册，验证后微信将关联该手机号对应的会员账号。不同会员的订单、余额和积分不会自动合并。
        </aside>
      <div style={{ display: 'flex', gap: 8 }}>
        <select className="pc2-input" style={{ width: 110, flexShrink: 0 }} value={areaCode}
          onChange={(event) => setAreaCode(event.target.value)} aria-label="区号">
          <option value="+86">(+86) 中国</option>
          <option value="+61">(+61) 澳洲</option>
        </select>
        <input className="pc2-input" placeholder="请输入手机号" aria-label="请输入手机号" autoComplete="tel"
          maxLength={15} value={mobile} onChange={(event) => setMobile(event.target.value)} />
      </div>
      <p style={{ margin: 0, fontSize: 13, color: '#98a2b3' }}>
        请填写正确的手机号码，以便接收订单通知，找回密码等
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="pc2-input" placeholder="请输入验证码" aria-label="请输入验证码" autoComplete="one-time-code"
          maxLength={8} value={code} onChange={(event) => setCode(event.target.value)} />
        <button type="button" className="pc2-btn pc2-btn-ghost" style={{ flexShrink: 0 }}
          disabled={sending || countdown > 0} onClick={() => void sendCode()}>
          {countdown > 0 ? `${countdown}s` : '获取验证码'}
        </button>
      </div>
      <input className="pc2-input" type="password" placeholder="设置密码（6-20 位字符）" aria-label="设置密码"
        autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      {notice && <div style={{ color: '#1a9e54', fontSize: 14 }}>{notice}</div>}
      {err && <div role="alert" style={{ color: '#e1251b', fontSize: 14 }}>{err}</div>}
      <button type="submit" className="pc2-btn" disabled={saving}>
        {saving ? '提交中...' : '确认'}
      </button>
      <div style={{ textAlign: 'center', fontSize: 14 }}>
        <Link href="/login">返回登录</Link>
      </div>
    </form>
  );
}
