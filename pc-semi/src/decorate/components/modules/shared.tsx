'use client';

import { guestEnabled } from '@/lib/guest';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '@/lib/client-api';
import { defaultGrouponTier, matchGrouponDetailRow, resolveGrouponTiers } from '@/lib/groupon-tiers';
import { cardGateCopy, hasAccessToken, usePriceAccess } from '@/lib/price-gate';
import { useAuthGate } from '@/lib/auth-gate';
import { imageFormat } from '@/lib/image';
import { urlFormat, productHref, categoryHref } from '@/lib/link';
import FormatPrice from '@/components/FormatPrice';
import { splitDisplayPrice } from '@/lib/currency';
import type { DecorateModule, PageModule } from '../../types';
import { imageUrl } from '../common';
import { useTranslation } from 'react-i18next';
import { BuyButtonVisual, buyBtnClassName, resolveBuyBtnStyle } from '../BuyButton';
import { buildDecorateProductListQuery } from '../../prefetch-shared';
import i18n from '@/i18n';

export type ModuleProps<T = Record<string, any>> = {
  module: T;
  /**
   * 服务端首屏预取注水数据（DecorateModule.__initialData 透传，见 server-prefetch.ts）。
   * 有值时组件首屏直接用它渲染、不再等客户端首请求；无值时保持原客户端取数行为。
   */
  initialData?: any;
};

/* ======================= 小工具 ======================= */

export function isRecord(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** 右侧抽屉保存结构化链接，旧装修也可能只保存 link 或 data.link。 */
export function navHref(raw?: string | Record<string, any> | null): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const value = raw.trim();
    if (!value) return '';
    return value.startsWith('/') || /^(https?:)?\/\//.test(value) || value.startsWith('#') || value.startsWith('mailto:') || value.startsWith('tel:')
      ? value
      : `/${value}`;
  }
  if (raw.path === 'list') return urlFormat(raw);
  const direct = typeof raw.link === 'string' ? raw.link : typeof raw.href === 'string' ? raw.href : '';
  if (direct) return navHref(direct);
  if (isRecord(raw.data)) {
    const dataLink = typeof raw.data.link === 'string' ? raw.data.link : typeof raw.data.href === 'string' ? raw.data.href : '';
    if (dataLink) return navHref(dataLink);
  }
  return '';
}

export function openLink(raw?: string | Record<string, any> | null): void {
  const href = navHref(raw);
  if (!href || typeof window === 'undefined') return;
  window.open(href, '_blank', 'noopener,noreferrer');
}

export function picSrc(pic?: Record<string, any> | null): string {
  // 相对路径兜底拼接 storageUrl（完整 http URL 原样返回）
  return imageFormat(pic?.picUrl || pic?.picThumb || '');
}

/** 旧版 imgPadding 在图片列表里既是 item padding 又是 gap，单位 px。 */

export function px(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 购买按钮配置归一化已统一到共享组件 ./BuyButton 的 resolveBuyBtnStyle
 * （数字枚举 0–10 + 商品分组/H5 对象型读时转换 + -1 跟随全局）。 */

export const normalizeBuyBtnStyle = resolveBuyBtnStyle;

/** 简易自动轮播：translate 横向切换 + 圆点，支持 hover 暂停（替代旧版 Swiper）。
 *
 *  allowAdvance（可选门控）：定时器到点时先问「目标帧能不能看」。返回 false 就原地不动，
 *  下个周期再试。背景：冷缓存下首页约 85 张图抢带宽，banner2 第 2/3 张实测分别要
 *  18.1s / 36.2s 才就绪，而固定 5s 定时器 14.1s / 19.1s 就翻过去了 —— 用户看到的是
 *  整屏空白（2026-11-11 线上实测）。调用方必须自带兜底，避免坏图把轮播卡死。 */

export function useCarousel(length: number, delay = 3000, allowAdvance?: (nextIndex: number) => boolean) {
    const { t } = useTranslation();
  const [index, setIndexRaw] = useState(0);
  const [paused, setPaused] = useState(false);
  // 门控放 ref：每次渲染刷新，但不参与 effect 依赖，避免重建定时器打断轮播节奏。
  const allowRef = useRef(allowAdvance);
  allowRef.current = allowAdvance;
  useEffect(() => {
    setIndexRaw(0);
  }, [length]);
  useEffect(() => {
    if (length <= 1 || paused) return undefined;
    const timer = window.setInterval(() => setIndexRaw((i) => {
      const next = (i + 1) % length;
      const gate = allowRef.current;
      return gate && !gate(next) ? i : next;
    }), delay);
    return () => window.clearInterval(timer);
  }, [length, paused, delay]);
  const setIndex = (value: number) => setIndexRaw(length ? ((value % length) + length) % length : 0);
  return { index, setIndex, setPaused, paused };
}

/**
 * 旧版 Swiper 手势/循环补齐：pointer 拖拽 + loop 环绕。
 * - 拖动位移实时反馈（超出边界时阻尼）；松手超过阈值（30px 或 15% 宽）翻页/上一页；
 * - loop=true 时首尾环绕（旧版 Swiper loop，无克隆节点，行为一致：翻到最后一张回到第一张）；
 * - 返回 spread 到 viewport 的 handlers 与当前拖拽偏移（px），供 track transform 叠加。
 */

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
    // 边界阻尼（loop 场景下同样给阻尼反馈，松手后再环绕）
    const atStart = stateRef.current.index <= 0;
    const atEnd = stateRef.current.index >= stateRef.current.count - 1;
    const damped = (dx > 0 && atStart) || (dx < 0 && atEnd) ? dx * 0.35 : dx;
    setOffset(damped);
  };

  const finish = () => {
    const drag = dragRef.current;
    if (drag.pointerId === null) return;
    const { width, dx, pointerId } = drag;
    dragRef.current = { startX: 0, startY: 0, width: 0, dx: 0, horizontal: null, pointerId: null };
    setDragging(false);
    setOffset(0);
    if (pointerId !== null) {
      try {
        // 释放捕获（元素可能已卸载，忽略错误）
        document.body.dispatchEvent(new Event('mouseup'));
      } catch {
        /* ignore */
      }
    }
    const threshold = Math.max(30, width * 0.15);
    if (Math.abs(dx) < threshold) return;
    const current = stateRef.current;
    const rawNext = dx < 0 ? current.index + 1 : current.index - 1;
    const next = current.loop ? ((rawNext % current.count) + current.count) % current.count : Math.min(current.count - 1, Math.max(0, rawNext));
    current.setIndex(next);
  };

  const onPointerUp = () => finish();
  const onPointerCancel = () => finish();
  const onLostPointerCapture = () => finish();

  return {
    offset,
    dragging,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
    },
  };
}

