import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';
import ProductCard, { type ProductLike } from '@/components/ProductCard';
import { recordsOf, totalOf } from '@/components/longtail/shared';
import { PageNumbers } from './SearchListing';

/**
 * 店内商品列表共享座位（原版有 · 接口口径对齐 pc-semi shop/search + shopcategory）：
 * - GET shop/shop/detail?shopId= 店铺头
 * - GET shop/category/tree?shopId= 左侧店铺分类树
 * - GET product/product/list {page, size, shopId, categoryId, keyword,
 *   sortField(sale|time|price), sortOrder, minPrice, maxPrice}
 * 店内搜索（/shop/search/{id}）与店铺分类（/shopcategory/{id}）共用，
 * 链接写回各自 basePath；attrs 属性串保留在 URL（后端暂未透传过滤，同 pc-semi）。
 */

export interface ShopListingProps {
  basePath: string;
  shopId: number;
  heading: string;
  keyword: string;
  categoryId: string;
  sort: string;
  order: string;
  minPrice: string;
  maxPrice: string;
  attrs: string;
  page: number;
  size: number;
  /** 店内搜索带关键词框+排序；店铺分类以分类树为主 */
  showSearchBox?: boolean;
}

const SORT_TABS = [
  { key: '', label: '综合' },
  { key: 'sale', label: '销量' },
  { key: 'time', label: '新品' },
  { key: 'price', label: '价格' },
];

function CatTree({ cats, hrefFor, active, depth = 0 }: {
  cats: any[]; hrefFor: (categoryId: string) => string; active: string; depth?: number;
}) {
  return (
    <div style={{ marginLeft: depth * 14 }}>
      {cats.map((c: any, i: number) => (
        <div key={c.categoryId ?? i} style={{ margin: '8px 0' }}>
          <Link
            href={hrefFor(String(c.categoryId))}
            style={{
              fontWeight: String(c.categoryId) === active ? 700 : 400,
              color: String(c.categoryId) === active ? 'var(--pc2-brand)' : undefined,
            }}
          >
            {c.categoryName || c.name}
          </Link>
          {c.children?.length ? <CatTree cats={c.children} hrefFor={hrefFor} active={active} depth={depth + 1} /> : null}
        </div>
      ))}
    </div>
  );
}

