import Link from 'next/link';
import { serverPostOrNull } from '@/lib/api';
import ProductCard, { type ProductLike } from '@/components/ProductCard';

export const dynamic = 'force-dynamic';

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
