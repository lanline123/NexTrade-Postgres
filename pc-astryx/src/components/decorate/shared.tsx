'use client';

/**
 * 装修模块客户端共享层：容器/标题/轮播/拖拽/购买/价格门控。
 * 字段门控对齐 pc-semi modules/shared.tsx + BuyButton.tsx；
 * 视觉走 decorate/styles.ts 的 pc2dec- 前缀类（Astryx 中性皮肤）。
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { apiGet, apiPost, getToken } from '@/lib/api';
import {
  buildDecorateProductListQuery,
  countdownParts,
  formatDisplayPrice,
  mapCatFloorJson,
  navHref,
  pad2,
  productDetailHref,
  productSkuList,
  productSoldOut,
  px,
  splitDisplayPrice,
  type AnyRecord,
  type HeroCatItem,
  type ProductItem,
} from './contract';

export type { ModuleProps, ProductItem, HeroCatItem } from './contract';
export {
  activityTagsOf,
  chunk,
  decorateGoodsItemWidth,
  formatDisplayPrice,
  navHref,
  parseCssText,
  picSrc,
  productDetailHref,
  productSkuList,
  productSoldOut,
  px,
  resolveCatNodeHref,
  resolveInquiryState,
  splitDisplayPrice,
  themeAwareColor,
  urlFormat,
  withInquiryParam,
} from './contract';

/* ---------------- 基础交互 ---------------- */

export function isLoggedIn(): boolean {
  return typeof window !== 'undefined' && Boolean(getToken());
}

export function goLogin(): void {
  if (typeof window === 'undefined') return;
  const redirect = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
  window.location.href = `/login?redirect=${redirect}`;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 轻量 toast（pc-astryx 无 Semi Toast；DOM 直挂、2.2s 自清）。 */
export function showToast(kind: 'success' | 'error', message: string): void {
  if (typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.className = `pc2dec-toast pc2dec-toast--${kind}`;
  el.textContent = message;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 2200);
}

export function openLink(raw?: string | AnyRecord | null): void {
  const href = navHref(raw);
  if (!href || typeof window === 'undefined') return;
  window.open(href, '_blank', 'noopener,noreferrer');
}

/* ---------------- 轮播 / 拖拽 ---------------- */

export function useCarousel(length: number, delay = 3000, allowAdvance?: (nextIndex: number) => boolean) {
  const [index, setIndexRaw] = useState(0);
  const [paused, setPaused] = useState(false);
  const allowRef = useRef(allowAdvance);
  allowRef.current = allowAdvance;
  useEffect(() => {
    setIndexRaw(0);
  }, [length]);
  useEffect(() => {
    if (length <= 1 || paused) return undefined;
    const timer = window.setInterval(
      () =>
        setIndexRaw((i) => {
          const next = (i + 1) % length;
          const gate = allowRef.current;
          return gate && !gate(next) ? i : next;
        }),
      delay,
    );
    return () => window.clearInterval(timer);
  }, [length, paused, delay]);
  const setIndex = (value: number) => setIndexRaw(length ? ((value % length) + length) % length : 0);
  return { index, setIndex, setPaused, paused };
}

export function useSwipeDrag(index: number, count: number, setIndex: (value: number) => void, options: { loop?: boolean } = {}) {
  const { loop = true } = options;
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; width: number; dx: number; horizontal: boolean | null; pointerId: number | null }>({
    startX: 0,
    startY: 0,
    width: 0,
    dx: 0,
    horizontal: null,
    pointerId: null,
  });
  const stateRef = useRef({ index, count, setIndex, loop });
  stateRef.current = { index, count, setIndex, loop };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (stateRef.current.count <= 1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      width: event.currentTarget.clientWidth || 1,
      dx: 0,
      horizontal: null,
      pointerId: event.pointerId,
    };
    setDragging(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.pointerId === null) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.horizontal === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      drag.horizontal = Math.abs(dx) > Math.abs(dy);
      if (drag.horizontal) {
        try {
          event.currentTarget.setPointerCapture(drag.pointerId);
        } catch {
          /* ignore */
        }
      }
    }
    if (drag.horizontal !== true) return;
    drag.dx = dx;
    const atStart = stateRef.current.index <= 0;
    const atEnd = stateRef.current.index >= stateRef.current.count - 1;
    const damped = (dx > 0 && atStart) || (dx < 0 && atEnd) ? dx * 0.35 : dx;
    setOffset(damped);
  };

  const finish = () => {
    const drag = dragRef.current;
    if (drag.pointerId === null) return;
    const { width, dx } = drag;
    dragRef.current = { startX: 0, startY: 0, width: 0, dx: 0, horizontal: null, pointerId: null };
    setDragging(false);
    setOffset(0);
    const threshold = Math.max(30, width * 0.15);
    if (Math.abs(dx) < threshold) return;
    const current = stateRef.current;
    const rawNext = dx < 0 ? current.index + 1 : current.index - 1;
    const next = current.loop ? ((rawNext % current.count) + current.count) % current.count : Math.min(current.count - 1, Math.max(0, rawNext));
    current.setIndex(next);
  };

  return {
    offset,
    dragging,
    handlers: { onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish },
  };
}

