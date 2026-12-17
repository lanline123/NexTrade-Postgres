'use client';

/**
 * 联邦登录入口（我方新增，万象互联三期① 前台接缝；成员站登录页入口）。
 * 逻辑口径移植 pc-semi src/components/federation/useFederationSso.ts +
 * FederationLoginButton.tsx，去 Semi Toast / i18n。
 *
 * 流程（接口照 pc-semi）：
 * 1. 显隐探针 GET /api/federation/sso/options（匿名只读）→ {available, peerName}；
 *    未启用/探针失败入口不渲染（fail-soft，不影响本站账号登录主链）。
 * 2. 发起 POST /api/federation/sso/start {callbackUrl} → {authorizeUrl} 整页跳中枢授权页
 *    （中枢侧同意面为本站同构路由 /federation/authorize）。
 * 3. 中枢同意后回跳本站 /federation/callback?code=&state= 换本站令牌
 *    （拒绝时回带 federationSso=denied）。
 */
import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost } from '@/lib/api';

interface SsoOptions {
  available: boolean;
  peerName: string;
}

export function useFederationSso(onError?: (message: string) => void): {
  available: boolean;
  peerName: string;
  starting: boolean;
  start: () => void;
} {
  const [options, setOptions] = useState<SsoOptions>({ available: false, peerName: '' });
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let alive = true;
    apiGet<SsoOptions>('federation/sso/options')
      .then((data) => {
        if (alive && data) setOptions({ available: !!data.available, peerName: data.peerName || '' });
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const start = useCallback(() => {
    if (starting) return;
    setStarting(true);
    (async () => {
      try {
        const callbackUrl = `${window.location.origin}/federation/callback`;
        const data = await apiPost<{ authorizeUrl: string }>('federation/sso/start', { callbackUrl });
        if (!data?.authorizeUrl) throw new Error('联邦登录暂不可用');
        window.location.href = data.authorizeUrl;
      } catch (error) {
        onError?.(error instanceof Error ? error.message : '联邦登录暂不可用');
        setStarting(false);
      }
    })();
  }, [starting, onError]);

  return { available: options.available, peerName: options.peerName, starting, start };
}

/** 联邦登录入口按钮（纯文字，中枢名进 title 悬停提示，同 pc-semi）。 */
export function FederationLoginButton({
  peerName,
  starting,
  onStart,
}: {
  peerName: string;
  starting: boolean;
  onStart: () => void;
}) {
  return (
    <button
      type="button"
      disabled={starting}
      onClick={onStart}
      title={peerName ? `使用${peerName}账号登录` : '联邦登录'}
      style={{
        border: '1px solid #d0d5dd', background: '#fff', color: '#344054',
        borderRadius: 16, padding: '4px 12px', fontSize: 13, cursor: 'pointer',
      }}
    >
      {starting ? '正在跳转...' : '联邦登录'}
    </button>
  );
}
