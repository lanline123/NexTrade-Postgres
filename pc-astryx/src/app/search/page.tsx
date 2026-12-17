import type { Metadata } from 'next';
import SearchListing, { readParam, type SearchParams } from '@/components/storefront/SearchListing';
import { canonicalCategoryPath } from '@/lib/seo-canonical';
import { getCategorySeoChain } from '@/lib/seo-data';
import { pageMetadata } from '@/lib/seo-site';

export const dynamic = 'force-dynamic';

/**
 * 搜索页（原版有 · 口径对齐 pc-semi app/search/page.tsx）：
 * 筛选（分类/品牌/ES 属性/价格区间）+ 排序（默认/销量/价格/最新）+ 分页 +
 * 全部商品/店铺 tab，共享座位见 components/storefront/SearchListing。
 * TDK：带分类参数 canonical 归并分类落地页；带关键词 noindex,follow；
 * onlyGiftCardProduct=1 标题「礼品卡」（购卡入口=搜索过滤，无专属频道页）；
 * 裸 /search 可索引、canonical 自指。
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const sp = await searchParams;
  const keyword = readParam(sp, 'keyword');
  const categoryId = Number(readParam(sp, 'cat') || readParam(sp, 'categoryId') || 0);
  if (Number.isInteger(categoryId) && categoryId > 0 && !keyword) {
    const chain = await getCategorySeoChain(categoryId);
    const self = chain?.[chain.length - 1];
    return pageMetadata(self?.categoryName || '商品分类', {
      description: self ? `浏览${self.categoryName}分类下的商品。` : undefined,
      canonicalPath: canonicalCategoryPath(categoryId, self?.seoIdentification),
    });
  }
  if (readParam(sp, 'onlyGiftCardProduct') === '1') {
    return pageMetadata('礼品卡', { description: '选购礼品卡，送礼更方便。' });
  }
  if (keyword) {
    const meta = await pageMetadata(`「${keyword}」搜索结果`, { description: `搜索“${keyword}”相关的商品。` });
    return { ...meta, robots: { index: false, follow: true } };
  }
  return pageMetadata('全部商品', { description: '搜索商品、分类与品牌。', canonicalPath: '/search' });
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  return <SearchListing basePath="/search" searchParams={sp} />;
}
