import './globals.css';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Providers } from './providers';
import Header from '@/components/Header';
import { serverGetOrNull } from '@/lib/api';
import { getSeoTemplateSettings } from '@/lib/seo-template';
import { SEO_NOINDEX, SITE_URL, absoluteUrl, splitKeywords } from '@/lib/seo-site';

/**
 * 站点级 SEO 元数据（原版有 · 口径对齐 pc-semi app/layout.tsx generateMetadata）：
 * - title = 后台 shopTitle（poweredByStatus != 1 时拼 "-powered by nextrade"）；
 *   子页面只写页名、站名后缀由 title.template 统一拼，对象页 TDK 用 absolute 绕过。
 * - description/keywords/favicon = shopDesc/shopKeywords/icoImg；
 *   网站名称/默认分享图取 admin SEO 模板页（sys/seo/templates），空回落商城名。
 * - 无 middleware 注入 pathname，canonical 由各公开页自指（首页/商品/分类/搜索），
 *   根布局不声明，避免全站 canonical 误指首页。
 * 接口失败一律回落默认值，店面不因 SEO 取数挂掉（60s Data Cache 与正文同源去重）。
 */
export async function generateMetadata(): Promise<Metadata> {
  const [base, seo]: [any, Awaited<ReturnType<typeof getSeoTemplateSettings>>] = await Promise.all([
    serverGetOrNull('common/config/base'),
    getSeoTemplateSettings(),
  ]);
  const shopTitle = String(base?.shopTitle || seo.shopTitle || base?.shopName || 'NexTrade');
  const siteName = seo.siteName || String(base?.shopName || base?.shopTitleSuffix || shopTitle);
  const title = Number(base?.poweredByStatus ?? 0) !== 1 ? `${shopTitle}-powered by nextrade` : shopTitle;
  const description = String(base?.shopDesc || seo.shopDesc || '');
  const keywords = splitKeywords(base?.shopKeywords || seo.shopKeywords);
  const icoImg = String(base?.icoImg || '');
  const shareImage = seo.shareImage || icoImg;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: `%s · ${siteName}` },
    ...(description ? { description } : {}),
    ...(keywords ? { keywords } : {}),
    ...(icoImg ? { icons: { icon: icoImg } } : {}),
    applicationName: siteName,
    formatDetection: { telephone: false, email: false, address: false },
    openGraph: {
      type: 'website',
      locale: 'zh_CN',
      siteName,
      title,
      ...(description ? { description } : {}),
      url: absoluteUrl('/'),
      ...(shareImage ? { images: [{ url: shareImage, alt: siteName }] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      ...(description ? { description } : {}),
      ...(shareImage ? { images: [shareImage] } : {}),
    },
    // 普通页不输出 robots meta 即等价 index,follow，且不与 404 自动 noindex 冲突；
    // 并行验证期 PC2_SEO_NOINDEX=1 时全站 noindex（见 lib/seo-site）。
    ...(SEO_NOINDEX
      ? { robots: { index: false, follow: false } }
      : { other: { googlebot: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1' } }),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const base: any = await serverGetOrNull('common/config/base');
  const siteName = base?.shopName || base?.siteName || base?.name || 'NexTrade';
  // 结构化数据（Organization + WebSite，口径对齐 pc-semi 根布局）：
  // 名称/描述/logo 全取后台配置，缺失字段不编造。
  const siteDescription = String(base?.shopDesc || '');
  const siteLogo = String(base?.shopLogo || base?.icoImg || '');
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: siteName,
      url: absoluteUrl('/'),
      ...(siteLogo ? { logo: siteLogo } : {}),
      ...(siteDescription ? { description: siteDescription } : {}),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: siteName,
      url: absoluteUrl('/'),
      inLanguage: 'zh-CN',
      ...(siteDescription ? { description: siteDescription } : {}),
      potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: `${absoluteUrl('/search')}?keyword={search_term_string}` },
        'query-input': 'required name=search_term_string',
      },
    },
  ];
  const navRaw: any = await serverGetOrNull('common/pc/getNav');
  const list: any[] = Array.isArray(navRaw) ? navRaw : navRaw?.mainNav || navRaw?.records || navRaw?.list || [];
  const nav = list
    .map((n: any) => ({ name: String(n.title || n.navName || n.name || ''), href: String(typeof n.link === 'string' ? n.link : n.link?.link || n.navUrl || n.url || '/') }))
    .filter((n) => n.name)
    .slice(0, 10);
  return (
    <html lang="zh-CN">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <Providers>
          <Header siteName={siteName} nav={nav} />
          <main className="pc2-main">
            <div className="pc2-wrap">{children}</div>
          </main>
          <footer className="pc2-footer">
            <div className="pc2-wrap">
              <div>{siteName} · NexTrade PC（Astryx 版，并行验证中）</div>
              <div style={{ marginTop: 8 }}><Link href="/">首页</Link> / <Link href="/category">分类</Link> / <Link href="/shop">店铺街</Link> / <Link href="/seckill">秒杀</Link> / <Link href="/joining">拼团</Link> / <Link href="/article">资讯中心</Link> / <Link href="/help">帮助中心</Link> / <Link href="/join">商家入驻</Link> / <Link href="/pcmobile">手机版</Link></div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
