import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';
import PcHeader from '@/components/PcHeaderWithData';
import PcFooter from '@/components/PcFooter';
import ProductDetailClient from '@/components/ProductDetailClient';
import { ProductSkeleton } from '@/components/product/ProductLayouts';
import VisitLogger from '@/components/VisitLogger';
import { extractProductSnFromSlug, getPcHeader, getProductCoupons, getProductSpecs, getProductDetailStyle, loadProductBySlug, resolveUiStyle, type ProductUiStyle } from '@/lib/api';
import { cookies } from 'next/headers';
import { currencyCodeFrom } from '@/lib/currency';
import { buildLocaleAlternates } from '@/i18n/locale';
import { canonicalCategoryPath, canonicalProductPath, isCanonicalPath } from '@/lib/seo-canonical';
import { resolveRequestLocale, serverDecorateLocaleCode } from '@/i18n/server';
import { getSeoTemplateSettings, resolveSeoTdk } from '@/lib/seo-template';
import { withMobileAlternate } from '@/lib/seo-mobile';

/**
 * 商品详情页（服务端）
 * 源码对照：pages/product/[...slug].vue —— URL 使用商品 SN（可带 "." 前缀的 SEO 片段），
 * 由 utils/seo-url.ts extractProductSnFromSlug 解析后请求 product/product/detail?sn=
 */
const SITE_URL = (process.env.PC_SITE_URL || 'https://shop.recy.cc').replace(/\/$/, '');

export function normalizeSlug(slug: string | string[] | undefined): string[] {
  if (Array.isArray(slug)) return slug.map((item) => String(item));
  if (typeof slug === 'string' && slug) return [slug];
  return [];
}

type ProductDetail = Awaited<ReturnType<typeof loadProductBySlug>>;

/**
 * 商品 meta description：简介优先；为空时取详情正文（descArr 的 html 条目）
 * 去标签后的前 150 字；再空才退关键词/商品名。避免大量商品描述=商品名。
 */
function resolveProductDescription(detail: ProductDetail): string {
  const item = detail?.item;
  if (!item) return '';
  const brief = String(item.productBrief || '').trim();
  if (brief) return brief;
  const html = (detail?.descArr || [])
    .filter((d) => d && d.type !== 'pic' && !d.pic && d.html)
    .map((d) => String(d.html))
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
  return item.keywords || item.productName || '';
}

export async function buildProductMetadata(slug: string | string[] | undefined): Promise<Metadata> {
  const sn = extractProductSnFromSlug(slug);
  const detail = await loadProductBySlug(sn);
  const item = detail?.item;
  if (!item) return { title: '商品不存在', robots: { index: false, follow: false } };
  // canonical 规范形态（SEO-2）：/product/{seoIdentification}.{sn}，无标识 /product/{sn}；
  // 访问形态（id/sn/错标识/item）只影响 301 归一，不再各自自指。
  const path = canonicalProductPath(item.productSn, item.seoIdentification);
  const description = resolveProductDescription(detail);
  // canonical 按当前语言自指（/en 页指向自身），并给出全部语言版本供 hreflang
  const locale = resolveRequestLocale();
  // 自带 alternates 会覆盖布局，须补 media alternate 指 H5 商品页
  const alternates = await withMobileAlternate(buildLocaleAlternates(path, locale), path, '', SITE_URL);
  // TDK 全量服务端输出（原版有 · v6.0.1 服务端输出口径）：标题/描述已有，
  // 关键词取商品 keywords 列（此前未输出，根布局站点关键词会被覆盖丢失）
  const keywords = String(item.keywords || '')
    .split(/[,，]/)
    .map((k: string) => k.trim())
    .filter(Boolean);
  // TDK 模板渲染（原版有 · v6.0.1）：admin 五类模板消费，absolute
  // 绕根 layout 站名模板（模板内已含 {siteName}）
  const seoSettings = await getSeoTemplateSettings();
  const tdk = resolveSeoTdk(
    seoSettings,
    'product',
    {
      productName: item.productName,
      productDesc: String(item.productBrief || ''),
      brandName: String((item as any).brandName || ''),
      price: item.productPrice != null ? `¥${Number(item.productPrice).toFixed(2)}` : '',
      categoryName: String((item as any).categoryName || ''),
      shopName: String((item as any).shopName || ''),
    },
    { bodyText: description, fallbackSiteName: '万物新生' },
  );
  return {
    title: { absolute: tdk.title },
    description: tdk.description || description,
    ...(keywords.length ? { keywords } : {}),
    alternates,
    openGraph: {
      // Next metadata 不接受 og:type=product（运行时抛 Invalid OpenGraph type 整页 500），
      // 商品语义由 JSON-LD Product 承载，og:type 回落 website。
      type: 'website',
      url: alternates.canonical,
      title: tdk.title,
      description: tdk.description || description,
      images: item.picLarge ? [item.picLarge] : tdk.shareImage ? [tdk.shareImage] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: item.productName,
      description,
      images: item.picLarge ? [item.picLarge] : undefined,
    },
  };
}

