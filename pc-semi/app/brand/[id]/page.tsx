import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SearchPage from '../../search/page';
import { canonicalBrandPath } from '@/lib/seo-canonical';
import { getBrandSeo } from '@/lib/seo-data';
import { buildLocaleAlternates, localizedPath } from '@/i18n/locale';
import { getServerT, resolveRequestLocale } from '@/i18n/server';

/**
 * 品牌 SEO 落地页（SEO-2）：/brand/{brandId}。
 * 此前品牌只是 /list?brand= 筛选参数、无落地页、sitemap 无品牌；
 * 品牌无 seo_identification 列，id 形态即规范形态。真落地复用搜索组件，
 * 品牌名取后端 sitemap 品牌源（有上架商品 ∩ is_show=1），未知品牌真 404；
 * 数据源失败时不误判 404，降级通用标题渲染。
 */
export const dynamic = 'force-dynamic';

interface PageProps {
  params: { id: string };
  searchParams?: { [key: string]: string | string[] | undefined };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const t = getServerT();
  const brandId = Number(params.id);
  const brand = Number.isInteger(brandId) && brandId > 0 ? await getBrandSeo(brandId) : undefined;
  if (brand === undefined) {
    return { title: t('品牌不存在'), robots: { index: false, follow: false } };
  }
  const name = brand?.brandName || t('品牌');
  const canonical = canonicalBrandPath(brandId);
  const title = name;
  const description = t('浏览{name}品牌下的商品。', { name });
  const locale = resolveRequestLocale();
  return {
    title,
    description,
    alternates: buildLocaleAlternates(canonical, locale),
    openGraph: { title, description, url: localizedPath(canonical, locale) },
  };
}

export default async function BrandLandingPage({ params, searchParams }: PageProps) {
  const brandId = Number(params.id);
  if (!Number.isInteger(brandId) || brandId <= 0) notFound();
  const brand = await getBrandSeo(brandId);
  if (brand === undefined) notFound();
  const canonical = canonicalBrandPath(brandId);
  const siteUrl = (process.env.PC_SITE_URL || 'https://battery.recy.cc').replace(/\/$/, '');
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '首页', item: `${siteUrl}/` },
      {
        '@type': 'ListItem',
        position: 2,
        name: brand?.brandName || '品牌',
        item: `${siteUrl}${canonical}`,
      },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {SearchPage({
        searchParams: { ...searchParams, brand: String(brandId) },
        pageType: canonical,
        seoLanding: { kind: 'brand', id: brandId },
      } as Parameters<typeof SearchPage>[0])}
    </>
  );
}
