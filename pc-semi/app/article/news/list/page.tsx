import { productHref } from '@/lib/link';
import type { Metadata } from 'next';
import Link from 'next/link';
import PcHeader from '@/components/PcHeader';
import PcFooter from '@/components/PcFooter';
import { getArticleNewsDetail, getProductDetail, getArticleNewsList, getPcHeader } from '@/lib/api';
import ArticleSideNav from '@/components/ArticleSideNav';
import type { SideNavArticle } from '@/components/ArticleSideNav';

import { getServerT, resolveRequestLocale, serverDecorateLocaleCode } from '@/i18n/server';
import { buildLocaleAlternates } from '@/i18n/locale';
import { withMobileAlternate } from '@/lib/seo-mobile';
import { formatPrice } from '@/lib/currency';
import { getSeoTemplateSettings, resolveSeoTdk } from '@/lib/seo-template';
export const dynamic = 'force-dynamic';

/**
 * 服务端 TDK（原版有 · v6.0.1）：带 articleId 时按文章标题/描述/关键词
 * 输出（此前恒为静态「资讯中心」，详情页标题与列表页重复）；列表态保持
 * 资讯中心标题。取数失败回落列表标题，不阻断页面。
 */
export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const articleId = Number(readParam(searchParams?.articleId)) || 0;
  const siteUrl = (process.env.PC_SITE_URL || 'https://shop.recy.cc').replace(/\/$/, '');
  if (!articleId) {
    return {
      title: '资讯中心',
      alternates: await withMobileAlternate(
        buildLocaleAlternates('/article/news/list', resolveRequestLocale()),
        '/article/news/list',
        '',
        siteUrl,
      ),
    };
  }
  const data = await getArticleNewsDetail(articleId).catch(() => null);
  const item = data?.item || {};
  if (!item.articleTitle) return { title: '资讯中心' };
  const description = String(item.description || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);
  const keywords = String(item.keywords || '')
    .split(/[,，]/)
    .map((k: string) => k.trim())
    .filter(Boolean);
  const seoSettings = await getSeoTemplateSettings();
  const tdk = resolveSeoTdk(
    seoSettings,
    'article',
    { articleTitle: item.articleTitle, articleDesc: description },
    { bodyText: description, fallbackSiteName: '万物新生' },
  );
  return {
    title: { absolute: tdk.title },
    ...(tdk.description ? { description: tdk.description } : {}),
    ...(keywords.length ? { keywords } : {}),
    // canonical+hreflang+media alternate 齐（此前只有 canonical，覆盖掉布局 languages）
    alternates: await withMobileAlternate(
      buildLocaleAlternates(`/article/news/list?articleId=${articleId}`, resolveRequestLocale()),
      '/article/news/list',
      `?articleId=${articleId}`,
      siteUrl,
    ),
    openGraph: {
      type: 'article',
      title: item.articleTitle,
      ...(description ? { description } : {}),
      ...(item.articleThumb ? { images: [item.articleThumb] } : {}),
    },
  };
}

interface PageProps {
  searchParams?: { [key: string]: string | string[] | undefined };
}

function readParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

/**
 * 源码 article/news/List.vue：右侧「文章分类」四栏导航 + left_more 更多链接。
 * 原版 left_more 是点击展开子文章列表的交互控件；SSR 页面不能挂客户端 hook，
 * 这里改为静态展开的文章列表（min-list）+ 指向分类页的 left_more 更多链接兜底。
 */
