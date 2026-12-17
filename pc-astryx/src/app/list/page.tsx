import type { Metadata } from 'next';
import SearchListing, { readParam, type SearchParams } from '@/components/storefront/SearchListing';
import { pageMetadata } from '@/lib/seo-site';

export const dynamic = 'force-dynamic';

/**
 * /list 商品列表（原版有 · 对照 pc-semi app/list/page.tsx）：
 * 与 /search 共用同一套取数与筛选逻辑（SearchListing），
 * 筛选/排序/分页链接写回 /list，不跳回 /search。
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const sp = await searchParams;
  const keyword = readParam(sp, 'keyword');
  if (keyword) {
    const meta = await pageMetadata(`「${keyword}」商品列表`, { description: `浏览“${keyword}”相关的商品。` });
    return { ...meta, robots: { index: false, follow: true } };
  }
  return pageMetadata('商品列表', { description: '浏览全部商品，按分类、品牌、价格筛选。', canonicalPath: '/list' });
}

export default async function ListPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  return <SearchListing basePath="/list" searchParams={sp} heading={readParam(sp, 'keyword') ? undefined : '商品列表'} />;
}
