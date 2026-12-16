import Link from 'next/link';
import { serverGetOrNull} from '@/lib/api';
import ProductCard, { type ProductLike} from '@/components/ProductCard';

// 首页装修渲染器：同一 decorate 数据（home/home/pcIndex），Astryx 版渲染。
// 覆盖新链 kebab + 旧链 camelCase 主要模块；未知模块降级隐藏不炸页。

function picUrl(p: any): string {
return p?.picUrl || p?.picThumb || p?.img || p?.image || '';
}
function picHref(p: any): string {
const l = p?.picLink;
if (!l) return '/search';
if (typeof l === 'string') return l.startsWith('/') || l.startsWith('http')? l: '/search';
if (l.path === 'product' && (l.sn || l.id)) return `/product/${l.sn || l.id}`;
if (l.path === 'list' && l.id) return `/search?categoryId=${l.id}`;
const link = l.link || l.url || '';
if (typeof link === 'string' && (link.startsWith('/') || link.startsWith('http'))) return link;
return '/search';
}
function titleText(m: any): string {
const t = m?.title;
if (typeof t === 'string') return t;
return t?.titleText || t?.title || m?.titleName || m?.seckillTitle || m?.titleText || '';
}
function Title({ m}: { m: any}) {
const text = titleText(m);
if (!text) return null;
if (m?.title?.showTitle === 0 || m?.showTitle === 0) return null;
return <h2>{text}</h2>;
}
function PicRow({ pics, cols}: { pics: any[]; cols?: number}) {
const list = (pics || []).filter((p) => picUrl(p));
if (!list.length) return null;
return (
<div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols || Math.min(list.length, 4)},1fr)`, gap: 12}}>
{list.map((p, i) => (
<Link key={i} href={picHref(p)} className="pc2-banner">
<img src={picUrl(p)} alt={p.picTitle || p.picName || ''} loading="lazy" />
{p.picTitle? <div style={{ textAlign: 'center', padding: '8px 0', fontSize: 14}}>{p.picTitle}</div>: null}
</Link>
))}
</div>
);
}
async function fetchProducts(m: any): Promise<ProductLike[]> {
const sel = m?.products || {};
const params: Record<string, unknown> = { page: 1, size: sel.productNumber || 10};
const type = Number(sel.productSelectType || 0);
if (type === 1 && sel.productIds) {
params.ids = Array.isArray(sel.productIds)? sel.productIds.join(','): sel.productIds;
params.size = String(params.ids).split(',').length;
} else if (type === 2 && sel.productCategoryId) params.categoryId = sel.productCategoryId;
else if (type === 3 && sel.productTag) params.introType = sel.productTag;
if (m?.categoryId) params.categoryId = Array.isArray(m.categoryId)? m.categoryId[0]: m.categoryId;
if (m?.productIds) params.ids = Array.isArray(m.productIds)? m.productIds.join(','): m.productIds;
const data: any = await serverGetOrNull('product/product/list', params);
return data?.records || data?.list || (Array.isArray(data)? data: []);
}
async function ProductModule({ m, cols = 5}: { m: any; cols?: number}) {
const products = await fetchProducts(m);
if (!products.length) return null;
return (
<section className="pc2-section">
<Title m={m} />
<div className="pc2-grid" style={{ gridTemplateColumns: `repeat(${cols},1fr)`}}>
{products.map((p, i) => <ProductCard key={i} p={p} />)}
</div>
</section>
);
}
async function SeckillModule({ m}: { m: any}) {
const data: any = await serverGetOrNull('home/home/getSeckill', { page: 1, size: 10});
const records: any[] = data?.records || data?.list || (Array.isArray(data)? data: []);
if (!records.length) return null;
return (
<section className="pc2-section">
<h2>{titleText(m) || '限时秒杀'}</h2>
<div className="pc2-grid">
{records.map((r: any, i: number) => (
<ProductCard key={i} p={{...r, productPrice: r.seckillPrice?? r.productPrice}} />
))}
</div>
</section>
);
}
async function CouponModule({ m}: { m: any}) {
const data: any = await serverGetOrNull('home/home/getCoupon');
const records: any[] = Array.isArray(data)? data: data?.records || data?.list || [];
if (!records.length) return null;
return (
<section className="pc2-section">
<h2>{titleText(m) || '优惠券'}</h2>
<div style={{ display: 'flex', gap: 12, flexWrap: 'wrap'}}>
{records.map((c: any, i: number) => (
<div key={i} style={{ background: '#fff5f5', borderRadius: 12, padding: '14px 20px'}}>
<span className="pc2-price">{c.couponDiscount? `${c.couponDiscount}折`: `¥${c.couponMoney?? ''}`}</span>
<span style={{ marginLeft: 10}}>{c.couponName || ''}</span>
</div>
))}
</div>
</section>
);
}

export default async function DecorateModule({ item}: { item: any}) {
if (!item || item.isShow === false) return null;
const type = String(item.type || '');
const m = item.module || {};
switch (type) {
case 'pc-home-hero':
case 'pcBanner': {
const banners = m.center?.banners || m.picList || [];
return banners.length? (
<section className="pc2-section"><PicRow pics={banners.slice(0, 1)} cols={1} /></section>
): null;
}
case 'pc-banner2': case 'pcBanner2':
case 'pc-group-banner': case 'pcGroupBanner':
case 'pc-image-ad': case 'pcImageAd':
case 'pc-image-square-ad': case 'pc-image-hotarea':
case 'pcCustomAd1': case 'pcCustomAd2':
return (
<section className="pc2-section">
<Title m={m} />
<PicRow pics={m.picList || m.banners || []} cols={Number(m.number) || undefined} />
{m.picList2?.length? <div style={{ marginTop: 12}}><PicRow pics={m.picList2} /></div>: null}
</section>
);
case 'pc-home-quick-nav': case 'pc-image-nav':
return (
<section className="pc2-section"><PicRow pics={m.items || m.picList || []} cols={Math.min((m.items || m.picList || []).length || 1, 8)} /></section>
);
case 'pc-category-nav': case 'pcCategoryNav': case 'pc-category-nav3': case 'pcCategoryNav3': case 'pcCatWide':
return m.picList?.length? (
<section className="pc2-section"><Title m={m} /><PicRow pics={m.picList} /></section>
): null;
case 'pc-title-ad': case 'titleAd':
return titleText(m)? <section className="pc2-section"><Title m={m} /></section>: null;
case 'pc-notice': case 'notice': {
const texts = (m.noticeList || []).map((n: any) => n.title || n.text || n).filter(Boolean);
const text = texts.join(' · ') || m.text;
return text? <section className="pc2-section" style={{ padding: '12px 20px'}}>📢 {text}</section>: null;
}
case 'pc-divider': case 'whiteLine':
return <hr style={{ border: 0, borderTop: '1px solid #eee', margin: '8px 0'}} />;
case 'pc-spacer': case 'whiteBlank':
return <div style={{ height: Number(m.blankHeight || 30)}} />;
case 'pc-home-seckill': case 'pcSeckill':
return <SeckillModule m={m} />;
case 'pc-home-coupon': case 'pcCoupon': case 'coupon':
return <CouponModule m={m} />;
case 'pc-product': case 'product': case 'pc-recommend-product': case 'pcRecommendProduct':
case 'pc-product-group': case 'pcCatProductSimple': case 'pcCatProductWide': case 'pcCatProductNormal':
case 'pc-home-groupon': case 'pcGroupon':
return <ProductModule m={m} />;
default:
return null;
}
}
