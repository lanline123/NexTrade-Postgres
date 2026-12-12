'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { buildH5Url, isCrawlerUserAgent, mapPcPathToH5 } from '@/lib/seo-mobile';

/**
 * 移动端浏览器自动跳转 H5（对齐旧版 view/pc app.vue handlerToMobile + isMobileBrowser）。
 *
 * - 条件：移动 UA（或微信浏览器 + 触屏）&& 后台 base 配置 autoRedirect === 1
 * - 目标：base 配置 h5Domain（缺省回落 /mobile）
 * - 页面映射与服务端 middleware/alternate 共用 seo-mobile 映射表
 *   （home/product/category/article/shop）；无法映射回落 H5 首页（旧行为）
 * - 服务端已 302 的页面到不了这里；本组件是服务端配置读不到等情形的兜底
 * - 防循环：目标与当前同源同路径时跳过；PC 根页不跳回自身
 * - /activity 自定义页不跳（对齐旧版 route.path !== '/activity' 分支）
 */

const MOBILE_UA_PATTERN =
  /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile|phone|harmonyos|openharmony|hm os|arkweb/i;

function isMobileBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  const isWechatBrowser = /micromessenger/.test(ua);
  const hasTouchCapability = 'ontouchstart' in window || navigator.maxTouchPoints > 1;
  return MOBILE_UA_PATTERN.test(ua) || (isWechatBrowser && hasTouchCapability);
}

function normalizePath(path: string): string {
  return path.replace(/\/+$/, '') || '/';
}

export default function MobileRedirect() {
  const pathname = usePathname() || '/';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isMobileBrowser()) return;
    if (isCrawlerUserAgent(navigator.userAgent)) return;
    if (pathname === '/activity' || pathname.startsWith('/activity/')) return;
    // 装修预览不跳（对齐旧版 previewId 语义：预览在 PC 端看效果）
    if (new URLSearchParams(window.location.search).get('previewId')) return;

    const redirect = (h5Domain: string) => {
      const currentUrl = new URL(window.location.href);
      // 与服务端同一映射表；无法映射回落 H5 首页（保持旧行为）
      const suffix = mapPcPathToH5(currentUrl.pathname, currentUrl.searchParams) ?? '';
      const target = buildH5Url(h5Domain, suffix, currentUrl.origin);
      // 防循环：目标与当前同址、或已在 H5 路径内时不跳
      if (target === currentUrl.toString()) return;
      try {
        const targetUrl = new URL(target);
        if (
          targetUrl.origin === currentUrl.origin &&
          normalizePath(currentUrl.pathname).startsWith(`${normalizePath(targetUrl.pathname)}/`)
        ) {
          return;
        }
      } catch {
        return;
      }
      window.location.replace(target);
    };

    fetch('/api/common/config/base')
      .then((response) => response.json())
      .then((json) => {
        const config = json?.data || {};
        if (Number(config.autoRedirect) !== 1) return;
        redirect(String(config.h5Domain || ''));
      })
      .catch(() => undefined);
  }, [pathname]);

  return null;
}
