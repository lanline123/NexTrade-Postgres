'use client';

/**
 * PC 注册（路由 /register，/member/register 同页 re-export，同 pc-semi）：
 * 逻辑口径移植 pc-semi src/components/RegisterClient.tsx，视觉沿用 pc2- 样式。
 * - 手机注册 / 邮箱注册双页签；发码前先过滑块（VerifySlide），verifyToken 随发码
 *   提交，后端回 code=1002 时重弹一次带新 token 重试（防死循环）；
 * - 昵称 / 邀请码选填；密码校验与后端 validate_password_strength 同规；
 * - 注册关闭开关 shopRegClosed（common/config/base）非 0 时整页只显关闭提示；
 * - 微信扫码注册：getWxLoginUrl + wechatEvent 轮询（type=1 直登 / 双因素转登录页 /
 *   type=2 先绑手机号），二维码图片走后端 common/util/qrCode（同登录页）；
 * - 第三方注册入口（OAuth 开关开启时显示）。
 * 接口：POST user/login/sendMobileCode、user/login/sendEmailCode（event=login）、
 *       POST user/regist/registAct（带 X-CSRF-Token）、GET common/csrf/create。
 */
import { memberChannels, usernameRule, usernameHint } from '../../../../shared/memberChannels';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import VerifySlide from '../login/VerifySlide';
import { ApiError, getCsrf, isValidEmail, postJson, saveToken, validatePassword } from '../login/auth';
import { OauthButtons, useOauthLogin } from '@/components/oauth';

type Mode = 'username' | 'mobile' | 'email' | 'wechat';

