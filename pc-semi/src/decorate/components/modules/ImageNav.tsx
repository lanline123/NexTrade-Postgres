'use client';

import { useTranslation } from 'react-i18next';
import { DecModuleTitle, SwiperNav, navHref, px, useCarousel, useSwipeDrag } from './shared';
import type { ModuleProps } from './shared';

export function ImageNav({ module }: ModuleProps) {
    const { t } = useTranslation();
  const pics: any[] = Array.isArray(module.picList)
    ? module.picList
    : Array.isArray(module.items)
      ? module.items
      : [];
  const frame = module.frame || {};
  const navType = Number(module.navType ?? 1);
  const navStyle = Number(module.navStyle ?? 1);
  const rowNum = Math.min(6, Math.max(3, px(module.rowNum, 4)));
  const colNum = Math.min(3, Math.max(1, px(module.colNum, 2)));
  const itemsPerPage = rowNum * colNum;
  const showIcon = navStyle === 1 || navStyle === 2;
  const showText = navStyle === 1 || navStyle === 3;
  const radius = Number(module.radioStyle) === 2 ? 8 : 0;
  const pages: any[][] = [];
  for (let start = 0; start < pics.length; start += itemsPerPage) {
    pages.push(pics.slice(start, start + itemsPerPage));
  }
  const { index, setIndex, setPaused } = useCarousel(Math.max(1, pages.length), 3000);
  const imageNavSwipe = useSwipeDrag(index, Math.max(1, pages.length), setIndex);
  if (!pics.length) return null;
  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding, 10)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop, 5)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom, 5)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-bg-color': frame.backgroundColor || '#ffffff',
    '--dec-content-bg': module.backgroundColor || '#ffffff',
    '--dec-item-radius': `${radius}px`,
    // 旧版网格：columns=rowNum(3~6)，间距=imgPadding(默认8)，同时作 gap 与内边距
    '--dec-row-num': String(rowNum),
    '--dec-item-gap': `${module.imgPadding ?? 8}px`,
    '--dec-indicator-color': module.swiperPageColor || '#333333',
  };
  const classes = [`dec-pc-image-nav--type-${navType}`, `dec-pc-image-nav--style-${navStyle}`, `dec-pc-image-nav--indicator-${module.picPageType ?? 1}`];
  if (Number(module.radioStyle) === 2) classes.push('dec-pc-image-nav--rounded');
  return (
    <div className={`dec-pc-image-nav ${classes.join(' ')}`} style={cssVars}>
      <div className="dec-pc-image-nav__content">
        {/* 标题设置块：与后台预览 PcImageNavPreview 的 ModuleTitlePreview 同位置（__content 内首行）。
            老数据/新建模块 title.showTitle 默认为 0 → DecModuleTitle 返回 null，视觉零变化，
            需要标题时在编辑器「标题设置」里开启即可（与图片广告同款契约）。 */}
        <DecModuleTitle title={module.title || {}} />
        {navType === 1 ? (
          <div className="dec-pc-image-nav__grid" style={{ gridTemplateColumns: `repeat(${rowNum}, minmax(0, 1fr))` }}>
            {pages[0].map((item, index) => (
              <div className="dec-pc-image-nav__item" key={index}>
                <a className="dec-pc-image-nav__link" href={navHref(item.picLink) || '#'} target="_blank" rel="noreferrer">
                  {showIcon ? (
                    <div className="dec-pc-image-nav__icon">
                      <img className="dec-pc-image-nav__image" src={item.picUrl || item.picThumb || ''} alt={item.picTitle || ''} loading="lazy" />
                    </div>
                  ) : null}
                  {showText ? <div className="dec-pc-image-nav__text">{item.picTitle}</div> : null}
                </a>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="dec-pc-image-nav__carousel"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            <div className={`dec-pc-image-nav__carousel-viewport${imageNavSwipe.dragging ? ' is-dragging' : ''}`} {...imageNavSwipe.handlers}>
              <div className="dec-pc-image-nav__carousel-track" style={{ transform: `translateX(calc(-${index * 100}% + ${imageNavSwipe.offset}px))` }}>
                {pages.map((page, pageIndex) => (
                  <div
                    className="dec-pc-image-nav__swiper-page"
                    key={pageIndex}
                    style={{ gridTemplateColumns: `repeat(${rowNum}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: itemsPerPage }).map((_, cellIndex) => {
                      const item = page[cellIndex];
                      if (!item) return <div className="dec-pc-image-nav__item" key={`placeholder-${cellIndex}`} aria-hidden />;
                      return (
                        <div className="dec-pc-image-nav__item" key={cellIndex}>
                          <a className="dec-pc-image-nav__link" href={navHref(item.picLink) || '#'} target="_blank" rel="noreferrer">
                            {showIcon ? (
                              <div className="dec-pc-image-nav__icon">
                                <img className="dec-pc-image-nav__image" src={item.picUrl || item.picThumb || ''} alt={item.picTitle || ''} loading="lazy" />
                              </div>
                            ) : null}
                            {showText ? <div className="dec-pc-image-nav__text">{item.picTitle}</div> : null}
                          </a>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <SwiperNav visible={pages.length > 1} onPrev={() => setIndex(index - 1)} onNext={() => setIndex(index + 1)} />
            {pages.length > 1 ? (
              <div className="dec-pc-image-nav__dots">
                {pages.map((_, dot) => (
                  <button
                    key={dot}
                    type="button"
                    className={dot === index ? 'is-active' : ''}
                    onClick={() => setIndex(dot)}
                    aria-label={t('第 {n} 页', { n: dot + 1 })}
                  />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

/** PcImageSquareAd.vue：picList、picType（5=左大图+右上下2图 / 6=左大图+右上1下2 / 7=上大图+下2图 /
 * 1~4=2/3/4/2x2 列栅格）、imgPadding（--img-gap）、title、frame（TotalContainer + base-class 恒裁切）。
 * DOM 复刻旧版复合结构（image-square-layout + grid-layout-2/3 嵌套），不再平铺。 */
