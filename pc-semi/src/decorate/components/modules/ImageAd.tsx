'use client';

import { useTranslation } from 'react-i18next';
import { ShopTitle, navHref, picSrc, px, useCarousel, useSwipeDrag } from './shared';
import type { ModuleProps } from './shared';

export function ImageAd({ module }: ModuleProps) {
    const { t } = useTranslation();
  const pics: any[] = Array.isArray(module.picList) ? module.picList : [];
  if (!pics.length) return null;
  const picType = Number(module.picType ?? 1);
  const isFluxWidth = Number(module.isFluxWidth) === 1;
  const frame = module.frame || {};
  const imgPadding = px(module.imgPadding);
  const rounded = Number(module.picRadioStyle) === 2;
  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${isFluxWidth ? 0 : px(frame.boxPadding, 10)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop, 5)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom, 5)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-bg-color': frame.backgroundColor || '#ffffff',
    '--dec-inner-padding': `${imgPadding}px`,
    '--dec-item-gap': `${imgPadding}px`,
    '--dec-item-radius': rounded ? '8px' : '0',
    '--dec-indicator-color': module.swiperPageColor || '#333333',
  };
  const classes = [`dec-image-ad--layout-${picType}`];
  if (picType === 2) classes.push(`dec-image-ad--indicator-${module.picPageType ?? 1}`);
  if (rounded) classes.push('dec-image-ad--rounded');
  if (isFluxWidth) classes.push('dec-image-ad--flux');
  return (
    <div className={`dec-image-ad ${classes.join(' ')}`} style={cssVars}>
      <div className="dec-image-ad__content">
        <ShopTitle title={module.title} />
        {picType === 2 ? (
          <ImageAdCarousel pics={pics} perView={Math.max(1, Number(module.swiperPreView) || 1)} />
        ) : (
          <div className="dec-image-ad__list">
            {pics.map((pic, index) => (
              <div className="dec-image-ad__item" key={index}>
                <a
                    className="dec-image-ad__link"
                    href={navHref(pic.picLink) || '#'}
                    onClick={(event) => {
                      if (!navHref(pic.picLink)) event.preventDefault();
                    }}
                    target="_blank"
                    rel="noreferrer"
                  >
                  <img className="dec-image-ad__image" src={picSrc(pic)} alt="" loading="lazy" />
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ImageAdCarousel({ pics, perView }: { pics: any[]; perView: number }) {
    const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(pics.length / perView));
  const { index, setIndex, setPaused } = useCarousel(pages, 3000);
  const swipe = useSwipeDrag(index, pages, setIndex);
  return (
    <div className={`dec-image-ad__swiper${swipe.dragging ? ' is-dragging' : ''}`} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="dec-image-ad__swiper-viewport" {...swipe.handlers}>
        <div className="dec-image-ad__swiper-track" style={{ transform: `translateX(calc(-${index * 100}% + ${swipe.offset}px))` }}>
          {Array.from({ length: pages }).map((_, page) => (
            <div className="dec-image-ad__swiper-page" key={page} style={{ gridTemplateColumns: `repeat(${perView}, minmax(0, 1fr))` }}>
              {/* 旧 Carousel：尾页不足一屏时以占位补齐，保持网格不偏左 */}
              {Array.from({ length: perView }).map((_, cell) => {
                const pic = pics[page * perView + cell];
                if (!pic) return <div className="dec-image-ad__item" key={`placeholder-${cell}`} aria-hidden />;
                return (
                  <div className="dec-image-ad__item" key={cell}>
                    <a
                      className="dec-image-ad__link"
                      href={navHref(pic.picLink) || '#'}
                      onClick={(event) => {
                        if (!navHref(pic.picLink)) event.preventDefault();
                      }}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img className="dec-image-ad__image" src={picSrc(pic)} alt="" loading="lazy" />
                    </a>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {pages > 1 ? (
        <div className="dec-image-ad__dots">
          {Array.from({ length: pages }).map((_, dot) => (
            <button
              key={dot}
              type="button"
              className={`dec-image-ad__dot${dot === index ? ' is-active' : ''}`}
              onClick={() => setIndex(dot)}
              aria-label={t('第 {n} 屏', { n: dot + 1 })}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ======================= 2. pc-product ======================= */
