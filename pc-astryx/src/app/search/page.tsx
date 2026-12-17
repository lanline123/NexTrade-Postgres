import type { Metadata } from 'next';
import Link from 'next/link';
import { serverPostOrNull } from '@/lib/api';
import ProductCard, { type ProductLike } from '@/components/ProductCard';
import { canonicalCategoryPath } from '@/lib/seo-canonical';
import { getCategorySeoChain } from '@/lib/seo-data';
import { pageMetadata } from '@/lib/seo-site';

export const dynamic = 'force-dynamic';

/**
 * 搜索页 TDK（口径对齐 pc-semi search generateMetadata）：
 * - 带分类参数：canonical 归并到分类落地页 /category/{slug|id}，不与落地页抢收录；
 * - 带关键词：站内搜索结果 noindex,follow（低价值、易重复）；
 * - 裸 /search：可索引落地页，canonical 自指。
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const keyword = sp.keyword || '';
  const categoryId = Number(sp.categoryId || sp.cat || 0);
  if (Number.isInteger(categoryId) && categoryId > 0) {
    const chain = await getCategorySeoChain(categoryId);
    const self = chain?.[chain.length - 1];
    return pageMetadata(self?.categoryName || '商品分类', {
      description: self ? `浏览${self.categoryName}分类下的商品。` : undefined,
      canonicalPath: canonicalCategoryPath(categoryId, self?.seoIdentification),
    });
  }
  if (keyword) {
    const meta = await pageMetadata(`「${keyword}」搜索结果`, {
      description: `搜索“${keyword}”相关的商品。`,
    });
    return { ...meta, robots: { index: false, follow: true } };
  }
  return pageMetadata('全部商品', {
    description: '搜索商品、分类与品牌。',
    canonicalPath: '/search',
  });
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const keyword = sp.keyword || '';
  const categoryId = sp.categoryId || '';
  const page = Number(sp.page || 1);
  const data: any = await serverPostOrNull('search/search/getProduct', {
    ...(keyword ? { keyword } : {}),
    ...(categoryId ? { cat: categoryId } : {}),
    page, size: 40, attrs: [],
  });
  const records: ProductLike[] = data?.records || data?.list || (Array.isArray(data) ? data : []);
  const total = Number(data?.total || records.length);
  const q = (p: number) => `/search?keyword=${encodeURIComponent(keyword)}&categoryId=${categoryId}&page=${p}`;
  return (
    <section className="pc2-section">
      <h2>{keyword ? `「${keyword}」搜索结果` : '全部商品'}（{total}）</h2>
      {records.length ? (
        <div className="pc2-grid">{records.map((p, i) => <ProductCard key={i} p={p} />)}</div>
      ) : (
        <div className="pc2-empty">没有找到商品</div>
      )}
      <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 24 }}>
        {page > 1 && <Link href={q(page - 1)}>上一页</Link>}
        <span>第 {page} 页</span>
        {records.length >= 40 && <Link href={q(page + 1)}>下一页</Link>}
      </div>
    </section>
  );
}