/** 旧版 Swiper navigation 箭头（Banner2 / GroupBanner / ImageNav / CategoryNav / 秒杀拼团 style6 共用）。 */

export function SwiperNav({
  onPrev,
  onNext,
  visible = true,
}: {
  onPrev: () => void;
  onNext: () => void;
  visible?: boolean;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  return (
    <>
      <button type="button" className="dec-swiper-nav dec-swiper-nav--prev" onClick={onPrev} aria-label={t('上一张')}>
        ‹
      </button>
      <button type="button" className="dec-swiper-nav dec-swiper-nav--next" onClick={onNext} aria-label={t('下一张')}>
        ›
      </button>
    </>
  );
}

/* ======================= 交互增强（task-91：源码级补齐） ======================= */

export function isLoggedIn(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.localStorage.getItem('accessToken'));
}

export function goLogin(): void {
  if (typeof window === 'undefined') return;
  const redirect = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
  window.location.href = `/login?redirect=${redirect}`;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function showToast(kind: 'success' | 'error', message: string): void {
  try {
    if (kind === 'success') Toast.success(message);
    else Toast.error(message);
  } catch {
    /* 无 Semi Toast 上下文（SSR/预览）时忽略 */
  }
}

export function productSkuList(product: any): any[] {
  const raw = product?.productSku;
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') return [raw];
  return [];
}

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

export function productDetailHref(product: any): string {
  return productHref(product);
}

/** 售罄口径（旧 PcProductGroup.isSoldOut / PcSeckillLegacy disabled 条件）：
 * 普通商品看 productStock；秒杀商品（isSeckill==1）看 seckillStock。 */

export function productSoldOut(product: any): boolean {
  if (!product) return false;
  const isSeckill = (product as any).isSeckill;
  if (Number(isSeckill) === 1) return Number((product as any).seckillStock ?? 1) === 0;
  return Number(product.productStock ?? 1) === 0;
}

/** 数组分块（店铺卡片版式用：style=4 每 3 个一组、style=7 每屏 3 个）。 */

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    out.push(list.slice(i, i + size));
  }
  return out;
}

/**
 * 商品卡价格三段式（对齐商品分组基准，全站装修卡共用）：
 * 符号/整数沿用各模块现有类名与字号（symbolClassName/integerClassName 透传，
 * 如秒杀拼团的 util/num、推荐的 util/num），小数 .XX 与万/亿/K/M/B/起等后缀
 * 固定 14px/400（decSize 可覆盖：异形小卡价格本身小于 14px 时与价格同号，
 * 如首页通栏 12px、分类宽屏排行 12px，避免小数大于整数）。
 * 拆分走 splitDisplayPrice（与商品分组/商品模块同一展示口径，含缩写阶梯）。
 */
export function CardPriceText({
  value,
  extraSuffix,
  decSize = 14,
  symbolClassName,
  integerClassName,
  decClassName,
}: {
  value: unknown;
  /** 询价 partial 的「起」等附加后缀，与小数/缩写后缀同口径渲染 */
  extraSuffix?: string;
  decSize?: number;
  symbolClassName?: string;
  integerClassName?: string;
  decClassName?: string;
}) {
  const p = splitDisplayPrice(value ?? 0);
  const decText = `${p.decimals || ''}${p.suffix || ''}${extraSuffix || ''}`;
  return (
    <>
      <span className={symbolClassName}>{p.symbol || '￥'}</span>
      <span className={integerClassName}>{p.integer}</span>
      {decText ? (
        <span className={decClassName} style={{ fontSize: decSize, fontWeight: 400 }}>
          {decText}
        </span>
      ) : null}
    </>
  );
}

