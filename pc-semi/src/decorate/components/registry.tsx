'use client';

/**
 * 装修模块统一注册表（阶段三 · HP-03）。
 *
 * 取代原 modules.tsx 单文件内的静态注册表：每种模块类型在此登记一次
 * （类型 → 组件文件 → 加载策略），组件经 next/dynamic 按类型异步加载，
 * 同类型复用同一组件定义（Map 缓存，与原版 DecorateRenderer 的
 * defineAsyncComponent + Map 缓存机制同构）。
 *
 * 加载策略只有一套口径（与 server-prefetch 的 isCritical 同源，由页面层
 * 传入 criticalCount 判定）：
 * - 关键模块（通栏 + 首个内容模块）：渲染器直接渲染，SSR 输出完整 HTML，
 *   其 chunk 由 Next 在 SSR 渲染时预加载，不带加载占位；
 * - 非关键模块：同一 dynamic 组件，但带按类型估算高度的加载占位
 *   （占位只在客户端导航的 chunk 加载间隙出现；首页 SSR 路径直接输出
 *   完整内容，占位不参与首屏，故不影响现行 CLS 口径）。
 *
 * 未知类型不在此表内：渲染器走 contract 适配器，再不命中则 Fallback 降级。
 */
import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';
import type { ModuleProps } from './modules/shared';
import { Fallback } from './modules/Fallback';

export type ModuleComponent = ComponentType<ModuleProps>;

type Loader = () => Promise<{ default: ModuleComponent }>;

const cache = new Map<string, ModuleComponent>();

/** 按类型估算的占位高度（px）：仅用于客户端导航时 chunk 加载间隙的占位，按模块版式量级给值，不追求逐像素一致。 */
function loadingPlaceholder(minHeight: number) {
  return function ModuleLoadingPlaceholder() {
    return <div className="dec-module-loading" aria-hidden style={{ minHeight }} />;
  };
}

