'use client';

/**
 * PC 登录（pc-astryx 尾巴线A 登录认证）：逻辑口径移植 pc-semi
 * src/components/LoginClient.tsx，视觉沿用 pc-astryx 现有 pc2- 样式。
 * - 密码登录：提交前先过滑块（VerifySlide）带 verifyToken 提交；
 *   接口仍回 code=1002 时再次弹滑块重试；
 * - 短信登录：获取验证码前先过滑块，verifyToken 随发码请求提交；
 * - 微信扫码：GET /api/user/login/getWxLoginUrl（X-Client-Type: pc）
 *   取授权 URL + ticket，二维码图片走后端 GET /api/common/util/qrCode
 *   （pc-astryx 未引入 qrcode 依赖，同 uniapp TigQrcode 的后端生成范式），
 *   POST /api/user/login/wechatEvent {key: ticket} 每 2s 轮询、300s 过期；
 * - 双因素：signin / wechatEvent 回 {needTwoFactor, twoFactorTicket}
 *   时出 TwoFactorChallenge 第二步（pc-semi 密码/短信分支未接此回包，
 *   后端 user_login 实际会回，此处补齐）；sessionStorage
 *   pendingTwoFactorTicket 兼容注册页微信直登转交（同 pc-semi）。
 * - 第三方 OAuth（开关 common/config/base 的 *LoginOn）与联邦登录
 *   （探针 federation/sso/options）入口已接，回调页 /oauth/callback、
 *   /federation/callback；忘记密码 / 注册 / 绑手机号页面已补齐。
 * 未在本线范围：左栏手机扫码图。
 */
import { memberChannels } from '../../../../shared/memberChannels';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import VerifySlide from './VerifySlide';
import { TwoFactorChallenge } from './TwoFactorChallenge';
import { ApiError, getCsrf, isValidMobile, postJson, redirectAfterLogin, saveToken } from './auth';
import { OauthButtons, useOauthLogin } from '@/components/oauth';
import { FederationLoginButton, useFederationSso } from '@/components/federation';

