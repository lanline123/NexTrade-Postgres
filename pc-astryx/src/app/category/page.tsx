import type { Metadata } from 'next';
import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';
import { categoryHref } from '@/lib/seo-canonical';
import { pageMetadata } from '@/lib/seo-site';

export const revalidate = 300;

/** 分类总览 TDK（other 类模板）+ canonical 自指 /category。 */
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata('全部商品分类', {
    description: '浏览全部商品分类，按分类查找商品。',
    canonicalPath: '/category',
  });
}

function CatList({ cats, depth = 0 }: { cats: any[]; depth?: number }) {
  return (
    <div style={{ marginLeft: depth * 24 }}>
      {cats.map((c: any, i: number) => {
        const id = c.categoryId ?? c.id;
        const name = c.categoryName || c.name || c.categoryTitleName || '';
        const kids = c.children || c.child || c.catList || [];
        return (
          <div key={i} style={{ margin: '10px 0' }}>
            {/* SEO 链接消费：有 seoIdentification/seoLink 走 /category/{slug}，
                无标识走 /category/{id} 落地页（不再跳 /search?categoryId=） */}
            <Link href={categoryHref(c) || `/search?categoryId=${id}`} style={{ fontWeight: depth === 0 ? 700 : 400, fontSize: depth === 0 ? 17 : 15 }}>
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
    // catFloorId 是楼层 id 不是分类 id（实测 parentTree?id=catFloorId 为空），
    // 落地页须用 catList 首项的真实分类 id，否则 /category/{楼层id} 404
    categoryId: f.categoryId || f.id || f.catList?.[0]?.categoryId || f.catFloorId,
    // 顶层 SEO 标识透传（catFloor 本身无标识时取 catList 首项同名分类的标识）
    seoIdentification: f.seoIdentification || f.catList?.[0]?.seoIdentification || null,
    seoLink: f.seoLink || f.catList?.[0]?.seoLink || null,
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
