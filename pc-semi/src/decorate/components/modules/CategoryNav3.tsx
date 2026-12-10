'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DecModuleTitle, SwiperNav, navHref, px } from './shared';
import type { ModuleProps } from './shared';

export function CategoryNav3({ module }: ModuleProps) {
    const { t } = useTranslation();
  const pics: any[] = Array.isArray(module.picList) ? module.picList : [];
  const nav3Ref = useRef<HTMLDivElement | null>(null);
  const frame = module.frame || {};
  const radius = px(frame.boxRadius);
  const style: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom)}px`,
    '--dec-box-radius': `${radius}px`,
    '--dec-bg-color': module.backgroundColor || frame.backgroundColor || 'rgba(0, 0, 0, 0.02)',
    '--dec-box-height': `${px(frame.boxHeight) > 0 ? px(frame.boxHeight) : 352}px`,
    borderRadius: `${radius}px`,
    overflow: radius ? 'hidden' : undefined,
  };
  // 对齐原版 Swiper：slidesPerView / slidesPerGroup = 6
  const DISPLAY_NUM = 6;
  const canScroll = pics.length > DISPLAY_NUM;
  // 原版 loop 条件：slides >= 2 * slidesPerView，即 12 张起才做无缝循环
  const canLoop = pics.length >= DISPLAY_NUM * 2;
  const dragRef = useRef<{ startX: number; startLeft: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const hoveringRef = useRef(false);

  const metrics = () => {
    const el = nav3Ref.current;
    // 首帧布局未完成时 clientWidth 可能为 0，算出的 page 会把首屏定位到克隆区
    if (!el || el.clientWidth < 100) return null;
    const cs = window.getComputedStyle(el);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const cell = Math.max(1, (el.clientWidth - pad) / DISPLAY_NUM);
    return { el, page: cell * DISPLAY_NUM, cycle: cell * pics.length };
  };

  /** 滚到克隆区时无感跳到对应真实位置；首尾克隆内容一致，视觉无跳动。 */
  const normalizeScroll = () => {
    if (!canLoop) return;
    const m = metrics();
    if (!m) return;
    const max = m.el.scrollWidth - m.el.clientWidth;
    if (m.el.scrollLeft >= max - 1) {
      m.el.scrollTo({ left: m.el.scrollLeft - m.cycle, behavior: 'instant' as ScrollBehavior });
    } else if (m.el.scrollLeft <= 1) {
      m.el.scrollTo({ left: m.el.scrollLeft + m.cycle, behavior: 'instant' as ScrollBehavior });
    }
  };

  /** 平滑滚动没有可靠的完成事件：连续检测一小段时间，落到克隆区就即时归位。 */
  const settleAfterScroll = () => {
    let tries = 0;
    const tick = () => {
      normalizeScroll();
      tries += 1;
      if (tries < 12) window.setTimeout(tick, 120);
    };
    window.setTimeout(tick, 120);
  };

  // 初始定位到真实列表第一屏（左侧是克隆的末尾一屏）
  useLayoutEffect(() => {
    const apply = () => {
      const m = metrics();
      if (!m) return;
      // 必须 instant：CSS smooth 会让 scrollLeft 赋值走动画，首屏会滑入且无法即时归位
      m.el.scrollTo({ left: canLoop ? m.page : 0, behavior: 'instant' as ScrollBehavior });
    };
    apply();
    const raf = window.requestAnimationFrame(apply);
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pics.length, canLoop]);

  useEffect(() => {
    const onResize = () => {
      const m = metrics();
      if (!m) return;
      m.el.scrollTo({ left: canLoop ? m.page : 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pics.length, canLoop]);

  useEffect(() => {
    if (!canScroll) return undefined;
    // 对齐原版 Swiper：5 秒自动翻一屏（整屏 6 张）、悬停或拖拽时暂停
    const timer = window.setInterval(() => {
      const m = metrics();
      if (!m || hoveringRef.current || dragRef.current) return;
      m.el.scrollBy({ left: m.page, behavior: 'smooth' });
      settleAfterScroll();
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canScroll, pics.length]);

  const stepPage = (direction: 1 | -1) => {
    const m = metrics();
    if (!m) return;
    m.el.scrollBy({ left: direction * m.page, behavior: 'smooth' });
    settleAfterScroll();
  };

  const endDrag = () => {
    dragRef.current = null;
    nav3Ref.current?.classList.remove('is-dragging');
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  };

  // 布局稳定后补一次定位：首帧 clientWidth 为 0 时上面的 useLayoutEffect 会跳过
  useEffect(() => {
    const el = nav3Ref.current;
    if (!el) return;
    let lastWidth = 0;
    const reflow = () => {
      const m = metrics();
      if (!m) return;
      if (Math.abs(m.el.clientWidth - lastWidth) < 2) return;
      lastWidth = m.el.clientWidth;
      m.el.scrollTo({ left: canLoop ? m.page : 0, behavior: 'instant' as ScrollBehavior });
    };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(reflow) : null;
    observer?.observe(el);
    const timer = window.setTimeout(reflow, 300);
    return () => {
      observer?.disconnect();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pics.length, canLoop]);

  // 无缝循环：首尾各克隆一屏（6 张），真实内容夹在中间
  const renderItems = canLoop
    ? [
        ...pics.slice(-DISPLAY_NUM).map((pic, index) => ({ pic, key: `left-${index}` })),
        ...pics.map((pic, index) => ({ pic, key: `real-${index}` })),
        ...pics.slice(0, DISPLAY_NUM).map((pic, index) => ({ pic, key: `right-${index}` })),
      ]
    : pics.map((pic, index) => ({ pic, key: `real-${index}` }));

  return (
    <div className="dec-category-nav3" style={style}>
      <DecModuleTitle title={module.title || {}} fallbackText={t('热门推荐')} />
      {pics.length ? (
        <div className="dec-category-nav3__list-wrap">
          <div
            className="dec-category-nav3__list"
            ref={nav3Ref}
            onScroll={normalizeScroll}
            onPointerDown={(event) => {
              const el = nav3Ref.current;
              if (!el || event.button !== 0) return;
              dragRef.current = { startX: event.clientX, startLeft: el.scrollLeft, moved: false };
              el.classList.add('is-dragging');
              /* capture deferred to drag (see onPointerMove): capturing on pointerdown retargets the click to the scroll container and the card link never navigates */
            }}
            onPointerMove={(event) => {
              const el = nav3Ref.current;
              const drag = dragRef.current;
              if (!el || !drag) return;
              const dx = event.clientX - drag.startX;
              if (Math.abs(dx) > 4) {
                drag.moved = true;
                suppressClickRef.current = true;
                if (!el.hasPointerCapture(event.pointerId)) {
                  try { el.setPointerCapture(event.pointerId); } catch { /* unsupported */ }
                }
                el.scrollTo({ left: drag.startLeft - dx, behavior: 'instant' as ScrollBehavior });
                normalizeScroll();
              }
            }}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onClickCapture={(event) => {
              if (suppressClickRef.current) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            onMouseEnter={() => {
              hoveringRef.current = true;
            }}
            onMouseLeave={() => {
              hoveringRef.current = false;
            }}
          >
            {renderItems.map(({ pic, key }) => (
              <div className="dec-category-nav3__item" key={key}>
                <a href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle}>
                  <div className="dec-category-nav3__image" style={{ backgroundColor: pic.imageBackgroundColor || module.imageBackgroundColor || undefined }}>
                    <img className="dec-category-nav3__img" src={pic.picUrl || pic.picThumb || ''} alt={pic.picTitle || ''} loading="lazy" draggable={false} />
                  </div>
                  <div className="dec-category-nav3__name">{pic.picTitle}</div>
                  {pic.picDesc ? (
                    <div className="dec-category-nav3__desc">
                      <div className="dec-category-nav3__desc-text">{pic.picDesc}</div>
                    </div>
                  ) : null}
                </a>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {/* 箭头挂模块根节点：贴左右外边缘 + 整块垂直居中（原先在 __list-wrap 内，受 16px 内边距与标题栏影响偏移） */}
      <SwiperNav visible={canScroll} onPrev={() => stepPage(-1)} onNext={() => stepPage(1)} />
    </div>
  );
}

/** PcGroupBanner.vue：picList、number(每屏 1~3)、frame{boxPadding,boxPaddingTop,boxPaddingBottom,
 * boxRadius,backgroundColor,slideHeight 默认195}。 */
