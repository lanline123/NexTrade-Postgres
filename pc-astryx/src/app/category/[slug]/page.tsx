import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { serverPostOrNull } from '@/lib/api';
import ProductCard, { type ProductLike } from '@/components/ProductCard';
import { canonicalCategoryPath, isCanonicalPath } from '@/lib/seo-canonical';
import { getCategorySeoChain, resolveCategoryIdBySeoLink } from '@/lib/seo-data';
import { getSeoTemplateSettings, resolveSeoTdk } from '@/lib/seo-template';
import { SEO_NOINDEX, absoluteUrl, splitKeywords } from '@/lib/seo-site';

export const dynamic = 'force-dynamic';

/**
 * 分类落地页（原版有 · 口径对齐 pc-semi category/[...slug]）：
 * - 路由段认 seoIdentification（经 sys/seo/getCategoryIdBySeoLink 反查）
 *   与纯 categoryId；非规范形态 308 归一到 /category/{seoIdentification}。
 * - TDK 消费 admin 五类模板 category 类（{categoryName}/{categoryDesc}/
 *   {siteName}），自填 seoTitle 优先，关键词取分类 keywords 列
 *   （parentTree 下发 seoIdentification/seoTitle/keywords/categoryDesc）。
 * - 商品列表与搜索页同源（search/search/getProduct cat=分类ID）。
 * 此前 pc-astryx 分类只能跳 /search?categoryId=，无可索引落地页。
 */
async function resolveCategory(slug: string) {
  let segment = slug;
  try {
    segment = decodeURIComponent(slug);
  } catch {
    /* 保持原样 */
  }
  const id = /^\d+$/.test(segment)
    ? Number(segment)
    : await resolveCategoryIdBySeoLink(segment);
  if (!id) return null;
  const chain = await getCategorySeoChain(id);
  if (!chain?.length) return null;
  return { id, chain, segment };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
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

export default async function CategoryLandingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const resolved = await resolveCategory(slug);
  if (!resolved) notFound();
  const { id, chain, segment } = resolved;
  const self = chain[chain.length - 1];
  const canonical = canonicalCategoryPath(id, self.seoIdentification);
  const page = Math.max(1, Number(sp.page || 1) || 1);
  if (!isCanonicalPath(`/category/${segment}`, canonical)) {
    permanentRedirect(page > 1 ? `${canonical}?page=${page}` : canonical);
  }
  const data: any = await serverPostOrNull('search/search/getProduct', {
    cat: id,
    page,
    size: 40,
    attrs: [],
  });
  const records: ProductLike[] = data?.records || data?.list || (Array.isArray(data) ? data : []);
  const total = Number(data?.total || records.length);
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
    <section className="pc2-section">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }}
      />
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link>
        {chain.map((node) => (
          <span key={node.categoryId}>
            {' / '}
            <Link href={canonicalCategoryPath(node.categoryId, node.seoIdentification)}>
              {node.categoryName}
            </Link>
          </span>
        ))}
      </nav>
      <h2>
        {self.categoryName}（{total}）
      </h2>
      {self.categoryDesc ? <p>{self.categoryDesc}</p> : null}
      {records.length ? (
        <div className="pc2-grid">
          {records.map((p, i) => (
            <ProductCard key={i} p={p} />
          ))}
        </div>
      ) : (
        <div className="pc2-empty">该分类下暂无商品</div>
      )}
      <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 24 }}>
        {page > 1 && <Link href={`${canonical}?page=${page - 1}`}>上一页</Link>}
        <span>第 {page} 页</span>
        {records.length >= 40 && <Link href={`${canonical}?page=${page + 1}`}>下一页</Link>}
      </div>
    </section>
  );
}