export default async function ArticleNewsPage({ searchParams }: PageProps) {
    const t = getServerT();
  const articleId = Number(readParam(searchParams?.articleId)) || 0;
  const categorySn = readParam(searchParams?.categoryId) || readParam(searchParams?.categorySn) || 'zxzx';
  const page = Math.max(1, Number(readParam(searchParams?.page)) || 1);
  const size = 20;
  const header = await getPcHeader(undefined, serverDecorateLocaleCode()).catch(() => null);
  /** 源码 news/List.vue：侧栏四栏各自的文章列表（zxzx / bzgg / kfzx） */
  const [zxzxNav, bzggNav, kfzxNav] = await Promise.all([
    getArticleNewsList({ page: 1, size: 10, categorySn: 'zxzx' }).catch(() => ({ records: [], total: 0 })),
    getArticleNewsList({ page: 1, size: 10, categorySn: 'bzgg' }).catch(() => ({ records: [], total: 0 })),
    getArticleNewsList({ page: 1, size: 10, categorySn: 'kfzx' }).catch(() => ({ records: [], total: 0 })),
  ]);
  const toNav = (data: { records: Array<{ articleId: number; articleTitle?: string }> }): SideNavArticle[] =>
    data.records.map((item) => ({ articleId: item.articleId, articleTitle: item.articleTitle }));
  const navLists: Record<string, SideNavArticle[]> = {
    bzzx: [],
    zxzx: toNav(zxzxNav),
    bzgg: toNav(bzggNav),
    kfzx: toNav(kfzxNav),
  };

  if (articleId) {
    const data = await getArticleNewsDetail(articleId).catch(() => null);
    const item = data?.item || {};
    // 旧版 article/src/productItem.vue：文章关联商品（item.productIds），后端暂未下发该字段时降级为不展示
    const rawProductIds = (item as any).productIds;
    const productIds: number[] = (Array.isArray(rawProductIds) ? rawProductIds : String(rawProductIds || '').split(','))
      .map((value: any) => Number(value))
      .filter((value: number) => Number.isFinite(value) && value > 0)
      .slice(0, 5);
    const relatedProducts = productIds.length
      ? (await Promise.all(productIds.map((pid) => getProductDetail(pid).catch(() => null)))).filter(Boolean)
      : [];
    // 结构化数据（SEO 缺口 7）：资讯此前无 Article/BreadcrumbList（帮助文章已有）。
    const siteUrl = (process.env.PC_SITE_URL || 'https://shop.recy.cc').replace(/\/$/, '');
    const articleDescription = String(item.description || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 150);
    const articleJsonLd = item.articleTitle
      ? {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: item.articleTitle,
          ...(articleDescription ? { description: articleDescription } : {}),
          ...(item.articleThumb ? { image: [item.articleThumb] } : {}),
          ...(item.addTime ? { datePublished: item.addTime } : {}),
          ...((item as any).author
            ? { author: { '@type': 'Person', name: String((item as any).author) } }
            : {}),
          mainEntityOfPage: `${siteUrl}/article/news/list?articleId=${articleId}`,
          publisher: { '@type': 'Organization', name: '万物新生', url: siteUrl },
        }
      : null;
    const breadcrumbJsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '首页', item: siteUrl },
        { '@type': 'ListItem', position: 2, name: '资讯中心', item: `${siteUrl}/article/news/list` },
        { '@type': 'ListItem', position: 3, name: item.articleTitle || t('文章') },
      ],
    };
    return (
      <div className="article-page">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(
              articleJsonLd ? [articleJsonLd, breadcrumbJsonLd] : breadcrumbJsonLd,
            ).replace(/</g, '\\u003c'),
          }}
        />
        <PcHeader config={header as any} />
        <main className="article-main">
          <div className="article-container article-layout">
            <article className="article-detail">
              <nav className="pc-breadcrumb"><Link href="/">{t('首页')}</Link><span>/</span><Link href="/article/news/list">{t('资讯中心')}</Link><span>/</span><span>{item.articleTitle || t('文章')}</span></nav>
              <h1>{item.articleTitle}</h1>
              <div className="article-meta">时间：{item.addTime || ''}</div>
              {item.articleThumb ? <img className="article-cover" src={item.articleThumb} alt={item.articleTitle || ''} /> : null}
              <div className="article-content" dangerouslySetInnerHTML={{ __html: item.content || '' }} />
              {/* 源码 article/news/Info.vue：相关链接 */}
              {Array.isArray((item as any).relatedLinks) && (item as any).relatedLinks.length ? (
                <div className="article-related">
                  <h3>{t('相关链接')}</h3>
                  {(item as any).relatedLinks.map((link: any, index: number) => (
                    <a key={index} href={String(link.url || '#')} target="_blank" rel="noreferrer">
                      {link.title || link.url}
                    </a>
                  ))}
                </div>
              ) : null}
              {relatedProducts.length ? (
                <div className="article-related">
                  <h3>{t('相关商品')}</h3>
                  <div className="article-products">
                    {relatedProducts.map((product: any) => {
                      const row = (product as any)?.item || {};
                      return (
                        <Link key={row.productId} className="article-product" href={productHref(row)}>
                          <img src={row.picThumb || row.picUrl || ''} alt={row.productName || ''} />
                          <span>{row.productName || ''}</span>
                          <b>{formatPrice(Number(row.productPrice || 0))}</b>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <div className="article-nav">
                {data?.prev ? <Link href={`/article/news/list?articleId=${data.prev.articleId}`}>« 上一篇：{data.prev.articleTitle}</Link> : <span />}
                {data?.next ? <Link href={`/article/news/list?articleId=${data.next.articleId}`}>下一篇：{data.next.articleTitle} »</Link> : <span />}
              </div>
            </article>
            <ArticleSideNav navLists={navLists} />
          </div>
        </main>
        <PcFooter />
      </div>
    );
  }

  const data = await getArticleNewsList({ page, size, categorySn }).catch(() => ({ records: [], total: 0 }));
  const pages = Math.max(1, Math.ceil(data.total / size));
  return (
    <div className="article-page">
      <PcHeader config={header as any} />
      <main className="article-main">
        <div className="article-container article-layout">
          <section className="article-list">
            <nav className="pc-breadcrumb"><Link href="/">{t('首页')}</Link><span>/</span><span>{t('资讯中心')}</span></nav>
            {data.records.map((item) => (
              <article className="article-row" key={item.articleId}>
                {item.articleThumb ? <Link href={`/article/news/list?articleId=${item.articleId}`}><img src={item.articleThumb} alt={item.articleTitle || ''} /></Link> : null}
                <div className="article-row__body">
                  {item.articleTag ? <span className="article-tag">{item.articleTag}</span> : null}
                  <h2><Link href={`/article/news/list?articleId=${item.articleId}`}>{item.articleTitle}</Link></h2>
                  <p>{item.description}</p>
                  <div className="article-row__meta">{item.addTime || ''}</div>
                </div>
              </article>
            ))}
            {!data.records.length ? <div className="article-empty">{t('没有内容')}</div> : null}
            {pages > 1 ? (
              <nav className="article-pagination">
                {page > 1 ? <Link href={`/article/news/list?categoryId=${categorySn}&page=${page - 1}`}>{t('上一页')}</Link> : <span className="is-disabled">{t('上一页')}</span>}
                <span>{page} / {pages}</span>
                {page < pages ? <Link href={`/article/news/list?categoryId=${categorySn}&page=${page + 1}`}>{t('下一页')}</Link> : <span className="is-disabled">{t('下一页')}</span>}
              </nav>
            ) : null}
          </section>
          <ArticleSideNav navLists={navLists} />
        </div>
      </main>
      <PcFooter />
    </div>
  );
}
