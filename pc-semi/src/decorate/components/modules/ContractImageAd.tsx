'use client';

import { urlFormat } from '@/lib/link';
import { ShopProductCard, useProductStyleMap } from '@/components/product/ShopProductCard';
import { picSrc, px, useDecorateProductList } from './shared';
import type { ModuleProps } from './shared';

export function ContractImageAd({ module }: ModuleProps) {
  const picList: any[] = Array.isArray(module.picList) ? module.picList : [];
  const frame = (module.frame || {}) as Record<string, any>;
  const padTop = Number(frame.boxPaddingTop);
  const padBottom = Number(frame.boxPaddingBottom);
  // 旧版 boxstyle 是模板字符串，缺值时拼出 "padding-top: undefinedpx"，浏览器直接忽略
  const boxStyle: Record<string, string> = {};
  if (Number.isFinite(padTop)) boxStyle.paddingTop = `${padTop}px`;
  if (Number.isFinite(padBottom)) boxStyle.paddingBottom = `${padBottom}px`;
  return (
    <div style={{ width: '100%' }}>
      <div className="module-pic-list" style={boxStyle}>
        {picList.map((item: any, index: number) => (
          <div className="module-pic-list-item" key={index}>
            <a href={urlFormat(item?.picLink) || '#'} target="_blank" rel="noreferrer">
              <img
                className="module-img"
                alt={item?.picTitle}
                title={item?.picTitle}
                loading="lazy"
                src={picSrc(item)}
              />
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * pcCatProductSimple —— 旧版 `components/home/CatProductSimple.vue` 的逐条复刻。
 *
 * 旧版模板 1-55 行的 DOM：
 *   .simple-goodsbox（v-if productList.length > 0，没有商品整块不渲染）
 *     > .head-title（.tit + a.more[target=_blank] + 右箭头 svg）
 *     > .contnt[.product-small__wrap 当 baseStyle == 2]
 *       > .left（v-if baseStyle == 2）> a.imgs > img
 *       > .right > .goods-wrap（grid repeat(4)）
 *         > a.item > .pic（img + img.product-style-border）
 *                 > .info（.name / .desc / .price-box > .newprice + .oldprice）
 *
 * 取数对应关系：旧版 `useComProParams(modelValue.products)` → `useDecorateProductList`；
 * 旧版 `useProductStyle(productList)`（活动边框图）→ `useProductStyleMap`。
 * 样式在 app/decorate-source.scss（由 gen-decorate-scss.mjs 从同名 .vue 搬来，
 * 作用域 `.pc-home .simple-goodsbox`，等价旧版 scoped 的 data-v）。
 */
