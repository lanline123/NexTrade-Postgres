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
  // 页面背景对齐现 PC pageBackground：pageModule.backgroundColor/Image
  // （repeat/size 映射同 pc-semi app/page.tsx），缺省 #f2f3f5。
  const pageModule = decorate?.pageModule || {};
  const REPEAT: Record<number, string> = { 1: 'no-repeat', 2: 'repeat', 3: 'repeat-y', 4: 'repeat-x', 5: 'no-repeat' };
  const SIZE: Record<number, string> = { 1: '100% auto', 2: 'auto 100%', 3: '100% 100%', 4: '100% auto' };
  const bgStyle: React.CSSProperties = { background: pageModule.backgroundColor || '#f2f3f5' };
  const bgImage = pageModule.backgroundImage?.picUrl;
  if (bgImage) {
    bgStyle.backgroundImage = `url(${bgImage})`;
    bgStyle.backgroundPosition = 'top center';
    bgStyle.backgroundRepeat = REPEAT[Number(pageModule.backgroundRepeat)] || 'no-repeat';
    bgStyle.backgroundSize = SIZE[Number(pageModule.backgroundSize)] || '100% auto';
  }
  if (modules.length) {
    // 版式对齐现 PC 首页：头部与首模块贴合（.pc2-home 由 globals :has 放开），
    // 模块在 1600/38 版心内纵向流、间距只由各模块 frame 边距决定
    // （此前 pc2 全模块写死 margin-bottom 16 + 版心 1200/16）。
    return (
      <div className="pc2-home" style={bgStyle}>
        <div className="pc2-wrap">
          <div className="pc2-home-warp">
            {modules.map((item, i) => <DecorateModule key={i} item={item} />)}
          </div>
        </div>
      </div>
    );
  }
  const data: any = await serverGetOrNull('product/product/list', { page: 1, size: 20 });
  const products: ProductLike[] = data?.records || data?.list || [];
  return (
    <div className="pc2-home" style={bgStyle}>
      <div className="pc2-wrap">
        <section className="pc2-section">
          <h2 className="pc2-section-title">推荐商品</h2>
          {products.length ? (
            <div className="pc2-grid">{products.map((p, i) => <ProductCard key={i} p={p} />)}</div>
          ) : (
            <div className="pc2-empty">暂无商品</div>
          )}
        </section>
      </div>
    </div>
  );
}
