'use client';

import { categoryHref } from '@/lib/link';
import { useEffect, useState } from 'react';
import { FLAT_FRAME, linkHref } from '../contract';
import { useTranslation } from 'react-i18next';
import { Container, ShopTitle } from './shared';
import type { ModuleProps } from './shared';

/**
 * pc-category-hot-nav（原版独有热门分类卡，旧 pcCategoryNav 迁新链）：
 * 调 category/category/hot 渲染热门分类卡片；titleName 为标题，
 * rowNum（或 displayNum）为每行列数；catIds 有值时按其过滤。
 */
export function ContractCategoryHot({ module }: ModuleProps) {
    const { t } = useTranslation();
  const title =
    module.title && typeof module.title === 'object'
      ? Number(module.title.showTitle ?? 1) === 0
        ? {}
        : { showTitle: 1, titleText: module.title.titleText || module.title.title || '' }
      : { showTitle: 1, titleText: String(module.titleName ?? module.title ?? '') };
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const catIds: number[] = module.catIds || [];

  useEffect(() => {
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
  }, []);

  if (loading) return null;
  const filtered = catIds.length ? categories.filter((category) => catIds.includes(Number(category.categoryId))) : categories;
  if (!filtered.length) return null;
  const rowNum = Math.min(10, Math.max(1, Number(module.rowNum ?? module.displayNum) || 6));
  const moreHref = module.showMore ? linkHref(module.moreLink) : '';

  return (
    <Container module={FLAT_FRAME}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <ShopTitle title={title} />
        {moreHref ? <a href={moreHref} style={{ fontSize: 13, color: '#666', whiteSpace: 'nowrap' }}>{module.moreText || t('查看更多')} ›</a> : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${rowNum}, minmax(0, 1fr))`, gap: 12 }}>
        {filtered.map((category: any, index: number) => (
          <a key={category.categoryId || index} href={categoryHref(category, `/search?categoryId=${category.categoryId || ''}`)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '8px 4px', textAlign: 'center' }}>
            <img src={category.categoryPic || category.picUrl || category.picThumb || ''} alt={category.categoryName || ''} style={{ width: 48, height: 48, objectFit: 'contain', background: module.imageBackgroundColor || 'transparent', borderRadius: 8 }} />
            <span style={{ fontSize: 14, color: '#333' }}>{category.categoryName || t('分类')}</span>
          </a>
        ))}
      </div>
    </Container>
  );
}

