import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { serverGetOrNull } from '@/lib/api';
import ProductDetail from '@/components/ProductDetail';
import {
  canonicalCategoryPath,
  canonicalProductPath,
  extractProductSnFromSlug,
  isCanonicalPath,
} from '@/lib/seo-canonical';
import { getCategorySeoChain } from '@/lib/seo-data';
import { getSeoTemplateSettings, resolveSeoTdk } from '@/lib/seo-template';
import { SEO_NOINDEX, absoluteUrl, splitKeywords } from '@/lib/seo-site';

export const dynamic = 'force-dynamic';

/**
 * 商品详情页 SEO（原版有 · 口径对齐 pc-semi product-view）：
 * - 路由段认规范形态 {seoIdentification}.{productSn}，也认纯 sn / 纯 id；
 *   非规范形态 308 归一到 canonical（无流式 shell，服务端直跳）。
 * - TDK 消费 admin 五类模板 product 类（{productName}/{productDesc}/
 *   {brandName}/{price}/{categoryName}/{shopName}/{siteName}），
 *   关键词取商品 keywords 列，描述简介优先、详情正文兜底。
 * 取数与正文共用 60s Data Cache，generateMetadata 与页面不重复打接口。
 */
async function loadProduct(rawId: string): Promise<any> {
  const key = extractProductSnFromSlug(rawId);
  if (!key) return null;
  const numeric = /^\d+$/.test(key);
  let data: any = await serverGetOrNull('product/product/detail', numeric ? { id: key } : { sn: key });
  if (!data?.item) data = await serverGetOrNull('product/product/detail', numeric ? { sn: key } : { id: key });
  return data?.item ? data : null;
}

/** meta description：简介优先；空取详情正文去标签前 150 字；再空退关键词/商品名。 */
function resolveProductDescription(data: any): string {
  const item = data?.item || {};
  const brief = String(item.productBrief || '').trim();
  if (brief) return brief;
  const html = (Array.isArray(data?.descArr) ? data.descArr : [])
    .filter((d: any) => d && d.type !== 'pic' && !d.pic && d.html)
    .map((d: any) => String(d.html))
    .join(' ');
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
  if (text) return Array.from(text).slice(0, 150).join('');
  return String(item.keywords || item.productName || '');
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const data = await loadProduct(id);
  const item = data?.item;
  if (!item) return { title: '商品不存在', robots: { index: false, follow: false } };
  const canonical = canonicalProductPath(item.productSn, item.seoIdentification);
  const description = resolveProductDescription(data);
  const keywords = splitKeywords(item.keywords);
  const seoSettings = await getSeoTemplateSettings();
  const tdk = resolveSeoTdk(
    seoSettings,
    'product',
    {
      productName: String(item.productName || ''),
      productDesc: String(item.productBrief || ''),
      brandName: String(item.brandName || ''),
      price: item.productPrice != null ? `¥${Number(item.productPrice).toFixed(2)}` : '',
      categoryName: String(item.categoryName || ''),
      shopName: String(item.shopName || ''),
    },
    { bodyText: description, fallbackSiteName: 'NexTrade' },
  );
  const image = String(item.picLarge || item.picUrl || tdk.shareImage || '');
  return {
    title: { absolute: tdk.title },
    description: tdk.description || description,
    ...(keywords ? { keywords } : {}),
    alternates: { canonical: absoluteUrl(canonical) },
    ...(SEO_NOINDEX ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      // Next metadata 不接受 og:type=product（运行时整页 500，pc-semi 实测），
      // 商品语义由下方 JSON-LD Product 承载，og:type 回落 website。
      type: 'website',
      url: absoluteUrl(canonical),
      title: tdk.title,
      description: tdk.description || description,
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: String(item.productName || tdk.title),
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadProduct(id);
  const item = data?.item;
  if (!item) notFound();
  const canonical = canonicalProductPath(item.productSn, item.seoIdentification);
  let currentSegment = id;
  try {
    currentSegment = decodeURIComponent(id);
  } catch {
    /* 保持原样 */
  }
  if (!isCanonicalPath(`/product/${currentSegment}`, canonical)) {
    permanentRedirect(canonical);
  }
  // 结构化数据：Product + BreadcrumbList（分类链取 parentTree，失败降级为首页>商品）
  const chain = item.categoryId ? await getCategorySeoChain(Number(item.categoryId)) : null;
  const description = resolveProductDescription(data);
  const image = String(item.picLarge || item.picUrl || '');
  const price = Number(item.productPrice);
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: String(item.productName || ''),
      ...(description ? { description } : {}),
      ...(image ? { image: [image] } : {}),
      ...(item.productSn ? { sku: String(item.productSn) } : {}),
      ...(item.brandName ? { brand: { '@type': 'Brand', name: String(item.brandName) } } : {}),
      ...(Number.isFinite(price)
        ? {
            offers: {
              '@type': 'Offer',
              url: absoluteUrl(canonical),
              priceCurrency: 'CNY',
              price: price.toFixed(2),
              availability:
                Number(item.productStock ?? 0) > 0
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/OutOfStock',
            },
          }
        : {}),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '首页', item: absoluteUrl('/') },
        ...(chain || []).map((node, index) => ({
          '@type': 'ListItem',
          position: index + 2,
          name: node.categoryName,
          item: absoluteUrl(canonicalCategoryPath(node.categoryId, node.seoIdentification)),
        })),
        {
          '@type': 'ListItem',
          position: (chain?.length || 0) + 2,
          name: String(item.productName || ''),
          item: absoluteUrl(canonical),
        },
      ],
    },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ProductDetail data={data} />
    </>
  );
}