export function SwiperNav({ onPrev, onNext, visible = true }: { onPrev: () => void; onNext: () => void; visible?: boolean }) {
  if (!visible) return null;
  return (
    <>
      <button type="button" className="pc2dec-swiper-nav pc2dec-swiper-nav--prev" onClick={onPrev} aria-label="上一张">
        ‹
      </button>
      <button type="button" className="pc2dec-swiper-nav pc2dec-swiper-nav--next" onClick={onNext} aria-label="下一张">
        ›
      </button>
    </>
  );
}

/** 图片就绪门控：目标帧未加载完不翻页，8s 兜底防坏图卡死（Banner2/GroupBanner 共用）。 */
export function useSlideReadyGate(picsLength: number, perView: number) {
  const [readyMap, setReadyMap] = useState<Record<number, boolean>>({});
  const [gateExpired, setGateExpired] = useState(false);
  useEffect(() => {
    setGateExpired(false);
    const timer = window.setTimeout(() => setGateExpired(true), 8000);
    return () => window.clearTimeout(timer);
  }, [picsLength]);
  const markReady = (i: number) => setReadyMap((prev) => (prev[i] ? prev : { ...prev, [i]: true }));
  const allowAdvance = (next: number) => {
    if (gateExpired) return true;
    for (let k = 0; k < perView; k += 1) {
      if (!readyMap[next + k]) return false;
    }
    return true;
  };
  return { markReady, allowAdvance };
}

