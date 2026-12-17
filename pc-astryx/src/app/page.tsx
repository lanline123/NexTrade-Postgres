import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import DecorateModule from '@/components/Decorate';
import ProductCard, { type ProductLike } from '@/components/ProductCard';
import { getSeoTemplateSettings } from '@/lib/seo-template';
import { SEO_NOINDEX, absoluteUrl, splitKeywords } from '@/lib/seo-site';

export const revalidate = 60;

/**
 * 首页 TDK：后台 shopTitle/shopDesc/shopKeywords（sys/seo/templates 下发，
 * 与 admin SEO 页同源）；canonical 自指站点根。absolute 绕根布局站名模板。
 */
export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeoTemplateSettings();
  const title = seo.shopTitle || seo.siteName || 'NexTrade';
  const description = seo.shopDesc || undefined;
  const keywords = splitKeywords(seo.shopKeywords);
  return {
    title: { absolute: title },
    ...(description ? { description } : {}),
    ...(keywords ? { keywords } : {}),
    alternates: { canonical: absoluteUrl('/') },
    ...(SEO_NOINDEX ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: 'website',
      title,
      ...(description ? { description } : {}),
      url: absoluteUrl('/'),
      ...(seo.shareImage ? { images: [seo.shareImage] } : {}),
    },
  };
}

export default async function HomePage() {
  const decorate: any = await serverGetOrNull('home/home/pcIndex');
  const modules: any[] = decorate?.moduleList || [];
  if (modules.length) {
    return (
      <div>
        {modules.map((item, i) => <DecorateModule key={i} item={item} />)}
      </div>
    );
  }
  const data: any = await serverGetOrNull('product/product/list', { page: 1, size: 20 });
  const products: ProductLike[] = data?.records || data?.list || [];
  return (
    <section className="pc2-section">
      <h2>推荐商品</h2>
      {products.length ? (
        <div className="pc2-grid">{products.map((p, i) => <ProductCard key={i} p={p} />)}</div>
      ) : (
        <div className="pc2-empty">暂无商品</div>
      )}
    </section>
  );
}
