'use client';

/**
 * PC 登录（三套装修样式 + 当前线上双栏扫码版）
 *
 * 布局：浅灰页面底 + 居中白色圆角卡（阴影），卡内左右双栏——
 * 左栏「手机扫码」：二维码指向移动端 H5（/mobile），扫码打开手机版商城；
 * 右栏：密码登录 / 短信登录双页签 + 协议勾选 + 全宽主题色登录按钮，
 * 底部一行左侧第三方登录、右侧忘记密码 / 免费注册。
 * 配色用全站主题色（--main-bg），不照搬淘宝橙。样式在
 * app/auth.scss 的 .pg-login-card / .login-card__* 段（手工维护）。
 * 样式 3 保持当前线上固定浅灰底与双栏扫码布局；样式 1/2 消费登录装修中的
 * 头部、背景图和背景色。旧配置无 loginModeVersion 时继续展示样式 3。
 *
 * 逻辑与旧版对应：
 * - 密码登录：提交前先过滑块行为验证（VerifySlide），带 verifyToken 提交；
 *   接口仍返回 code=1002 时再次弹滑块重试；
 * - 短信登录：获取验证码前先过滑块，verifyToken 随发码请求提交（后端带了必校验）；
 * - 微信扫码：GET /api/user/login/getWxLoginUrl + wechatEvent 轮询（右侧社交区入口）；
 * - 第三方 OAuth（Google/Facebook/Twitter-X）按钮组。
 * - 联邦登录（万象互联三期① 前台接缝）：探针 GET /api/federation/sso/options
 *   确认可用才在社交区显示「联邦登录」，点击调 sso/start 跳中枢授权页，
 *   回调落地页 /federation/callback 换本站令牌；未启用时零显示零影响。
 */
import { memberChannels } from '../../../shared/memberChannels';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { Toast } from '@douyinfe/semi-ui';
import type { PcLoginDecorate } from '@/lib/api';
import { imageFormat } from '@/lib/image';

import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import VerifySlide from '@/components/VerifySlide';
import { useOauthLogin, OauthButtons } from '@/components/oauth/useOauthLogin';
import { TwoFactorChallenge } from '@/components/oauth/TwoFactorChallenge';
import { useFederationSso } from '@/components/federation/useFederationSso';
import { FederationLoginButton } from '@/components/federation/FederationLoginButton';
async function getCsrf(): Promise<string> {
  const response = await fetch('/api/common/csrf/create', { credentials: 'include' });
  const json = await response.json();
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    throw new Error(json.msg || (i18n.t('获取 CSRF Token 失败') as string));
  }
  return typeof json.data === 'string' ? json.data : json.data?.token || '';
}

/**
 * 登录接口错误（保留业务 code：code=1002 时需弹滑块验证后带 verifyToken 重试）。
 */
class ApiError extends Error {
  code?: number;