export default async function ShopListing(props: ShopListingProps) {
  const { basePath, shopId, heading, keyword, categoryId, minPrice, maxPrice, attrs, page, size } = props;
  const sort = SORT_TABS.some((s) => s.key === props.sort) ? props.sort : '';
  const order = props.order === 'asc' ? 'asc' : 'desc';

  const [shop, catsRaw, productsRaw]: any[] = await Promise.all([
    serverGetOrNull('shop/shop/detail', { shopId }),
    serverGetOrNull('shop/category/tree', { shopId }),
    serverGetOrNull('product/product/list', {
      page, size, shopId,
      ...(categoryId ? { categoryId } : {}),
      ...(keyword ? { keyword } : {}),
      ...(sort ? { sortField: sort, sortOrder: order } : {}),
      ...(minPrice ? { minPrice } : {}),
      ...(maxPrice ? { maxPrice } : {}),
    }),
  ]);
  const cats = recordsOf(catsRaw);
  const products: ProductLike[] = recordsOf(productsRaw);
  const total = totalOf(productsRaw, products.length);
  const pages = Math.max(1, Math.ceil(total / size));
  const loadFailed = productsRaw === null;

  const hrefFor = (patch: Record<string, string | number | undefined> = {}) => {
    const merged: Record<string, string | number | undefined> = {
      keyword, cat: categoryId, sort, order: sort === 'price' ? order : '',
      minPrice, maxPrice, attrs, ...patch,
    };
    const q = new URLSearchParams();
    Object.entries(merged).forEach(([key, value]) => {
      if (value === undefined || value === '') return;
      if (key === 'page' && Number(value) <= 1) return;
      q.set(key, String(value));
    });
    const qs = q.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const sortHref = (key: string) => hrefFor({
    sort: key,
    order: key === 'price' ? (sort === 'price' && order === 'desc' ? 'asc' : 'desc') : '',
    page: 1,
  });
  const attrPairs = attrs.split(',').map((s) => s.trim()).filter(Boolean);
  const hiddenEntries = Array.from(new URLSearchParams(hrefFor({ keyword: undefined, minPrice: undefined, maxPrice: undefined, page: 1 }).split('?')[1] || '').entries());

  return (
    <div>
      <section className="pc2-section" style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        {shop?.shopLogo ? <img src={shop.shopLogo} alt="" style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover' }} /> : null}
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0 }}>{shop?.shopTitle || '店铺'}</h2>
          <div style={{ color: '#888', fontSize: 13, marginTop: 6 }}>
            {shop?.shopStar ? <span>评分 {shop.shopStar} · </span> : null}
            {shop?.collectCount !== undefined ? <span>{shop.collectCount} 人收藏 · </span> : null}
            <Link href={`/shop/${shopId}`}>店铺首页</Link>
            {' · '}<Link href={`/shopcategory/${shopId}`}>店铺分类</Link>
            {' · '}<Link href={`/shop/license?shopId=${shopId}`}>营业执照</Link>
          </div>
        </div>
        <Link href={`/chat?shopId=${shopId}`} className="pc2-btn pc2-btn-ghost">联系客服</Link>
      </section>

      <div className="pc2-side">
        <aside className="pc2-side-nav">
          <strong>店铺分类</strong>
          <Link href={hrefFor({ cat: '', page: 1 })} style={{ fontWeight: categoryId ? 400 : 700, color: categoryId ? undefined : 'var(--pc2-brand)' }}>
            全部商品
          </Link>
          {cats.length
            ? <CatTree cats={cats} active={categoryId} hrefFor={(id) => hrefFor({ cat: id, page: 1 })} />
            : <span style={{ color: '#999', fontSize: 13 }}>暂无分类</span>}
        </aside>

        <section className="pc2-section">
          <h2 style={{ marginBottom: 12 }}>{heading}{!loadFailed ? `（${total}）` : ''}</h2>
          {props.showSearchBox ? (
            <form method="get" action={basePath} style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              {hiddenEntries.filter(([name]) => name !== 'keyword').map(([name, value], i) => (
                <input key={i} type="hidden" name={name} value={value} />
              ))}
              <input name="keyword" defaultValue={keyword} placeholder="店内搜索" className="pc2-input" style={{ width: 220 }} />
              <input name="minPrice" defaultValue={minPrice} placeholder="最低价" inputMode="decimal" className="pc2-input" style={{ width: 100 }} />
              <span style={{ alignSelf: 'center' }}>–</span>
              <input name="maxPrice" defaultValue={maxPrice} placeholder="最高价" inputMode="decimal" className="pc2-input" style={{ width: 100 }} />
              <button type="submit" className="pc2-btn">搜索</button>
              {keyword || minPrice || maxPrice ? (
                <Link href={hrefFor({ keyword: '', minPrice: '', maxPrice: '', page: 1 })} style={{ alignSelf: 'center', fontSize: 14, color: '#888' }}>清除</Link>
              ) : null}
            </form>
          ) : null}

          {attrPairs.length ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <span style={{ color: '#888', fontSize: 13, paddingTop: 4 }}>已选属性：</span>
              {attrPairs.map((pair) => (
                <Link
                  key={pair}
                  href={hrefFor({ attrs: attrPairs.filter((p) => p !== pair).join(','), page: 1 })}
                  style={{ border: '1px solid #d7dcff', background: '#eef1ff', color: 'var(--pc2-brand)', borderRadius: 14, padding: '3px 10px', fontSize: 13 }}
                >
                  {pair} ✕
                </Link>
              ))}
            </div>
          ) : null}

          <div className="pc2-tabs">
            {SORT_TABS.map((s) => (
              <Link key={s.key || 'all'} href={sortHref(s.key)} className={s.key === sort ? 'on' : undefined}>
                {s.key === 'price' && sort === 'price' ? `价格${order === 'asc' ? '↑' : '↓'}` : s.label}
              </Link>
            ))}
          </div>

          {loadFailed ? (
            <div className="pc2-empty">商品加载失败，请稍后重试<br /><Link href={hrefFor({ page })} style={{ color: 'var(--pc2-brand)' }}>重新加载</Link></div>
          ) : products.length ? (
            <div className="pc2-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
              {products.map((p, i) => <ProductCard key={i} p={p} />)}
            </div>
          ) : (
            <div className="pc2-empty">{keyword ? `店内没有找到「${keyword}」相关商品` : '该分类下暂无商品'}</div>
          )}
          {!loadFailed ? <PageNumbers page={page} pages={pages} href={(p) => hrefFor({ page: p })} /> : null}
        </section>
      </div>
    </div>
  );
}
