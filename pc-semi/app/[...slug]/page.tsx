import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import PcFooter from '@/components/PcFooter';

import { getServerT } from '@/i18n/server';
/**
 * 兜底路由
 * 源码对照：pages/[...slug].vue —— 未匹配路由渲染 404；
 * 商品下架（?reason=offline）复用同一视图但改用下架文案。
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function LegacyCatchAll({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
    const t = getServerT();
  const raw = searchParams?.reason;
  const reason = Array.isArray(raw) ? raw[0] : raw;
  const offline = reason === 'offline';
  // 真 404（SEO-2）：未知路径此前渲染 404 文案但 HTTP 200 且可索引（软 404）；
  // 仅商品下架提示页保留 200 + noindex，其余一律 notFound()。
  if (!offline) notFound();

  return (
    <>
      <main className="pc-error-page">
        <div className="pc-error-card">
          <div className="pc-error-code">{offline ? t('下架') : '404'}</div>
          <h1>{offline ? t('商品已下架') : '404 - 页面未找到'}</h1>
          <p>{offline ? t('抱歉商品已下架，去查看其他商品') : '抱歉，您所请求的页面不存在。'}</p>
          <div className="pc-error-actions">
            <Link href="/" className="is-primary">{t('返回首页')}</Link>
            {offline ? <Link href="/search">{t('去查看其他商品')}</Link> : null}
          </div>
        </div>
      </main>
      <PcFooter />
    </>
  );
}