export default function LoginPage() {
  const [channels, setChannels] = useState(() => memberChannels());
  useEffect(() => {
    fetch('/api/common/config/base', { credentials: 'include' })
      .then(r => r.json()).then(json => setChannels(memberChannels(json?.data ?? json)))
      .catch(() => undefined);
  }, []);
  const [chosenTab, setTab] = useState<'normal' | 'mobile'>('normal');
  const tab = channels.sms ? chosenTab : 'normal';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [mobileCode, setMobileCode] = useState('');
  const [areaCode, setAreaCode] = useState('+86');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [wechatMode, setWechatMode] = useState(false);
  const [wechatQr, setWechatQr] = useState('');
  const [wechatExpired, setWechatExpired] = useState(false);
  const [twoFactorTicket, setTwoFactorTicket] = useState('');
  // 滑块：verifyToken 一次性、不入 state，回调里走参数分发（同 pc-semi）。
  const [verifyOpen, setVerifyOpen] = useState(false);
  const sliderPurpose = useRef<'login' | 'sms'>('login');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { switches: oauthSwitches, start: startOauth, anyEnabled: oauthEnabled } = useOauthLogin(setErr);
  const federationSso = useFederationSso(setErr);

  useEffect(() => {
    try {
      const pending = sessionStorage.getItem('pendingTwoFactorTicket');
      if (pending) {
        sessionStorage.removeItem('pendingTwoFactorTicket');
        setTwoFactorTicket(pending);
      }
    } catch {
      /* 忽略 */
    }
    if (new URLSearchParams(window.location.search).get('reset') === '1') {
      setNotice('密码重置成功，请使用新密码登录');
    }
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      if (poll.current) clearInterval(poll.current);
      if (pollTimeout.current) clearTimeout(pollTimeout.current);
    },
    [],
  );

  const stopWechatPoll = () => {
    if (poll.current) clearInterval(poll.current);
    if (pollTimeout.current) clearTimeout(pollTimeout.current);
    poll.current = null;
    pollTimeout.current = null;
  };

  /** 点击获取验证码：先校验手机号，再过滑块，成功后才真正发码（同 pc-semi）。 */
  const requestSendCode = () => {
    if (countdown > 0) return;
    if (!isValidMobile(mobile, areaCode)) return setErr('请输入正确的手机号');
    setErr('');
    sliderPurpose.current = 'sms';
    setVerifyOpen(true);
  };

  const doSendCode = async (verifyToken: string) => {
    try {
      await postJson('user/login/sendMobileCode', { mobile: mobile.trim(), areaCode, verifyToken });
      setNotice('验证码已发送');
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
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : '验证码发送失败');
    }
  };

  /**
   * 登录提交：密码登录未带 verifyToken 时先弹滑块，回调带 token 重入；
   * 短信登录以验证码为凭据不前置滑块（1002 兜底仍保留）。同 pc-semi。
   */
  const submit = async (event?: React.FormEvent, verifyTokenOverride?: string) => {
    event?.preventDefault();
    if (!agreed) return setErr('请先阅读并同意服务协议与隐私协议');
    if (tab === 'normal') {
      if (!username.trim() || !password) return setErr('请输入账号和密码');
      if (!verifyTokenOverride) {
        setErr('');
        sliderPurpose.current = 'login';
        setVerifyOpen(true);
        return;
      }
    } else if (!isValidMobile(mobile, areaCode) || !mobileCode.trim()) {
      return setErr('请输入手机号和验证码');
    }
    setBusy(true);
    setErr('');
    const effectiveVerifyToken = verifyTokenOverride ?? '';
    try {
      const csrf = await getCsrf();
      const result: any = await postJson(
        'user/login/signin',
        tab === 'normal'
          ? { loginType: 'password', username: username.trim(), password, mobile: '', mobileCode: '', verifyToken: effectiveVerifyToken }
          : { loginType: 'mobile', username: '', password: '', mobile: mobile.trim(), mobileCode: mobileCode.trim(), areaCode, verifyToken: effectiveVerifyToken },
        { 'X-CSRF-Token': csrf },
      );
      // 已绑定 TOTP：后端只回挑战 ticket 不签发令牌，出第二步验证。
      if (result?.needTwoFactor && result?.twoFactorTicket) {
        setTwoFactorTicket(String(result.twoFactorTicket));
        setBusy(false);
        return;
      }
      const token = result?.token || result?.accessToken;
      if (!token) throw new Error('登录接口未返回 token');
      saveToken(token);
      redirectAfterLogin();
    } catch (reason) {
      // code=1002 → 弹滑块验证，完成后带 verifyToken 重试（同 pc-semi）。
      if (reason instanceof ApiError && reason.code === 1002) {
        sliderPurpose.current = 'login';
        setVerifyOpen(true);
        setBusy(false);
        return;
      }
      setErr(reason instanceof Error ? reason.message : '登录失败');
      setBusy(false);
    }
  };

  /** 微信扫码登录：X-Client-Type: pc 取二维码 URL + ticket，POST {key} 轮询 wechatEvent（同 pc-semi）。 */
  const openWechat = async () => {
    setWechatMode(true);
    setWechatExpired(false);
    setWechatQr('');
    stopWechatPoll();
    try {
      const response = await fetch('/api/user/login/getWxLoginUrl', {
        credentials: 'include',
        headers: { 'X-Client-Type': 'pc' },
      });
      const json = await response.json().catch(() => ({}));
      const data = json?.data ?? {};
      const url = typeof data === 'string' ? data : String(data.url || data.qrcodeUrl || '');
      const ticket = typeof data === 'object' ? String(data.ticket || '') : '';
      if (!url || !ticket) {
        setWechatExpired(true);
        return;
      }
      // 二维码图片由后端生成（data URL）；裸 base64 / http 地址做兼容兜底。
      const qrJson = await fetch(`/api/common/util/qrCode?url=${encodeURIComponent(url)}`, {
        credentials: 'include',
      })
        .then((r) => r.json())
        .catch(() => ({}));
      const qrData = typeof qrJson?.data === 'string' ? qrJson.data : '';
      if (!qrData) {
        setWechatExpired(true);
        return;
      }
      setWechatQr(
        qrData.startsWith('data:') || qrData.startsWith('http')
          ? qrData
          : `data:image/png;base64,${qrData}`,
      );
      poll.current = setInterval(async () => {
        try {
          const event = await fetch('/api/user/login/wechatEvent', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'pc' },
            body: JSON.stringify({ key: ticket }),
          }).then((r) => r.json());
          // 未扫码时后端回业务错误（1001 未登录），属轮询常态，继续等。
          if (event?.code !== undefined && event.code !== 0) return;
          const eventData = event?.data || event;
          if (eventData?.type === 1 && eventData?.needTwoFactor && eventData?.twoFactorTicket) {
            stopWechatPoll();
            setTwoFactorTicket(String(eventData.twoFactorTicket));
          } else if (eventData?.type === 1 && eventData?.token) {
            stopWechatPoll();
            saveToken(eventData.token);
            redirectAfterLogin();
          } else if (eventData?.type === 2) {
            // 首次微信登录：先绑手机号（bindTicket 在 openData 内，绑手机页归其他线）。
            stopWechatPoll();
            sessionStorage.setItem('wechatBindOpenData', JSON.stringify(eventData.openData ?? {}));
            window.location.replace('/member/bindmobilephone');
          }
        } catch {
          /* 忽略轮询异常 */
        }
      }, 2000);
      // 二维码 state 有效期 300 秒（后端 WECHAT_STATE_TTL_SECS）：超时停轮询提示失效。
      pollTimeout.current = setTimeout(() => {
        stopWechatPoll();
        setWechatExpired(true);
      }, 300_000);
    } catch {
      setWechatExpired(true);
    }
  };

  if (twoFactorTicket) {
    return (
      <div className="pc2-form">
        <h2 style={{ margin: 0, textAlign: 'center' }}>双因素验证</h2>
        <TwoFactorChallenge ticket={twoFactorTicket} onSuccess={() => redirectAfterLogin()} />
        <button
          type="button"
          className="pc2-btn pc2-btn-ghost"
          onClick={() => {
            setTwoFactorTicket('');
            setWechatMode(false);
          }}
        >
          返回登录
        </button>
      </div>
    );
  }

  if (wechatMode) {
    return (
      <div className="pc2-form" style={{ alignItems: 'center' }}>
        <h2 style={{ margin: 0, textAlign: 'center' }}>请使用微信扫码安全登录</h2>
        {wechatQr && !wechatExpired ? (
          <img src={wechatQr} alt="微信二维码" width={200} height={200} />
        ) : (
          <div
            style={{
              width: 200, height: 200, display: 'flex', alignItems: 'center',
              justifyContent: 'center', background: '#f7f8fa', color: '#98a2b3',
              fontSize: 14, borderRadius: 8,
            }}
          >
            {wechatExpired ? '二维码已失效' : '加载中...'}
          </div>
        )}
        <div style={{ display: 'flex', gap: 12 }}>
          <button type="button" className="pc2-btn pc2-btn-ghost" onClick={() => void openWechat()}>
            刷新二维码
          </button>
          <button
            type="button"
            className="pc2-btn pc2-btn-ghost"
            onClick={() => {
              setWechatMode(false);
              stopWechatPoll();
            }}
          >
            返回
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="pc2-form" onSubmit={(event) => void submit(event)}>
      {channels.login ? <>
<div className="pc2-tabs" style={{ marginBottom: 0 }}>
        <a
          href="#"
          className={tab === 'normal' ? 'on' : ''}
          onClick={(event) => {
            event.preventDefault();
            setTab('normal');
            setErr('');
          }}
        >
          密码登录
        </a>
        {channels.sms && <><a
          href="#"
          className={tab === 'mobile' ? 'on' : ''}
          onClick={(event) => {
            event.preventDefault();
            setTab('mobile');
            setErr('');
          }}
        >
          短信登录
        </a>
      </>}</div>

      {tab === 'normal' ? (
        <>
          <input
            className="pc2-input"
            placeholder={channels.login}
            aria-label={channels.login}
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <input
            className="pc2-input"
            type="password"
            placeholder="密码"
            aria-label="密码"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              className="pc2-input"
              style={{ width: 96, flexShrink: 0 }}
              value={areaCode}
              onChange={(event) => setAreaCode(event.target.value)}
              aria-label="区号"
            >
              <option value="+86">(+86)</option>
              <option value="+61">(+61)</option>
            </select>
            <input
              className="pc2-input"
              placeholder="您的手机号"
              aria-label="您的手机号"
              autoComplete="tel"
              maxLength={15}
              value={mobile}
              onChange={(event) => setMobile(event.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="pc2-input"
              placeholder="请输入验证码"
              aria-label="请输入验证码"
              autoComplete="one-time-code"
              maxLength={8}
              value={mobileCode}
              onChange={(event) => setMobileCode(event.target.value)}
            />
            <button
              type="button"
              className="pc2-btn pc2-btn-ghost"
              style={{ flexShrink: 0 }}
              disabled={countdown > 0}
              onClick={requestSendCode}
            >
              {countdown > 0 ? `${countdown}s` : '获取验证码'}
            </button>
          </div>
        </>
      )}

      {notice && <div style={{ color: '#1a9e54', fontSize: 14 }}>{notice}</div>}
      {err && (
        <div role="alert" style={{ color: '#e1251b', fontSize: 14 }}>
          {err}
        </div>
      )}

      <div style={{ fontSize: 13, color: '#475467', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
        <span style={{ color: '#e1251b' }}>*</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
          <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
          <span>已阅读并同意以下协议</span>
        </label>
        <Link href="/article/issue/info?articleSn=fwxy" target="_blank" style={{ color: 'var(--pc2-brand)' }}>
          《服务协议》
        </Link>
        <span>、</span>
        <Link href="/article/issue/info?articleSn=ysxy" target="_blank" style={{ color: 'var(--pc2-brand)' }}>
          《隐私协议》
        </Link>
      </div>

      <Button label={busy ? '登录中…' : '登录'} variant="primary" />
                </> : <p>账号登录已关闭，请使用其他登录方式。</p>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14 }}>
        <button
          type="button"
          onClick={() => void openWechat()}
          style={{ border: 0, background: 'transparent', color: '#07c160', cursor: 'pointer', fontSize: 14, padding: 0 }}
        >
          微信扫码登录
        </button>
        <span style={{ display: 'flex', gap: 16 }}>
          {tab === 'normal' ? <Link href="/member/reset">忘记密码</Link> : null}
          {channels.registrations.length > 0 && <Link href="/register">免费注册</Link>}
        </span>
      </div>

      {(oauthEnabled || federationSso.available) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13, color: '#98a2b3' }}>
          <span>其他登录方式</span>
          <OauthButtons switches={oauthSwitches} onStart={startOauth} />
          {federationSso.available ? (
            <FederationLoginButton
              peerName={federationSso.peerName}
              starting={federationSso.starting}
              onStart={federationSso.start}
            />
          ) : null}
        </div>
      )}

      <VerifySlide
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        onSuccess={(token) => {
          setVerifyOpen(false);
          if (sliderPurpose.current === 'sms') {
            void doSendCode(token);
          } else {
            void submit(undefined, token);
          }
        }}
      />
    </form>
  );
}