/** 复刻原版 FormatPrice 的整数/小数拆分（match(/^(\d+)(\.\d+)?$/)，小数不足补到 2 位）。 */
export function priceParts(value: unknown): { int: string; dec: string } {
  const raw = value == null || value === '' ? '0' : String(value);
  const match = /^(\d+)(\.\d+)?$/.exec(raw);
  if (!match) return { int: '0', dec: '.00' };
  const int = match[1] || '0';
  const rawDec = match[2] || '.00';
  const dec = rawDec.length < 3 ? rawDec.padEnd(3, '0') : rawDec;
  return { int, dec };
}

/** 活动类型文字白名单（原版 PcProductGroup.vue ACTIVITY_TYPE_TEXT：仅展示这些，type=2 券走独立样式、type=8 抽奖不展示）。 */

export const ACTIVITY_TYPE_TEXT: Record<number, string> = {
  1: '秒杀',
  3: '满减',
  4: '满折',
  5: '满赠',
  6: '限时折扣',
  7: '拼团',
};

/** 商品命中的活动标签文案（原版 getActivityTags：type 无效/为 2 跳过，typeText 优先、白名单兜底）。 */

export function activityTagsOf(
  promotions: Record<string, { activityInfo?: Array<{ type?: number; typeText?: string }> }>,
  productId: unknown,
): string[] {
  const pid = productId == null ? '' : String(productId);
  if (!pid) return [];
  const info = promotions[pid]?.activityInfo;
  if (!Array.isArray(info)) return [];
  const tags: string[] = [];
  info.forEach((item) => {
    const type = Number(item?.type);
    if (!Number.isFinite(type) || type === 2) return;
    const fallback = ACTIVITY_TYPE_TEXT[type];
    if (typeof fallback !== 'string') return;
    const text = typeof item?.typeText === 'string' ? item.typeText.trim() : '';
    tags.push(text || fallback);
  });
  return tags;
}

export function needsProductDetail(product: any): boolean {
  return Number(product?.productType ?? 1) !== 1 || isMultiSku(product);
}

/** 旧版 ProductBuy 口径：多规格/预约商品 → 商品详情；单规格 → 加购（未登录跳登录）。 */

export async function buyProduct(product: any, options: { isQuick?: number; grouponData?: Record<string, number> } = {}): Promise<void> {
  if (needsProductDetail(product)) {
    openLink(productDetailHref(product));
    return;
  }
  if (productSoldOut(product)) return;
  if (!isLoggedIn() && !(await guestEnabled())) {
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

/**
 * 装修拼团模块购买（我方新增，修原版同缺）：原版 PcGrouponLegacy 的 ProductBuy 未传
 * grouponDetail、共享 Buy.vue 仅在收到该 prop 时才拼 grouponData，故原版模块内加购同样是
 * 无团购上下文的普通购买。详情页口径（旧版 Buy.vue / 本仓 ProductDetailClient）要求拼团
 * 加购携带 grouponData；后端 GrouponCartData.is_valid 只要求活动 ID + 活动商品 ID，
 * 明细/档位/价在结算时按明细行解析。此处以模块已知事实为底（活动 ID 来自模块配置、
 * 活动商品 ID 来自 itemList 行），再拉 getGrouponInfo 补明细行与默认档位（与详情页
 * buildGrouponData 同口径：默认档 = 最低价档；开团不带 grouponPromotionRecordId）；
 * 活动对不上或取数失败时以模块上下文兜底，绝不退化为无上下文的普通购买。
 */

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
    const info = await apiGet<Record<string, any>>('promotion/groupon/getGrouponInfo', {
      productId: Number(item?.productId),
    });
    // 仅当活动详情与模块配置的活动一致时才采信其明细/档位，避免串活动
    if (info && Number(info.grouponPromotionId) === grouponData.grouponPromotionId) {
      if (Number(info.grouponPromotionItemId) > 0) {
        grouponData.grouponPromotionItemId = Number(info.grouponPromotionItemId);
      }
      const detailRow = matchGrouponDetailRow(info, firstSkuId(item));
      if (detailRow) grouponData.grouponDetailId = Number(detailRow.grouponDetailId) || 0;
      const tier = defaultGrouponTier(resolveGrouponTiers(info, detailRow));
      if (tier) {
        grouponData.price = tier.price;
        grouponData.groupNumKey = tier.key;
      } else if (!(grouponData.price > 0)) {
        grouponData.price = Number(info.minGrouponPrice ?? info.grouponPrice) || 0;
      }
    }
  } catch {
    // 取不到活动详情时以模块已知上下文兜底，仍走拼团加购
  }
  await buyProduct(item, {
    isQuick: 1,
    grouponData:
      grouponData.grouponPromotionId > 0 && grouponData.grouponPromotionItemId > 0 ? grouponData : undefined,
  });
}