export default function RegisterPage() {
  const [channels, setChannels] = useState(() => memberChannels());
  const [choice, setMode] = useState<Mode>('mobile');
  const [username, setUsername] = useState('');
  const mode = choice === 'wechat' || channels.registrations.some(item => item.key === choice)
    ? choice : channels.registrations[0]?.key;

  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [nickname, setNickname] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [shopRegClosed, setShopRegClosed] = useState(0);
  const [wechatQr, setWechatQr] = useState('');
  const [wechatExpired, setWechatExpired] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const codeRetryRef = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wechatTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wechatTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { switches: oauthSwitches, start: startOauth, anyEnabled: oauthEnabled } = useOauthLogin(setErr);

  useEffect(() => {
    fetch('/api/common/config/base', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        const config = json?.data ?? json;
        setChannels(memberChannels(config));
        setShopRegClosed(Number(config?.shopRegClosed ?? 0));
      })
      .catch(() => undefined);
    return () => {
      if (timer.current) clearInterval(timer.current);
      stopWechat();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const stopWechat = () => {
    if (wechatTimer.current) { clearInterval(wechatTimer.current); wechatTimer.current = null; }
    if (wechatTimeout.current) { clearTimeout(wechatTimeout.current); wechatTimeout.current = null; }
  };

  /** 微信扫码注册：拉取授权 URL + ticket，二维码后端生成，2s 轮询扫码结果（同 pc-semi）。 */
  const showWechatLogin = async () => {
    stopWechat();
    setWechatExpired(false);
    setWechatQr('');
    try {
      const response = await fetch('/api/user/login/getWxLoginUrl', {
        credentials: 'include',
        headers: { 'X-Client-Type': 'pc' },
      });
      const json = await response.json().catch(() => ({}));
      const data = json?.data ?? {};
      const url = typeof data === 'string' ? data : String(data.url || data.qrcodeUrl || '');
      const ticket = typeof data === 'object' ? String(data.ticket || '') : '';
      if (!url || !ticket) { setWechatExpired(true); return; }
      const qrJson = await fetch(`/api/common/util/qrCode?url=${encodeURIComponent(url)}`, {
        credentials: 'include',
      }).then((r) => r.json()).catch(() => ({}));
      const qrData = typeof qrJson?.data === 'string' ? qrJson.data : '';
      if (!qrData) { setWechatExpired(true); return; }
      setWechatQr(qrData.startsWith('data:') || qrData.startsWith('http') ? qrData : `data:image/png;base64,${qrData}`);
      wechatTimer.current = setInterval(async () => {
        try {
          const event = await fetch('/api/user/login/wechatEvent', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'pc' },
            body: JSON.stringify({ key: ticket }),
          }).then((r) => r.json());
          if (event?.code !== undefined && event.code !== 0) return;
          const eventData = event?.data || event;
          if (eventData?.type === 1 && eventData?.needTwoFactor && eventData?.twoFactorTicket) {
            stopWechat();
            sessionStorage.setItem('pendingTwoFactorTicket', eventData.twoFactorTicket);
            window.location.replace('/login');
          } else if (eventData?.type === 1 && eventData?.token) {
            stopWechat();
            saveToken(eventData.token);
            window.location.replace('/member/order');
          } else if (eventData?.type === 2) {
            stopWechat();
            sessionStorage.setItem('wechatBindOpenData', JSON.stringify(eventData.openData ?? {}));
            window.location.replace('/member/bindmobilephone');
          }
        } catch {
          /* 轮询失败忽略，等待超时 */
        }
      }, 2000);
      wechatTimeout.current = setTimeout(() => {
        stopWechat();
        setWechatExpired(true);
      }, 60000);
    } catch {
      setWechatExpired(true);
    }
  };

  useEffect(() => {
    if (mode === 'wechat') void showWechatLogin();
    else stopWechat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  /** 点击获取验证码：先校验格式，再过滑块，成功后才真正发码（同 pc-semi）。 */
  const sendCode = () => {
    if (countdown > 0 || sending) return;
    if (mode === 'mobile' && !/^1\d{10}$/.test(mobile.trim())) return setErr('请输入正确的手机号');
    if (mode === 'email' && !isValidEmail(email)) return setErr('请输入正确的邮箱');
    setErr('');
    codeRetryRef.current = false;
    setVerifyOpen(true);
  };

  const doSendCode = async (verifyToken: string) => {
    setSending(true);
    setErr('');
    try {
      // event 与原版 MobileCode 默认值一致（login）：邮箱码须落 login 命名空间，
      // 后端注册验码按同键消费（同 pc-semi）。
      await postJson(
        mode === 'mobile' ? 'user/login/sendMobileCode' : 'user/login/sendEmailCode',
        mode === 'mobile'
          ? { mobile: mobile.trim(), verifyToken }
          : { email: email.trim(), verifyToken, event: 'login' },
      );
      setNotice('验证码已发送');
      startCountdown();
    } catch (reason) {
      // code=1002 → 后端要求行为验证：重弹滑块，带新 token 重试一次。
      if (reason instanceof ApiError && reason.code === 1002 && !codeRetryRef.current) {
        codeRetryRef.current = true;
        setVerifyOpen(true);
        return;
      }
      setErr(reason instanceof Error ? reason.message : '验证码发送失败');
    } finally {
      setSending(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === 'mobile' && !/^1\d{10}$/.test(mobile.trim())) return setErr('请输入正确的手机号');
    if (mode === 'email' && !isValidEmail(email)) return setErr('请输入正确的邮箱');
    if (mode === 'username' && !usernameRule.test(username.trim())) return setErr(usernameHint);
    if (mode !== 'username' && !code.trim()) return setErr('请输入验证码');
    const pwdErr = validatePassword(password);
    if (pwdErr) return setErr(pwdErr);
    if (password !== confirm) return setErr('两次输入的密码不一致');
    setLoading(true);
    setErr('');
    try {
      const csrf = await getCsrf();
      const body: Record<string, unknown> = {
        password,
        nickname: nickname.trim(),
        mobileCode: mode === 'mobile' ? code.trim() : '',
        emailCode: mode === 'email' ? code.trim() : '',
      };
      if (mode === 'mobile') body.mobile = mobile.trim();
      else if (mode === 'email') body.email = email.trim();
      else if (mode === 'username') {
        body.registType = 'username';
        body.username = username.trim();
      } else return;
      if (inviteCode.trim()) body.inviteCode = inviteCode.trim();
      await postJson('user/regist/registAct', body, { 'X-CSRF-Token': csrf });
      setNotice('注册成功，请登录');
      setTimeout(() => window.location.replace('/login'), 600);
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : '注册失败');
      setLoading(false);
    }
  };

  if (shopRegClosed !== 0 || !mode) {
    return (
      <div className="pc2-form" style={{ alignItems: 'center', textAlign: 'center' }}>
        <h2 style={{ margin: 0 }}>系统已关闭注册</h2>
        <p style={{ margin: 0, color: '#475467', fontSize: 14 }}>注册通道已关闭，如需帮助请联系客服</p>
        <Link className="pc2-btn" href="/login">去登录</Link>
      </div>
    );
  }

  if (mode === 'wechat') {
    return (
      <div className="pc2-form" style={{ alignItems: 'center' }}>
        <h2 style={{ margin: 0, textAlign: 'center' }}>请使用微信扫码安全登录</h2>
        {wechatQr && !wechatExpired ? (
          <img src={wechatQr} alt="微信二维码" width={200} height={200} />
        ) : (
          <div style={{
            width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: '#f7f8fa', color: '#98a2b3', fontSize: 14, borderRadius: 8,
          }}>
            {wechatExpired ? '二维码已失效' : '加载中...'}
          </div>
        )}
        <p style={{ margin: 0, color: '#475467', fontSize: 14 }}>扫码后自动完成注册并登录</p>
        <div style={{ display: 'flex', gap: 12 }}>
          <button type="button" className="pc2-btn pc2-btn-ghost" onClick={() => void showWechatLogin()}>刷新二维码</button>
          <button type="button" className="pc2-btn pc2-btn-ghost" onClick={() => setMode('mobile')}>返回</button>
        </div>
      </div>
    );
  }

  return (
    <form className="pc2-form" onSubmit={(event) => void submit(event)}>
      <div className="pc2-tabs" style={{ marginBottom: 0 }}>
        {channels.registrations.map(item => (
          <a key={item.key} href="#" className={mode === item.key ? 'on' : ''}
            onClick={event => { event.preventDefault(); setMode(item.key); setCode(''); setErr(''); }}>{item.label}</a>
        ))}
      </div>

      {mode === 'username' ? (
                    <input className="pc2-input" autoComplete="username" placeholder="用户名（字母开头，4–24 位）"
                    aria-label="用户名" maxLength={24} value={username} onChange={event => setUsername(event.target.value)} />
                  ) : <>
                  {mode === 'mobile' ? (
        <input className="pc2-input" placeholder="手机号码" aria-label="手机号码" autoComplete="tel"
          maxLength={11} value={mobile} onChange={(event) => setMobile(event.target.value)} />
      ) : (
        <input className="pc2-input" placeholder="邮箱" aria-label="邮箱" autoComplete="email"
          value={email} onChange={(event) => setEmail(event.target.value)} />
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="pc2-input" placeholder="验证码" aria-label="验证码" autoComplete="one-time-code"
          maxLength={8} value={code} onChange={(event) => setCode(event.target.value)} />
        <button type="button" className="pc2-btn pc2-btn-ghost" style={{ flexShrink: 0 }}
          disabled={countdown > 0 || sending} onClick={sendCode}>
          {countdown > 0 ? `${countdown}s` : '获取验证码'}
        </button>
      </div>
                  </>}
      <input className="pc2-input" placeholder="昵称（选填）" aria-label="昵称（选填）" autoComplete="nickname"
        value={nickname} onChange={(event) => setNickname(event.target.value)} />
      <input className="pc2-input" type="password" placeholder="设置密码" aria-label="设置密码"
        autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      <input className="pc2-input" type="password" placeholder="确认密码" aria-label="确认密码"
        autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
      <input className="pc2-input" placeholder="邀请码（选填）" aria-label="邀请码（选填）"
        value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} />

      {notice && <div style={{ color: '#1a9e54', fontSize: 14 }}>{notice}</div>}
      {err && <div role="alert" style={{ color: '#e1251b', fontSize: 14 }}>{err}</div>}

      <div style={{ fontSize: 13, color: '#475467' }}>
        点击注册，表示您同意
        <Link href="/article/issue/info?articleSn=fwxy" target="_blank" style={{ color: 'var(--pc2-brand)' }}>《服务协议》</Link>
        和
        <Link href="/article/issue/info?articleSn=ysxy" target="_blank" style={{ color: 'var(--pc2-brand)' }}>《隐私协议》</Link>
      </div>

      <button type="submit" className="pc2-btn" disabled={loading}>
        {loading ? '注册中...' : '同意协议并注册'}
      </button>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14, flexWrap: 'wrap', gap: 8 }}>
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setMode('wechat')}
            style={{ border: 0, background: 'transparent', color: '#07c160', cursor: 'pointer', fontSize: 14, padding: 0 }}>
            微信扫码注册
          </button>
          {oauthEnabled ? <OauthButtons switches={oauthSwitches} onStart={startOauth} /> : null}
        </span>
        <Link href="/login">已有账号？去登录</Link>
      </div>

      <VerifySlide
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        onSuccess={(token) => {
          setVerifyOpen(false);
          void doSendCode(token);
        }}
      />
    </form>
  );
}
