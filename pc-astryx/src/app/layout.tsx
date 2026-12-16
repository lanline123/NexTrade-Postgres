import './globals.css';
import type { Metadata } from 'next';
import { Providers } from './providers';
import Header from '@/components/Header';
import { serverGetOrNull } from '@/lib/api';

export const metadata: Metadata = { title: 'NexTrade 商城', description: 'NexTrade PC 商城（Astryx 版）' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const base: any = await serverGetOrNull('common/config/base');
  const siteName = base?.shopName || base?.siteName || base?.name || 'NexTrade';
  const navRaw: any = await serverGetOrNull('common/pc/getNav');
  const list: any[] = Array.isArray(navRaw) ? navRaw : navRaw?.mainNav || navRaw?.records || navRaw?.list || [];
  const nav = list
    .map((n: any) => ({ name: String(n.title || n.navName || n.name || ''), href: String(typeof n.link === 'string' ? n.link : n.link?.link || n.navUrl || n.url || '/') }))
    .filter((n) => n.name)
    .slice(0, 10);
  return (
    <html lang="zh-CN">
      <body>
        <Providers>
          <Header siteName={siteName} nav={nav} />
          <main className="pc2-main">
            <div className="pc2-wrap">{children}</div>
          </main>
          <footer className="pc2-footer">
            <div className="pc2-wrap">
              <div>{siteName} · NexTrade PC（Astryx 版，并行验证中）</div>
              <div style={{ marginTop: 8 }}>首页 / 分类 / 购物车 / 我的订单</div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
