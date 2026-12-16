import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';

export const revalidate = 300;

function CatList({ cats, depth = 0 }: { cats: any[]; depth?: number }) {
  return (
    <div style={{ marginLeft: depth * 24 }}>
      {cats.map((c: any, i: number) => {
        const id = c.categoryId ?? c.id;
        const name = c.categoryName || c.name || c.categoryTitleName || '';
        const kids = c.children || c.child || c.catList || [];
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
  const floor: any = await serverGetOrNull('common/pc/getCatFloor');
  let cats: any[] = floor?.catFloor || [];
  if (!cats.length) {
    const data: any = await serverGetOrNull('category/category/hot');
    cats = Array.isArray(data) ? data : data?.records || [];
  }
  const normalized = cats.map((f: any) => ({
    categoryName: f.catFloorName || f.catFloorNames?.[0]?.categoryTitleName || f.categoryName || f.name,
    categoryId: f.catFloorId || f.categoryId || f.id,
    children: f.catList || f.children || [],
  }));
  return (
    <section className="pc2-section">
      <h2>全部商品分类</h2>
      {normalized.length ? <CatList cats={normalized} /> : (
        <div className="pc2-empty">分类加载中或暂无分类，<Link href="/search">去看全部商品</Link></div>
      )}
    </section>
  );
}
