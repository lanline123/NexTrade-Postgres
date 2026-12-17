import Link from 'next/link';
import type { Metadata } from 'next';
import { serverGetOrNull, money } from '@/lib/api';
import { Pager, Tabs, recordsOf, totalOf } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '店铺街', description: '平台入驻店铺列表，查看店铺热销商品。' };

// 店铺街 /shop（兼容 /shop/list）。口径同 pc-semi app/shop/page.tsx：
// GET shop/shop/list?page&size&keyword&sortField（recommend 默认 / comprehensive / shopStar）。
const SORTS = [
  { key: 'recommend', label: '推荐' },
  { key: 'comprehensive', label: '综合' },
  { key: 'shopStar', label: '评分' },
];

export default async function ShopListPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const size = 10;
  const keyword = sp.keyword || '';
  const sort = SORTS.some((s) => s.key === sp.sort) ? sp.sort : 'recommend';
  const data: any = await serverGetOrNull('shop/shop/list', { page, size, keyword, sortField: sort });
  const shops = recordsOf(data);
  const total = totalOf(data, shops.length);
  const q = (p: number, s = sort) => `/shop?page=${p}&sort=${s}${keyword ? `&keyword=${encodeURIComponent(keyword)}` : ''}`;
  return (
    <section className="pc2-section">
      <h2>店铺街（{total}）</h2>
      <form method="get" action="/shop" style={{ display: 'flex', gap: 8, maxWidth: 480, marginBottom: 16 }}>
        <input name="keyword" defaultValue={keyword} placeholder="搜索店铺" className="pc2-input" />
        <button type="submit" className="pc2-btn">搜索</button>
      </form>
      <Tabs items={SORTS.map((s) => ({ label: s.label, href: q(1, s.key), on: s.key === sort }))} />
      {shops.length ? shops.map((shop: any, i: number) => (
        <div key={shop.shopId ?? i} style={{ display: 'flex', gap: 20, padding: '18px 0', borderBottom: '1px solid #f0f0f0' }}>
          <div style={{ width: 220, flexShrink: 0 }}>
            <Link href={`/shop/${shop.shopId}`} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {shop.shopLogo ? <img src={shop.shopLogo} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover' }} /> : null}
              <span style={{ fontWeight: 700, fontSize: 16 }}>{shop.shopTitle || '店铺'}</span>
            </Link>
            <div style={{ color: '#888', fontSize: 13, marginTop: 8 }}>
              {shop.isTop ? <span style={{ color: '#e1251b', marginRight: 8 }}>精选</span> : null}
              {shop.isPromoted ? <span style={{ color: '#999', marginRight: 8 }}>推广</span> : null}
              {shop.shopStar ? <span>评分 {shop.shopStar} · </span> : null}
              <span>{shop.collectCount ?? 0} 人收藏</span>
              {shop.recommendReason ? <div>{shop.recommendReason}</div> : null}
            </div>
            <div style={{ marginTop: 10, display: 'flex', gap: 10, fontSize: 14 }}>
              <Link href={`/shop/${shop.shopId}`} style={{ color: 'var(--pc2-brand)' }}>进入店铺</Link>
              <Link href={`/chat?shopId=${shop.shopId}`}>联系客服</Link>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 12, flex: 1 }}>
            {(shop.listingProduct || []).slice(0, 5).map((p: any, j: number) => (
              <Link key={j} href={`/product/${p.productId}`} className="pc2-card">
                {(p.picThumb || p.picUrl) ? <img src={p.picThumb || p.picUrl} alt={p.productName || ''} loading="lazy" /> : null}
                <div className="pc2-card-body">
                  <div className="pc2-card-name">{p.productName}</div>
                  <div className="pc2-price">¥{money(p.productPrice)}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )) : <div className="pc2-empty">暂无店铺数据</div>}
      <Pager page={page} total={total} size={size} href={(p) => q(p)} />
    </section>
  );
}