/** 横向滚动条拖拽 + 无缝循环（CategoryNav/CategoryNav3 共用骨架，参数按各自口径传入）。 */
export function useLoopScroller(opts: { count: number; displayNum: number; canLoop: boolean; autoPlay: boolean }) {
  const { count, displayNum, canLoop, autoPlay } = opts;
  const ref = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const hoverRef = useRef(false);
  const dragRef = useRef<{ startX: number; startScroll: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  const metrics = () => {
    const el = ref.current;
    if (!el || el.clientWidth < 100) return null;
    const cs = window.getComputedStyle(el);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const cell = Math.max(1, (el.clientWidth - pad) / displayNum);
    return { el, page: cell * displayNum, cycle: cell * count };
  };

  const normalizeScroll = () => {
    if (!canLoop) return;
    const m = metrics();
    if (!m) return;
    const max = m.el.scrollWidth - m.el.clientWidth;
    if (m.el.scrollLeft >= max - 1) m.el.scrollTo({ left: m.el.scrollLeft - m.cycle, behavior: 'instant' as ScrollBehavior });
    else if (m.el.scrollLeft <= 1) m.el.scrollTo({ left: m.el.scrollLeft + m.cycle, behavior: 'instant' as ScrollBehavior });
  };

  const settleAfterScroll = () => {
    let tries = 0;
    const tick = () => {
      normalizeScroll();
      tries += 1;
      if (tries < 12) window.setTimeout(tick, 120);
    };
    window.setTimeout(tick, 120);
  };

  useEffect(() => {
    const apply = () => {
      const m = metrics();
      if (!m) return;
      m.el.scrollTo({ left: canLoop ? m.page : 0, behavior: 'instant' as ScrollBehavior });
    };
    apply();
    const raf = window.requestAnimationFrame(apply);
    const timer = window.setTimeout(apply, 300);
    window.addEventListener('resize', apply);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('resize', apply);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, displayNum, canLoop]);

  useEffect(() => {
    if (!autoPlay) return undefined;
    const timer = window.setInterval(() => {
      const m = metrics();
      if (!m || hoverRef.current || dragRef.current) return;
      m.el.scrollBy({ left: m.page, behavior: 'smooth' });
      settleAfterScroll();
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, count, displayNum]);

  const stepPage = (direction: 1 | -1) => {
    const m = metrics();
    if (!m) return;
    m.el.scrollBy({ left: direction * m.page, behavior: 'smooth' });
    settleAfterScroll();
  };

  const handlers = {
    onScroll: normalizeScroll,
    onMouseEnter: () => {
      hoverRef.current = true;
    },
    onMouseLeave: () => {
      hoverRef.current = false;
    },
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
      const el = ref.current;
      if (!el || event.button !== 0) return;
      dragRef.current = { startX: event.clientX, startScroll: el.scrollLeft, moved: false };
      suppressClickRef.current = false;
      setDragging(true);
    },
    onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
      const el = ref.current;
      const drag = dragRef.current;
      if (!el || !drag) return;
      const dx = event.clientX - drag.startX;
      if (Math.abs(dx) > 4) {
        drag.moved = true;
        suppressClickRef.current = true;
        if (!el.hasPointerCapture(event.pointerId)) {
          try {
            el.setPointerCapture(event.pointerId);
          } catch {
            /* unsupported */
          }
        }
        el.scrollTo({ left: drag.startScroll - dx, behavior: 'instant' as ScrollBehavior });
        normalizeScroll();
      }
    },
    onPointerUp: () => {
      dragRef.current = null;
      setDragging(false);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    },
    onPointerCancel: () => {
      dragRef.current = null;
      setDragging(false);
    },
    onClickCapture: (event: React.MouseEvent<HTMLDivElement>) => {
      if (suppressClickRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };

  return { ref, dragging, stepPage, handlers };
}

/* ---------------- 容器 / 标题 ---------------- */

export function Container({
  module,
  className = '',
  style,
  children,
}: {
  module: AnyRecord;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const inner = module.innerPadding ?? 0;
  const radius = px(module.boxRadius);
  return (
    <div
      className={className}
      style={{
        paddingTop: px(module.boxPaddingTop ?? inner),
        paddingBottom: px(module.boxPaddingBottom ?? inner),
        paddingLeft: px(module.boxPadding ?? inner),
        paddingRight: px(module.boxPadding ?? inner),
        ...style,
      }}
    >
      <div
        className="pc2dec-base"
        style={{
          backgroundColor: module.backgroundColor || undefined,
          borderRadius: `${radius}px`,
          overflow: radius ? 'hidden' : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function titlePaddings(title: AnyRecord): CSSProperties {
  const style: AnyRecord = {};
  const padTop = Number(title.titlePaddingTop) || 0;
  const padBottom = Number(title.titlePaddingBottom) || 0;
  if (padTop) style.paddingTop = `${padTop}px`;
  if (padBottom) style.paddingBottom = `${padBottom}px`;
  const padLeft = title.titlePaddingLeft == null || title.titlePaddingLeft === '' ? 10 : Number(title.titlePaddingLeft);
  const padRight = title.titlePaddingRight == null || title.titlePaddingRight === '' ? 10 : Number(title.titlePaddingRight);
  style.paddingLeft = `${Number.isFinite(padLeft) ? padLeft : 10}px`;
  style.paddingRight = `${Number.isFinite(padRight) ? padRight : 10}px`;
  return style;
}

function titleBackground(title: AnyRecord): CSSProperties {
  const style: AnyRecord = {};
  if (title.titleBackground2 && title.titleBackground) {
    style.background = `linear-gradient(to right, ${title.titleBackground}, ${title.titleBackground2})`;
  } else if (title.titleBackground2) {
    style.background = `linear-gradient(to right, ${title.titleBackground || ''}, ${title.titleBackground2})`;
  } else if (title.titleBackground) {
    style.background = title.titleBackground;
  }
  return style;
}

/** shop/Title 标题栏：showTitle===1 才渲染；渐变/圆角/四边距/更多链接。 */
export function ShopTitle({ title, rightText }: { title?: AnyRecord | null; rightText?: string }) {
  if (!title || Number(title.showTitle) !== 1) return null;
  const style: CSSProperties = {
    borderTopLeftRadius: `${px(title.titleRadius)}px`,
    borderTopRightRadius: `${px(title.titleRadius)}px`,
    ...titleBackground(title),
    ...titlePaddings(title),
  };
  const moreText = title?.moreLink?.title || rightText || '查看更多';
  const titleFontSize = px(title.titleFontSize, 18);
  const descFontSize = px(title.descFontSize, 13);
  const descBelow = Number(title.descLayout ?? 1) === 2;
  return (
    <div
      className={`pc2dec-topbar pc2dec-topbar--style-${title.titleStyle || 1} pc2dec-topbar--align-${title.titleAlign || 1}${descBelow ? ' pc2dec-topbar--desc-below' : ''}`}
      style={style}
    >
      <div className="pc2dec-topbar__left">
        {title.titleBackgroundPic?.picUrl ? <img className="pc2dec-topbar__icon" src={title.titleBackgroundPic.picUrl} alt="" /> : null}
        <div className="pc2dec-topbar__text" style={{ color: title.titleColor, fontSize: `${titleFontSize}px` }}>
          {title.titleText}
        </div>
        {title.descText ? (
          <div className="pc2dec-topbar__desc" style={{ color: title.descColor, fontSize: `${descFontSize}px` }}>
            {title.descText}
          </div>
        ) : null}
      </div>
      {Number(title.showMore) === 1 ? (
        <a className="pc2dec-topbar__more" href={navHref(title.moreLink) || '#'} target="_blank" rel="noreferrer" style={{ color: title.moreColor }}>
          <span>{moreText}</span>
          <i className="pc2dec-topbar__arrow">›</i>
        </a>
      ) : null}
    </div>
  );
}

/** 通用标题设置块：showTitle===1 才渲染；moreType 1=更多链接、2=倒计时。 */
export function DecModuleTitle({
  title,
  fallbackText,
  countdownTargetTs = 0,
  now = 0,
  countdownLabelFallback,
}: {
  title: AnyRecord;
  fallbackText?: string;
  countdownTargetTs?: number;
  now?: number;
  countdownLabelFallback?: string;
}) {
  if (Number(title.showTitle) !== 1) return null;
  const titleStyle = Number(title.titleStyle) || 1;
  const align = Number(title.titleAlign) || 1;
  const descBelow = Number(title.descLayout ?? 1) === 2;
  const titleFontSize = Number(title.titleFontSize) || 18;
  const descFontSize = Number(title.descFontSize) || 13;
  const titleIcon = title.titleBackgroundPic?.picUrl || title.titleBackgroundPic?.picThumb || '';
  const showMore = Number(title.showMore) === 1;
  const isCountdown = Number(title.moreType) === 2;

  const containerStyle: CSSProperties = { ...titleBackground(title), ...titlePaddings(title) };
  if (px(title.titleRadius) > 0) {
    containerStyle.borderRadius = `${px(title.titleRadius)}px ${px(title.titleRadius)}px 0 0`;
  }

  const customLabel = String(title.countdownLabel || '').trim();
  let countdownLabel = customLabel || countdownLabelFallback || '距结束';
  if (!customLabel && countdownTargetTs && countdownTargetTs - now <= 0) countdownLabel = '已结束';
  const parts = countdownParts(countdownTargetTs ? countdownTargetTs - now : 0);

  return (
    <div
      className={[
        'pc2dec-modtitle',
        `pc2dec-modtitle--style-${titleStyle}`,
        `pc2dec-modtitle--align-${align}`,
        descBelow ? 'pc2dec-modtitle--desc-below' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={containerStyle}
    >
      <div className={`pc2dec-modtitle__left${descBelow ? ' pc2dec-modtitle__left--wrap' : ''}`}>
        {titleIcon ? <img className="pc2dec-modtitle__icon" src={titleIcon} alt="" /> : null}
        <div className="pc2dec-modtitle__text" style={{ color: title.titleColor || '#2a3145', fontSize: `${titleFontSize}px` }}>
          {title.titleText || fallbackText}
        </div>
        {title.descText ? (
          <div className="pc2dec-modtitle__desc" style={{ color: title.descColor || '#aaaaaa', fontSize: `${descFontSize}px` }}>
            {title.descText}
          </div>
        ) : null}
      </div>
      {showMore && isCountdown ? (
        <div className="pc2dec-modtitle__right">
          <div className="pc2dec-modtitle__countdown" style={{ color: title.moreColor || '#1a1a1a' }}>
            <span className="pc2dec-modtitle__countdown-label">{countdownLabel}: </span>
            {parts.days > 0 ? (
              <>
                <span className="pc2dec-modtitle__countdown-item">{parts.days}</span>
                <span>天</span>
              </>
            ) : null}
            <span className="pc2dec-modtitle__countdown-item">{pad2(parts.hours)}</span>
            <span>:</span>
            <span className="pc2dec-modtitle__countdown-item">{pad2(parts.minutes)}</span>
            <span>:</span>
            <span className="pc2dec-modtitle__countdown-item">{pad2(parts.seconds)}</span>
          </div>
        </div>
      ) : null}
      {showMore && !isCountdown ? (
        <div className="pc2dec-modtitle__right">
          <a className="pc2dec-modtitle__more" href={title.moreLink?.link || 'javascript:;'} style={{ color: title.moreColor || '#000' }}>
            <span>{title.moreLink?.title || '更多'}</span>
            <i className="pc2dec-modtitle__arrow">›</i>
          </a>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 价格三段式，对齐商品分组基准：整数随价格字号，小数 .XX 与万/亿/K/M/B
 * 及 suffix（如「起」）走 .pc2dec-price__dec 固定 14px/400。
 * displayPrice=划线原价形态（整串小字，同分组划线价口径）。
 */
export function FormatPrice({
  value,
  className = '',
  displayPrice = false,
  fontSize,
  suffix,
  style,
}: {
  value: unknown;
  className?: string;
  displayPrice?: boolean;
  fontSize?: string;
  /** 追加后缀（如「 起」），与小数同口径 14px/400 */
  suffix?: string;
  style?: CSSProperties;
}) {
  const text = formatDisplayPrice(value);
  if (!text) return null;
  if (displayPrice) return <s className={`pc2dec-price-origin ${className}`}>{text}</s>;
  const mergedStyle: CSSProperties | undefined = fontSize || style ? { ...(fontSize ? { fontSize } : null), ...style } : undefined;
  const price = splitDisplayPrice(value);
  if (!price.symbol) {
    return (
      <span className={`pc2dec-price ${className}`} style={mergedStyle}>
        {text}
        {suffix ? <span className="pc2dec-price__dec">{suffix}</span> : null}
      </span>
    );
  }
  return (
    <span className={`pc2dec-price ${className}`} style={mergedStyle}>
      <span className="pc2dec-price__symbol">{price.symbol}</span>
      <span className="pc2dec-price__int">{price.integer}</span>
      {price.decimals ? <span className="pc2dec-price__dec">{price.decimals}</span> : null}
      {price.suffix ? <span className="pc2dec-price__dec">{price.suffix}</span> : null}
      {suffix ? <span className="pc2dec-price__dec">{suffix}</span> : null}
    </span>
  );
}

/* ---------------- 购买按钮（统一枚举 0–18，历史格式读时归一） ---------------- */

export interface ResolvedBuyBtn {
  show: boolean;
  style: number;
  customIcon: { picUrl: string; picThumb: string } | null;
  iconColor: string;
}

const PC_GROUP_BTN_TYPE_MAP: Record<number, number> = { 1: 3, 2: 1, 3: 9 };
const H5_BTN_TYPE_MAP: Record<number, number> = { 0: 0, 1: 1, 2: 1, 3: 4, 4: 4, 5: 10 };
/** pc-astryx 暂无全局购买按钮配置层，跟随全局（-1/缺省）落内置默认样式 1。 */
const GLOBAL_BUY_STYLE = 1;

function picFrom(input: unknown): { picUrl: string; picThumb: string } | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as AnyRecord;
  const picUrl = String(raw.picUrl ?? '').trim();
  const picThumb = String(raw.picThumb ?? '').trim();
  if (!picUrl && !picThumb) return null;
  return { picUrl, picThumb };
}

export function resolveBuyBtnStyle(raw: unknown, opts?: { zeroAs?: number; moduleIcon?: unknown }): ResolvedBuyBtn {
  const moduleIcon = picFrom(opts?.moduleIcon);
  const finish = (style: number, show: boolean, iconColor = ''): ResolvedBuyBtn => ({
    show: show && style > 0,
    style,
    customIcon: style === 10 ? moduleIcon : null,
    iconColor,
  });
  const fromGlobal = () => finish(GLOBAL_BUY_STYLE, true);

  if (raw === undefined || raw === null || raw === '' || raw === 'global') return fromGlobal();
  if (typeof raw === 'object') {
    const obj = raw as AnyRecord;
    if ('showBtn' in obj) {
      const style = PC_GROUP_BTN_TYPE_MAP[Number(obj.btnType)] ?? 1;
      return finish(style, Boolean(obj.showBtn));
    }
    if ('btnType' in obj) {
      const style = H5_BTN_TYPE_MAP[Number(obj.btnType)] ?? 1;
      const icon = picFrom(obj.iconImage ?? obj.customIcon);
      return {
        show: style > 0,
        style,
        customIcon: style === 10 ? icon ?? moduleIcon : null,
        iconColor: String(obj.iconColor ?? ''),
      };
    }
    return fromGlobal();
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return fromGlobal();
  if (n === -1) return fromGlobal();
  if (n === 0 && opts?.zeroAs !== undefined) return finish(opts.zeroAs, true);
  const style = Number.isInteger(n) && n >= 0 && n <= 18 ? n : 1;
  return finish(style, true);
}

export const normalizeBuyBtnStyle = resolveBuyBtnStyle;

export function buyBtnClassName(style: number, extra?: string): string {
  return `pc2dec-buy-btn pc2dec-buy-btn--${style}${extra ? ` ${extra}` : ''}`;
}

const BUY_ICON_GLYPH: Record<string, string> = {
  cart: '🛒',
  'cart-circle': '🛒',
  plus: '+',
  bag: '🛍',
  'bag-circle': '🛍',
  'plus-circle': '+',
  'cart-add': '🛒',
  lightning: '⚡',
};

function buyIcon(kind: string, outline: boolean) {
  return (
    <i className={`pc2dec-buy-btn__icon${outline ? ' is-outline' : ''}`} aria-hidden="true">
      {BUY_ICON_GLYPH[kind] || '+'}
    </i>
  );
}

export function BuyButtonVisual({ style, customIcon }: { style: number; customIcon?: { picUrl: string; picThumb: string } | null }) {
  if (style === 10) {
    const src = customIcon?.picUrl || customIcon?.picThumb || '';
    if (src) return <img className="pc2dec-buy-btn__img" src={src} alt="" aria-hidden="true" />;
    return buyIcon('cart', true);
  }
  if (style === 9) return buyIcon('cart-circle', false);
  if (style >= 1 && style <= 4) return buyIcon(style <= 2 ? 'cart' : 'plus', style === 1 || style === 3);
  if (style === 11 || style === 12) return buyIcon('bag', style === 11);
  if (style === 13) return buyIcon('bag-circle', false);
  if (style === 14) return buyIcon('plus-circle', false);
  if (style === 15) return buyIcon('cart-add', false);
  if (style === 16) return buyIcon('lightning', false);
  if ((style >= 5 && style <= 8) || style === 17 || style === 18) {
    return <span className="pc2dec-buy-btn__text">{style === 17 || style === 18 ? '立即购买' : style >= 7 ? '马上抢' : '购买'}</span>;
  }
  return null;
}

/* ---------------- 加购 ---------------- */

export function isMultiSku(product: any): boolean {
  const list = productSkuList(product);
  if (list.length > 1) return true;
  const first = list[0];
  return Array.isArray(first?.skuData) && first.skuData.length > 1;
}

export function firstSkuId(product: any): number | undefined {
  const sku = productSkuList(product)[0];
  const id = sku?.skuId ?? sku?.id;
  return id === undefined || id === null || id === '' ? undefined : Number(id);
}

export function needsProductDetail(product: any): boolean {
  return Number(product?.productType ?? 1) !== 1 || isMultiSku(product);
}

/** 多规格/预约 → 详情；单规格 → 加购（未登录跳登录）。 */
export async function buyProduct(product: any, options: { isQuick?: number; grouponData?: Record<string, number> } = {}): Promise<void> {
  if (needsProductDetail(product)) {
    openLink(productDetailHref(product));
    return;
  }
  if (productSoldOut(product)) return;
  if (!isLoggedIn()) {
    goLogin();
    return;
  }
  try {
    await apiPost('cart/cart/addToCart', {
      id: Number(product?.productId),
      number: 1,
      skuId: firstSkuId(product),
      isQuick: options.isQuick ?? 0,
      ...(options.grouponData ? { grouponData: options.grouponData } : {}),
    });
    showToast('success', '已加入购物车');
  } catch (error) {
    showToast('error', errorText(error));
  }
}

/** 拼团加购：带 grouponData 上下文（活动/明细/默认档），取数失败以模块上下文兜底。 */
export async function buyGrouponProduct(item: any, promotionId: string): Promise<void> {
  if (needsProductDetail(item) || productSoldOut(item) || !isLoggedIn()) {
    await buyProduct(item, { isQuick: 1 });
    return;
  }
  const grouponData: Record<string, number> = {
    grouponPromotionId: Number(promotionId) || 0,
    grouponPromotionItemId: Number(item?.grouponPromotionItemId) || 0,
    grouponDetailId: 0,
    price: Number(item?.minGrouponPrice ?? item?.grouponPrice) || 0,
  };
  try {
    const info: any = await apiGet('promotion/groupon/getGrouponInfo', { productId: Number(item?.productId) });
    if (info && Number(info.grouponPromotionId) === grouponData.grouponPromotionId) {
      if (Number(info.grouponPromotionItemId) > 0) grouponData.grouponPromotionItemId = Number(info.grouponPromotionItemId);
      const details: any[] = Array.isArray(info.grouponPromotionDetails) ? info.grouponPromotionDetails : [];
      const skuId = firstSkuId(item);
      const detailRow = (skuId ? details.find((row) => Number(row.skuId) === skuId) : undefined) || details[0];
      if (detailRow) {
        grouponData.grouponDetailId = Number(detailRow.grouponDetailId) || 0;
        if (Number(info.groupType) === 2) {
          let entries: any = detailRow.groupPrice;
          if (typeof entries === 'string') {
            try {
              entries = JSON.parse(entries);
            } catch {
              entries = [];
            }
          }
          const nums: any[] = Array.isArray(info.groupNums) ? info.groupNums : [];
          const tiers = (Array.isArray(entries) ? entries : [])
            .map((entry: any) => ({
              key: Number(entry?.groupNumKey),
              price: Number(entry?.price),
              num: Number(nums.find((row) => Number(row?.groupNumKey) === Number(entry?.groupNumKey))?.groupNum || 0),
            }))
            .filter((tier) => tier.key > 0 && Number.isFinite(tier.price) && tier.num > 0);
          if (tiers.length) {
            const best = tiers.reduce((a, b) => (b.price < a.price || (b.price === a.price && b.num < a.num) ? b : a));
            grouponData.price = best.price;
            grouponData.groupNumKey = best.key;
          }
        }
      }
      if (!(grouponData.price > 0)) grouponData.price = Number(info.minGrouponPrice ?? info.grouponPrice) || 0;
    }
  } catch {
    /* 以模块已知上下文兜底 */
  }
  await buyProduct(item, {
    isQuick: 1,
    grouponData: grouponData.grouponPromotionId > 0 && grouponData.grouponPromotionItemId > 0 ? grouponData : undefined,
  });
}

/* ---------------- 价格门控 ---------------- */

export type PriceAccessState = 'visible' | 'needLogin' | 'needAuth' | 'pending' | 'rejected';

const PRICE_GATE_COPY: Record<Exclude<PriceAccessState, 'visible'>, { text: string; href: string }> = {
  needLogin: { text: '登录查看', href: '/login' },
  needAuth: { text: '实名查看', href: '/member/usercertification' },
  pending: { text: '实名查看', href: '/member/usercertification' },
  rejected: { text: '实名查看', href: '/member/usercertification' },
};

export function cardGateCopy(
  item: { priceVisible?: boolean; priceGate?: string | null; [k: string]: unknown } | null | undefined,
  priceValue: unknown,
  state: PriceAccessState,
  inquiryAll: boolean,
): { text: string; href: string } | null {
  if (inquiryAll) return null;
  if (item?.priceVisible === false) {
    if (state !== 'visible') return PRICE_GATE_COPY[state];
    return item.priceGate === 'login' ? PRICE_GATE_COPY.needLogin : PRICE_GATE_COPY.needAuth;
  }
  const missing = priceValue === null || priceValue === undefined || priceValue === '';
  if (missing && state !== 'visible') return PRICE_GATE_COPY[state];
  return null;
}

let cachedPriceAccess: PriceAccessState | null = null;
let priceAccessInflight: Promise<PriceAccessState> | null = null;

async function resolveLoggedInPriceAccess(): Promise<PriceAccessState> {
  if (cachedPriceAccess) return cachedPriceAccess;
  if (!priceAccessInflight) {
    priceAccessInflight = (async (): Promise<PriceAccessState> => {
      try {
        const center: any = await apiGet('user/user/memberCenter');
        if (Number(center?.isCompanyAuth) === 1) return 'visible';
      } catch {
        /* 继续查认证申请状态 */
      }
      try {
        const company: any = await apiGet('user/company/detail');
        const status = Number(company?.authStatus ?? company?.status);
        if (status === 1) return 'visible';
        if (status === 2) return 'pending';
        if (status === 3) return 'rejected';
      } catch {
        /* 无企业认证记录 */
      }
      return 'needAuth';
    })().then((state) => {
      cachedPriceAccess = state;
      return state;
    });
  }
  return priceAccessInflight;
}

export function usePriceAccess(): PriceAccessState {
  const [state, setState] = useState<PriceAccessState>(() => (isLoggedIn() ? cachedPriceAccess ?? 'needAuth' : 'needLogin'));
  useEffect(() => {
    if (!isLoggedIn()) {
      setState('needLogin');
      return undefined;
    }
    let alive = true;
    resolveLoggedInPriceAccess().then((next) => {
      if (alive) setState(next);
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** 登录+认证门控态（Hero 价格回填触发条件）：isLogin/isIdentity 任一为 1。 */
export function useAuthGate(): { isLogin: number; isIdentity: number } {
  const access = usePriceAccess();
  const logged = isLoggedIn();
  return { isLogin: logged ? 1 : 0, isIdentity: access === 'visible' ? 1 : 0 };
}

/* ---------------- 取数 hooks ---------------- */

export function useUserProfile(): AnyRecord | null {
  const [profile, setProfile] = useState<AnyRecord | null>(null);
  useEffect(() => {
    if (!isLoggedIn()) return undefined;
    let alive = true;
    apiGet<AnyRecord>('user/user/detail')
      .then((data) => {
        if (alive && data) setProfile(data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return profile;
}

export function useHeroCatItems(initialRaw?: any): HeroCatItem[] {
  const [items, setItems] = useState<HeroCatItem[]>(() => (initialRaw ? mapCatFloorJson(initialRaw) : []));
  useEffect(() => {
    if (initialRaw) return undefined;
    let alive = true;
    fetch('/api/common/pc/getCatFloor')
      .then((response) => response.json())
      .then((json) => {
        if (alive) setItems(mapCatFloorJson(json));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return items;
}

/** 子类目弹层定位：紧贴左侧面板右边缘、与面板等高（fixed 视口坐标）。 */
export function subCataFixedStyle(rect: DOMRect): Record<string, string> {
  if (!rect || !Number.isFinite(rect.top) || !Number.isFinite(rect.right)) return {};
  const panelWidth = 744;
  const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth;
  const viewportHeight = typeof window === 'undefined' ? 900 : window.innerHeight;
  const left = rect.right + panelWidth > viewportWidth ? Math.max(0, rect.left - panelWidth) : rect.right;
  const height = rect.height > 0 ? rect.height : Math.max(240, viewportHeight - rect.top);
  return {
    position: 'fixed',
    top: `${Math.round(rect.top)}px`,
    left: `${Math.round(left)}px`,
    height: `${Math.round(height)}px`,
    minHeight: '0',
    maxHeight: 'none',
    padding: '0',
    overflow: 'visible',
    zIndex: '1000',
  };
}

/**
 * 商品楼层取数：服务端注水首屏直接渲染；已登录且门控开启时带 token 补拉
 * 一次对齐身份口径（匿名注水价被脱敏）；无注水时客户端带 token 取数。
 */
export function useDecorateProductList(config: AnyRecord, columns: number, shopId: unknown, initial?: ProductItem[]) {
  const [products, setProducts] = useState<ProductItem[]>(() => initial ?? []);
  const [loading, setLoading] = useState(() => initial === undefined);
  const seededRef = useRef(initial !== undefined);
  const seededQueryRef = useRef<string | null | undefined>(undefined);
  if (seededQueryRef.current === undefined) {
    seededQueryRef.current = initial === undefined ? null : buildDecorateProductListQuery(config, columns, shopId);
  }
  const configKey = JSON.stringify(config);
  const shopKey = Number(shopId) > 0 ? String(shopId) : '';

  useEffect(() => {
    if (seededRef.current) {
      seededRef.current = false;
      return undefined;
    }
    let cancelled = false;
    const query = buildDecorateProductListQuery(config, columns, shopId);
    if (query === null) {
      setProducts([]);
      setLoading(false);
      return undefined;
    }
    const accessToken = getToken();
    fetch(`/api/product/product/list?${query}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
      .then((response) => response.json())
      .then((json) => {
        if (cancelled) return;
        const records = json?.data?.records || json?.data || json?.records || [];
        setProducts(Array.isArray(records) ? records : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configKey, columns, shopKey]);

  const authGate = useAuthGate();
  const identityRefreshDoneRef = useRef(false);
  useEffect(() => {
    if (initial === undefined || identityRefreshDoneRef.current) return undefined;
    if ((authGate.isIdentity !== 1 && authGate.isLogin !== 1) || !getToken()) return undefined;
    const query = buildDecorateProductListQuery(config, columns, shopId);
    if (query === null || query !== seededQueryRef.current) return undefined;
    identityRefreshDoneRef.current = true;
    let cancelled = false;
    const accessToken = getToken();
    fetch(`/api/product/product/list?${query}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
      .then((response) => response.json())
      .then((json) => {
        if (cancelled) return;
        const records = json?.data?.records || json?.data || json?.records || [];
        if (Array.isArray(records) && records.length) setProducts(records);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authGate.isIdentity, authGate.isLogin, configKey, columns, shopKey]);

  return { products, loading };
}

/** 倒计时时钟：targetTs>0 时每秒刷新 now。 */
export function useCountdownNow(targetTs: number): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!targetTs) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [targetTs]);
  return now;
}
