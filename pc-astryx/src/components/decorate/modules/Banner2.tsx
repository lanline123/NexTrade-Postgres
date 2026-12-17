'use client';

/**
 * pc-banner2：picList、number（1~3 每屏张数，默认 1）、slideGap（默认 12，
 * 每屏 1 张时为 0）、frame{边距/圆角/背景/leftAndRightPadding/boxHeight}。
 * 5s 自动轮播 + 图片就绪门控（8s 兜底）+ 拖拽 + 箭头 + 圆点。
 */
import { SwiperNav, navHref, px, useCarousel, useSlideReadyGate, useSwipeDrag, type ModuleProps } from '../shared';

export function Banner2({ module }: ModuleProps) {
  const pics: any[] = Array.isArray(module.picList) ? module.picList : [];
  const frame = module.frame || {};
  const perView = Math.min(3, Math.max(1, Number(module.number) || 1));
  const rawGap = Number.isFinite(Number(module.slideGap)) ? Math.max(0, Number(module.slideGap)) : 12;
  const gap = perView > 1 ? rawGap : 0;
  const boxHeight = Number(frame.boxHeight) > 0 ? Number(frame.boxHeight) : 0;
  const pages = Math.max(1, pics.length - perView + 1);
  const { markReady, allowAdvance } = useSlideReadyGate(pics.length, perView);
  const { index, setIndex } = useCarousel(pages, 5000, allowAdvance);
  const swipe = useSwipeDrag(index, pages, setIndex);
  if (!pics.length) return null;
  const style: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-bg-color': frame.backgroundColor || 'transparent',
    '--dec-inner-padding': `${px(frame.leftAndRightPadding)}px`,
    '--dec-slide-gap': `${gap}px`,
  };
  return (
    <div className={`pc2dec-banner2 pc2dec-banner2--num-${perView}`} style={style}>
      <div className="pc2dec-banner2__inner">
        <div
          className={`pc2dec-banner2__track${swipe.dragging ? ' is-dragging' : ''}`}
          {...swipe.handlers}
          style={{ transform: `translateX(calc(-${index * (100 / perView)}% - ${(index * gap) / perView}px + ${swipe.offset}px))` }}
        >
          {pics.map((pic, i) => (
            <div className="pc2dec-banner2__item" key={i} style={{ width: `calc((100% - ${(perView - 1) * gap}px) / ${perView})`, background: '#f5f6f8' }}>
              <a href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer">
                <img
                  className="pc2dec-banner2__image"
                  src={pic.picUrl || ''}
                  alt={pic.picTitle || pic.picName || ''}
                  loading="eager"
                  onLoad={() => markReady(i)}
                  onError={() => markReady(i)}
                  style={boxHeight ? { height: `${boxHeight}px`, objectFit: 'cover' } : undefined}
                />
              </a>
            </div>
          ))}
        </div>
        <SwiperNav visible={pages > 1} onPrev={() => setIndex(index - 1)} onNext={() => setIndex(index + 1)} />
        {pages > 1 ? (
          <div className="pc2dec-dots">
            {Array.from({ length: pages }).map((_, dot) => (
              <button key={dot} type="button" className={dot === index ? 'is-active' : ''} onClick={() => setIndex(dot)} aria-label={`第 ${dot + 1} 张`} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
