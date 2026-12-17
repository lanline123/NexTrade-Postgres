'use client';

/**
 * pc-image-nav：picList（兼容 items）、navType（1 固定栅格只显首屏 / 2 轮播）、
 * navStyle（1 图+文 / 2 仅图 / 3 仅文）、rowNum（3~6 列）、colNum（1~3 行）、
 * radioStyle（2 圆角）、picPageType、imgPadding（默认 8）、backgroundColor、frame、title。
 */
import { DecModuleTitle, SwiperNav, navHref, px, useCarousel, useSwipeDrag, type ModuleProps } from '../shared';

export function ImageNav({ module }: ModuleProps) {
  const pics: any[] = Array.isArray(module.picList) ? module.picList : Array.isArray(module.items) ? module.items : [];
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
  const swipe = useSwipeDrag(index, Math.max(1, pages.length), setIndex);
  if (!pics.length) return null;
  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding, 10)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop, 5)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom, 5)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-bg-color': frame.backgroundColor || '#ffffff',
    '--dec-content-bg': module.backgroundColor || '#ffffff',
    '--dec-item-radius': `${radius}px`,
    '--dec-item-gap': `${module.imgPadding ?? 8}px`,
    '--dec-indicator-color': module.swiperPageColor || '#333333',
  };

  const renderItem = (item: any, key: number | string) => (
    <div className="pc2dec-image-nav__item" key={key}>
      <a className="pc2dec-image-nav__link" href={navHref(item.picLink) || '#'} target="_blank" rel="noreferrer">
        {showIcon ? (
          <span className="pc2dec-image-nav__icon">
            <img src={item.picUrl || item.picThumb || ''} alt={item.picTitle || ''} loading="lazy" />
          </span>
        ) : null}
        {showText ? <span className="pc2dec-image-nav__text">{item.picTitle}</span> : null}
      </a>
    </div>
  );

  return (
    <div className={`pc2dec-image-nav pc2dec-image-nav--type-${navType} pc2dec-image-nav--style-${navStyle}`} style={cssVars}>
      <DecModuleTitle title={module.title || {}} />
      {navType === 1 ? (
        <div className="pc2dec-image-nav__grid" style={{ gridTemplateColumns: `repeat(${rowNum}, minmax(0, 1fr))` }}>
          {pages[0].map((item, i) => renderItem(item, i))}
        </div>
      ) : (
        <div className="pc2dec-image-nav__carousel pc2dec-carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          <div className="pc2dec-carousel__viewport" {...swipe.handlers}>
            <div className={`pc2dec-carousel__track${swipe.dragging ? ' is-dragging' : ''}`} style={{ transform: `translateX(calc(-${index * 100}% + ${swipe.offset}px))` }}>
              {pages.map((page, pageIndex) => (
                <div className="pc2dec-carousel__page pc2dec-image-nav__page" key={pageIndex} style={{ gridTemplateColumns: `repeat(${rowNum}, minmax(0, 1fr))` }}>
                  {Array.from({ length: itemsPerPage }).map((_, cellIndex) => {
                    const item = page[cellIndex];
                    if (!item) return <div className="pc2dec-image-nav__item" key={`placeholder-${cellIndex}`} aria-hidden />;
                    return renderItem(item, cellIndex);
                  })}
                </div>
              ))}
            </div>
          </div>
          <SwiperNav visible={pages.length > 1} onPrev={() => setIndex(index - 1)} onNext={() => setIndex(index + 1)} />
          {pages.length > 1 ? (
            <div className="pc2dec-dots">
              {pages.map((_, dot) => (
                <button key={dot} type="button" className={dot === index ? 'is-active' : ''} onClick={() => setIndex(dot)} aria-label={`第 ${dot + 1} 页`} />
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
