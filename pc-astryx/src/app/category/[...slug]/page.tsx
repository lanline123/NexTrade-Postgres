import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import SearchListing, { type SearchParams } from '@/components/storefront/SearchListing';
import { canonicalCategoryPath, isCanonicalPath } from '@/lib/seo-canonical';
import { getCategorySeoChain, resolveCategoryIdBySeoLink } from '@/lib/seo-data';
import { getSeoTemplateSettings, resolveSeoTdk } from '@/lib/seo-template';
import { SEO_NOINDEX, absoluteUrl, splitKeywords } from '@/lib/seo-site';

export const dynamic = 'force-dynamic';

/**
 * 分类落地页（原版有 · 口径对齐 pc-semi category/[...slug]）：
 * - 路由段认 seoIdentification（经 sys/seo/getCategoryIdBySeoLink 反查）与纯
 *   categoryId，多段路径取末段；非规范形态 308 归一到 /category/{seoIdentification}，
 *   归一时保留筛选/排序/分页参数（cat/categoryId 除外）。
 * - TDK 消费 admin 五类模板 category 类，自填 seoTitle 优先。
 * - 商品列表复用 SearchListing 落地态（fixedCat）：分类/品牌/属性/价格筛选 +
 *   排序 + 分页全带，链接写回规范路径（此前只有裸商品格+上下页）。
 */
async function resolveCategory(slug: string[]) {
  const segments = (Array.isArray(slug) ? slug : []).map((s) => String(s || '').trim()).filter(Boolean);
  const last = segments[segments.length - 1] || '';
  if (!last) return null;
  let segment = last;
  try { segment = decodeURIComponent(last); } catch { /* 保持原样 */ }
  const id = /^\d+$/.test(segment) ? Number(segment) : await resolveCategoryIdBySeoLink(segment);
  if (!id) return null;
  const chain = await getCategorySeoChain(id);
  if (!chain?.length) return null;
  return { id, chain, segments };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const resolved = await resolveCategory(slug);
  if (!resolved) return { title: '分类不存在', robots: { index: false, follow: false } };
  const self = resolved.chain[resolved.chain.length - 1];
  const canonical = canonicalCategoryPath(resolved.id, self.seoIdentification);
  const seoSettings = await getSeoTemplateSettings();
  const tdk = resolveSeoTdk(
    seoSettings,
    'category',
    { categoryName: self.categoryName, categoryDesc: self.categoryDesc || '' },
    { customTitle: self.seoTitle || undefined, fallbackSiteName: 'NexTrade' },
  );
  const description = tdk.description || `浏览${self.categoryName}分类下的商品。`;
  const keywords = splitKeywords(self.keywords);
  return {
    title: { absolute: tdk.title },
    description,
    ...(keywords ? { keywords } : {}),
    alternates: { canonical: absoluteUrl(canonical) },
    ...(SEO_NOINDEX ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: 'website',
      title: tdk.title,
      description,
      url: absoluteUrl(canonical),
      ...(tdk.shareImage ? { images: [tdk.shareImage] } : {}),
    },
  };
}

export default async function CategoryLandingPage({ params, searchParams }: { params: Promise<{ slug: string[] }>; searchParams: Promise<SearchParams> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const resolved = await resolveCategory(slug);
  if (!resolved) notFound();
  const { id, chain, segments } = resolved;
  const self = chain[chain.length - 1];
  const canonical = canonicalCategoryPath(id, self.seoIdentification);
  const currentPath = `/category/${segments.join('/')}`;
  if (!isCanonicalPath(currentPath, canonical)) {
    const rest = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) {
      if (key === 'cat' || key === 'categoryId') continue;
      (Array.isArray(value) ? value : [value]).forEach((item) => { if (item) rest.append(key, item); });
    }
    const suffix = rest.toString() ? `?${rest.toString()}` : '';
    permanentRedirect(`${canonical}${suffix}`);
  }
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '首页', item: absoluteUrl('/') },
      ...chain.map((node, index) => ({
        '@type': 'ListItem',
        position: index + 2,
        name: node.categoryName,
        item: absoluteUrl(canonicalCategoryPath(node.categoryId, node.seoIdentification)),
      })),
    ],
  };
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link>
        {chain.map((node) => (
          <span key={node.categoryId}>
            {' / '}
            <Link href={canonicalCategoryPath(node.categoryId, node.seoIdentification)}>{node.categoryName}</Link>
          </span>
        ))}
      </nav>
      <SearchListing
        basePath={canonical}
        searchParams={sp}
        fixedCat={String(id)}
        heading={self.categoryName}
        subheading={self.categoryDesc || undefined}
      />
    </div>
  );
}
