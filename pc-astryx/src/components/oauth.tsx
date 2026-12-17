'use client';

/**
 * 第三方 OAuth 登录（Google / Facebook / Twitter-X 等，登录页 / 注册页共用入口）。
 * 逻辑口径移植 pc-semi src/components/oauth/useOauthLogin.tsx，去 Semi Toast / i18n；
 * pc-astryx 无品牌图标资产，按钮用文字标签（品牌名同时进 aria-label / title）。
 *
 * 流程（接口照 pc-semi）：
 * 1. GET /api/user/oauth/render/{source}?redirectUri=...&returnUrl=...&platform=pc → 授权 URL
 *    （state 前缀编码 provider；returnUrl 只透传站内路径防开放重定向）
 * 2. 整页跳第三方授权页
 * 3. 回调 /oauth/callback?code=..&state=.. → POST /api/user/oauth/callback/{source} 换 token
 * 开关来自 common/config/base 的 *LoginOn，关闭的渠道不渲染。
 */
import { useCallback, useEffect, useState } from 'react';

export type OauthSource =
  | 'google' | 'facebook' | 'twitter' | 'apple' | 'microsoft'
  | 'tiktok' | 'amazon' | 'paypal' | 'instagram';

export type OauthSwitches = Record<OauthSource, boolean>;

const SOURCES: Array<{ source: OauthSource; label: string; switchKey: string }> = [
  { source: 'google', label: 'Google', switchKey: 'googleLoginOn' },
  { source: 'facebook', label: 'Facebook', switchKey: 'facebookLoginOn' },
  { source: 'twitter', label: 'Twitter/X', switchKey: 'twitterLoginOn' },
  { source: 'apple', label: 'Apple', switchKey: 'appleLoginOn' },
  { source: 'microsoft', label: 'Microsoft', switchKey: 'microsoftLoginOn' },
  { source: 'tiktok', label: 'TikTok', switchKey: 'tiktokLoginOn' },
  { source: 'amazon', label: 'Amazon', switchKey: 'amazonLoginOn' },
  { source: 'paypal', label: 'PayPal', switchKey: 'paypalLoginOn' },
  { source: 'instagram', label: 'Instagram', switchKey: 'instagramLoginOn' },
];

const EMPTY_SWITCHES: OauthSwitches = {
  google: false, facebook: false, twitter: false, apple: false, microsoft: false,
  tiktok: false, amazon: false, paypal: false, instagram: false,
};

export function useOauthLogin(onError?: (message: string) => void): {
  switches: OauthSwitches;
  start: (source: OauthSource) => void;
  anyEnabled: boolean;
} {
  const [switches, setSwitches] = useState<OauthSwitches>(EMPTY_SWITCHES);

  useEffect(() => {
    let alive = true;
    fetch('/api/common/config/base', { credentials: 'include' })
      .then((response) => response.json())
      .then((json) => {
        if (!alive) return;
        const data = (json?.data ?? json) as Record<string, unknown>;
        const on = (key: string) => {
          const value = data?.[key];
          return value === 1 || value === '1' || value === true;
        };
        const next = { ...EMPTY_SWITCHES };
        SOURCES.forEach(({ source, switchKey }) => { next[source] = on(switchKey); });
        setSwitches(next);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const start = useCallback((source: OauthSource) => {
    (async () => {
      try {
        const redirectUri = `${window.location.origin}/oauth/callback`;
        // 后端 render 只认 returnUrl 并写进 state 供回调页回跳；只透传站内路径。
        const current = new URLSearchParams(window.location.search);
        const rawReturn = current.get('redirect') || current.get('returnUrl') || '/member/order';
        const returnUrl =
          rawReturn.startsWith('/') && !rawReturn.startsWith('//') && !rawReturn.includes('\\')
            ? rawReturn
            : '/member/order';
        const response = await fetch(
          `/api/user/oauth/render/${source}?redirectUri=${encodeURIComponent(redirectUri)}&returnUrl=${encodeURIComponent(returnUrl)}&platform=pc`,
          { credentials: 'include' },
        );
        const json = await response.json().catch(() => ({}));
        if (!response.ok || (json.code !== undefined && json.code !== 0)) {
          throw new Error(json.msg || json.message || '第三方登录暂不可用');
        }
        const url = typeof json?.data === 'string' ? json.data : String(json?.data?.url || '');
        if (!url) throw new Error('第三方登录暂不可用');
        window.location.href = url;
      } catch (error) {
        onError?.(error instanceof Error ? error.message : '第三方登录暂不可用');
      }
    })();
  }, [onError]);

  return { switches, start, anyEnabled: Object.values(switches).some(Boolean) };
}

/** 第三方登录按钮组：只渲染后台已开启的渠道。 */
export function OauthButtons({
  switches,
  onStart,
}: {
  switches: OauthSwitches;
  onStart: (source: OauthSource) => void;
}) {
  const enabled = SOURCES.filter(({ source }) => switches[source]);
  if (!enabled.length) return null;
  return (
    <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
      {enabled.map(({ source, label }) => (
        <button
          key={source}
          type="button"
          aria-label={label}
          title={label}
          onClick={() => onStart(source)}
          style={{
            border: '1px solid #d0d5dd', background: '#fff', color: '#344054',
            borderRadius: 16, padding: '4px 12px', fontSize: 13, cursor: 'pointer',
          }}
        >
          {label}
        </button>
      ))}
    </span>
  );
}
