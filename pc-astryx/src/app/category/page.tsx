import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';

export const revalidate = 300;

function CatList({ cats, depth = 0 }: { cats: any[]; depth?: number }) {
  return (
    <div style={{ marginLeft: depth * 24 }}>
      {cats.map((c: any, i: number) => {
        const id = c.categoryId ?? c.id;
        const name = c.categoryName || c.name || '';
        const kids = c.children || c.child || [];
        return (
          <div key={i} style={{ margin: '10px 0' }}>
            <Link href={`/search?categoryId=${id}`} style={{ fontWeight: depth === 0 ? 700 : 400, fontSize: depth === 0 ? 17 : 15 }}>
              {name}
            </Link>
            {kids.length ? <CatList cats={kids} depth={depth + 1} /> : null}
          </div>
        );
      })}
    </div>
  );
}

export default async function CategoryPage() {
  const data: any =
    (await serverGetOrNull('product/category/tree')) ||
    (await serverGetOrNull('common/category/tree')) ||
    (await serverGetOrNull('shop/category/tree'));
  const cats: any[] = Array.isArray(data) ? data : data?.records || data?.list || [];
  return (
    <section className="pc2-section">
      <h2>全部商品分类</h2>
      {cats.length ? <CatList cats={cats} /> : <div className="pc2-empty">分类加载中或暂无分类，<Link href="/search">去看全部商品</Link></div>}
    </section>
  );
}
