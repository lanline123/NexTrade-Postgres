import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ShopListing from '@/components/storefront/ShopListing';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: '店内搜索',
  description: '店铺内商品搜索，支持综合 / 销量 / 新品 / 价格排序与属性筛选。',
};

/**
 * 店内搜索 /shop/search/{shopId}（原版有 · 对照 pc-semi app/shop/search/[id]/page.tsx）：
 * shopId 取自路径，商品始终限定店内范围；关键词/分类/价格/排序/attrs/分页走 URL query。
 */
export default async function ShopSearchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  const sp = await searchParams;
  const shopId = Number(id) || 0;
  if (!shopId) notFound();
  const rawAttrs = readParam(sp, 'attrs');
  const attrAdd = readParam(sp, 'attr').trim();
  const attrList = rawAttrs.split(',').map((s) => s.trim()).filter(Boolean);
  const attrs = attrAdd && !attrList.includes(attrAdd) ? (rawAttrs ? `${rawAttrs},${attrAdd}` : attrAdd) : rawAttrs;
  const keyword = readParam(sp, 'keyword');
  return (
    <ShopListing
      basePath={`/shop/search/${shopId}`}
      shopId={shopId}
      heading={keyword ? `店内搜索「${keyword}」` : '店内全部商品'}
      keyword={keyword}
      categoryId={readParam(sp, 'cat') || readParam(sp, 'categoryId')}
      sort={readParam(sp, 'sort')}
      order={readParam(sp, 'order')}
      minPrice={readParam(sp, 'minPrice')}
      maxPrice={readParam(sp, 'maxPrice')}
      attrs={attrs}
      page={Math.max(1, Number(readParam(sp, 'page')) || 1)}
      size={24}
      showSearchBox
    />
  );
}
