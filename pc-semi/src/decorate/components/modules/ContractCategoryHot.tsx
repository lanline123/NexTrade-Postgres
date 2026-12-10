'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CONTRACT_ADAPTERS, FLAT_FRAME, linkHref, type ContractRenderPlan } from '../contract';
import { useTranslation } from 'react-i18next';
import { Container, ShopTitle } from './shared';
import type { ModuleProps } from './shared';

export function ContractCategoryHot({ module }: ModuleProps) {
    const { t } = useTranslation();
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
  const rowNum = Math.min(10, Math.max(1, Number(module.rowNum) || 6));
  const moreHref = module.showMore ? linkHref(module.moreLink) : '';

  return (
    <Container module={FLAT_FRAME}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <ShopTitle title={module.title} />
        {moreHref ? <a href={moreHref} style={{ fontSize: 13, color: '#666', whiteSpace: 'nowrap' }}>{module.moreText || t('查看更多')} ›</a> : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${rowNum}, minmax(0, 1fr))`, gap: 12 }}>
        {filtered.map((category: any, index: number) => (
          <a key={category.categoryId || index} href={`/search?categoryId=${category.categoryId || ''}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '8px 4px', textAlign: 'center' }}>
            <img src={category.categoryPic || category.picUrl || category.picThumb || ''} alt={category.categoryName || ''} style={{ width: 48, height: 48, objectFit: 'contain', background: module.imageBackgroundColor || 'transparent', borderRadius: 8 }} />
            <span style={{ fontSize: 14, color: '#333' }}>{category.categoryName || t('分类')}</span>
          </a>
        ))}
      </div>
    </Container>
  );
}

/**
 * pcCustomAd2 —— 逐字照抄 components/home/CustomAd2.vue:
 *   .mod_global_imported > .acea-row
 *     ├ .global_food.acea-row（旧版写死渐变底 #b96131 → #6a452b）
 *     │   ├ .left_banner > a > img.img + .banner_link > ul.acea-row > li > a（linkList 前 6 条）
 *     │   └ .center_con.acea-row
 *     │       ├ .left_con > .global_shoppe > a.global_pic               ← picList2[0]
 *     │       │            + .pro_item_wrap > .pro_shoppe ×2            ← picList2[1..2]
 *     │       └ .right_con > .pro_shoppe ×2                             ← picList2[3..4]
 *     └ .global_category > ul.acea-row > li.jk_1..n > a.global_a
 *          > p.pro_tit + p.pro_sub_tit + p.pro_color + img.img          ← picList3
 * 主图 mainPicture = picList（旧版是单个对象，不是数组；两种形态都兼容）。
 */
