import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import SearchPage from '../../search/page';
import { canonicalCategoryPath, isCanonicalPath } from '@/lib/seo-canonical';
import { getCategorySeoChain, resolveCategoryIdBySeoLink, type CategorySeoNode } from '@/lib/seo-data';
import { buildLocaleAlternates, localizedPath } from '@/i18n/locale';
import { getServerT, resolveRequestLocale } from '@/i18n/server';
import { getSeoTemplateSettings, resolveSeoTdk } from '@/lib/seo-template';

/**
 * 分类 SEO 落地页（SEO-2）：/category/{seoIdentification}（无标识时 /category/{id}）。
 * 此前本路由解析出分类 ID 后 307 跳 /search?cat=，伪静态 URL 不是落地页、
 * 分类 seoTitle/keywords/categoryDesc 前台零消费；现真落地复用搜索组件，
 * 非规范形态（数字 id 有标识时、错标识）301 归一，未知分类真 404。
 */
export const dynamic = 'force-dynamic';

interface PageProps {
  params: { slug: string[] };
  searchParams?: { [key: string]: string | string[] | undefined };
}

async function resolveCategory(slug: string[]): Promise<{ id: number; chain: CategorySeoNode[] } | null> {
  const segments = (Array.isArray(slug) ? slug : []).map((item) => String(item || '').trim()).filter(Boolean);
  const last = segments[segments.length - 1] || '';
  if (!last) return null;
  const numeric = Number(last);
  const id = Number.isInteger(numeric) && numeric > 0 ? numeric : await resolveCategoryIdBySeoLink(last);
  if (!id) return null;
  const chain = await getCategorySeoChain(id);
  return chain ? { id, chain } : null;
}

function querySuffix(searchParams: PageProps['searchParams']): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams || {})) {
    if (key === 'cat' || key === 'categoryId') continue;
    (Array.isArray(value) ? value : [value]).forEach((item) => {
      if (item) query.append(key, item);
    });
  }
  const suffix = query.toString();
  return suffix ? `?${suffix}` : '';
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const t = getServerT();
  const resolved = await resolveCategory(params.slug);
  if (!resolved) return { title: t('分类不存在'), robots: { index: false, follow: false } };
  const self = resolved.chain[resolved.chain.length - 1];
  const canonical = canonicalCategoryPath(resolved.id, self.seoIdentification);
  // 分类 TDK 模板消费（SEO-1×SEO-2 衔接）：自填 seoTitle 优先，
  // 否则 admin 五类模板 category 类渲染（{categoryName}/{categoryDesc}/{siteName}），
  // absolute 绕根 layout 站名模板；描述模板空回落分类描述/通用句。
  const seoSettings = await getSeoTemplateSettings();
  const tdk = resolveSeoTdk(
    seoSettings,
    'category',
    { categoryName: self.categoryName, categoryDesc: self.categoryDesc || '' },
    { customTitle: self.seoTitle || undefined, fallbackSiteName: '万物新生' },
  );
  const title = tdk.title;
  const description =
    tdk.description || t('浏览{name}分类下的商品。', { name: self.categoryName });
  const keywords = String(self.keywords || '')
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
  const locale = resolveRequestLocale();
  return {
    title: { absolute: title },
    description,
    ...(keywords.length ? { keywords } : {}),
    alternates: buildLocaleAlternates(canonical, locale),
    openGraph: { title, description, url: localizedPath(canonical, locale) },
  };
}

export default async function CategoryLandingPage({ params, searchParams }: PageProps) {
  const resolved = await resolveCategory(params.slug);
  if (!resolved) notFound();
  const { id, chain } = resolved;
  const self = chain[chain.length - 1];
  const canonical = canonicalCategoryPath(id, self.seoIdentification);
  const currentPath = `/category/${params.slug.map((item) => String(item || '').trim()).filter(Boolean).join('/')}`;
  if (!isCanonicalPath(currentPath, canonical)) {
    permanentRedirect(`${canonical}${querySuffix(searchParams)}`);
  }
  const siteUrl = (process.env.PC_SITE_URL || 'https://battery.recy.cc').replace(/\/$/, '');
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '首页', item: `${siteUrl}/` },
      ...chain.map((node, index) => ({
        '@type': 'ListItem',
        position: index + 2,
        name: node.categoryName,
        item: `${siteUrl}${canonicalCategoryPath(node.categoryId, node.seoIdentification)}`,
      })),
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {SearchPage({
        searchParams: { ...searchParams, cat: String(id) },
        pageType: canonical,
        seoLanding: { kind: 'category', id },
      } as Parameters<typeof SearchPage>[0])}
    </>
  );
}
