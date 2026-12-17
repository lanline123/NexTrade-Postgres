'use client';

/**
 * pc-image-ad：picList、picType（1/5/6/7 栅格，2 轮播）、picPageType（指示器）、
 * picRadioStyle（2=圆角 8px）、isFluxWidth（1=左右不留白）、imgPadding、
 * swiperPreView（轮播每屏张数）、swiperPageColor、title、frame。
 */
import { ShopTitle, navHref, picSrc, px, useCarousel, useSwipeDrag, type ModuleProps } from '../shared';

function PicLink({ pic }: { pic: any }) {
  const href = navHref(pic.picLink);
  return (
    <a
      className="pc2dec-image-ad__link"
      href={href || '#'}
      onClick={(event) => {
        if (!href) event.preventDefault();
      }}
      target="_blank"
      rel="noreferrer"
    >
      <img className="pc2dec-image-ad__image" src={picSrc(pic)} alt="" loading="lazy" />
    </a>
  );
}

export function ImageAdCarousel({ pics, perView }: { pics: any[]; perView: number }) {
  const pages = Math.max(1, Math.ceil(pics.length / perView));
  const { index, setIndex, setPaused } = useCarousel(pages, 3000);
  const swipe = useSwipeDrag(index, pages, setIndex);
  return (
    <div className="pc2dec-carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="pc2dec-carousel__viewport" {...swipe.handlers}>
        <div className={`pc2dec-carousel__track${swipe.dragging ? ' is-dragging' : ''}`} style={{ transform: `translateX(calc(-${index * 100}% + ${swipe.offset}px))` }}>
          {Array.from({ length: pages }).map((_, page) => (
            <div className="pc2dec-carousel__page" key={page} style={{ gridTemplateColumns: `repeat(${perView}, minmax(0, 1fr))` }}>
              {Array.from({ length: perView }).map((_, cell) => {
                const pic = pics[page * perView + cell];
                if (!pic) return <div className="pc2dec-image-ad__item" key={`placeholder-${cell}`} aria-hidden />;
                return (
                  <div className="pc2dec-image-ad__item" key={cell}>
                    <PicLink pic={pic} />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {pages > 1 ? (
        <div className="pc2dec-dots">
          {Array.from({ length: pages }).map((_, dot) => (
            <button key={dot} type="button" className={dot === index ? 'is-active' : ''} onClick={() => setIndex(dot)} aria-label={`第 ${dot + 1} 屏`} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ImageAd({ module }: ModuleProps) {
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
    '--dec-item-gap': `${imgPadding}px`,
    '--dec-item-radius': rounded ? '8px' : '0',
    '--dec-indicator-color': module.swiperPageColor || '#333333',
  };
  const classes = [`pc2dec-image-ad--layout-${picType}`];
  if (picType === 2) classes.push(`pc2dec-image-ad--indicator-${module.picPageType ?? 1}`);
  if (rounded) classes.push('pc2dec-image-ad--rounded');
  if (isFluxWidth) classes.push('pc2dec-image-ad--flux');
  return (
    <div className={`pc2dec-image-ad ${classes.join(' ')}`} style={cssVars}>
      <ShopTitle title={module.title} />
      {picType === 2 ? (
        <ImageAdCarousel pics={pics} perView={Math.max(1, Number(module.swiperPreView) || 1)} />
      ) : (
        <div className="pc2dec-image-ad__list">
          {pics.map((pic, index) => (
            <div className="pc2dec-image-ad__item" key={index}>
              <PicLink pic={pic} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
