'use client';

/**
 * pc-group-banner：picList（兼容 banners）、number（每屏 1~3，默认 3）、
 * picRadioStyle（2=圆角 8 / 1=直角 / 缺省跟随容器圆角）、
 * frame{边距/圆角/背景/slideHeight 默认 195}。间距固定 30，5s 轮播+就绪门控。
 */
import { SwiperNav, navHref, px, useCarousel, useSlideReadyGate, useSwipeDrag, type ModuleProps } from '../shared';

export function GroupBanner({ module }: ModuleProps) {
  const pics: any[] = Array.isArray(module.picList) ? module.picList : Array.isArray(module.banners) ? module.banners : [];
  const frame = module.frame || {};
  const perView = Math.min(3, Math.max(1, Number(module.number) || 3));
  const height = px(frame.slideHeight) > 0 ? px(frame.slideHeight) : 195;
  const gap = 30;
  const pages = Math.max(1, pics.length - perView + 1);
  const { markReady, allowAdvance } = useSlideReadyGate(pics.length, perView);
  const { index, setIndex } = useCarousel(pages, 5000, allowAdvance);
  const swipe = useSwipeDrag(index, pages, setIndex);
  if (!pics.length) return null;
  const picRadioStyle = Number(module.picRadioStyle);
  const itemRadius = picRadioStyle === 2 ? 8 : picRadioStyle === 1 ? 0 : px(frame.boxRadius);
  const style: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-item-radius': `${itemRadius}px`,
    '--dec-bg-color': frame.backgroundColor || 'transparent',
    '--dec-slide-height': `${height}px`,
    '--dec-slide-gap': `${gap}px`,
  };
  return (
    <div className="pc2dec-group-banner" style={style}>
      <div className="pc2dec-group-banner__inner">
        <div
          className={`pc2dec-group-banner__track${swipe.dragging ? ' is-dragging' : ''}`}
          {...swipe.handlers}
          style={{ transform: `translateX(calc(-${index * (100 / perView)}% - ${(index * gap) / perView}px + ${swipe.offset}px))` }}
        >
          {pics.map((pic, i) => (
            <div className="pc2dec-group-banner__item" key={i} style={{ width: `calc((100% - ${(perView - 1) * gap}px) / ${perView})` }}>
              <a className="pc2dec-group-banner__link" href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle || ''}>
                <img className="pc2dec-group-banner__image" src={pic.picUrl || ''} alt={pic.picTitle || ''} loading="eager" onLoad={() => markReady(i)} onError={() => markReady(i)} />
              </a>
            </div>
          ))}
        </div>
        <SwiperNav visible={pages > 1} onPrev={() => setIndex(index - 1)} onNext={() => setIndex(index + 1)} />
      </div>
    </div>
  );
}
