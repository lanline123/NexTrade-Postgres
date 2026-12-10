'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SwiperNav, navHref, px, useCarousel, useSwipeDrag } from './shared';
import type { ModuleProps } from './shared';

export function Banner2({ module }: ModuleProps) {
    const { t } = useTranslation();
  const pics: any[] = Array.isArray(module.picList) ? module.picList : [];
  const frame = module.frame || {};
  const perView = Math.min(3, Math.max(1, Number(module.number) || 1));
  // 原版 Java swiper：spaceBetween 仅在每屏 >1 张时生效（num==1 → 0）。
  // translateX 按 100%/perView 步进不含 gap，若 num==1 仍保留 12px 的 flex gap，
  // 每翻一页整体错位 gap 像素（第 3 张时左侧露出上一张残影 + 背景缝隙）。
  const rawGap = Number.isFinite(Number(module.slideGap)) ? Math.max(0, Number(module.slideGap)) : 12;
  const gap = perView > 1 ? rawGap : 0;
  /** 编辑器「组件高度」：0 / 未设置 = 高度跟随图片比例（原版行为） */
  const boxHeight = Number(frame.boxHeight) > 0 ? Number(frame.boxHeight) : 0;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pages = Math.max(1, pics.length - perView + 1);
  // 图片就绪门控：冷缓存下后几张要十几秒才到，未就绪就不翻页，避免翻到纯白帧。
  // gateExpired 是 8 秒兜底——图片 404/加载失败时照常轮播，绝不把轮播卡死。
  const [readyMap, setReadyMap] = useState<Record<number, boolean>>({});
  const [gateExpired, setGateExpired] = useState(false);
  useEffect(() => {
    setGateExpired(false);
    const timer = window.setTimeout(() => setGateExpired(true), 8000);
    return () => window.clearTimeout(timer);
  }, [pics.length]);
  const markReady = (i: number) => setReadyMap((prev) => (prev[i] ? prev : { ...prev, [i]: true }));
  const slideReady = (next: number) => {
    for (let k = 0; k < perView; k += 1) {
      if (!readyMap[next + k]) return false;
    }
    return true;
  };
  const { index, setIndex } = useCarousel(pages, 5000, (next) => gateExpired || slideReady(next));
  const banner2Swipe = useSwipeDrag(index, pages, setIndex);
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
    <div className={`dec-banner2 dec-banner2--num-${perView}`} style={style}>
      <div className="dec-banner2__inner">
        <div className={`dec-banner2__track${banner2Swipe.dragging ? ' is-dragging' : ''}`} ref={trackRef} {...banner2Swipe.handlers} style={{ transform: `translateX(calc(-${index * (100 / perView)}% - ${(index * gap) / perView}px + ${banner2Swipe.offset}px))` }}>
          {pics.map((pic, i) => (
            <div className="dec-banner2__item" key={i} style={{ width: `calc((100% - ${(perView - 1) * gap}px) / ${perView})`, background: '#f5f6f8' }}>
              <a className="dec-banner2__link" href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer">
                {/* 轮播项在视口外且模块高度依赖图片自身比例：用 lazy 时后几张高度恒为 0，永远不加载。
                    用 eager 触发加载，再由上面的 allowAdvance 门控「没就绪不翻页」。 */}
                <img
                  className="dec-banner2__image"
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
          <div className="dec-banner2__dots">
            {Array.from({ length: pages }).map((_, dot) => (
              <button key={dot} type="button" className={dot === index ? 'is-active' : ''} onClick={() => setIndex(dot)} aria-label={t('第 {n} 张', { n: dot + 1 })} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** PcCategoryNav3.vue：picList、titleText、showMore/showMoreText/moreLink、backgroundColor、
 * frame{boxPadding,boxPaddingTop,boxPaddingBottom,boxRadius,boxHeight 默认352}、imageBackgroundColor。 */
