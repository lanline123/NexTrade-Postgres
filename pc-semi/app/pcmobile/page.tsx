'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { useTranslation } from 'react-i18next';
function isMobileDevice(): boolean {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

export default function PcMobilePage() {
    const { t } = useTranslation();
  const [h5Domain, setH5Domain] = useState('');
  const [ready, setReady] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    fetch('/api/common/config/base')
      .then((response) => response.json())
      .then((json) => setH5Domain(String(json?.data?.h5Domain || '')))
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  const h5Url = useMemo(() => {
    if (!ready) return '';
    const params = new URLSearchParams(window.location.search);
    const src = params.get('src') || '';
    const path = params.get('path') || '';
    params.delete('src');
    params.delete('path');
    const query = params.toString();

    if (src) {
      try {
        const allowOrigins = [window.location.origin];
        if (h5Domain) allowOrigins.push(new URL(h5Domain).origin);
        if (allowOrigins.includes(new URL(src).origin)) return src;
      } catch {
        // fall through
      }
    }
    const base = h5Domain ? `${h5Domain}${path}` : `${window.location.origin}/mobile${path}`;
    return query ? `${base}?${query}` : base;
  }, [ready, h5Domain]);

  useEffect(() => {
    if (!h5Url) return;
    if (isMobileDevice()) window.location.replace(h5Url);
  }, [h5Url]);

  /*
   * H5 内导航同步回写父页 path（2026-12-16 用户报 path 一直不变）：
   * 原版 pcMobile 与我方旧实现都是静态 iframe，path 只在进页时读一次，
   * iframe 内 SPA 跳转不回写，地址栏永远停在入口页，刷新/分享也回入口。
   * H5 与父页同源（h5Domain 同域 /mobile），可直接读 iframe 当前地址：
   * 剥掉 H5 部署前缀后把 path + 其余参数 replaceState 回父页 URL，
   * 不触发重渲染（h5Url 依赖不变）、不重载 iframe；src 模式同步 src 全址。
   * 跨源时读不到（抛错）则静默跳过，保持旧行为。
   */
  useEffect(() => {
    if (!h5Url || isMobileDevice()) return;
    let prefix = '/mobile';
    try {
      if (h5Domain) prefix = new URL(h5Domain).pathname.replace(/\/+$/, '') || '/mobile';
    } catch {
      // h5Domain 非法时沿用 /mobile 前缀
    }
    const sync = () => {
      try {
        const loc = iframeRef.current?.contentWindow?.location;
        if (!loc || loc.href === 'about:blank') return;
        const parent = new URL(window.location.href);
        if (parent.searchParams.has('src')) {
          if (parent.searchParams.get('src') === loc.href) return;
          parent.searchParams.set('src', loc.href);
        } else {
          let pathname = loc.pathname || '/';
          if (prefix && (pathname === prefix || pathname.startsWith(`${prefix}/`))) {
            pathname = pathname.slice(prefix.length) || '/';
          }
          const next = new URLSearchParams();
          next.set('path', pathname);
          new URLSearchParams(loc.search).forEach((value, key) => {
            if (key !== 'path' && key !== 'src') next.append(key, value);
          });
          if (parent.search === `?${next.toString()}`) return;
          parent.search = next.toString();
        }
        window.history.replaceState(window.history.state, '', parent.toString());
      } catch {
        // 跨源 iframe 不可读，跳过同步
      }
    };
    const timer = window.setInterval(sync, 500);
    return () => window.clearInterval(timer);
  }, [h5Url, h5Domain]);

  if (!ready || !h5Url) {
    /* 配置返回前不再整页空白：壳内给「加载中...」占位（2026-11-17 用户报白屏） */
    return (
      <div className="pc-mobile-shell">
        <div style={{ margin: 'auto', color: '#98a2b3', fontSize: 14 }}>{t('加载中...')}</div>
      </div>
    );
  }
  return (
    <div className="pc-mobile-shell">
      <iframe ref={iframeRef} src={h5Url} className="pc-mobile-iframe" title={t('移动端预览')} allowFullScreen />
    </div>
  );
}
