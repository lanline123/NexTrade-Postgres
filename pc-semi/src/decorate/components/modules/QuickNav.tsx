'use client';

import { navHref, picSrc, px, themeAwareColor } from './shared';
import type { ModuleProps } from './shared';

export function QuickNav({ module }: ModuleProps) {
  const items: any[] = Array.isArray(module.items) ? module.items : [];
  if (!items.length) return null;
  const frame = module.frame || {};
  const style = module.style || {};
  const align = Number(style.containerAlign ?? 1);
  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-bg-color': frame.backgroundColor ?? 'transparent',
    '--dec-font-size': `${px(style.fontSize, 14)}px`,
    '--dec-text-color': style.textColor ?? '#333333',
    '--dec-hover-color': themeAwareColor(style.hoverColor, 'var(--pc-primary)'),
    '--dec-container-justify': align === 2 ? 'center' : align === 3 ? 'flex-end' : 'flex-start',
    '--dec-item-gap': `${px(style.itemGap, 16)}px`,
    '--dec-single-line': Number(style.singleLine ?? 0) === 1 ? 'nowrap' : 'wrap',
    '--dec-font-weight': style.fontWeight ?? 400,
    '--dec-line-height': `${px(style.lineHeight, 36)}px`,
    '--dec-icon-size': `${px(style.iconSize, 18)}px`,
    '--dec-icon-gap': `${px(style.iconGap, 6)}px`,
  };
  return (
    <div className="dec-pc-home-quick-nav" style={cssVars}>
      {/* PcQuickNav.vue:3 的 el-scrollbar 两层包裹（wrap-class / view-class 是旧版给的类名）。
          旧版这里有横向滚动容器，样式见 PcQuickNav.vue:102-109 与 decorate-source.scss 的
          __scroll-wrap / __scroll-view 两条规则。 */}
      <div className="el-scrollbar">
        <div className="el-scrollbar__wrap dec-pc-home-quick-nav__scroll-wrap">
          <div className="el-scrollbar__view dec-pc-home-quick-nav__scroll-view">
            <div className="nav_container fs_mod">
              {items.map((item, index) => (
                <a
                  key={item.picId ?? index}
                  className="dec-pc-home-quick-nav__item"
                  href={navHref(item.picLink) || '#'}
                  target="_blank"
                  rel="noreferrer"
                  title={item.picTitle ?? ''}
                >
                  {picSrc(item) ? <img className="dec-pc-home-quick-nav__icon" src={picSrc(item)} alt="" loading="lazy" decoding="async" /> : null}
                  {item.picTitle ? <span className="dec-pc-home-quick-nav__text">{item.picTitle}</span> : null}
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ======================= 4. pc-category-nav ======================= */

/** PcCategoryNavWrapper.vue → CategoryNew.vue：frame 只做容器背景/圆角/边距；
 * 内容层 .mod_seckill 用 module.backgroundColor；showTitle、displayNum/rowNum(1~10)、
 * 热门分类取自 /api/category/category/hot（categoryPic/categoryName/seoLink/categoryId）。 */
