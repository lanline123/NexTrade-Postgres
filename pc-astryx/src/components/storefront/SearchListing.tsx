import Link from 'next/link';
import { permanentRedirect } from 'next/navigation';
import { money, serverGetOrNull, serverPostOrNull } from '@/lib/api';
import ProductCard, { productId, productName, productPic, productPrice, type ProductLike } from '@/components/ProductCard';
import { canonicalBrandPath, canonicalCategoryPath, productHref } from '@/lib/seo-canonical';
import { getCategorySeoChain } from '@/lib/seo-data';

/**
 * 商品列表共享座位（原版有 · 接口口径对齐 pc-semi app/search/page.tsx）：
 * /search、/list、/brand/{id}、/category/{slug} 四面共用同一取数与筛选逻辑，
 * 筛选/排序/分页链接写回各自 basePath（pc-semi pageType 语义），不跳回 /search。
 *
 * 接口：
 * - 筛选项 POST search/search/getFilter（filter.brand/category + filterSelected）
 * - ES 属性 POST search/search/getEsFilter（attributes [{name, values:[{value}]}]，
 *   URL attr=名称::值 可多值，getProduct attrs:[{attrName, attrValue[]}]）
 * - 商品 POST search/search/getProduct {keyword, cat, brand(逗号), pId, page, size:30,
 *   sort(sale|price|time), order(asc|desc), min, max, shopId, couponId,
 *   onlyGiftCardProduct, searchToken, attrs}
 * - 店铺 tab GET shop/shop/list?keyword&page&size=10&sortField=shopStar
 * - /search|/list 带 cat/brand 且无关键词时 308 归一到分类/品牌落地页（其余参数保留）
 * 接口失败（null）与「真的没有商品」分开呈现，可重新加载。
 */

export type SearchParams = Record<string, string | string[] | undefined>;

const SIZE = 30;
const SHOP_SIZE = 10;

const SORTS = [
  { key: 'default', label: '默认排序', sort: '', order: '' },
  { key: 'sale', label: '销量', sort: 'sale', order: '' },
  { key: 'price-asc', label: '价格 ↑', sort: 'price', order: 'asc' },
  { key: 'price-desc', label: '价格 ↓', sort: 'price', order: 'desc' },
  { key: 'time', label: '最新', sort: 'time', order: '' },
];

const PRICE_RANGES = [
  { key: 'all', label: '全部价格', min: '', max: '' },
  { key: 'lt-1000', label: '1000 以下', min: '0', max: '1000' },
  { key: '1000-5000', label: '1000–5000', min: '1000', max: '5000' },
  { key: '5000-10000', label: '5000–1 万', min: '5000', max: '10000' },
  { key: 'gt-10000', label: '1 万以上', min: '10000', max: '' },
];

export function readParam(sp: SearchParams, key: string): string {
  const v = sp[key];
  return Array.isArray(v) ? v[0] || '' : v || '';
}
function readParams(sp: SearchParams, key: string): string[] {
  const v = sp[key];
  return Array.isArray(v) ? v : v ? [v] : [];
}

interface SelectedAttr { attrName: string; attrValue: string[] }
function parseSelectedAttrs(values: string[]): SelectedAttr[] {
  const map = new Map<string, string[]>();
  for (const raw of values) {
    const i = String(raw || '').indexOf('::');
    if (i <= 0) continue;
    const name = raw.slice(0, i).trim();
    const value = raw.slice(i + 2).trim();
    if (!name || !value) continue;
    const cur = map.get(name) || [];
    if (!cur.includes(value)) cur.push(value);
    map.set(name, cur);
  }
  return Array.from(map.entries()).map(([attrName, attrValue]) => ({ attrName, attrValue }));
}
const serializeAttrs = (attrs: SelectedAttr[]) => attrs.flatMap((a) => a.attrValue.map((v) => `${a.attrName}::${v}`));

const chipStyle: React.CSSProperties = {
  display: 'inline-flex', gap: 6, alignItems: 'center', border: '1px solid #d7dcff',
  background: '#eef1ff', color: 'var(--pc2-brand)', borderRadius: 14, padding: '3px 10px', fontSize: 13,
};
const filterRow: React.CSSProperties = { display: 'flex', gap: 12, padding: '10px 0', borderBottom: '1px solid #f0f0f0', fontSize: 14 };
const filterLabel: React.CSSProperties = { width: 72, flexShrink: 0, color: '#888', paddingTop: 2 };
const filterValues: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '6px 18px', flex: 1 };

