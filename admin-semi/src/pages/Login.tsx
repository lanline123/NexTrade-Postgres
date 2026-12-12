import { useEffect, useRef, useState } from 'react';
import { Button, Form, Input, Toast, Typography } from '@douyinfe/semi-ui';
import { IconArrowLeft, IconHome, IconLock, IconPhone, IconSearch, IconUser } from '@douyinfe/semi-icons';
import { apiGet, login, LoginApiError, loginMobile, loginTwoFactorVerify, sendMobileCode, setToken, type LoginResult } from '../api';
import VerifySlide from '../components/VerifySlide';
import { useI18n } from '../i18n';
import { applyAppearance, getStoredAppearance } from '../theme';

const { Title, Text } = Typography;

interface OrgShop {
  shopId: number;
  shopTitle?: string;
  shopType?: number;
  shopLogo?: string;
}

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
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'login' | 'org' | 'twoFactor'>('login');
  // 双因素挑战（原版有 · v6.0.1）：ticket 只放内存，验证通过才签发令牌。
  const [twoFactorTicket, setTwoFactorTicket] = useState('');
  const [twoFactorDisplayName, setTwoFactorDisplayName] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorCodeType, setTwoFactorCodeType] = useState<'totp' | 'backup'>('totp');
  const [account, setAccount] = useState('');
  const [adminType, setAdminType] = useState('admin');
  const [shops, setShops] = useState<OrgShop[]>([]);
  const [orgKeyword, setOrgKeyword] = useState('');
  const [mode, setMode] = useState<'password' | 'mobile'>('password');
  const [mobileValue, setMobileValue] = useState('');
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    applyAppearance(getStoredAppearance() || {});
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const chooseAdmin = () => {
    localStorage.setItem('adminType', 'admin');
    localStorage.removeItem('shopId');
    onSuccess();
  };

  const chooseShop = (shop: OrgShop) => {
    localStorage.setItem('adminType', 'shop');
    localStorage.setItem('shopId', String(shop.shopId));
    if (shop.shopTitle) localStorage.setItem('shopTitle', shop.shopTitle);
    onSuccess();
  };

  /** 滑块验证弹窗（登录失败达阈值、接口返回 1002 时弹出，成功后带令牌重试） */
  const [verifyOpen, setVerifyOpen] = useState(false);
  const pendingCreds = useRef<{ username: string; password: string } | null>(null);

  const handleSubmit = async (values: Record<string, unknown>) => {
    const username = String(values.username || '').trim();
    const password = String(values.password || '');
    if (!username || !password) {
      Toast.warning({ content: t('请输入账号和密码') });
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
      Toast.error({ content: error instanceof Error ? error.message : t('登录失败') });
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
      Toast.error({ content: error instanceof Error ? error.message : t('登录失败') });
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
    localStorage.removeItem('adminType');
    localStorage.removeItem('shopId');
    const type = result.adminType || tokenAdminType(result.token);
    setAccount(displayName);
    setAdminType(type);
    Toast.success({ content: t('登录成功') });

    try {
      const resultShops = await apiGet<any>('/merchant/shop/myShop', {
        sortField: 'lastLoginTime',
      });
      const list: OrgShop[] = resultShops?.shop?.list || [];
      setShops(list);
      setOrgKeyword('');
      setStep('org');
    } catch {
      onSuccess();
    }
  };

  /** 组织选择搜索：与顶栏 SelectShopModal 同口径（trim + 小写子串匹配店铺名，清空恢复全量） */
  const orgNormalized = orgKeyword.trim().toLocaleLowerCase();
  const filteredShops = orgNormalized
    ? shops.filter((shop) => String(shop.shopTitle ?? '').toLocaleLowerCase().includes(orgNormalized))
    : shops;

  const sendCode = async () => {
    if (sending || countdown > 0) return;
    const mobile = mobileValue.trim();
    if (!/^1\d{10}$/.test(mobile)) {
      Toast.warning({ content: t('请输入正确的手机号') });
      return;
    }
    setSending(true);
    try {
      await sendMobileCode(mobile);
      Toast.success({ content: t('验证码已发送') });
      setCountdown(60);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('验证码发送失败') });
    } finally {
      setSending(false);
    }
  };

  const handleMobileSubmit = async (values: Record<string, unknown>) => {
    const mobile = String(values.mobile || '').trim();
    const mobileCode = String(values.mobileCode || '').trim();
    if (!/^1\d{10}$/.test(mobile)) {
      Toast.warning({ content: t('请输入正确的手机号') });
      return;
    }
    if (!mobileCode) {
      Toast.warning({ content: t('请输入短信验证码') });
      return;
    }
    setLoading(true);
    try {
      const result = await loginMobile(mobile, mobileCode);
      await finishLogin(result, mobile);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('登录失败') });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-aurora login-aurora--one" />
      <div className="login-aurora login-aurora--two" />

      <div className="login-shell">
        <aside className="login-hero">
          <div className="login-hero-grid" />
          <div className="login-hero-rings">
            <span />
            <span />
            <span />
          </div>

          <div className="login-hero-brand">
            <span className="login-hero-mark">
              <svg viewBox="0 0 40 40" fill="none" role="img" aria-label="NexTrade">
                <rect width="40" height="40" rx="12" fill="var(--primary)" />
                <path d="M11 28V12h4.9l8.2 10.7V12H29v16h-4.9l-8.2-10.7V28H11Z" fill="#fff" />
              </svg>
            </span>
            <div>
              <strong>NexTrade</strong>
              <small>数字化交易底座</small>
            </div>
          </div>

          <div className="login-hero-copy">
            <div className="login-hero-meta">
              <span className="login-hero-eyebrow">DIGITAL COMMERCE INFRASTRUCTURE</span>
              <span className="login-ai-tag"><i />AI READY</span>
            </div>
            <h1>
              构建下一代
              <br />
              <em>数字化交易底座</em>
            </h1>
            <p>统一商品、交易、支付、履约与结算能力，连接业务系统与 AI 智能体，让每一次交易更高效、更智能。</p>
          </div>

          <div className="login-hero-points">
            <div>
              <strong>全链路</strong>
              <span>交易履约</span>
            </div>
            <div>
              <strong>AI Ready</strong>
              <span>智能运营扩展</span>
            </div>
            <div>
              <strong>多租户</strong>
              <span>弹性扩展</span>
            </div>
          </div>

          <div className="login-hero-footer">© 2026 NexTrade · {t('数字化交易底座')}</div>
        </aside>

        <main className="login-panel">
          <div className="login-mobile-brand">
            <span>
              <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
                <rect width="40" height="40" rx="12" fill="var(--primary)" />
                <path d="M11 28V12h4.9l8.2 10.7V12H29v16h-4.9l-8.2-10.7V28H11Z" fill="#fff" />
              </svg>
            </span>
            <strong>NexTrade</strong>
          </div>
          <div className="login-card">
            {step === 'twoFactor' ? (
              <>
                <div className="login-card-head">
                  <span className="login-card-eyebrow">TWO-FACTOR</span>
                  <h2>{t('两步验证')}</h2>
                  <p>{t('请输入验证器动态码或备用码完成登录')}</p>
                </div>
                <Form
                  onSubmit={async () => {
                    const code = twoFactorCode.trim();
                    if (!code) {
                      Toast.warning({ content: t('请输入验证码') });
                      return;
                    }
                    setLoading(true);
                    try {
                      const result = await loginTwoFactorVerify(twoFactorTicket, code, twoFactorCodeType);
                      setTwoFactorTicket('');
                      await finishLogin(result, twoFactorDisplayName);
                    } catch (error) {
                      Toast.error({ content: error instanceof Error ? error.message : t('验证失败') });
                    } finally {
                      setLoading(false);
                    }
                  }}
                  labelPosition="top"
                  className="login-form"
                >
                  <div className="login-tabs" role="tablist">
                    <button
                      type="button"
                      className={twoFactorCodeType === 'totp' ? 'is-active' : ''}
                      role="tab"
                      aria-selected={twoFactorCodeType === 'totp'}
                      onClick={() => setTwoFactorCodeType('totp')}
                    >
                      {t('动态码')}
                    </button>
                    <button
                      type="button"
                      className={twoFactorCodeType === 'backup' ? 'is-active' : ''}
                      role="tab"
                      aria-selected={twoFactorCodeType === 'backup'}
                      onClick={() => setTwoFactorCodeType('backup')}
                    >
                      {t('备用码')}
                    </button>
                  </div>
                  <Input
                    value={twoFactorCode}
                    onChange={setTwoFactorCode}
                    placeholder={twoFactorCodeType === 'totp' ? t('6 位动态码') : t('备用码（XXXXX-XXXXX）')}
                    size="large"
                    prefix={<IconLock />}
                    autoComplete="one-time-code"
                    maxLength={twoFactorCodeType === 'totp' ? 6 : 11}
                  />
                  <Button
                    theme="solid"
                    type="primary"
                    htmlType="submit"
                    loading={loading}
                    block
                    size="large"
                    className="login-submit"
                  >
                    {t('验证并登录')}
                  </Button>
                  <Button
                    theme="borderless"
                    block
                    onClick={() => {
                      setTwoFactorTicket('');
                      setStep('login');
                    }}
                  >
                    {t('返回登录')}
                  </Button>
                </Form>
              </>
            ) : step === 'login' ? (
              <>
                <div className="login-card-head">
                  <span className="login-card-eyebrow">WELCOME BACK</span>
                  <h2>欢迎回来</h2>
                  <p>登录运营管理后台，继续你的工作</p>
                </div>

                <div className="login-tabs" role="tablist">
                  <button
                    type="button"
                    className={mode === 'password' ? 'is-active' : ''}
                    role="tab"
                    aria-selected={mode === 'password'}
                    onClick={() => setMode('password')}
                  >
                    密码登录
                  </button>
                  <button
                    type="button"
                    className={mode === 'mobile' ? 'is-active' : ''}
                    role="tab"
                    aria-selected={mode === 'mobile'}
                    onClick={() => setMode('mobile')}
                  >
                    手机登录
                  </button>
                </div>

                {mode === 'password' ? (
                  <Form onSubmit={handleSubmit} labelPosition="top" className="login-form">
                    <Form.Input
                      field="username"
                      placeholder="请输入用户名"
                      size="large"
                      prefix={<IconUser />}
                      autoComplete="username"
                    />
                    <Form.Input
                      field="password"
                      mode="password"
                      placeholder="请输入密码"
                      size="large"
                      prefix={<IconLock />}
                      autoComplete="current-password"
                    />

                    <div className="login-options login-options--mobile">
                      {/* 原「记住登录状态」勾选框从未接线（令牌恒存 localStorage）、
                          「忘记密码？」是 javascript:; 死链——假控件比没有更伤信任，一并去除，
                          换成与手机登录同形的如实提示（管理员密码由平台管理员在后台重置） */}
                      <span className="login-mobile-hint">忘记密码请联系平台管理员重置</span>
                    </div>

                    <Button
                      theme="solid"
                      type="primary"
                      htmlType="submit"
                      loading={loading}
                      block
                      size="large"
                      className="login-submit"
                    >
                      登 录
                    </Button>
                  </Form>
                ) : (
                  <Form onSubmit={handleMobileSubmit} labelPosition="top" className="login-form">
                    <Form.Input
                      field="mobile"
                      placeholder="请输入手机号"
                      size="large"
                      prefix={<IconPhone />}
                      autoComplete="tel"
                      onChange={(value) => setMobileValue(String(value ?? ''))}
                    />
                    <Form.Input
                      field="mobileCode"
                      placeholder="请输入短信验证码"
                      size="large"
                      prefix={<IconLock />}
                      autoComplete="one-time-code"
                      suffix={
                        <Button
                          theme="borderless"
                          size="small"
                          htmlType="button"
                          className="login-code-btn"
                          disabled={sending || countdown > 0}
                          onClick={() => void sendCode()}
                        >
                          {countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}
                        </Button>
                      }
                    />

                    <div className="login-options login-options--mobile">
                      <span className="login-mobile-hint">未绑定手机号请联系管理员</span>
                    </div>

                    <Button
                      theme="solid"
                      type="primary"
                      htmlType="submit"
                      loading={loading}
                      block
                      size="large"
                      className="login-submit"
                    >
                      登 录
                    </Button>
                  </Form>
                )}

                <div className="login-agreement">
                  <input type="checkbox" defaultChecked />
                  <span>我已阅读并同意</span>
                  <a href="javascript:;">《用户服务协议》</a>
                  <a href="javascript:;">《用户隐私协议》</a>
                </div>

              </>
            ) : (
              <div className="login-org">
                <button type="button" className="login-org-back" onClick={() => setStep('login')}>
                  <IconArrowLeft /> 返回登录
                </button>
                <span className="login-card-eyebrow">SELECT ORGANIZATION</span>
                <Title heading={3} style={{ margin: '8px 0 6px' }}>
                  选择进入的组织
                </Title>
                <Text type="tertiary">{account} 已绑定以下组织，请选择要进入的后台</Text>

                <div className="login-org-section">
                  <button type="button" className="login-org-card" onClick={chooseAdmin}>
                    <span className="login-org-avatar">
                      <IconUser />
                    </span>
                    <span className="login-org-main">
                      <span className="login-org-name">管理后台</span>
                      <span className="login-org-meta">{adminType === 'admin' ? 'admin' : account}</span>
                    </span>
                  </button>
                </div>

                <div className="login-org-section">
                  <div className="login-org-label">店铺</div>
                  {shops.length > 0 && (
                    <Input
                      prefix={<IconSearch />}
                      value={orgKeyword}
                      placeholder={t('请输入组织名称')}
                      showClear
                      onChange={setOrgKeyword}
                      style={{ width: '100%', marginBottom: 10 }}
                    />
                  )}
                  {shops.length ? (
                    filteredShops.length ? (
                      filteredShops.map((shop) => (
                        <button
                          key={shop.shopId}
                          type="button"
                          className="login-org-card"
                          onClick={() => chooseShop(shop)}
                        >
                          <span className="login-org-avatar">
                            {shop.shopLogo ? <img src={shop.shopLogo} alt="" /> : <IconHome />}
                          </span>
                          <span className="login-org-main">
                            <span className="login-org-name">{shop.shopTitle || `店铺 ${shop.shopId}`}</span>
                            <span className="login-org-meta">
                              {shop.shopType === 1 ? '单机设备' : '店铺'} · {shop.shopId}
                            </span>
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="login-org-empty">{t('暂无搜索结果')}</div>
                    )
                  ) : (
                    <div className="login-org-empty">暂无可用店铺</div>
                  )}
                </div>
              </div>
            )}
            <div className="login-safe">
              <IconLock />
              <span>安全登录 · 数据全程加密传输</span>
            </div>
          </div>
        </main>
      </div>

      {/* 滑块行为验证码：登录失败达阈值（1002）时弹出，通过后带令牌重试 */}
      <VerifySlide
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        onSuccess={(token) => {
          setVerifyOpen(false);
          void retryLoginWithCaptcha(token);
        }}
      />
    </div>
  );
}