function lazyModule(key: string, loader: Loader, placeholderHeight: number, critical: boolean): ModuleComponent {
  const cacheKey = `${critical ? 'critical' : 'deferred'}:${key}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;
  const component = dynamic(loader, critical ? {} : { loading: loadingPlaceholder(placeholderHeight) }) as ModuleComponent;
  cache.set(cacheKey, component);
  return component;
}

/** kebab 新链类型 → 组件文件（占位高度按类型登记，一处口径）。 */
const PC_LOADERS: Record<string, { loader: Loader; height: number }> = {
  'pc-image-ad': { loader: () => import('./modules/ImageAd').then((m) => ({ default: m.ImageAd as unknown as ModuleComponent })), height: 220 },
  'pc-image-nav': { loader: () => import('./modules/ImageNav').then((m) => ({ default: m.ImageNav as unknown as ModuleComponent })), height: 110 },
  'pc-image-square-ad': { loader: () => import('./modules/ImageSquareAd').then((m) => ({ default: m.ImageSquareAd as unknown as ModuleComponent })), height: 220 },
  'pc-image-hotarea': { loader: () => import('./modules/ImageHotarea').then((m) => ({ default: m.ImageHotarea as unknown as ModuleComponent })), height: 220 },
  'pc-title-ad': { loader: () => import('./modules/TitleAd').then((m) => ({ default: m.TitleAd as unknown as ModuleComponent })), height: 64 },
  'pc-notice': { loader: () => import('./modules/Notice').then((m) => ({ default: m.Notice as unknown as ModuleComponent })), height: 42 },
  'pc-divider': { loader: () => import('./modules/Divider').then((m) => ({ default: m.Divider as unknown as ModuleComponent })), height: 22 },
  'pc-spacer': { loader: () => import('./modules/Spacer').then((m) => ({ default: m.Spacer as unknown as ModuleComponent })), height: 24 },
  'pc-home-quick-nav': { loader: () => import('./modules/QuickNav').then((m) => ({ default: m.QuickNav as unknown as ModuleComponent })), height: 96 },
  'pc-category-nav': { loader: () => import('./modules/CategoryNav').then((m) => ({ default: m.CategoryNav as unknown as ModuleComponent })), height: 320 },
  'pc-home-hero': { loader: () => import('./modules/HomeHero').then((m) => ({ default: m.HomeHero as unknown as ModuleComponent })), height: 420 },
  'pc-product': { loader: () => import('./modules/PcProduct').then((m) => ({ default: m.PcProduct as unknown as ModuleComponent })), height: 360 },
  'pc-recommend-product': { loader: () => import('./modules/RecommendProduct').then((m) => ({ default: m.RecommendProduct as unknown as ModuleComponent })), height: 360 },
  'pc-product-group': { loader: () => import('./modules/ProductGroup').then((m) => ({ default: m.ProductGroup as unknown as ModuleComponent })), height: 360 },
  'pc-home-coupon': { loader: () => import('./modules/Coupon').then((m) => ({ default: m.Coupon as unknown as ModuleComponent })), height: 170 },
  'pc-home-seckill': { loader: () => import('./modules/Seckill').then((m) => ({ default: m.Seckill as unknown as ModuleComponent })), height: 330 },
  'pc-home-groupon': { loader: () => import('./modules/Groupon').then((m) => ({ default: m.Groupon as unknown as ModuleComponent })), height: 330 },
  'pc-group-banner': { loader: () => import('./modules/GroupBanner').then((m) => ({ default: m.GroupBanner as unknown as ModuleComponent })), height: 300 },
  'pc-banner2': { loader: () => import('./modules/Banner2').then((m) => ({ default: m.Banner2 as unknown as ModuleComponent })), height: 300 },
  'pc-category-nav3': { loader: () => import('./modules/CategoryNav3').then((m) => ({ default: m.CategoryNav3 as unknown as ModuleComponent })), height: 320 },
};

/** contract 旧链组件名 → 组件文件（适配器产出的 plan.component 名）。 */
const CONTRACT_LOADERS: Record<string, { loader: Loader; height: number }> = {
  GroupBanner: PC_LOADERS['pc-group-banner'],
  Product: { loader: () => import('./modules/Product').then((m) => ({ default: m.Product as unknown as ModuleComponent })), height: 360 },
  RecommendProduct: PC_LOADERS['pc-recommend-product'],
  Coupon: PC_LOADERS['pc-home-coupon'],
  Seckill: PC_LOADERS['pc-home-seckill'],
  Groupon: PC_LOADERS['pc-home-groupon'],
  ImageAd: PC_LOADERS['pc-image-ad'],
  ContractBanner: { loader: () => import('./modules/ContractBanner').then((m) => ({ default: m.ContractBanner as unknown as ModuleComponent })), height: 420 },
  ContractCatProduct: { loader: () => import('./modules/ContractCatProduct').then((m) => ({ default: m.ContractCatProduct as unknown as ModuleComponent })), height: 360 },
  ContractCatProductWide: { loader: () => import('./modules/ContractCatProductWide').then((m) => ({ default: m.ContractCatProductWide as unknown as ModuleComponent })), height: 360 },
  ContractCatProductNormal: { loader: () => import('./modules/ContractCatProductNormal').then((m) => ({ default: m.ContractCatProductNormal as unknown as ModuleComponent })), height: 360 },
  ContractImageAd: { loader: () => import('./modules/ContractImageAd').then((m) => ({ default: m.ContractImageAd as unknown as ModuleComponent })), height: 220 },
  ContractCatProductSimple: { loader: () => import('./modules/ContractCatProductSimple').then((m) => ({ default: m.ContractCatProductSimple as unknown as ModuleComponent })), height: 360 },
  ContractRecommendProduct: { loader: () => import('./modules/ContractRecommendProduct').then((m) => ({ default: m.ContractRecommendProduct as unknown as ModuleComponent })), height: 360 },
  ContractCategoryHot: { loader: () => import('./modules/ContractCategoryHot').then((m) => ({ default: m.ContractCategoryHot as unknown as ModuleComponent })), height: 320 },
  ContractCustomAd: { loader: () => import('./modules/ContractCustomAd').then((m) => ({ default: m.ContractCustomAd as unknown as ModuleComponent })), height: 300 },
  ContractCustomAd1: { loader: () => import('./modules/ContractCustomAd1').then((m) => ({ default: m.ContractCustomAd1 as unknown as ModuleComponent })), height: 300 },
  CategoryNav3: PC_LOADERS['pc-category-nav3'],
  Banner2: PC_LOADERS['pc-banner2'],
  ImageNav: PC_LOADERS['pc-image-nav'],
  ImageSquareAd: PC_LOADERS['pc-image-square-ad'],
  ImageHotarea: PC_LOADERS['pc-image-hotarea'],
  TitleAd: PC_LOADERS['pc-title-ad'],
  Notice: PC_LOADERS['pc-notice'],
  Divider: PC_LOADERS['pc-divider'],
  Spacer: PC_LOADERS['pc-spacer'],
};

export function resolvePcModule(type: string, critical: boolean): ModuleComponent | undefined {
  const entry = PC_LOADERS[type];
  return entry ? lazyModule(type, entry.loader, entry.height, critical) : undefined;
}

export function resolveContractComponent(name: string, critical: boolean): ModuleComponent | undefined {
  const entry = CONTRACT_LOADERS[name];
  return entry ? lazyModule(name, entry.loader, entry.height, critical) : undefined;
}

/**
 * 兼容既有导入方的静态形态注册表（非关键变体）。
 * 新代码请用 resolvePcModule / resolveContractComponent 并传入关键性。
 */
export const PC_MODULE_REGISTRY: Record<string, ModuleComponent> = Object.fromEntries(
  Object.keys(PC_LOADERS).map((type) => [type, resolvePcModule(type, false)!]),
);
export const CONTRACT_COMPONENTS: Record<string, ModuleComponent> = Object.fromEntries(
  Object.keys(CONTRACT_LOADERS).map((name) => [name, resolveContractComponent(name, false)!]),
);

export { Fallback };