  constructor(message: string, code?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

async function postJson(path: string, body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`/api/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : {};
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    const code = typeof json.code === 'number' ? json.code : undefined;
    throw new ApiError(
      json.msg || json.message || (i18n.t('请求失败（{code}）', { code: response.status }) as string),
      code,
    );
  }
  return json.data ?? json;
}

/** 只允许站内绝对路径回跳：拒绝 `//evil.com` 这类协议相对 URL 与外站地址（防开放重定向）。 */
function safeInternalPath(raw: string | null, fallback = '/member'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  return raw;
}

function redirectAfterLogin() {
  const params = new URLSearchParams(window.location.search);
  const target = safeInternalPath(params.get('redirect') || params.get('returnUrl'));
  window.location.replace(target);
}

export type PcLoginMode = 1 | 2 | 3;

/** 旧数据没有样式版本标记；线上实际一直展示双栏扫码版，因此按样式 3 保持现状。 */
export function resolvePcLoginMode(decorate?: PcLoginDecorate | null): PcLoginMode {
  const mode = Number(decorate?.loginMode);
  if (mode === 3) return 3;
  if (Number(decorate?.loginModeVersion) >= 2 && (mode === 1 || mode === 2)) return mode;
  return 3;
}

function readFlag(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'string') return !['0', 'false', 'off', 'no'].includes(value.trim().toLowerCase());
  return Boolean(value);
}

/**
 * 手机号校验按区号分流（与后端 validate_sms_mobile 的 6–20 位数字口径衔接）：
 * +86 保持中国大陆 11 位口径；其它区号（如 +61）只校验纯数字长度，
 * 此前一律套 ^1\d{10}$ 会让 +61 等国际号码永远无法通过。
 */
function isValidMobile(mobile: string, areaCode: string): boolean {
  const value = mobile.trim();
  if (areaCode === '+86') return /^1\d{10}$/.test(value);
  return /^\d{6,15}$/.test(value);
}

export default function LoginClient({
  shopName = '万物新生',
  shopLogo = '',
  channelConfig,
  shopRegClosed = 0,
  decorate,
}: {
  /** 店铺名称（logo 缺省时展示文字），来自 common/config/base */
  shopName?: string;
  /** 店铺 logo（顶栏展示） */
  shopLogo?: string;
  /** 后台注册开关：0 = 允许注册（展示注册入口） */
  channelConfig?: object | null;
  shopRegClosed?: number;
  /** 登录页装修配置：样式 3 为当前双栏扫码版；样式 1/2 消费背景与头部配置 */
  decorate?: PcLoginDecorate | null;
}) {
    const { t } = useTranslation();
  const loginMode = resolvePcLoginMode(decorate);
  const legacyBgUrl = decorate?.backgroundPic?.picUrl || decorate?.backgroundPic?.picThumb || '';
  const legacyBgStyle: CSSProperties = {
    backgroundImage: legacyBgUrl ? `url(${imageFormat(legacyBgUrl)})` : undefined,
    backgroundColor: decorate?.backgroundColor || '#f5f6fa',
  };
  const legacyHeaderHeight = Math.max(50, Math.min(120, Number(decorate?.headerHeight) || 70));
  const legacyLogoWidth = Math.max(10, Math.min(160, Number(decorate?.logoWidth) || 140));
  const legacyLogoHeight = Math.max(10, Math.min(60, Number(decorate?.logoHeight) || 40));
  const legacyWarpHeight = Math.max(620, Number(decorate?.warpHeight) || 620);
  const legacyHeaderShadow = readFlag(decorate?.headerShadow, true);
  const legacyShowWelcome = readFlag(decorate?.showWelcome, true);

  const channels = memberChannels(channelConfig);
  const wechatEnabled = Boolean(channelConfig && 'openWechatOauth' in channelConfig && Number(channelConfig.openWechatOauth) === 1);
  const [chosenTab, setTab] = useState<'normal' | 'mobile'>('normal');
  const tab = channels.sms ? chosenTab : 'normal';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [mobileCode, setMobileCode] = useState('');
  const [areaCode, setAreaCode] = useState('+86');
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [wechatMode, setWechatMode] = useState(false);
  const [twoFactorTicket, setTwoFactorTicket] = useState('');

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
  }, []);
  const [wechatQr, setWechatQr] = useState('');
  const [wechatExpired, setWechatExpired] = useState(false);
  const [mobileQr, setMobileQr] = useState('');
  /**
   * 滑块行为验证码：密码登录提交前、短信发码前主动弹出；
   * 登录接口返回 code=1002 时也会弹出（后端失败次数触发的兜底）。
   * verifyToken 不入 state：后端校验成功后 token 即失效（防重放），
   * 且 React 18 批处理 setState，回调里读 state 是旧值——一律走参数传递。
   * sliderPurpose 区分本次滑块的用途（登录提交 / 发送验证码）。
   */
  const [verifyOpen, setVerifyOpen] = useState(false);
  const sliderPurpose = useRef<'login' | 'sms'>('login');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    if (poll.current) clearInterval(poll.current);
    if (pollTimeout.current) clearTimeout(pollTimeout.current);
  }, []);

  /** 找回密码成功后经 /login?reset=1 回跳：给出明确成功提示（此前参数被忽略、无任何反馈） */
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('reset') === '1') {
      Toast.success({ content: '密码重置成功，请使用新密码登录' });
    }
  }, []);

  /** 左栏扫码二维码：指向移动端 H5 入口，扫码打开手机版商城 */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const QRCode = (await import('qrcode')).default;
        const url = await QRCode.toDataURL(`${window.location.origin}/mobile`, { width: 196, margin: 1 });
        if (!cancelled) setMobileQr(url);
      } catch {
        /* 二维码生成失败时左栏显示占位文案 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * 第三方登录开关（源码 components/member/login/OverseasLogin.vue:117-127）。
   * 后台配置项：common/config/base → googleLoginOn / facebookLoginOn / twitterLoginOn。
   */
  const { switches: oauthSwitches, start: startOauth } = useOauthLogin();

  /**
   * 联邦登录入口（万象互联三期① 前台接缝）：探针确认本站已启用联邦
   * 会员模块且有可用中枢连接时才渲染；未启用/探针失败不显示，
   * 不影响本站账号登录。
   */
  const federationSso = useFederationSso();

  /** 点击获取验证码：先校验手机号，再过滑块，成功后才真正发码 */
  const requestSendCode = () => {
    if (countdown > 0) return;
    if (!isValidMobile(mobile, areaCode)) return setError('请输入正确的手机号');
    setError('');
    sliderPurpose.current = 'sms';
    setVerifyOpen(true);
  };

  const doSendCode = async (verifyToken: string) => {
    try {
      await postJson('user/login/sendMobileCode', { mobile: mobile.trim(), areaCode, verifyToken });
      Toast.success({ content: '验证码已发送' });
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
      setError(reason instanceof Error ? reason.message : '验证码发送失败');
    }
  };

  /**
   * 登录提交。
   * 密码登录且未带 verifyToken 时，先弹滑块验证，成功后由回调带 token 重入；
   * 短信登录本身以验证码为凭据，不前置滑块（1002 兜底仍保留）。
   * @param event 表单事件（可选，滑块验证回调重试时无事件）
   * @param verifyTokenOverride 滑块验证得到的 verifyToken（显式传入，避免读到批处理前的旧 state）
   */
  const submit = async (event?: React.FormEvent, verifyTokenOverride?: string) => {
    event?.preventDefault();
    if (!agreed) return setError('请先阅读并同意服务协议与隐私协议');
    if (tab === 'normal') {
      if (!username.trim() || !password) return setError('请输入账号和密码');
      if (!verifyTokenOverride) {
        setError('');
        sliderPurpose.current = 'login';
        setVerifyOpen(true);
        return;
      }
    } else if (!isValidMobile(mobile, areaCode) || !mobileCode.trim()) {
      return setError('请输入手机号和验证码');
    }
    setLoading(true);
    setError('');
    /** 滑块验证得到的 verifyToken（仅重试时传入，首次登录为空）。 */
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
      const authToken = result?.token || result?.accessToken;
      if (!authToken) throw new Error('登录接口未返回 token');
      localStorage.setItem('accessToken', authToken);
      document.cookie = `accessToken=${encodeURIComponent(authToken)}; path=/; max-age=604800; SameSite=Lax`;
      Toast.success({ content: '登录成功' });
      redirectAfterLogin();
    } catch (reason) {
      // code=1002 → 弹滑块验证，完成后带 verifyToken 重试
      if (reason instanceof ApiError && reason.code === 1002) {
        sliderPurpose.current = 'login';
        setVerifyOpen(true);
        setLoading(false);
        return;
      }
      setError(reason instanceof Error ? reason.message : '登录失败');
      setLoading(false);
    }
  };
  /** 源码 showWechatLogin：微信扫码登录（X-Client-Type: pc 取二维码 + ticket，POST {key} 轮询 wechatEvent） */
  const openWechat = async () => {
    setWechatMode(true);
    setWechatExpired(false);
    if (poll.current) clearInterval(poll.current);
    if (pollTimeout.current) clearTimeout(pollTimeout.current);
    try {
      const response = await fetch('/api/user/login/getWxLoginUrl', {
        credentials: 'include',
        headers: { 'X-Client-Type': 'pc' },
      });
      const json = await response.json();
      const data = json?.data ?? {};
      const url = typeof data === 'string' ? data : String(data.url || data.qrcodeUrl || '');
      const ticket = typeof data === 'object' ? String(data.ticket || '') : '';
      if (!url || !ticket) {
        setWechatExpired(true);
        return;
      }
      const QRCode = (await import('qrcode')).default;
      setWechatQr(await QRCode.toDataURL(url, { width: 200, margin: 1 }));
      poll.current = setInterval(async () => {
        try {
          const event = await fetch('/api/user/login/wechatEvent', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'pc' },
            body: JSON.stringify({ key: ticket }),
          }).then((r) => r.json());
          // 未扫码时后端回业务错误（1001 未登录），属轮询常态，继续等
          if (event?.code !== undefined && event.code !== 0) return;
          const data = event?.data || event;
          if (data?.type === 1 && data?.needTwoFactor && data?.twoFactorTicket) {
            // 微信扫码直登命中已绑定 TOTP 的账号：停轮询，出第二步挑战。
            if (poll.current) clearInterval(poll.current);
            if (pollTimeout.current) clearTimeout(pollTimeout.current);
            setTwoFactorTicket(data.twoFactorTicket);
          } else if (data?.type === 1 && data?.token) {
            if (poll.current) clearInterval(poll.current);
            if (pollTimeout.current) clearTimeout(pollTimeout.current);
            localStorage.setItem('accessToken', data.token);
            document.cookie = `accessToken=${encodeURIComponent(data.token)}; path=/; max-age=604800; SameSite=Lax`;
            Toast.success({ content: '微信授权成功' });
            redirectAfterLogin();
          } else if (data?.type === 2) {
            // 首次微信登录：先绑手机号（后端 bindTicket 一次性凭证在 openData 内）
            if (poll.current) clearInterval(poll.current);
            if (pollTimeout.current) clearTimeout(pollTimeout.current);
            sessionStorage.setItem('wechatBindOpenData', JSON.stringify(data.openData ?? {}));
            window.location.replace('/member/bindmobilephone');
          }
        } catch {
          /* 忽略轮询异常 */
        }
      }, 2000);
      // 二维码 state 有效期 300 秒（后端 WECHAT_STATE_TTL_SECS）：超时停轮询并提示
      // 失效，避免像此前一样无限轮询、二维码过期了用户也无从得知。
      pollTimeout.current = setTimeout(() => {
        if (poll.current) clearInterval(poll.current);
        setWechatExpired(true);
      }, 300_000);
    } catch {
      setWechatExpired(true);
    }
  };

  return (
    <>
      {loginMode !== 3 ? (
        <header
          className={`pc-login-mode-header${loginMode === 1 ? ' is-classic' : ''}`}
          style={{
            height: legacyHeaderHeight,
            boxShadow: legacyHeaderShadow ? '0 2px 12px rgba(0, 0, 0, .04), 0 4px 6px rgba(0, 0, 0, .06)' : 'none',
          }}
        >
          <div className="pc-login-mode-header__inner">
            <Link href="/" className="pc-login-mode-header__logo">
              {shopLogo ? (
                <img
                  src={imageFormat(shopLogo)}
                  alt={shopName}
                  style={{ maxWidth: legacyLogoWidth, maxHeight: legacyLogoHeight, objectFit: 'contain' }}
                />
              ) : (
                <span>{shopName}</span>
              )}
            </Link>
            {legacyShowWelcome ? (
              <div className="pc-login-mode-header__info">
                <span>{t('您好，欢迎光临')}{shopName}{t('！')}</span>
                {shopRegClosed === 0 && channels.registrations.length > 0 ? <Link href="/register">{t('没有账号？注册新用户！')}</Link> : null}
              </div>
            ) : null}
          </div>
        </header>
      ) : null}

      <div
        className={loginMode === 3 ? 'pg-login-card' : 'pdp-login pg-auth-login'}
        style={loginMode === 3 ? undefined : legacyBgStyle}
      >
        {loginMode === 3 ? (
          <header className="login-card__topbar">
            <Link href="/" className="login-card__logo">
              {shopLogo ? (
                <img src={imageFormat(shopLogo)} alt={shopName} />
              ) : (
                <span className="login-card__logo-text">{shopName}</span>
              )}
            </Link>
            <div className="login-card__topbar-info">
              <span className="login-card__welcome">{t('您好，欢迎光临')}{shopName}{t('！')}</span>
              {shopRegClosed === 0 && channels.registrations.length > 0 ? (
                <Link className="login-card__switch" href="/register">{t('没有账号？注册新用户！')}</Link>
              ) : null}
            </div>
          </header>
        ) : null}

        <div
          className={
            loginMode === 3
              ? 'login-card__stage'
              : `pdp-login__center${loginMode === 2 ? ' pdp-login__center--modern' : ''}`
          }
          style={loginMode === 3 ? undefined : { minHeight: legacyWarpHeight }}
        >
          <div className={loginMode === 3 ? 'login-card' : 'pdp-login__card'}>
            {/* 样式三当前线上版才有左栏手机扫码 */}
            {loginMode === 3 ? (
              <aside className="login-card__qr">
                <h3 className="login-card__qr-title">{t('手机扫码')}</h3>
                <p className="login-card__qr-sub">{t('打开手机版商城')}</p>
                <div className="login-card__qr-box">
                  {mobileQr ? (
                    <img src={mobileQr} alt={t('手机版商城二维码')} />
                  ) : (
                    <div className="login-card__qr-empty">{t('加载中...')}</div>
                  )}
                </div>
                <p className="login-card__qr-tip">{t('使用手机浏览器或微信扫一扫')}</p>
              </aside>
            ) : null}

            {/* 登录表单 / 微信扫码面板 */}
            <div className={loginMode === 3 ? 'login-card__main' : 'pdp-login__card-main'}>
            {twoFactorTicket ? (
              <div className="login-card__wechat-panel">
                <h2 className="login-card__title login-card__title--center">{t('双因素验证')}</h2>
                <TwoFactorChallenge ticket={twoFactorTicket} onSuccess={() => redirectAfterLogin()} />
              </div>
            ) : wechatEnabled && wechatMode ? (
              <div className="login-card__wechat-panel">
                <h2 className="login-card__title login-card__title--center">{t('请使用微信扫码安全登录')}</h2>
                {wechatQr && !wechatExpired ? (
                  <img className="login-card__wxqr" src={wechatQr} alt={t('微信二维码')} />
                ) : (
                  <div className="login-card__wxqr login-card__wxqr--empty">{wechatExpired ? t('二维码已失效') : t('加载中...')}</div>
                )}
                <div className="login-card__wechat-actions">
                  <button type="button" className="login-card__btn-secondary" onClick={() => void openWechat()}>
                    {t('刷新二维码')}
                  </button>
                  <button
                    type="button"
                    className="login-card__btn-secondary"
                    onClick={() => {
                      setWechatMode(false);
                      if (poll.current) clearInterval(poll.current);
                      if (pollTimeout.current) clearTimeout(pollTimeout.current);
                    }}
                  >
                    {t('返回')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {channels.login ? <>
<div className="login-card__tabs">
                  <button
                    type="button"
                    className={`login-card__tab${tab === 'normal' ? ' is-active' : ''}`}
                    onClick={() => {
                      setTab('normal');
                      setError('');
                    }}
                  >
                    {t('密码登录')}
                  </button>
                  {channels.sms && <><span className="login-card__tab-sep" />
                  <button
                    type="button"
                    className={`login-card__tab${tab === 'mobile' ? ' is-active' : ''}`}
                    onClick={() => {
                      setTab('mobile');
                      setError('');
                    }}
                  >
                    {t('短信登录')}
                  </button>
                </>}</div>

                <form className="login-card__form" onSubmit={submit}>
                  {tab === 'normal' ? (
                    <>
                      <label className="login-card__field">
                        <input
                          className="login-card__input"
                          value={username}
                          onChange={(event) => setUsername(event.target.value)}
                          placeholder={t(channels.login)}
                          aria-label={t(channels.login)}
                          autoComplete="username"
                        />
                      </label>
                      <label className="login-card__field">
                        <input
                          className="login-card__input"
                          type="password"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          placeholder={t('密码')}
                          aria-label={t('密码')}
                          autoComplete="current-password"
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="login-card__field login-card__field--row">
                        <select
                          className="login-card__select"
                          value={areaCode}
                          onChange={(event) => setAreaCode(event.target.value)}
                          aria-label={t('区号')}
                        >
                          <option value="+86">(+86)</option>
                          <option value="+61">(+61)</option>
                        </select>
                        <input
                          className="login-card__input"
                          value={mobile}
                          onChange={(event) => setMobile(event.target.value)}
                          placeholder={t('您的手机号')}
                          aria-label={t('您的手机号')}
                          maxLength={15}
                          autoComplete="tel"
                        />
                      </div>
                      <label className="login-card__field login-card__field--code">
                        <input
                          className="login-card__input"
                          value={mobileCode}
                          onChange={(event) => setMobileCode(event.target.value)}
                          placeholder={t('请输入验证码')}
                          aria-label={t('请输入验证码')}
                          maxLength={8}
                          autoComplete="one-time-code"
                        />
                        <button className="login-card__code-btn" type="button" disabled={countdown > 0} onClick={requestSendCode}>
                          {countdown > 0 ? `${countdown}s` : t('获取验证码')}
                        </button>
                      </label>
                    </>
                  )}

                  {error ? <div className="login-card__error" role="alert">{error}</div> : null}

                  <div className="login-card__agree">
                    <span className="login-card__agree-star">*</span>
                    <label className="login-card__checkbox">
                      <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
                      <span>{t('已阅读并同意以下协议')}</span>
                    </label>
                    <Link className="login-card__agree-link" href="/article/issue/info?articleSn=fwxy" target="_blank">
                      {t('《服务协议》')}
                    </Link>
                    <span>{t('、')}</span>
                    <Link className="login-card__agree-link" href="/article/issue/info?articleSn=ysxy" target="_blank">
                      {t('《隐私协议》')}
                    </Link>
                  </div>

                  <button className="login-card__submit" type="submit" disabled={!agreed || loading}>
                    {loading ? t('登录中...') : t('登录')}
                  </button>
                </form>
                </> : <p>账号登录已关闭，请使用其他登录方式。</p>}

                <div className="login-card__foot">
                  <div className="login-card__social">
                    {wechatEnabled ? (
                      <button className="login-card__wechat" type="button" onClick={() => void openWechat()} title={t('微信扫码登录')}>
                        <img src="/assets/images/user/login/ico_wx.png" width={22} height={22} alt={t('微信扫码登录')} />
                      </button>
                    ) : null}
                    <OauthButtons switches={oauthSwitches} onStart={startOauth} />
                    {federationSso.available ? (
                      <FederationLoginButton
                        peerName={federationSso.peerName}
                        starting={federationSso.starting}
                        onStart={federationSso.start}
                      />
                    ) : null}
                  </div>
                  <div className="login-card__links">
                    {tab === 'normal' ? <Link href="/member/reset">{t('忘记密码')}</Link> : null}
                    {shopRegClosed === 0 && channels.registrations.length > 0 ? <Link href="/register">{t('免费注册')}</Link> : null}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 滑块行为验证码：密码登录提交前 / 短信发码前主动弹出；1002 时兜底重弹 */}
      <VerifySlide
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        onSuccess={(token) => {
          // token 一次性，回调里直接用参数分发，不写 state
          setVerifyOpen(false);
          if (sliderPurpose.current === 'sms') {
            void doSendCode(token);
          } else {
            void submit(undefined, token);
          }
        }}
      />
    </div>
    </>
  );
}