/** 用户详情（旧版 useUserStore：nickname/avatar/coupon/balance/points）。 */

export function useUserProfile(): Record<string, any> | null {
    const { t } = useTranslation();
  const [profile, setProfile] = useState<Record<string, any> | null>(null);
  useEffect(() => {
    if (!isLoggedIn()) return undefined;
    let alive = true;
    apiGet<Record<string, any>>('user/user/detail')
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

/* ---- 旧版 commonStore.allCate：PC 分类楼层（/api/common/pc/getCatFloor） ---- */

export interface HeroCatTitleLink {
  categoryTitleName: string;
  link: string;
}

export interface HeroCatItem {
  id: string;
  title: string;
  iconFont?: string;
  imageUrl?: string;
  useImage?: number;
  catFloorNames: HeroCatTitleLink[];
  catList: any[];
  entryLink: string;
}

export function categoryListHref(
  categoryId: unknown,
  catFloorId: unknown,
  seoLink?: unknown,
  seoIdentification?: unknown,
): string {
  const fallback = `/list?categoryId=${encodeURIComponent(String(categoryId ?? ''))}&pId=${encodeURIComponent(String(catFloorId ?? ''))}`;
  const href = categoryHref(
    {
      categoryId: categoryId as string | number | null | undefined,
      seoLink: seoLink ? String(seoLink) : undefined,
      seoIdentification: seoIdentification ? String(seoIdentification) : undefined,
    },
    fallback,
  );
  // 带标识走 /category/{slug}，pId（楼层定位）保留透传，搜索页仍消费
  return href === fallback ? href : `${href}?pId=${encodeURIComponent(String(catFloorId ?? ''))}`;
}

export function resolveCategoryLink(rawLink: string, fallback: string): string {
  const link = String(rawLink || '').trim();
  if (!link || link === 'list') return fallback;
  return navHref(link) || fallback;
}

export function resolveCatNodeHref(cat: any, catFloorId: unknown): string {
  const fallback = categoryListHref(cat?.categoryId ?? cat?.id, catFloorId, cat?.seoLink, cat?.seoIdentification);
  const custom = cat?.categoryLink;
  return custom ? resolveCategoryLink(String(custom), fallback) : fallback;
}

export function toHeroCatItem(floor: any, index: number): HeroCatItem | null {
  if (!isRecord(floor)) return null;
  const catList: any[] = Array.isArray(floor.catList) ? floor.catList : [];
  if (!catList.length) return null;
  const catFloorId = floor.catFloorId ?? index;
  const rawNames: any[] = Array.isArray(floor.catFloorNames) ? floor.catFloorNames : [];
  const firstCat = catList[0];
  const firstFallback = categoryListHref(firstCat?.categoryId ?? firstCat?.id, catFloorId, firstCat?.seoLink, firstCat?.seoIdentification);
  const nameLinks: HeroCatTitleLink[] = rawNames
    .map((name) => {
      const title = String(name?.categoryTitleName ?? '').trim();
      return { categoryTitleName: title, link: resolveCategoryLink(String(name?.categoryLink ?? ''), firstFallback) };
    })
    .filter((name) => name.categoryTitleName && name.categoryTitleName !== '-');
  const floorEntry = catList.find((cat) => Boolean(cat?.categoryId ?? cat?.id) && (cat?.categoryName ?? cat?.name) !== '-');
  const entryLink = floorEntry ? resolveCatNodeHref(floorEntry, catFloorId) : categoryListHref(catFloorId, catFloorId);
  const floorName = String(floor.catFloorName ?? '')
    .replace(/[，,、]/g, ' / ')
    .replace(/\s*\/\s*/g, ' / ')
    .trim();
  const title = nameLinks.length ? nameLinks.slice(0, 3).map((name) => name.categoryTitleName).join(' / ') : floorName || (i18n.t('类目') as string);
  /* 左侧图标优先级（我方新增独立图片）：上传图片 floorIco > ICO 图标 floorIcoFont
     > 首分类图 categoryPic/pic 兜底（仅前两者都无时）> 无。floor.imageUrl 为历史
     兼容字段，只在无 ICO 图标时作兜底次选，不越过图标优先级。 */
  const trimStr = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
  const iconFont = trimStr(floor.floorIcoFont);
  const imageUrl = trimStr(floor.floorIco)
    || (iconFont ? '' : trimStr(floor.imageUrl) || trimStr(firstCat?.categoryPic) || trimStr(firstCat?.pic));
  return {
    id: String(catFloorId),
    title,
    iconFont: iconFont || undefined,
    imageUrl,
    useImage: imageUrl ? 1 : 0,
    catFloorNames: nameLinks,
    catList,
    entryLink,
  };
}

export function mapCatFloorJson(json: any): HeroCatItem[] {
  const raw = json?.data?.catFloor ?? json?.catFloor ?? [];
  return Array.isArray(raw)
    ? raw
        .map((floor: any, index: number) => toHeroCatItem(floor, index))
        .filter((item: HeroCatItem | null): item is HeroCatItem => item !== null)
    : [];
}

export function useHeroCatItems(initialRaw?: any): HeroCatItem[] {
    const { t } = useTranslation();
  const [items, setItems] = useState<HeroCatItem[]>(() => (initialRaw ? mapCatFloorJson(initialRaw) : []));
  useEffect(() => {
    // 注水首屏：类目楼层已随 SSR 渲染，挂载时无需再取数
    if (initialRaw) {
      return undefined;
    }
    let alive = true;
    fetch('/api/common/pc/getCatFloor')
      .then((response) => response.json())
      .then((json) => {
        if (!alive) return;
        setItems(mapCatFloorJson(json));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return items;
}

/** 旧版 `buildSubCataFixedStyle`：子类目弹层紧贴左侧面板右边缘、顶部对齐（fixed 视口坐标）。
 *  高度取左侧面板（= 营销通栏 --dec-height）实测高度，与通栏严格等高；不加任何间隙。 */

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

/** 旧版 `getHotareaStyle` 兜底：后端 position 字符串（如 "left:10px;top:10px"）→ React style。 */

export function parseCssText(text: unknown): Record<string, string> {
  if (typeof text !== 'string' || !text.trim()) return {};
  const style: Record<string, string> = {};
  text.split(';').forEach((part) => {
    const index = part.indexOf(':');
    if (index <= 0) return;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key || !value) return;
    const camel = key.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
    style[camel] = value;
  });
  return style;
}


/* ======================= 共享基础组件 ======================= */

/** 旧版 TotalContainer：外层 padding，内层 .base-class 背景/圆角/裁切。 */

export function Container({
  module,
  className = '',
  style,
  children,
}: {
  module: Record<string, any>;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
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
        className="base-class"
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

/** 旧版 shop/Title.vue：标题栏（含背景渐变/圆角/图文/更多链接）。 */

export function ShopTitle({ title, rightText }: { title?: Record<string, any> | null; rightText?: string }) {
    const { t } = useTranslation();
  if (!title || Number(title.showTitle) !== 1) return null;
  const style: Record<string, any> = {
    borderTopLeftRadius: `${px(title.titleRadius)}px`,
    borderTopRightRadius: `${px(title.titleRadius)}px`,
  };
  if (title.titleBackground2) {
    style.background = `linear-gradient(to right, ${title.titleBackground || ''}, ${title.titleBackground2})`;
  } else if (title.titleBackground) {
    style.background = title.titleBackground;
  }
  // 标题四边距（与 DecModuleTitle / admin 预览 ModuleTitlePreview 同口径，此前 ShopTitle 完全不读，
  // 全靠 .top-bar 的固定 padding:10px）：上/下未配置（0）时不写内联、沿用 CSS 10px；
  // 左/右始终写内联（未配置 = 10px 旧值，配置 0 = 紧贴模块最左/最右），否则会被 .top-bar 的 padding 覆盖。
  const padTop = Number(title.titlePaddingTop) || 0;
  const padBottom = Number(title.titlePaddingBottom) || 0;
  if (padTop) style.paddingTop = `${padTop}px`;
  if (padBottom) style.paddingBottom = `${padBottom}px`;
  const padLeft = title.titlePaddingLeft == null || title.titlePaddingLeft === '' ? 10 : Number(title.titlePaddingLeft);
  const padRight = title.titlePaddingRight == null || title.titlePaddingRight === '' ? 10 : Number(title.titlePaddingRight);
  style.paddingLeft = `${Number.isFinite(padLeft) ? padLeft : 10}px`;
  style.paddingRight = `${Number.isFinite(padRight) ? padRight : 10}px`;
  const moreText = title?.moreLink?.title || rightText || t('查看更多');
  // 主/副标题字号与描述排版（新增设置，老数据缺省回退前台原值，无视觉跳变）
  const titleFontSize = px(title.titleFontSize, 18);
  const descFontSize = px(title.descFontSize, 13);
  const descBelow = Number(title.descLayout ?? 1) === 2;
  return (
    <div
      className={`top-bar top-bar--style-${title.titleStyle || 1} top-bar--align-${title.titleAlign || 1}${descBelow ? ' top-bar--desc-below' : ''}`}
      style={style}
    >
      <div className="left-title">
        {title.titleBackgroundPic?.picUrl ? (
          <img className="image-size" src={title.titleBackgroundPic.picUrl} alt="" />
        ) : null}
        <div className="title-text" style={{ color: title.titleColor, fontSize: `${titleFontSize}px` }}>{title.titleText}</div>
        {title.descText ? <div className="desc-text" style={{ color: title.descColor, fontSize: `${descFontSize}px` }}>{title.descText}</div> : null}
      </div>
      {Number(title.showMore) === 1 ? (
        <a className="right-title" href={navHref(title.moreLink) || '#'} target="_blank" rel="noreferrer" style={{ color: title.moreColor }}>
          <span>{moreText}</span>
          <i className="icon iconfont-pc icon-login-jt" />
        </a>
      ) : null}
    </div>
  );
}

/* ======================= 1. pc-image-ad ======================= */

/**
 * PcImageAd.vue 字段：picList、picType（1/5/6/7 栅格，2 轮播）、picPageType（1/2/3 指示器）、
 * picRadioStyle（2=圆角 8px）、isFluxWidth（1=左右不留白）、imgPadding（item padding + gap）、
 * swiperPreView（轮播每屏张数）、swiperPageColor（指示器激活色）、title、frame。
 */

export interface ProductItem {
  productId?: number;
  categoryId?: number;
  sales?: number | string;
  productSn?: string;
  seoLink?: string;
  seoIdentification?: string;
  productName?: string;
  productBrief?: string;
  brief?: string;
  productPrice?: number | string;
  /* 询价契约（后端下发）：商品级开关 / 派生态 / 有价型号最低价 */
  isInquiry?: number | string;
  inquiryState?: string;
  minPricedPrice?: number | string | null;
  picThumb?: string;
  picUrl?: string;
  productStock?: number;
  /* 商品分组卡用（原版 PcProductGroup.vue：已售数与店铺信息） */
  virtualSales?: number;
  shop?: { shopTitle?: string };
}

/** PcProduct.vue：products.productSelectType(1 指定/2 分类/3 标签)、productIds、
 * productCategoryId/productNumber、productTag/productNumber、style(2=5 列，否则 4 列)、
 * goodsPadding、frame、showName/showBrief/showPrice、buyBtnStyle。 */
/**
 * 装修商品楼层共用取数（旧版 PcProduct.vue / pages/activity/pcProduct/index.vue 的
 * paramsValueMap/paramsKeyMap 逻辑）：1 指定 ids / 2 分类 / 3 标签 /
 * 4 全部商品（我方新增，无过滤仅 size），附带 shopId 过滤。
 */

export function useDecorateProductList(
  config: Record<string, any>,
  columns: number,
  shopId: unknown,
  initial?: ProductItem[],
) {
  const [products, setProducts] = useState<ProductItem[]>(() => initial ?? []);
  const [loading, setLoading] = useState(() => initial === undefined);
  // 服务端已注水首屏数据时，首个 effect 不再重复取数（后续 config 变化仍照常取数）
  const seededRef = useRef(initial !== undefined);
  // 注水时首屏查询串（首帧捕获）：注水数据是服务端匿名口径，见下方身份口径补拉
  const seededQueryRef = useRef<string | null | undefined>(undefined);
  if (seededQueryRef.current === undefined) {
    seededQueryRef.current =
      initial === undefined ? null : buildDecorateProductListQuery(config, columns, shopId);
  }
  useEffect(() => {
    if (seededRef.current) {
      seededRef.current = false;
      return undefined;
    }
    let cancelled = false;
    // 查询参数与服务端预取共用 prefetch-shared 的构建器，两端逐字一致
    const query = buildDecorateProductListQuery(config, columns, shopId);
    if (query === null) {
      setProducts([]);
      setLoading(false);
      return undefined;
    }
    // 价格门控（第 2 期）：带上登录态取数，已认证会员在装修楼层也能拿到
    // 真实价格（无 token 时后端按游客口径脱敏，卡片渲染门控文案）。
    const accessToken = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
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
  }, [JSON.stringify(config), columns, Number(shopId) > 0 ? String(shopId) : '']);

  /**
   * 注水数据的身份口径补拉（我方新增，与 hero 快照卡回填同口径）：
   * SSR 注水只取匿名口径（server-prefetch 不带登录态），价格门开启时注水
   * 商品价被脱敏（priceVisible=false），而注水又跳过了上方 effect 的带
   * token 首拉 —— 已登录用户（尤其已认证）会一直停在匿名口径（已认证
   * 呈现「登录查看」文案、看不到真实价）。故注水场景下，门控开启且本地
   * 有 token 时，按与注水逐字相同的查询带 token 补拉一次并整表替换
   * （注水与补拉同为 product/list 同一查询，记录同构，差异仅身份口径）；
   * 匿名不发请求、渲染逐字节不变；未认证者拿到的是后端按其身份脱敏的
   * 记录，门控零放宽；补拉到达前保持注水首屏，无错误中间值；config
   * 变化后取数归上方 effect（其本身带 token），本补拉只认首帧查询串。
   */
  const authGate = useAuthGate();
  const identityRefreshDoneRef = useRef(false);
  useEffect(() => {
    if (initial === undefined || identityRefreshDoneRef.current) return undefined;
    if ((authGate.isIdentity !== 1 && authGate.isLogin !== 1) || !hasAccessToken()) return undefined;
    const query = buildDecorateProductListQuery(config, columns, shopId);
    if (query === null || query !== seededQueryRef.current) return undefined;
    identityRefreshDoneRef.current = true;
    let cancelled = false;
    const accessToken = localStorage.getItem('accessToken');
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
  }, [authGate.isIdentity, authGate.isLogin, JSON.stringify(config), columns, Number(shopId) > 0 ? String(shopId) : '']);

  return { products, loading };
}

export function countdownParts(remainingMs: number) {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/** 两位补零（旧版 CountDown 内部就是 padStart(2, "0")）。 */

export function pad2(n: number) {
  return String(n).padStart(2, '0');
}

/* ======================= 3. pc-home-quick-nav ======================= */

/** PcQuickNav.vue：items[]（picTitle/picThumb/picUrl/picLink）、style{containerAlign,itemGap,
 * singleLine,fontSize,textColor,hoverColor,fontWeight,lineHeight,iconSize,iconGap}、frame。 */

export function normalizeLegacyTitle(type: string, m: Record<string, any>): Record<string, any> {
  if (!m || typeof m !== 'object') return m;
  let legacy: Record<string, unknown> | null = null;
  if (type === 'pc-category-nav') {
    legacy = { showTitle: m.showTitle ?? 1, titleText: m.titleName };
  } else if (type === 'pc-category-nav3') {
    legacy = {
      showTitle: 1,
      titleText: m.titleText,
      showMore: m.showMore ?? 1,
      moreLink: { link: m.moreLink?.link || '', title: m.moreLink?.name || m.showMoreText || '更多' },
    };
  } else if (type === 'pc-home-coupon') {
    legacy = {
      showTitle: m.showTitle ?? 0,
      titleText: typeof m.title === 'string' ? m.title : '',
      descText: m.desc,
      titleFontSize: m.titleFontSize,
      descFontSize: m.descFontSize,
      titleAlign: m.titleAlign,
      descLayout: m.descLayout,
    };
  } else if (type === 'pc-home-seckill') {
    legacy = { showTitle: 1, titleText: m.seckillTitle, showMore: 1, moreType: 2, countdownLabel: '倒计时' };
  } else if (type === 'pc-recommend-product') {
    // 老数据只有 titleName、没有 title 对象：搬进共享契约（有文案才让标题栏出现）。
    // 渲染侧自此只保留一条路径，不再有「写死 <h3> + 配置型标题」双轨。
    const legacyName = typeof m.titleName === 'string' ? m.titleName.trim() : '';
    legacy = legacyName ? { showTitle: 1, titleText: legacyName } : null;
  }
  if (!legacy) return m;
  const defined = Object.fromEntries(Object.entries(legacy).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const current = m.title && typeof m.title === 'object' ? m.title : {};
  return { ...m, title: { ...defined, ...current } };
}

export function DecModuleTitle({
  title,
  fallbackText,
  countdownTargetTs = 0,
  now = 0,
  countdownLabelFallback,
}: {
  title: Record<string, any>;
  fallbackText?: string;
  /** moreType=2 时的活动结束时间戳（毫秒）；0 表示无活动 */
  countdownTargetTs?: number;
  /** 与 countdownTargetTs 同一时钟的当前时间戳（毫秒） */
  now?: number;
  /** countdownLabel 为空时的兜底文案（秒杀「倒计时」/ 拼团「距结束」） */
  countdownLabelFallback?: string;
}) {
  const { t } = useTranslation();
  if (Number(title.showTitle) !== 1) return null;
  const titleStyle = Number(title.titleStyle) || 1;
  const align = Number(title.titleAlign) || 1;
  const descLayout = Number(title.descLayout ?? 1);
  const titleFontSize = Number(title.titleFontSize) || 18;
  const descFontSize = Number(title.descFontSize) || 13;
  const titleIcon = title.titleBackgroundPic?.picUrl || title.titleBackgroundPic?.picThumb || '';
  const descBelow = descLayout === 2;
  const showMore = Number(title.showMore) === 1;
  const isCountdown = Number(title.moreType) === 2;

  const containerStyle: Record<string, any> = {};
  if (title.titleBackground2 && title.titleBackground) {
    containerStyle.background = `linear-gradient(to right, ${title.titleBackground}, ${title.titleBackground2})`;
  } else if (title.titleBackground) {
    containerStyle.backgroundColor = title.titleBackground;
  }
  if (px(title.titleRadius) > 0) {
    containerStyle.borderRadius = `${px(title.titleRadius)}px ${px(title.titleRadius)}px 0 0`;
  }
  const padTop = Number(title.titlePaddingTop) || 0;
  const padBottom = Number(title.titlePaddingBottom) || 0;
  if (padTop) containerStyle.paddingTop = `${padTop}px`;
  if (padBottom) containerStyle.paddingBottom = `${padBottom}px`;
  // 标题左右边距（与 admin 预览 ModuleTitlePreview 同口径）：未配置 = 10px（旧 CSS 值，零跳变），
  // 配置 0 = 紧贴模块最左/最右；始终写内联，否则会被 .dec-module-title 的 padding:10px 覆盖。
  const padLeft = title.titlePaddingLeft == null || title.titlePaddingLeft === '' ? 10 : Number(title.titlePaddingLeft);
  const padRight = title.titlePaddingRight == null || title.titlePaddingRight === '' ? 10 : Number(title.titlePaddingRight);
  containerStyle.paddingLeft = `${Number.isFinite(padLeft) ? padLeft : 10}px`;
  containerStyle.paddingRight = `${Number.isFinite(padRight) ? padRight : 10}px`;

  const customLabel = String(title.countdownLabel || '').trim();
  let countdownLabel = customLabel || countdownLabelFallback || t('距结束');
  if (!customLabel && countdownTargetTs && countdownTargetTs - now <= 0) countdownLabel = t('已结束');
  const parts = countdownParts(countdownTargetTs ? countdownTargetTs - now : 0);

  return (
    <div
      className={[
        'dec-module-title',
        `dec-module-title--style-${titleStyle}`,
        `dec-module-title--align-${align}`,
        descBelow ? 'dec-module-title--desc-below' : '',
      ].filter(Boolean).join(' ')}
      style={containerStyle}
    >
      <div className={`dec-module-title__left${descBelow ? ' dec-module-title__left--wrap' : ''}`}>
        {titleIcon ? <img className="dec-module-title__icon" src={titleIcon} alt="" /> : null}
        <div
          className="dec-module-title__text"
          style={{ color: title.titleColor || '#2a3145', fontSize: `${titleFontSize}px` }}
        >
          {title.titleText || fallbackText}
        </div>
        {title.descText ? (
          <div
            className="dec-module-title__desc"
            style={{ color: title.descColor || '#aaaaaa', fontSize: `${descFontSize}px` }}
          >
            {title.descText}
          </div>
        ) : null}
      </div>
      {showMore && isCountdown ? (
        <div className="dec-module-title__right">
          <div className="dec-module-title__countdown" style={{ color: title.moreColor || '#1a1a1a' }}>
            <div className="dec-module-title__countdown-box">
              <span className="dec-module-title__countdown-label">{countdownLabel}: </span>
              {parts.days > 0 ? (
                <>
                  <span className="dec-module-title__countdown-item dec-module-title__countdown-item--days">{parts.days}</span>
                  <span className="dec-module-title__countdown-daytext">{t('天')}</span>
                </>
              ) : null}
              <span className="dec-module-title__countdown-item">{pad2(parts.hours)}</span>
              <span className="dec-module-title__countdown-sep">:</span>
              <span className="dec-module-title__countdown-item">{pad2(parts.minutes)}</span>
              <span className="dec-module-title__countdown-sep">:</span>
              <span className="dec-module-title__countdown-item">{pad2(parts.seconds)}</span>
            </div>
          </div>
        </div>
      ) : null}
      {showMore && !isCountdown ? (
        <div className="dec-module-title__right">
          <a className="dec-module-title__more" href={title.moreLink?.link || 'javascript:;'} style={{ color: title.moreColor || '#000' }}>
            <span>{title.moreLink?.title || t('更多')}</span>
            <i className="dec-module-title__arrow">›</i>
          </a>
        </div>
      ) : null}
    </div>
  );
}

/** 行为信号权重：已购 > 购物车 ≈ 收藏 > 浏览（浏览按新鲜度衰减） */

export const LEGACY_BRAND_REDS = new Set(['#ff4e4e', '#e1251b', '#e60012', '#ff4141']);

export function themeAwareColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  return LEGACY_BRAND_REDS.has(value.trim().toLowerCase()) ? fallback : value;
}
/** 旧名保留（角标专用），实现与 themeAwareColor 一致 */


export const themeAwareBadgeColor = themeAwareColor;

/** 价格回填时从实时商品记录覆盖到装修快照上的字段：价格本体、门控标记、询价态。
 * 实时记录缺失的键从快照上删除（如已认证口径下接口不下发 priceVisible、
 * 快照本身又无该标记来源时保持无标记），避免匿名快照的陈旧字段残留。 */


export function decorateGoodsItemWidth(style: number, gap: number): string {
  const g = Math.max(0, Number.isFinite(gap) ? gap : 0);
  if (style === 1) return g > 0 ? `calc(25% - ${(g * 3) / 4}px)` : '25%';
  // style2 = 一行五个（契约 PcSeckillLegacy：每个 20%）；原先误写成 25%，与注释/契约都不符
  if (style === 2) return g > 0 ? `calc(20% - ${(g * 4) / 5}px)` : '20%';
  if (style === 3) return g > 0 ? `calc(20% - ${(g * 4) / 5}px)` : '20%';
  if (style === 4) return g > 0 ? `calc(16.6667% - ${(g * 5) / 6}px)` : '16.6667%';
  if (style === 6) return g > 0 ? `calc(16.6667% - ${(g * 5) / 6}px)` : '16.6667%';
  return g > 0 ? `calc(16.6667% - ${(g * 5) / 6}px)` : '16.6667%';
}

