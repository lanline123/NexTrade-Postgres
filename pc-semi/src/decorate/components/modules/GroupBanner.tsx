'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Banner2 } from './Banner2';
import { ShopTitle, SwiperNav, navHref, px, useCarousel, useSwipeDrag } from './shared';
import type { ModuleProps } from './shared';

export function GroupBanner({ module }: ModuleProps) {
  const pics: any[] = Array.isArray(module.picList)
    ? module.picList
    : Array.isArray(module.banners)
      ? module.banners
      : [];
  const frame = module.frame || {};
  const perView = Math.min(3, Math.max(1, Number(module.number) || 3));
  const height = px(frame.slideHeight) > 0 ? px(frame.slideHeight) : 195;
  // 原版 PcGroupBanner swiper：spaceBetween: 30。此前 item 宽度按 30 计算、
  // CSS flex gap 却取到共享规则的默认 12px，一行短 (p-1)*18px 且每页错位 18/p px。
  const gap = 30;
  const pages = Math.max(1, pics.length - perView + 1);
  // 横向轮播里视口外的图用 lazy 不会触发（第 2/3 张及翻页后的原图永不加载）；
  // 改 eager 强制加载，再用门控「目标帧未就绪不翻页」，8 秒兜底防坏图卡死轮播（与 Banner2 同策略）。
  const [readyMap, setReadyMap] = useState<Record<number, boolean>>({});
  const [gateExpired, setGateExpired] = useState(false);
  useEffect(() => {
    setGateExpired(false);
    const timer = window.setTimeout(() => setGateExpired(true), 8000);
    return () => window.clearTimeout(timer);
  }, [pics.length]);
  const markReady = (i: number) => setReadyMap((prev) => (prev[i] ? prev : { ...prev, [i]: true }));
  const slideReady = (next: number) => {
    for (let k = 0; k < perView; k += 1) if (!readyMap[next + k]) return false;
    return true;
  };
  const { index, setIndex } = useCarousel(pages, 5000, (next) => gateExpired || slideReady(next));
  const groupBannerSwipe = useSwipeDrag(index, pages, setIndex);
  if (!pics.length) return null;
  // 「图片边角」独立控件：2=圆角(8px)、1=直角(0px)；老数据无此字段时跟随「容器圆角」
  // （原版 PcGroupBanner.vue 的 __link 用的就是 --dec-box-radius，避免老数据跳变）。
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
    <div className="dec-group-banner" style={style}>
      <div className="dec-group-banner__inner">
        <div className={`dec-group-banner__track${groupBannerSwipe.dragging ? ' is-dragging' : ''}`} {...groupBannerSwipe.handlers} style={{ transform: `translateX(calc(-${index * (100 / perView)}% - ${(index * gap) / perView}px + ${groupBannerSwipe.offset}px))` }}>
          {pics.map((pic, i) => (
            <div className="dec-group-banner__item" key={i} style={{ width: `calc((100% - ${(perView - 1) * gap}px) / ${perView})` }}>
              <a className="dec-group-banner__link" href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle || ''}>
                <img className="dec-group-banner__image" src={pic.picUrl || ''} alt={pic.picTitle || ''} loading="eager" onLoad={() => markReady(i)} onError={() => markReady(i)} />
              </a>
            </div>
          ))}
        </div>
        <SwiperNav visible={pages > 1} onPrev={() => setIndex(index - 1)} onNext={() => setIndex(index + 1)} />
      </div>
    </div>
  );
}

/**
 * 装修标题设置块 —— PC 前台版（与 admin 预览 shared/ModuleTitlePreview.tsx 逐字段同构：
 * 样式一=无装饰、样式二=左侧蓝竖条、样式三=文字底部渐变下划线；对齐 1左/2中/3右；
 * 背景(含 titleBackground2 渐变)、圆角（只切顶部两角）、描述(字号/排版)、右侧内容）。
 * 数值基准 = ShopTitle（decorate-source.scss .top-bar）：padding 10px、行高 32px、
 * 主标题 18px/700、描述 13px、图标 32px。CSS 见 modules-source.scss 末尾 dec-module-title 段。
 * 右侧内容按契约 moreType 二选：1 = 更多链接、2 = 倒计时（秒杀/拼团）。
 * 消费方：所有带 kind:'title' 设置的模块（图片广告/推荐商品/热门分类/分类导航3/秒杀/拼团/优惠券）。
 */
/** 固定标题改配置型标题之前，线上数据把标题字段平铺在 module 上（优惠券的 title 还是字符串）。
 *  渲染前搬进 title 契约，已有 title 对象优先，避免老页面文案丢失或标题栏整块消失。 */
