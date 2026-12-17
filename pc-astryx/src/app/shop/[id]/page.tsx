import Link from 'next/link';
import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import ProductCard, { type ProductLike } from '@/components/ProductCard';
import DecorateModule from '@/components/Decorate';
import { Pager, Tabs, recordsOf, totalOf } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';

// 店铺页 /shop/[id]。口径同 pc-semi：shop/shop/detail + shop/category/tree +
// product/product/list?shopId&categoryId&sortField&sortOrder&minPrice&maxPrice；
// 有店铺装修（shop/shop/decorate moduleList）先渲染装修模块，下方仍给全部商品
// （pc-semi 有装修走 ShopHomepage 不出默认商品列表，此处为并行验证版的取舍，见报告）。
const SORTS = [
  { key: '', label: '综合' },
  { key: 'sale', label: '销量' },
  { key: 'new', label: '新品' },
  { key: 'price', label: '价格' },
];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const shop: any = await serverGetOrNull('shop/shop/detail', { shopId: id });
  return { title: shop?.shopTitle || '店铺详情', description: shop?.description || '店铺详情' };
}

function CatTree({ cats, shopId, active, depth = 0 }: { cats: any[]; shopId: string; active: string; depth?: number }) {
  return (
    <div style={{ marginLeft: depth * 14 }}>
      {cats.map((c: any, i: number) => (
        <div key={c.categoryId ?? i} style={{ margin: '8px 0' }}>
          <Link
            href={`/shop/${shopId}?categoryId=${c.categoryId}`}
            style={{ fontWeight: String(c.categoryId) === active ? 700 : 400, color: String(c.categoryId) === active ? 'var(--pc2-brand)' : undefined }}
          >
            {c.categoryName || c.name}
          </Link>
          {c.children?.length ? <CatTree cats={c.children} shopId={shopId} active={active} depth={depth + 1} /> : null}
        </div>
      ))}
    </div>
  );
}

export default async function ShopDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const size = 20;
  const categoryId = sp.categoryId || '';
  const sort = SORTS.some((s) => s.key === sp.sort) ? sp.sort : '';
  const order = sp.order === 'asc' ? 'asc' : 'desc';
  const [shop, catsRaw, decorate, productsRaw]: any[] = await Promise.all([
    serverGetOrNull('shop/shop/detail', { shopId: id }),
    serverGetOrNull('shop/category/tree', { shopId: id }),
    serverGetOrNull('shop/shop/decorate', { shopId: id }),
    serverGetOrNull('product/product/list', {
      page, size, shopId: id,
      ...(categoryId ? { categoryId } : {}),
      ...(sort ? { sortField: sort, sortOrder: order } : {}),
      ...(sp.keyword ? { keyword: sp.keyword } : {}),
      ...(sp.minPrice ? { minPrice: sp.minPrice } : {}),
      ...(sp.maxPrice ? { maxPrice: sp.maxPrice } : {}),
    }),
  ]);
  const cats = recordsOf(catsRaw);
  const modules: any[] = decorate?.moduleList || [];
  const products: ProductLike[] = recordsOf(productsRaw);
  const total = totalOf(productsRaw, products.length);
  const base = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ ...(categoryId ? { categoryId } : {}), ...(sort ? { sort, order } : {}), ...extra });
    return `/shop/${id}?${q.toString()}`;
  };
  if (!shop && !products.length && !modules.length) {
    return <section className="pc2-section"><div className="pc2-empty">店铺不存在或暂无商品，<Link href="/shop">去店铺街</Link></div></section>;
  }
  return (
    <div>
      <section className="pc2-section" style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        {shop?.shopLogo ? <img src={shop.shopLogo} alt="" style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover' }} /> : null}
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0 }}>{shop?.shopTitle || '店铺'}</h2>
          <div style={{ color: '#888', fontSize: 13, marginTop: 6 }}>
            {shop?.shopStar ? <span>评分 {shop.shopStar} · </span> : null}
            <span>{shop?.collectCount ?? 0} 人收藏</span>
            {shop?.description ? <span> · {shop.description}</span> : null}
            {' · '}<Link href={`/shopcategory/${id}`}>店铺分类</Link>
            {' · '}<Link href={`/shop/license?shopId=${id}`}>营业执照</Link>
          </div>
        </div>
        <form method="get" action={`/shop/search/${id}`} style={{ display: 'flex', gap: 8 }}>
          <input name="keyword" defaultValue={sp.keyword || ''} placeholder="店内搜索" className="pc2-input" style={{ width: 200 }} />
          <button type="submit" className="pc2-btn">搜索</button>
        </form>
        <Link href={`/chat?shopId=${id}`} className="pc2-btn pc2-btn-ghost">联系客服</Link>
      </section>
      {modules.map((item, i) => <DecorateModule key={i} item={item} />)}
      <div className="pc2-side">
        <aside className="pc2-side-nav">
          <strong>店铺分类</strong>
          <Link href={`/shop/${id}`} style={{ fontWeight: categoryId ? 400 : 700 }}>全部商品</Link>
          {cats.length ? <CatTree cats={cats} shopId={id} active={categoryId} /> : <span style={{ color: '#999', fontSize: 13 }}>暂无分类</span>}
        </aside>
        <section className="pc2-section">
          <Tabs items={SORTS.map((s) => ({
            label: s.key === 'price' && sort === 'price' ? `价格${order === 'asc' ? '↑' : '↓'}` : s.label,
            href: base({ sort: s.key, order: s.key === 'price' && sort === 'price' && order === 'desc' ? 'asc' : 'desc', page: '1' }),
            on: s.key === sort,
          }))} />
          {products.length ? (
            <div className="pc2-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
              {products.map((p, i) => <ProductCard key={i} p={p} />)}
            </div>
          ) : <div className="pc2-empty">该分类下暂无商品</div>}
          <Pager page={page} total={total} size={size} href={(p) => base({ page: String(p) })} />
        </section>
      </div>
    </div>
  );
}