function valueLink(on: boolean): React.CSSProperties {
  return on ? { color: 'var(--pc2-brand)', fontWeight: 700 } : { color: '#333' };
}

/**
 * 列表视图价格拆分，对齐商品分组基准：整数随 .pc2-price 字号，
 * 小数 .XX 与万/亿/K/M/B 等后缀固定 14px/400。保留 money() 原文口径，
 * 只拆段不改格式化（不引入装修侧万/亿缩写）。
 */
function priceParts(text: string) {
  const match = text.match(/^([^\d-]*)(-?[\d,]+)(\.\d+)?(.*)$/);
  if (!match) return <>{text}</>;
  const decStyle: React.CSSProperties = { fontSize: 14, fontWeight: 400 };
  return (
    <>
      {match[1]}
      {match[2]}
      {match[3] ? <span style={decStyle}>{match[3]}</span> : null}
      {match[4] ? <span style={decStyle}>{match[4]}</span> : null}
    </>
  );
}

export function PageNumbers({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  const start = Math.min(Math.max(1, page - 3), Math.max(1, pages - 7));
  const nums = Array.from({ length: Math.min(pages, 8) }, (_, i) => start + i);
  return (
    <nav style={{ display: 'flex', gap: 14, justifyContent: 'center', alignItems: 'center', marginTop: 24, fontSize: 14 }}>
      {page > 1 ? <Link href={href(page - 1)}>上一页</Link> : <span style={{ color: '#ccc' }}>上一页</span>}
      {nums.map((n) => (n === page
        ? <span key={n} style={{ color: 'var(--pc2-brand)', fontWeight: 700 }}>{n}</span>
        : <Link key={n} href={href(n)}>{n}</Link>))}
      {page < pages ? <Link href={href(page + 1)}>下一页</Link> : <span style={{ color: '#ccc' }}>下一页</span>}
    </nav>
  );
}

export interface SearchListingProps {
  /** 筛选/排序/分页链接写回的路径（/search、/list、/brand/{id}、/category/{slug}） */
  basePath: string;
  searchParams: SearchParams;
  /** 落地态固定条件：分类/品牌落地页注入，链接不再带 cat/brand 参数 */
  fixedCat?: string;
  fixedBrand?: string;
  heading?: string;
  subheading?: string;
}

export default async function SearchListing({ basePath, searchParams: sp, fixedCat, fixedBrand, heading, subheading }: SearchListingProps) {
  const keyword = readParam(sp, 'keyword');
  const cat = fixedCat || readParam(sp, 'cat') || readParam(sp, 'categoryId');
  const brand = fixedBrand || readParam(sp, 'brand');

  // canonical 归一（同 pc-semi）：非落地态带 cat/brand 且无关键词 → 落地页，其余参数保留
  if (!fixedCat && !fixedBrand && !keyword && (basePath === '/search' || basePath === '/list')) {
    const rest = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) {
      if (['cat', 'categoryId', 'brand'].includes(key)) continue;
      (Array.isArray(value) ? value : [value]).forEach((item) => { if (item) rest.append(key, item); });
    }
    const suffix = rest.toString() ? `?${rest.toString()}` : '';
    if (cat && Number(cat) > 0) {
      const chain = await getCategorySeoChain(Number(cat)).catch(() => null);
      const self = chain?.[chain.length - 1];
      permanentRedirect(`${canonicalCategoryPath(Number(cat), self?.seoIdentification)}${suffix}`);
    }
    if (brand && Number(brand) > 0 && !brand.includes(',')) {
      permanentRedirect(`${canonicalBrandPath(Number(brand))}${suffix}`);
    }
  }

  const sort = readParam(sp, 'sort');
  const order = readParam(sp, 'order');
  const min = readParam(sp, 'min') || readParam(sp, 'priceMin');
  const max = readParam(sp, 'max') || readParam(sp, 'priceMax');
  const page = Math.max(1, Number(readParam(sp, 'page')) || 1);
  const tab = readParam(sp, 'tab') === 'shop' ? 'shop' : 'goods';
  const shopSort = readParam(sp, 'shopSort') === 'shopStar' || readParam(sp, 'sortField') === 'shopStar' ? 'shopStar' : '';
  const selectedAttrs = parseSelectedAttrs(readParams(sp, 'attr'));
  const shopId = Number(readParam(sp, 'shopId')) || 0;
  const couponId = readParam(sp, 'couponId');
  const onlyGiftCard = readParam(sp, 'onlyGiftCardProduct') === '1';
  const pId = readParam(sp, 'pId');
  const searchToken = readParam(sp, 'searchToken');
  const previewId = readParam(sp, 'previewId');
  const viewMode = readParam(sp, 'view') === 'list' ? 'list' : 'grid';

  const sortKey = sort === 'price' ? (order === 'asc' ? 'price-asc' : 'price-desc') : sort === 'sale' || sort === 'time' ? sort : 'default';
  const priceRangeKey = PRICE_RANGES.find((r) => r.min === min && r.max === max)?.key || (min || max ? 'custom' : 'all');

  const basePayload: Record<string, unknown> = {
    ...(keyword ? { keyword } : {}),
    ...(cat ? { cat } : {}),
    ...(brand ? { brand } : {}),
    ...(min ? { min } : {}),
    ...(max ? { max } : {}),
    ...(shopId > 0 ? { shopId } : {}),
    ...(couponId ? { couponId } : {}),
    ...(onlyGiftCard ? { onlyGiftCardProduct: 1 } : {}),
    ...(pId ? { pId } : {}),
    ...(searchToken ? { searchToken } : {}),
  };

  const [filterResult, esResult, productResult, shopResult]: any[] = await Promise.all([
    serverPostOrNull('search/search/getFilter', basePayload),
    serverPostOrNull('search/search/getEsFilter', { ...basePayload, attrs: selectedAttrs }),
    tab === 'goods'
      ? serverPostOrNull('search/search/getProduct', {
          ...basePayload, page, size: SIZE,
          ...(sort === 'sale' || sort === 'price' || sort === 'time' ? { sort } : {}),
          ...(order === 'asc' || order === 'desc' ? { order } : {}),
          attrs: selectedAttrs,
        })
      : Promise.resolve(null),
    tab === 'shop'
      ? serverGetOrNull('shop/shop/list', {
          ...(keyword ? { keyword } : {}), page, size: SHOP_SIZE,
          ...(shopSort ? { sortField: shopSort } : {}),
        })
      : Promise.resolve(null),
  ]);

  const brands: { id: string; name: string; logo: string }[] = ((filterResult?.filter?.brand || filterResult?.filter?.brands || []) as any[])
    .map((b) => ({ id: String(b?.id ?? b?.brandId ?? ''), name: String(b?.brandName ?? b?.name ?? ''), logo: String(b?.brandLogo ?? b?.logo ?? '') }))
    .filter((b) => b.id && b.name);
  const categories: { id: string; name: string }[] = ((filterResult?.filter?.category || filterResult?.filter?.categories || []) as any[])
    .map((c) => ({ id: String(c?.id ?? c?.categoryId ?? ''), name: String(c?.categoryName ?? c?.name ?? '') }))
    .filter((c) => c.id && c.name);
  const selectedCatName = String(filterResult?.filterSelected?.category ?? '');
  const selectedBrandName = String(filterResult?.filterSelected?.brand ?? '');
  const esAttrs: { name: string; values: string[] }[] = ((esResult?.attributes || filterResult?.filter?.attrs || []) as any[])
    .map((a) => ({
      name: String(a?.name ?? a?.attrName ?? ''),
      values: ((a?.values || []) as any[]).map((v) => String(v?.value ?? '')).filter(Boolean),
    }))
    .filter((a) => a.name && a.values.length);

  const records: ProductLike[] = productResult?.records || [];
  const total = Number(productResult?.total || 0);
  const pages = Math.max(1, Math.ceil(total / SIZE));
  const shops: any[] = shopResult?.records || [];
  const shopTotal = Number(shopResult?.total || 0);
  const shopPages = Math.max(1, Math.ceil(shopTotal / SHOP_SIZE));
  const loadFailed = tab === 'goods' ? productResult === null : shopResult === null;

  const buildQuery = (overrides: Record<string, string | string[] | undefined> = {}, basePage = page) => {
    const params = new URLSearchParams();
    if (keyword) params.set('keyword', keyword);
    if (cat && !fixedCat) params.set('cat', cat);
    if (brand && !fixedBrand) params.set('brand', brand);
    if (sort) params.set('sort', sort);
    if (order) params.set('order', order);
    if (min) params.set('min', min);
    if (max) params.set('max', max);
    if (shopId > 0) params.set('shopId', String(shopId));
    if (couponId) params.set('couponId', couponId);
    if (onlyGiftCard) params.set('onlyGiftCardProduct', '1');
    if (pId) params.set('pId', pId);
    if (searchToken) params.set('searchToken', searchToken);
    if (previewId) params.set('previewId', previewId);
    if (viewMode === 'list') params.set('view', 'list');
    if (tab === 'shop') params.set('tab', 'shop');
    if (shopSort) params.set('shopSort', shopSort);
    const keptAttrs = overrides.attr !== undefined ? (overrides.attr as string[]) : serializeAttrs(selectedAttrs);
    keptAttrs.forEach((item) => params.append('attr', item));
    if (basePage > 1) params.set('page', String(basePage));
    Object.entries(overrides).forEach(([key, value]) => {
      if (key === 'attr') return;
      params.delete(key);
      if (value === undefined) return;
      (Array.isArray(value) ? value : [value]).forEach((entry) => params.append(key, entry));
    });
    const q = params.toString();
    return q ? `?${q}` : '';
  };
  const href = (overrides: Record<string, string | string[] | undefined> = {}, basePage = 1) => `${basePath}${buildQuery(overrides, basePage)}`;

  const toggleAttr = (name: string, value: string) => {
    const next = selectedAttrs
      .map((a) => (a.attrName === name
        ? { ...a, attrValue: a.attrValue.includes(value) ? a.attrValue.filter((v) => v !== value) : [...a.attrValue, value] }
        : a))
      .filter((a) => a.attrValue.length > 0);
    if (!selectedAttrs.some((a) => a.attrName === name)) next.push({ attrName: name, attrValue: [value] });
    return href({ attr: serializeAttrs(next) });
  };
  const attrOn = (name: string, value: string) => selectedAttrs.some((a) => a.attrName === name && a.attrValue.includes(value));

  const title = heading || (onlyGiftCard ? '礼品卡' : keyword ? `「${keyword}」搜索结果` : '全部商品');
  const hasChips = Boolean(keyword || (cat && !fixedCat) || (brand && !fixedBrand) || min || max || selectedAttrs.length || onlyGiftCard);
  // 价格自定义表单要带上的其它条件（GET 隐藏域，口径同 pc-semi intervalHidden）
  const priceHidden = Array.from(new URLSearchParams(buildQuery({ min: undefined, max: undefined, page: undefined }, 1).replace(/^\?/, '')).entries());

  return (
    <section className="pc2-section">
      <h2 style={{ marginBottom: 4 }}>{title}{tab === 'goods' && !loadFailed ? `（${total}）` : ''}</h2>
      {subheading ? <p style={{ color: '#888', fontSize: 14, margin: '0 0 12px' }}>{subheading}</p> : null}

      <div className="pc2-tabs" style={{ marginTop: 8 }}>
        <Link href={href({ tab: undefined })} className={tab === 'goods' ? 'on' : undefined}>全部商品</Link>
        <Link href={href({ tab: 'shop', shopSort: undefined })} className={tab === 'shop' ? 'on' : undefined}>店铺</Link>
        <Link href="/search/image" style={{ marginLeft: 'auto', fontSize: 14 }}>以图搜图</Link>
      </div>

      {hasChips ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <span style={{ color: '#888', fontSize: 13, paddingTop: 4 }}>已选：</span>
          {keyword ? <Link style={chipStyle} href={href({ keyword: undefined })}>关键词：{keyword} ✕</Link> : null}
          {cat && !fixedCat ? <Link style={chipStyle} href={href({ cat: undefined })}>分类：{selectedCatName || cat} ✕</Link> : null}
          {brand && !fixedBrand ? <Link style={chipStyle} href={href({ brand: undefined })}>品牌：{selectedBrandName || brand} ✕</Link> : null}
          {min || max ? <Link style={chipStyle} href={href({ min: undefined, max: undefined })}>价格：{min || '0'} – {max || '∞'} ✕</Link> : null}
          {selectedAttrs.flatMap((a) => a.attrValue.map((v) => (
            <Link key={`${a.attrName}::${v}`} style={chipStyle} href={toggleAttr(a.attrName, v)}>{a.attrName}：{v} ✕</Link>
          )))}
          {onlyGiftCard ? <Link style={chipStyle} href={href({ onlyGiftCardProduct: undefined })}>仅礼品卡 ✕</Link> : null}
          <Link href={basePath} style={{ fontSize: 13, paddingTop: 4, color: '#888' }}>清除全部</Link>
        </div>
      ) : null}

      {tab === 'goods' ? (
        <>
          {(categories.length > 0 || brands.length > 0 || esAttrs.length > 0) ? (
            <div style={{ borderTop: '1px solid #f0f0f0' }}>
              {categories.length ? (
                <div style={filterRow}>
                  <span style={filterLabel}>分类</span>
                  <div style={filterValues}>
                    <Link href={fixedCat ? '/category' : href({ cat: undefined })} style={valueLink(!cat)}>全部</Link>
                    {categories.map((c) => (
                      // 落地态 fixedCat 覆盖 cat 参数，子分类直达其落地页（pc-semi 同处点击无效，我方修正）
                      <Link key={c.id} href={fixedCat ? `/category/${c.id}` : href({ cat: c.id })} style={valueLink(cat === c.id)}>{c.name}</Link>
                    ))}
                  </div>
                </div>
              ) : null}
              {brands.length ? (
                <div style={filterRow}>
                  <span style={filterLabel}>品牌</span>
                  <div style={filterValues}>
                    {brands.map((b) => (
                      <Link key={b.id} href={fixedBrand ? `/brand/${b.id}` : href({ brand: brand === b.id ? undefined : b.id })} style={{ ...valueLink(brand === b.id), display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {b.logo ? <img src={b.logo} alt="" style={{ height: 20, maxWidth: 64, objectFit: 'contain' }} /> : null}
                        {b.name}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
              {esAttrs.map((a) => (
                <div key={a.name} style={filterRow}>
                  <span style={filterLabel}>{a.name}</span>
                  <div style={filterValues}>
                    {a.values.map((v) => (
                      <Link key={v} href={toggleAttr(a.name, v)} style={valueLink(attrOn(a.name, v))}>{v}</Link>
                    ))}
                  </div>
                </div>
              ))}
              <div style={{ ...filterRow, borderBottom: 0 }}>
                <span style={filterLabel}>价格</span>
                <div style={{ ...filterValues, alignItems: 'center' }}>
                  {PRICE_RANGES.map((r) => (
                    <Link key={r.key} href={href({ min: r.min || undefined, max: r.max || undefined })} style={valueLink(priceRangeKey === r.key)}>{r.label}</Link>
                  ))}
                  <form method="get" action={basePath} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    {priceHidden.map(([name, value], i) => <input key={i} type="hidden" name={name} value={value} />)}
                    <input name="min" defaultValue={min} placeholder="最低价" inputMode="decimal" style={{ width: 76, height: 28, border: '1px solid #ddd', borderRadius: 6, padding: '0 8px' }} />
                    <span>–</span>
                    <input name="max" defaultValue={max} placeholder="最高价" inputMode="decimal" style={{ width: 76, height: 28, border: '1px solid #ddd', borderRadius: 6, padding: '0 8px' }} />
                    <button type="submit" className="pc2-btn" style={{ padding: '4px 16px', fontSize: 13 }}>确定</button>
                  </form>
                </div>
              </div>
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: 22, alignItems: 'center', padding: '12px 0', borderTop: '1px solid #f0f0f0', fontSize: 14 }}>
            {SORTS.map((s) => (
              <Link key={s.key} href={href({ sort: s.sort || undefined, order: s.order || undefined })} style={valueLink(sortKey === s.key)}>{s.label}</Link>
            ))}
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 14 }}>
              <Link href={href({ view: undefined }, page)} style={valueLink(viewMode === 'grid')}>网格</Link>
              <Link href={href({ view: 'list' }, page)} style={valueLink(viewMode === 'list')}>列表</Link>
            </span>
          </div>

          {loadFailed ? (
            <div className="pc2-empty">商品加载失败，请稍后重试<br /><Link href={href({}, page)} style={{ color: 'var(--pc2-brand)' }}>重新加载</Link></div>
          ) : records.length ? (
            viewMode === 'list' ? (
              <div>
                {records.map((p, i) => (
                  <Link key={productId(p) || i} href={productHref(p as any) || `/product/${productId(p)}`} style={{ display: 'flex', gap: 16, padding: '14px 0', borderBottom: '1px solid #f0f0f0', alignItems: 'center' }}>
                    {productPic(p) ? <img src={productPic(p)} alt={productName(p)} loading="lazy" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8, background: '#fafafa' }} /> : <div style={{ width: 96, height: 96, background: '#fafafa', borderRadius: 8 }} />}
                    <div style={{ flex: 1 }}>
                      {/* 标题 2 行 line-height 1.5 截断（行高由 96px 图定高，短标题不塌行） */}
                      <div
                        style={{
                          fontSize: 15,
                          lineHeight: 1.5,
                          display: '-webkit-box',
                          WebkitBoxOrient: 'vertical',
                          WebkitLineClamp: 2,
                          overflow: 'hidden',
                        }}
                      >
                        {productName(p)}
                      </div>
                      {/* 店铺/销量行定高占位：两者皆无时留空行，不塌 */}
                      <div style={{ color: '#999', fontSize: 13, marginTop: 6, lineHeight: '20px', minHeight: 20 }}>
                        {(p as any).shopTitle || (p as any).shopName ? <span>{(p as any).shopTitle || (p as any).shopName} · </span> : null}
                        {(p as any).sales ?? (p as any).virtualSales ? <span>销量 {(p as any).sales ?? (p as any).virtualSales}</span> : null}
                      </div>
                    </div>
                    <div className="pc2-price" style={{ marginTop: 0 }}>¥{priceParts(String(money(productPrice(p)) ?? ''))}{p.marketPrice ? <s>¥{money(p.marketPrice)}</s> : null}</div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="pc2-grid">{records.map((p, i) => <ProductCard key={productId(p) || i} p={p} placeholderBrief />)}</div>
            )
          ) : (
            <div className="pc2-empty">没有找到商品{keyword ? `，试试更换关键词或` : '，'}<Link href={basePath} style={{ color: 'var(--pc2-brand)' }}>清除筛选</Link></div>
          )}
          {!loadFailed ? <PageNumbers page={page} pages={pages} href={(p) => href({}, p)} /> : null}
        </>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 22, padding: '4px 0 12px', fontSize: 14 }}>
            <Link href={href({ tab: 'shop', shopSort: undefined })} style={valueLink(!shopSort)}>综合</Link>
            <Link href={href({ tab: 'shop', shopSort: 'shopStar' })} style={valueLink(shopSort === 'shopStar')}>评分</Link>
          </div>
          {loadFailed ? (
            <div className="pc2-empty">店铺加载失败，请稍后重试<br /><Link href={href({}, page)} style={{ color: 'var(--pc2-brand)' }}>重新加载</Link></div>
          ) : shops.length ? (
            <div>
              {shops.map((s, i) => (
                <div key={s.shopId ?? i} style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '16px 0', borderBottom: '1px solid #f0f0f0' }}>
                  {s.shopLogo ? <img src={s.shopLogo} alt="" style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover', background: '#fafafa' }} /> : <div style={{ width: 64, height: 64, borderRadius: 12, background: '#fafafa' }} />}
                  <div style={{ flex: 1 }}>
                    <Link href={`/shop/${s.shopId}`} style={{ fontSize: 16, fontWeight: 600 }}>{s.shopTitle || '店铺'}</Link>
                    <div style={{ color: '#999', fontSize: 13, marginTop: 6 }}>
                      {s.shopStar ? <span>评分 {s.shopStar} · </span> : null}
                      {s.productCount !== undefined ? <span>{s.productCount} 件商品</span> : null}
                    </div>
                  </div>
                  <Link href={`/shop/${s.shopId}`} className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 20px', fontSize: 14 }}>进店逛逛</Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="pc2-empty">没有找到店铺</div>
          )}
          {!loadFailed ? <PageNumbers page={page} pages={shopPages} href={(p) => href({}, p)} /> : null}
        </>
      )}
    </section>
  );
}
