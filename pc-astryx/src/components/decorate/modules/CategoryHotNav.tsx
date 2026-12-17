'use client';

/**
 * pc-category-hot-nav（原版独有热门分类卡）：category/category/hot 热门分类，
 * titleName/title 标题（showTitle=0 隐藏）、rowNum/displayNum 列数（1~10 默认 6）、
 * catIds 过滤、showMore/moreLink/moreText、imageBackgroundColor。
 */
import { useEffect, useState } from 'react';
import { linkHref } from '../contract';
import { Container, ShopTitle, type ModuleProps } from '../shared';

export function CategoryHotNav({ module, initialData }: ModuleProps) {
  const title =
    module.title && typeof module.title === 'object'
      ? Number(module.title.showTitle ?? 1) === 0
        ? {}
        : { showTitle: 1, titleText: module.title.titleText || module.title.title || '' }
      : { showTitle: 1, titleText: String(module.titleName ?? module.title ?? '') };
  const [categories, setCategories] = useState<any[]>(() => (Array.isArray(initialData) ? initialData : []));
  const [loading, setLoading] = useState(() => initialData === undefined);
  const catIds: number[] = module.catIds || [];

  useEffect(() => {
    if (Array.isArray(initialData)) return undefined;
    let cancelled = false;
    fetch('/api/category/category/hot')
      .then((response) => response.json())
      .then((json) => {
        if (cancelled) return;
        const list = json?.data?.records || json?.data || json?.records || [];
        setCategories(Array.isArray(list) ? list : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return null;
  const filtered = catIds.length ? categories.filter((category) => catIds.includes(Number(category.categoryId))) : categories;
  if (!filtered.length) return null;
  const rowNum = Math.min(10, Math.max(1, Number(module.rowNum ?? module.displayNum) || 6));
  const moreHref = module.showMore ? linkHref(module.moreLink) : '';

  return (
    <Container module={{ boxPadding: 0, boxPaddingTop: 0, boxPaddingBottom: 0, boxRadius: 0, backgroundColor: 'transparent' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <ShopTitle title={title} />
        {moreHref ? (
          <a href={moreHref} style={{ fontSize: 13, color: '#666', whiteSpace: 'nowrap' }}>
            {module.moreText || '查看更多'} ›
          </a>
        ) : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${rowNum}, minmax(0, 1fr))`, gap: 12 }}>
        {filtered.map((category: any, index: number) => (
          <a
            key={category.categoryId || index}
            href={`/search?categoryId=${category.categoryId || ''}`}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '8px 4px', textAlign: 'center', background: '#fff', borderRadius: 12 }}
          >
            <img
              src={category.categoryPic || category.picUrl || category.picThumb || ''}
              alt={category.categoryName || ''}
              style={{ width: 48, height: 48, objectFit: 'contain', background: module.imageBackgroundColor || 'transparent', borderRadius: 8 }}
            />
            <span style={{ fontSize: 14, color: '#333' }}>{category.categoryName || '分类'}</span>
          </a>
        ))}
      </div>
    </Container>
  );
}