/** 结构化数据取数（SEO 缺口 7）：评价统计与分类名，失败一律降级为缺字段，不编造。 */
const SEO_API_BASE = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');

async function fetchCommentStat(productId: number, shopId: number): Promise<Record<string, any> | null> {
  if (!productId) return null;
  try {
    // 与详情页评价区同源：product/product/getComment（total/averageRank）
    const response = await fetch(
      `${SEO_API_BASE}/api/product/product/getComment?id=${productId}&shopId=${shopId || 0}`,
      { cache: 'no-store', signal: AbortSignal.timeout(2000) },
    );
    if (!response.ok) return null;
    const json: any = await response.json().catch(() => null);
    if (!json || (json.code !== undefined && json.code !== 0)) return null;
    const data = json.data ?? json;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

async function fetchCategoryName(categoryId: number): Promise<string> {
  if (!categoryId) return '';
  try {
    // 搜索筛选接口的 filterSelected.category 是当前分类名（与搜索页同源）；
    // 只得本级名、不得祖先链——祖先名无现成接口，面包屑按可得范围输出。
    const response = await fetch(`${SEO_API_BASE}/api/search/search/getFilter`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cat: categoryId }),
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return '';
    const json: any = await response.json().catch(() => null);
    const data = json?.data ?? json ?? {};
    return String(data?.filterSelected?.category || '').trim();
  } catch {
    return '';
  }
}

export default async function ProductDetailView({
  slug,
  uiStyleParam,
  routePrefix = '/product',
  searchParams,
}: {
  slug: string | string[];
  uiStyleParam?: string;
  /** 访问路由前缀（/product 或 /item），canonical 归一判定用 */
  routePrefix?: string;
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
  const segments = normalizeSlug(slug);
  const sn = extractProductSnFromSlug(segments);
  const detail = await loadProductBySlug(sn);
  if (!detail?.item) notFound();
  // canonical 301 归一（SEO-2）：id/sn/错标识/item 四形态统一到规范形态，
  // 业务 query（skuId/type/shopId 等）原样保留，uiStyle 预览参数不保留。
  const canonicalPath = canonicalProductPath(detail.item.productSn, detail.item.seoIdentification);
  const currentPath = `${routePrefix}/${segments.join('/')}`;
  if (canonicalPath && !isCanonicalPath(currentPath, canonicalPath)) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams || {})) {
      if (key === 'uiStyle') continue;
      (Array.isArray(value) ? value : [value]).forEach((item) => {
        if (item) query.append(key, item);
      });
    }
    const suffix = query.toString();
    permanentRedirect(suffix ? `${canonicalPath}?${suffix}` : canonicalPath);
  }
  const [header, configuredStyle, initialCoupons, initialUpstreamSpecs, commentStat, categoryName] = await Promise.all([
    getPcHeader(undefined, serverDecorateLocaleCode()).catch(() => null),
    getProductDetailStyle(),
    // 优惠券服务端注水：与头部/风格同批并发，首屏 HTML 直接带券区块，
    // 不再等客户端挂载后请求 getCoupon 后补（顶动布局）
    getProductCoupons(Number(detail.item.productId) || 0, Number((detail as any).shopId ?? detail.item.shopId) || 0),
    (detail as any).priceVisible === false ? null : getProductSpecs(Number(detail.item.productId)),
    // 结构化数据：评价统计（aggregateRating）+ 分类名（面包屑），与首屏同批并发
    fetchCommentStat(
      Number(detail.item.productId) || 0,
      Number((detail as any).shopId ?? detail.item.shopId) || 0,
    ),
    fetchCategoryName(Number(detail.item.categoryId) || 0),
  ]);
  const uiStyle: ProductUiStyle = resolveUiStyle(uiStyleParam, configuredStyle);
  const item = detail.item;
  // 结构化数据的价格按当前换币后的币种输出（与页面展示一致）
  let currencyRate = 1;
  let currencyCode = 'CNY';
  try {
    const raw = cookies().get('currentCurrencyData')?.value;
    if (raw) {
      const parsed = JSON.parse(decodeURIComponent(raw));
      const rate = Number(parsed?.rate);
      if (Number.isFinite(rate) && rate > 0) currencyRate = rate;
      currencyCode = currencyCodeFrom(parsed?.name, parsed?.symbol);
    }
  } catch {
    /* cookie 缺失/损坏按人民币 */
  }
  // 库存口径与详情页一致（ProductDetailClient：selectedSku.skuStock ?? item.productStock）：
  // 有 SKU 时取各 SKU 的 skuStock 汇总，无 SKU 时取 item.productStock。
  // 旧代码误读 item.stock（详情数据无此字段），导致 JSON-LD 恒为 OutOfStock。
  const skuList = detail.skuList || [];
  const totalStock = skuList.length
    ? skuList.reduce((sum, sku) => sum + (Number(sku?.skuStock) || 0), 0)
    : Number(item?.productStock || 0);
  // —— 结构化数据补全（SEO 缺口 7，v6 Product+BreadcrumbList 口径）——
  // brand：详情下发品牌名才出（现行 detail 只有 brandId 时不出，不拿 id 冒充名）；
  // aggregateRating：评价统计 total>0 且均分>0 才出；
  // shippingDetails/hasMerchantReturnPolicy：须有明确运费/退货天数数据才出，
  // 现行详情与 base 配置均无此数据（运费在结算时按地址算），缺省不伪造，
  // 字段一旦下发（shippingFee+shippingCountry / returnDays）即自动输出。
  const brandName = String(
    item?.brandName || (detail as any)?.brandName || item?.brand_name || '',
  ).trim();
  const ratingCount = Number(commentStat?.total ?? item?.commentCount ?? 0) || 0;
  const ratingValue = Number(commentStat?.averageRank ?? item?.averageRank ?? 0) || 0;
  const shippingFeeRaw = item?.shippingFee ?? (detail as any)?.shippingFee;
  const shippingCountry = String(item?.shippingCountry || (detail as any)?.shippingCountry || '').trim();
  const returnDays = Number(item?.returnDays ?? (detail as any)?.returnDays ?? 0) || 0;
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: item?.productName,
    image: item?.picLarge ? [item.picLarge] : undefined,
    description: resolveProductDescription(detail),
    sku: item?.productSn,
    ...(brandName ? { brand: { '@type': 'Brand', name: brandName } } : {}),
    ...(ratingCount > 0 && ratingValue > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(ratingValue.toFixed(1)),
            reviewCount: ratingCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    offers: {
      '@type': 'Offer',
      price: Number((Number(item?.productPrice || 0) * currencyRate).toFixed(2)),
      priceCurrency: currencyCode,
      availability: totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${SITE_URL}${canonicalPath || `/product/${segments.join('/')}`}`,
      ...(shippingFeeRaw !== undefined && shippingFeeRaw !== null && shippingCountry
        ? {
            shippingDetails: {
              '@type': 'OfferShippingDetails',
              shippingRate: {
                '@type': 'MonetaryAmount',
                value: Number((Number(shippingFeeRaw) * currencyRate).toFixed(2)),
                currency: currencyCode,
              },
              shippingDestination: {
                '@type': 'DefinedRegion',
                addressCountry: shippingCountry,
              },
            },
          }
        : {}),
      ...(returnDays > 0 && shippingCountry
        ? {
            hasMerchantReturnPolicy: {
              '@type': 'MerchantReturnPolicy',
              applicableCountry: shippingCountry,
              returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
              merchantReturnDays: returnDays,
            },
          }
        : {}),
    },
  };
  // 面包屑：首页 → 分类（本级名可得时；祖先链无接口，见 fetchCategoryName）
  // → 商品（末项只给 name 不给 item，v6 口径）。
  const breadcrumbItems: Array<Record<string, unknown>> = [
    { '@type': 'ListItem', position: 1, name: '首页', item: SITE_URL },
  ];
  const categoryId = Number(item?.categoryId) || 0;
  const crumbCategoryName = String(item?.categoryName || categoryName || '').trim();
  if (categoryId && crumbCategoryName) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: breadcrumbItems.length + 1,
      name: crumbCategoryName,
      item: `${SITE_URL}${canonicalCategoryPath(categoryId, (item as any)?.categorySeoIdentification) || `/list?cat=${categoryId}`}`,
    });
  }
  breadcrumbItems.push({
    '@type': 'ListItem',
    position: breadcrumbItems.length + 1,
    name: item?.productName,
  });
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([productJsonLd, breadcrumbJsonLd]).replace(/</g, '\\u003c') }} />
      {/* 商品曝光埋点（对齐旧版商品页 StatisticLog productId 上报） */}
      <VisitLogger productId={item?.productId || item?.id || ''} />
      <PcHeader config={header as any} />
      <div className="pdp-page">
        <Suspense fallback={<ProductSkeleton uiStyle={uiStyle} />}>
          <ProductDetailClient
            detail={detail as any}
            uiStyle={uiStyle}
            initialCoupons={initialCoupons}
            initialUpstreamSpecs={initialUpstreamSpecs}
          />
        </Suspense>
      </div>
      <PcFooter />
    </>
  );
}
