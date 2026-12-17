import './globals.css';
import type { Metadata } from 'next';
import { Providers } from './providers';
import Header, { type HeaderNavItem } from '@/components/Header';
import Footer from '@/components/Footer';
import { parseThemeStyle, themeVarsToCss } from '@/lib/theme';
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

/**
 * 装修链接归一：后台 link 对象（path=article 带 id / custom 字符串 / base 路径）
 * → pc-astryx 已有路由。现 PC 独有页（留言反馈/消息中心等）落到最接近的
 * 已有页，避免页脚/顶栏点出 404；缺口登记差距清单。
 */
function navHref(raw: any): string {
  if (!raw) return '/';
  if (typeof raw === 'object') {
    if (raw.path === 'article' && raw.id) return `/article/issue/info?articleId=${encodeURIComponent(String(raw.id))}`;
    const inner = raw.link || raw.appLink || raw.data?.link || '';
    if (typeof inner === 'string' && inner) return navHref(inner);
    return '/';
  }
  let href = String(raw).trim();
  if (!href) return '/';
  if (/^https?:\/\//i.test(href)) return href;
  if (!href.startsWith('/')) href = `/${href}`;
  const path = href.replace(/\/+$/, '') || '/';
  const map: Record<string, string> = {
    '/article/issue/index': '/help',
    '/member/feedback/list': '/help',
    '/member/login': '/login',
    '/member/register': '/login',
    '/member/order/list': '/member/order',
    '/member/coupon/list': '/member/coupon',
    '/member/usermessage/list': '/chat',
    '/member/browsinghistory/list': '/member/order',
    '/list': '/search',
    '/seckill/list': '/seckill/list',
  };
  if (map[path]) return map[path];
  if (path.startsWith('/member/') && !['/member/order', '/member/address', '/member/coupon'].includes(path)) return '/member/order';
  return href;
}

function mapNav(list: any): HeaderNavItem[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((n: any) => ({
      name: String(n?.title || n?.navName || n?.name || '').trim(),
      href: navHref(n?.link ?? n?.navUrl ?? n?.url),
      children: mapNav(n?.children),
    }))
    .filter((n) => n.name)
    .slice(0, 12);
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // 视觉壳四源与现 PC 同口径并行取：base（站名/logo）+ themeSettings（主题色）
  // + pcHeader（头部装修开关/公告）+ getNav（主/顶/底导航）+ 页脚三源。
  // 全部容错：任一失败回落默认皮肤/空导航，店面不因壳取数挂掉。
  const [base, theme, headerData, navRaw, footerConfig, friendRaw, helpRaw]: any[] = await Promise.all([
    serverGetOrNull('common/config/base'),
    serverGetOrNull('common/config/themeSettings'),
    serverGetOrNull('home/home/pcHeader'),
    serverGetOrNull('common/pc/getNav'),
    serverGetOrNull('common/config/initConfigSettings'),
    serverGetOrNull('home/home/friendLinks'),
    serverGetOrNull('article/category/indexBzzxList', { categorySize: 5, articleSize: 4 }),
  ]);
  const siteName = base?.shopName || base?.siteName || base?.name || 'NexTrade';
  const headerConfig: Record<string, any> | null = headerData?.pcHeader && typeof headerData.pcHeader === 'object' ? headerData.pcHeader : null;
  const logo = String(headerConfig?.logoPic?.picUrl || headerConfig?.logoPic?.picThumb || base?.shopLogo || footerConfig?.shopLogo || '');
  const themeCss = themeVarsToCss(parseThemeStyle(theme?.themeStyle));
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
  const mainNav = mapNav(navRaw?.mainNav);
  const topNav = mapNav(navRaw?.topBarNav);
  const bottomNav = mapNav(navRaw?.bottomNav);
  const helpCategories = (Array.isArray(helpRaw) ? helpRaw : []).map((category: any) => ({
    name: String(category?.articleCategoryName || ''),
    href: '/help',
    articles: (Array.isArray(category?.articles) ? category.articles : []).map((article: any) => ({
      title: String(article?.articleTitle || ''),
      href: `/article/issue/info?articleId=${encodeURIComponent(String(article?.articleId ?? ''))}`,
    })).filter((a: any) => a.title),
  })).filter((c: any) => c.name);
  const friendLinks = (Array.isArray(friendRaw) ? friendRaw : [])
    .map((item: any) => ({ title: String(item?.linkTitle || ''), url: String(item?.linkUrl || '') }))
    .filter((i: any) => i.title && i.url);
  const fc = footerConfig || {};
  const poweredBy = Number(fc.poweredBy ?? base?.poweredBy ?? 0);
  const certImg = poweredBy === 1 ? String(fc.poweredByLogo || '') : String(fc.defaultTechSupport || '');
  return (
    <html lang="zh-CN">
      <body>
        {/* 后台主题风格 → :root 变量（同现 PC pc-theme-vars 注入位） */}
        {themeCss ? <style id="pc-theme-vars" dangerouslySetInnerHTML={{ __html: themeCss }} /> : null}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <Providers>
          <Header
            siteName={siteName}
            logo={logo}
            config={headerConfig}
            mainNav={mainNav}
            topNav={topNav}
            shopRegClosed={Number(base?.shopRegClosed ?? 0) === 1}
          />
          <main className="pc2-main">
            <div className="pc2-wrap">{children}</div>
          </main>
          <Footer
            helpCategories={helpCategories}
            bottomNav={bottomNav}
            friendLinks={friendLinks}
            companyTxt={String(fc.shopCompanyTxt || '')}
            businessLicense={Number(fc.businessLicenseEnabled ?? 1) === 1 ? String(fc.businessLicense || '') : ''}
            icp={String(fc.shopIcpNo || base?.shopIcpNo || '')}
            icpUrl={String(fc.shopIcpNoUrl || base?.shopIcpNoUrl || 'https://beian.miit.gov.cn/')}
            policeNo={String(fc.shop110No || base?.shop110No || '')}
            policeLink={String(fc.shop110Link || base?.shop110Link || 'https://beian.mps.gov.cn/#/query/webSearch')}
            mlpsNo={String(fc.shopMlpsNo || '')}
            thirdPartyFilings={String(fc.shopThirdPartyFilingNo || '').split(/[；;]/).map((x) => x.trim()).filter(Boolean)}
            phone={String(fc.kefuPhone || base?.kefuPhone || '')}
            serviceTime={String(fc.kefuTime || base?.kefuTime || '')}
            address={String(fc.companyAddress || fc.kefuAddress || base?.companyAddress || '')}
            certImg={certImg}
            fallbackCopyright={siteName}
          />
        </Providers>
      </body>
    </html>
  );
}
