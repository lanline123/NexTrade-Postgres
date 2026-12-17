import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import SearchListing, { type SearchParams } from '@/components/storefront/SearchListing';
import { canonicalBrandPath } from '@/lib/seo-canonical';
import { getBrandSeo } from '@/lib/seo-data';
import { absoluteUrl, pageMetadata } from '@/lib/seo-site';

export const dynamic = 'force-dynamic';

/**
 * 品牌落地页 /brand/{brandId}（原版有 · 对照 pc-semi app/brand/[id]/page.tsx）：
 * 品牌无 seo_identification 列，id 形态即规范形态；品牌名取后端 sitemap 品牌源
 * （sys/seo/brands，有上架商品 ∩ is_show=1），未知品牌真 404，
 * 数据源失败（null）不误判 404、降级通用标题渲染。
 * 商品列表复用 SearchListing 落地态（fixedBrand，筛选链接写回 /brand/{id}）。
 */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const brandId = Number(id);
  const brand = Number.isInteger(brandId) && brandId > 0 ? await getBrandSeo(brandId) : undefined;
  if (brand === undefined) return { title: '品牌不存在', robots: { index: false, follow: false } };
  const name = brand?.brandName || '品牌';
  return pageMetadata(name, {
    description: `浏览${name}品牌下的商品。`,
    canonicalPath: canonicalBrandPath(brandId),
  });
}

export default async function BrandPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  const sp = await searchParams;
  const brandId = Number(id);
  if (!Number.isInteger(brandId) || brandId <= 0) notFound();
  const brand = await getBrandSeo(brandId);
  if (brand === undefined) notFound();
  const name = brand?.brandName || '品牌';
  const canonical = canonicalBrandPath(brandId);
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '首页', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name, item: absoluteUrl(canonical) },
    ],
  };
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <span>{name}</span>
      </nav>
      <SearchListing basePath={canonical} searchParams={sp} fixedBrand={String(brandId)} heading={name} subheading={`浏览${name}品牌下的商品`} />
    </div>
  );
}
