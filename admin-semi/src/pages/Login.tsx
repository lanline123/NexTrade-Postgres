import { useEffect, useRef, useState } from 'react';
import { Toast } from '@douyinfe/semi-ui';
import CommerceMark from './CommerceMark';
import LoginParticles from './LoginParticles';
import OrganizationPicker from './OrganizationPicker';
import { translatedLocales } from '../i18n/config';
import { IconArrowLeft, IconChevronDown, IconGlobe, IconEyeClosed, IconEyeOpened, IconLock, IconPhone, IconUser } from '@douyinfe/semi-icons';
import { clearToken, getLoginLogo, login, LoginApiError, loginMobile, loginTwoFactorVerify, sendMobileCode, setToken, type LoginResult } from '../api';
import { getGlobalSettingsSnapshot, saveGlobalSettingsCache } from '../globalSettings';
import VerifySlide from '../components/VerifySlide';
import { useI18n } from '../i18n';
import { applyAppearance, getStoredAppearance } from '../theme';

function tokenAdminType(token: string): string {
  try {
    const raw = token.split('.')[1] || '';
    const payload = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/')));
    return String(payload.typ || 'admin');
  } catch {
    return 'admin';
  }
}

export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const { t, locale, setLocale } = useI18n();
  const [errorText, setErrorText] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [username, setUsername] = useState('');
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'login' | 'org' | 'twoFactor'>('login');
  // 双因素挑战（原版有 · v6.0.1）：ticket 只放内存，验证通过才签发令牌。
  const [twoFactorTicket, setTwoFactorTicket] = useState('');
  const [twoFactorDisplayName, setTwoFactorDisplayName] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorCodeType, setTwoFactorCodeType] = useState<'totp' | 'backup'>('totp');
  const [account, setAccount] = useState('');
  const [adminId, setAdminId] = useState<number>();
  const [adminType, setAdminType] = useState('admin');
  const [mode, setMode] = useState<'password' | 'mobile'>('password');
  const [mobileValue, setMobileValue] = useState('');
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [logo, setLogo] = useState(() => {
    const cached = getGlobalSettingsSnapshot().adminLightLogo;
    return typeof cached === 'string' ? cached.trim() : '';
  });
  const [failedLogo, setFailedLogo] = useState('');
  const brand = logo && logo !== failedLogo ? logo : '';

  useEffect(() => {
    applyAppearance(getStoredAppearance() || {});
    const controller = new AbortController();
    getLoginLogo(controller.signal).then(value => {
      if (controller.signal.aborted || value === undefined) return;
      setLogo(value);
      saveGlobalSettingsCache({ adminLightLogo: value });
    }).catch(() => { /* 网络异常时继续使用缓存的后台 Logo。 */ });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  /** 滑块验证弹窗（登录失败达阈值、接口返回 1002 时弹出，成功后带令牌重试） */
  const [verifyOpen, setVerifyOpen] = useState(false);
  const pendingCreds = useRef<{ username: string; password: string } | null>(null);

  const handleSubmit = async (values: Record<string, unknown>) => {
    const username = String(values.username || '').trim();
    const password = String(values.password || '');
    if (!username || !password) {
      setErrorText(t('请输入账号和密码'));
      return;
    }
    setLoading(true);
    try {
      const result = await login(username, password);
      await finishLogin(result, username);
    } catch (error) {
      if (error instanceof LoginApiError && error.code === 1002) {
        pendingCreds.current = { username, password };
        setVerifyOpen(true);
        return;
      }
      setErrorText(error instanceof Error ? error.message : t('登录失败'));
    } finally {
      setLoading(false);
    }
  };

  /** 滑块通过后带 captchaVerification 重试密码登录（令牌一次性，不存 state） */
  const retryLoginWithCaptcha = async (verifyToken: string) => {
    const creds = pendingCreds.current;
    pendingCreds.current = null;
    if (!creds) return;
    setLoading(true);
    try {
      const result = await login(creds.username, creds.password, verifyToken);
      await finishLogin(result, creds.username);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t('登录失败'));
    } finally {
      setLoading(false);
    }
  };

  const finishLogin = async (result: LoginResult, displayName: string) => {
    if (result.needTwoFactor && result.twoFactorTicket) {
      setTwoFactorTicket(result.twoFactorTicket);
      setTwoFactorDisplayName(displayName);
      setTwoFactorCode('');
      setTwoFactorCodeType('totp');
      setStep('twoFactor');
      return;
    }
    setToken(result.token);
    for (const key of ['adminType', 'shopId', 'shopType', 'shopTitle', 'vendorId', 'admin_authorities', 'admin_shop_view']) {
      localStorage.removeItem(key);
    }
    setAccount(displayName);
    setAdminId(result.adminId);
    setAdminType(result.adminType || tokenAdminType(result.token));
    setStep('org');
  };

  const sendCode = async () => {
    if (sending || countdown > 0 || loading) return;
    setErrorText('');
    const mobile = mobileValue.trim();
    if (!/^1\d{10}$/.test(mobile)) {
      setErrorText(t('请输入正确的手机号'));
      return;
    }
    setSending(true);
    try {
      await sendMobileCode(mobile);
      Toast.success({ content: t('验证码已发送') });
      setCountdown(60);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t('验证码发送失败'));
    } finally {
      setSending(false);
    }
  };

  const handleMobileSubmit = async (values: Record<string, unknown>) => {
    const mobile = String(values.mobile || '').trim();
    const mobileCode = String(values.mobileCode || '').trim();
    if (!/^1\d{10}$/.test(mobile)) {
      setErrorText(t('请输入正确的手机号'));
      return;
    }
    if (!mobileCode) {
      setErrorText(t('请输入短信验证码'));
      return;
    }
    setLoading(true);
    try {
      const result = await loginMobile(mobile, mobileCode);
      await finishLogin(result, mobile);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t('登录失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setErrorText('');
    setShowPassword(false);
    setCapsLock(false);
    setShowHelp(false);
    if (step === 'twoFactor') titleRef.current?.focus();
  }, [step, mode]);

  const backToLogin = () => {
    if (loading) return;
    if (step === 'org') clearToken();
    pendingCreds.current = null;
    setTwoFactorTicket('');
    setTwoFactorCode('');
    setStep('login');
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || verifyOpen) return;
    setErrorText('');
    if (step === 'twoFactor') {
      const code = twoFactorCode.trim();
      if (!code) return setErrorText(t('请输入验证码'));
      setLoading(true);
      try {
        const result = await loginTwoFactorVerify(twoFactorTicket, code, twoFactorCodeType);
        setTwoFactorTicket('');
        await finishLogin(result, twoFactorDisplayName);
      } catch (error) {
        setErrorText(error instanceof Error ? error.message : t('验证失败'));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!agreed) return setErrorText(t('请先阅读并同意服务协议与隐私协议'));
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (mode === 'password') await handleSubmit(values);
    else await handleMobileSubmit(values);
  };

  const challenge = step === 'twoFactor';
  const mobile = mode === 'mobile';
  const options = challenge ? [t('动态码'), t('备用码')] : [t('密码登录'), t('验证码登录')];
  const first = challenge ? twoFactorCodeType === 'totp' : !mobile;
  const brandImage = brand ? <img src={brand} alt={t('后台 Logo')} onError={() => setFailedLogo(brand)} /> : null;

  return (
    <div className={step === 'org' ? 'nt-access nt-access-org' : 'nt-access'} lang={locale}>
      {step !== 'org' && <LoginParticles />}
      <header className="nt-access-top">
        <div className="nt-brand" dir="ltr">
          {brandImage ? step !== 'login' && brandImage : (
            <>
              <svg width="32" height="32" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
                <path d="M2 29 8 7a4 4 0 0 1 4-3h4l-7 26a3 3 0 0 1-3 2H4q-3 0-2-3ZM20 32l7-26a3 3 0 0 1 3-2h2q3 0 2 3l-6 22a4 4 0 0 1-4 3Z" />
                <path d="M8 7q1-3 4-3h4l12 25q-1 3-4 3h-4Z" />
              </svg>
              <strong>NexTrade</strong>
            </>
          )}
        </div>
        <label className="nt-locale">
            <IconGlobe />
            {translatedLocales().find(item => item.code === locale)?.nativeLabel}
            <IconChevronDown size="small" />
            <select aria-label={t('语言')} value={locale} onChange={e => void setLocale(e.target.value as typeof locale)}>
              {translatedLocales().map(item => <option key={item.code} value={item.code}>{item.nativeLabel}</option>)}
            </select>
        </label>
      </header>
      <main className="nt-access-panel">
        {step === 'org' ? (
          <OrganizationPicker account={account} adminId={adminId} adminType={adminType} logo={brand} onBack={backToLogin} onSuccess={onSuccess} />
        ) : (
          <section className="nt-access-form" key={step} aria-labelledby="nt-login-title">
            {challenge && <button className="nt-back" type="button" disabled={loading} onClick={backToLogin}>
              <IconArrowLeft />{t('返回登录')}
            </button>}
            {step === 'login' && (brandImage || <CommerceMark />)}
            <h1 id="nt-login-title" ref={titleRef} tabIndex={-1}>
              {challenge ? t('两步验证') : t('登录管理后台')}
            </h1>
            {challenge && <p className="nt-access-sub">{t('请输入验证器动态码或备用码完成登录')}</p>}
            <form onSubmit={submit} onInput={() => setErrorText('')}>
              <div className="nt-access-modes" data-active={first ? 0 : 1} role="group" aria-label={challenge ? t('两步验证') : t('登录方式')}>
                {options.map((name, i) => <button key={name} type="button" aria-pressed={first === (i === 0)}
                  disabled={loading || sending} onClick={() => {
                    if (first === (i === 0)) return;
                    setErrorText('');
                    if (challenge) {
                      setTwoFactorCode('');
                      setTwoFactorCodeType(i ? 'backup' : 'totp');
                    } else setMode(i ? 'mobile' : 'password');
                  }}>
                    {!challenge && (i ? <IconPhone /> : <IconUser />)}
                    {name}
                  </button>)}
              </div>
              {challenge ? (
                <label className="nt-control" key={twoFactorCodeType}>
                  <IconLock />
                  <input name="otp" autoComplete="one-time-code" inputMode={first ? 'numeric' : 'text'}
                    aria-label={options[first ? 0 : 1]} value={twoFactorCode} onChange={e => setTwoFactorCode(e.target.value)}
                    maxLength={first ? 6 : 11} placeholder={first ? t('6 位动态码') : t('备用码（XXXXX-XXXXX）')} />
                </label>
              ) : mobile ? (
                <div key="phone" className="nt-access-fields">
                  <label><span>{t('手机号')}</span>
                    <span className="nt-control">
                      <input name="mobile" type="tel" autoComplete="tel" placeholder={t('请输入手机号')}
                        value={mobileValue} maxLength={11} onChange={e => setMobileValue(e.target.value)} />
                    </span>
                  </label>
                  <div><label htmlFor="nt-sms">{t('短信验证码')}</label>
                    <div className="nt-control">
                      <input id="nt-sms" name="mobileCode" autoComplete="one-time-code" inputMode="numeric"
                        placeholder={t('请输入短信验证码')} />
                      <button type="button" className="nt-code" disabled={sending || countdown > 0 || loading}
                        onClick={() => void sendCode()}>
                        {countdown > 0 ? countdown + 's ' + t('后重发') : sending ? t('发送中') : t('获取验证码')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div key="password" className="nt-access-fields">
                  <label><span>{t('账号')}</span>
                    <span className="nt-control">
                      <input name="username" value={username} onChange={e => setUsername(e.target.value)}
                        autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={t('请输入用户名')} />
                    </span>
                  </label>
                  <div>
                    <div className="nt-password-label"><label htmlFor="nt-password">{t('密码')}</label>
                      <button type="button" aria-expanded={showHelp} onClick={() => setShowHelp(!showHelp)}>{t('忘记密码？')}</button>
                    </div>
                    <div className="nt-control">
                      <input id="nt-password" name="password" type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password" placeholder={t('请输入密码')}
                        onKeyUp={e => setCapsLock(e.getModifierState('CapsLock'))} onBlur={() => setCapsLock(false)} />
                      <button type="button" className="nt-eye" aria-pressed={showPassword}
                        aria-label={showPassword ? t('隐藏密码') : t('显示密码')}
                        onClick={() => setShowPassword(!showPassword)}>{showPassword ? <IconEyeOpened /> : <IconEyeClosed />}</button>
                    </div>
                    {capsLock && <div className="nt-hint">{t('大写锁定已开启')}</div>}
                    {showHelp && <div className="nt-hint">{t('忘记密码请联系平台管理员重置')}</div>}
                  </div>
                </div>
              )}
              {errorText && <div className="nt-access-error" role="alert">{errorText}</div>}
              <button className="nt-access-primary" type="submit" disabled={loading || sending || verifyOpen} aria-busy={loading}>
                {loading && <span className="nt-spinner" />}
                {loading ? t('登录中') : challenge ? t('验证并登录') : t('登录')}
              </button>
              {!challenge && <div className="nt-agreement">
                <label><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />{t('我已阅读并同意')}</label>
                <a href="/article/issue/info?articleSn=fwxy" target="_blank" rel="noreferrer">{t('《服务协议》')}</a>
                {t('和')}<a href="/article/issue/info?articleSn=ysxy" target="_blank" rel="noreferrer">{t('《隐私协议》')}</a>
              </div>}
            </form>
          </section>
        )}
      </main>
      {step !== 'org' && <footer className="nt-access-footer">© {new Date().getFullYear()} NexTrade</footer>}
      <VerifySlide open={verifyOpen} onClose={() => { pendingCreds.current = null; setVerifyOpen(false); }}
        onSuccess={token => { setVerifyOpen(false); void retryLoginWithCaptcha(token); }} />
    </div>
  );
}
