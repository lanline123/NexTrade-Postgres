import type { ReactNode } from 'react';
import { serverGetOrNull } from '@/lib/api';
import {
  buildDecorateProductListQuery,
  catProductSimpleConfig,
  catProductWideConfig,
  normalizeLegacyTitle,
  productGroupColumns,
  productGroupTabQuery,
  recommendManualConfig,
  recommendManualPageParams,
  recommendPageParams,
  type AnyRecord,
} from './decorate/contract';
import { DECORATE_CSS } from './decorate/styles';
import { Banner2 } from './decorate/modules/Banner2';
import { BannerHero } from './decorate/modules/BannerHero';
import { CatProductNormal } from './decorate/modules/CatProductNormal';
import { CatProductSimple } from './decorate/modules/CatProductSimple';
import { CatProductWide } from './decorate/modules/CatProductWide';
import { CategoryHotNav } from './decorate/modules/CategoryHotNav';
import { CategoryNav } from './decorate/modules/CategoryNav';
import { CategoryNav3 } from './decorate/modules/CategoryNav3';
import { Coupon } from './decorate/modules/Coupon';
import { CustomAd1 } from './decorate/modules/CustomAd1';
import { CustomAd2 } from './decorate/modules/CustomAd2';
import { Divider } from './decorate/modules/Divider';
import { GroupBanner } from './decorate/modules/GroupBanner';
import { Groupon } from './decorate/modules/Groupon';
import { HomeHero } from './decorate/modules/HomeHero';
import { ImageAd } from './decorate/modules/ImageAd';
import { ImageHotarea } from './decorate/modules/ImageHotarea';
import { ImageNav } from './decorate/modules/ImageNav';
import { ImageSquareAd } from './decorate/modules/ImageSquareAd';
import { Notice } from './decorate/modules/Notice';
import { PcProduct } from './decorate/modules/PcProduct';
import { ProductGroup } from './decorate/modules/ProductGroup';
import { QuickNav } from './decorate/modules/QuickNav';
import { RecommendManual } from './decorate/modules/RecommendManual';
import { RecommendProduct } from './decorate/modules/RecommendProduct';
import { Seckill } from './decorate/modules/Seckill';
import { Spacer } from './decorate/modules/Spacer';
import { TitleAd } from './decorate/modules/TitleAd';

/**
 * 首页装修渲染器（28 型逐个 1:1）：新链 20 + 原版独有迁新链 8，
 * 每型独立组件（decorate/modules/），字段门控对齐 pc-semi 渲染器。
 * 服务端按 pc-semi server-prefetch 同口径预取首屏数据注水，
 * 客户端组件据此直接渲染并保留各自的交互取数（滚动分页/切组/领取等）。
 * 未知类型（含已下线旧 camelCase）降级隐藏，不炸页。
 */

async function fetchRecords(path: string, params?: Record<string, unknown>): Promise<any[] | undefined> {
  const data: any = await serverGetOrNull(path, params);
  if (data == null) return undefined;
  const records = data?.records || data?.list || (Array.isArray(data) ? data : undefined);
  return Array.isArray(records) ? records : undefined;
}

async function prefetchProductList(config: AnyRecord, columns: number, shopId: unknown): Promise<any[] | undefined> {
  const query = buildDecorateProductListQuery(config, columns, shopId);
  if (query === null) return undefined;
  const params = Object.fromEntries(new URLSearchParams(query).entries());
  return fetchRecords('product/product/list', params);
}

async function prefetchRecommend(module: AnyRecord): Promise<{ products: any[]; algo: boolean } | undefined> {
  const config = module.products || {};
  const algo = config.algorithm || {};
  const algoEnabled = Number(algo.enabled) === 1;
  if (!algoEnabled) {
    const selectType = Number(config.productSelectType);
    const maxNum = selectType === 1 ? (Array.isArray(config.productIds) ? config.productIds.length : 0) : Math.max(0, Number(config.productNumber) || 0);
    const size = Math.min(20, maxNum);
    if (size <= 0) return undefined;
    const products = await fetchRecords('product/product/list', recommendPageParams(config, 1, size));
    return products ? { products, algo: false } : undefined;
  }
  // 算法首屏（匿名口径）：cohort → hot → 普通三流第 1 页各 24 条，
  // 按客户端同一打分（cohort +60 / hot +30 / 普通 +0 + 销量分）入池揭示首批。
  const frame = module.frame || {};
  const columns = Number(frame.columns) > 0 ? Number(frame.columns) : 5;
  const algoRows = Math.min(20, Math.max(1, Number(algo.defaultRows) || 2));
  const chunk = columns * algoRows;
  const streams: Array<{ kind?: 'cohort' | 'hot' }> = [];
  if (Number(algo.useCohort ?? 1) === 1) streams.push({ kind: 'cohort' });
  if (Number(algo.useHot ?? 1) === 1) streams.push({ kind: 'hot' });
  streams.push({});
  const seen = new Set<number>();
  const pool: Array<{ item: any; score: number }> = [];
  for (const stream of streams) {
    let records: any[] | undefined;
    if (stream.kind === 'cohort') {
      const data: any = await serverGetOrNull('common/recommend/cohortBuys', { page: 1, size: 24 });
      records = Array.isArray(data) ? data : data?.records;
    } else if (stream.kind === 'hot') {
      const data: any = await serverGetOrNull('common/recommend/guessLike', { page: 1, size: 24, sortField: 'sales' });
      records = Array.isArray(data) ? data : data?.records;
    } else {
      records = await fetchRecords('product/product/list', { page: 1, size: 24 });
    }
    if (!Array.isArray(records)) continue;
    const batch: Array<{ item: any; score: number }> = [];
    for (const item of records) {
      const id = Number(item.productId);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const sales = Number(item.virtualSales ?? item.sales ?? 0) || 0;
      const bonus = stream.kind === 'cohort' ? 60 : stream.kind === 'hot' ? 30 : 0;
      batch.push({ item, score: bonus + Math.min(sales, 500) / 10 });
    }
    batch.sort((a, b) => b.score - a.score);
    pool.push(...batch);
    if (pool.length >= chunk) break;
  }
  if (!pool.length) return undefined;
  return { products: pool.slice(0, chunk).map((entry) => entry.item), algo: true };
}

async function prefetchHomeHero(module: AnyRecord): Promise<AnyRecord | undefined> {
  const [catData, groupProducts] = await Promise.all([
    serverGetOrNull('common/pc/getCatFloor'),
    (async () => {
      const rawModules: any[] = Array.isArray(module.center?.modules) ? module.center.modules : [];
      const cards = [...rawModules];
      while (cards.length < 6) cards.push({});
      const map: Record<number, any[]> = {};
      await Promise.all(
        cards.slice(0, 6).map(async (card, idx) => {
          if (card.productSource === 'all' || (card.productSource === 'productGroup' && card.productGroupId)) {
            const params: Record<string, unknown> = { page: 1, size: 2 };
            if (card.productSource === 'productGroup') params.productGroupId = String(card.productGroupId);
            const records = await fetchRecords('product/product/list', params);
            if (records) map[idx] = records;
          }
        }),
      );
      return map;
    })(),
  ]);
  const initial: AnyRecord = {};
  if (catData) initial.catRaw = { data: catData };
  if (Object.keys(groupProducts).length) initial.groupProducts = groupProducts;
  return Object.keys(initial).length ? initial : undefined;
}

async function prefetchInitialData(type: string, module: AnyRecord): Promise<unknown> {
  switch (type) {
    case 'pc-product': {
      const columns = Number(module.style) === 2 ? 5 : 4;
      return prefetchProductList(module.products || {}, columns, module.shopId);
    }
    case 'pc-home-coupon': {
      const data: any = await serverGetOrNull('home/home/getCoupon');
      if (data == null) return undefined;
      const list = Array.isArray(data) ? data : data?.records ?? [];
      return Array.isArray(list) ? list.slice(0, 4) : undefined;
    }
    case 'pc-home-seckill': {
      const data: any = await serverGetOrNull('home/home/getSeckill', { page: 1, size: 10 });
      return Array.isArray(data?.records) ? data.records : undefined;
    }
    case 'pc-home-groupon': {
      const promotionId = module?.grouponActivityItem?.grouponPromotionId ? String(module.grouponActivityItem.grouponPromotionId) : '';
      if (!promotionId) return undefined;
      const data: any = await serverGetOrNull('promotion/groupon/itemList', { page: 1, size: 20, grouponPromotionId: promotionId });
      return Array.isArray(data?.records) ? data.records : undefined;
    }
    case 'pc-product-group': {
      const groups: any[] = Array.isArray(module.productGroups) ? module.productGroups : [];
      const query = productGroupTabQuery(groups[0], productGroupColumns(module));
      if (query === null) return undefined;
      const params = Object.fromEntries(new URLSearchParams(query).entries());
      const products = await fetchRecords('product/product/list', params);
      return products ? { products } : undefined;
    }
    case 'pc-recommend-product':
      return prefetchRecommend(module);
    case 'pc-home-hero':
      return prefetchHomeHero(module);
    case 'pc-category-nav':
    case 'pc-category-hot-nav': {
      const data: any = await serverGetOrNull('category/category/hot');
      const list = data?.records || (Array.isArray(data) ? data : undefined);
      return Array.isArray(list) ? list : undefined;
    }
    case 'pc-cat-product-simple':
      return prefetchProductList(catProductSimpleConfig(module), 4, module.shopId);
    case 'pc-cat-product-wide':
      return prefetchProductList(catProductWideConfig(module), 5, module.shopId);
    case 'pc-recommend-manual': {
      const config = recommendManualConfig(module);
      const params = recommendManualPageParams(config, 1);
      if (Number(params.size) <= 0) return undefined;
      return fetchRecords('product/product/list', params);
    }
    default:
      return undefined;
  }
}

const MODULE_COMPONENTS: Record<string, (props: { module: AnyRecord; initialData?: any }) => ReactNode> = {
  // 新链 20
  'pc-home-hero': HomeHero,
  'pc-home-quick-nav': QuickNav,
  'pc-category-nav': CategoryNav,
  'pc-category-nav3': CategoryNav3,
  'pc-banner2': Banner2,
  'pc-group-banner': GroupBanner,
  'pc-image-ad': ImageAd,
  'pc-image-nav': ImageNav,
  'pc-image-square-ad': ImageSquareAd,
  'pc-image-hotarea': ImageHotarea,
  'pc-title-ad': TitleAd,
  'pc-notice': Notice,
  'pc-divider': Divider,
  'pc-spacer': Spacer,
  'pc-home-coupon': Coupon,
  'pc-home-seckill': Seckill,
  'pc-home-groupon': Groupon,
  'pc-product': PcProduct,
  'pc-recommend-product': RecommendProduct,
  'pc-product-group': ProductGroup,
  // 原版独有迁新链 8
  'pc-banner-hero': BannerHero,
  'pc-cat-product-normal': CatProductNormal,
  'pc-cat-product-wide': CatProductWide,
  'pc-cat-product-simple': CatProductSimple,
  'pc-custom-ad1': CustomAd1,
  'pc-custom-ad2': CustomAd2,
  'pc-category-hot-nav': CategoryHotNav,
  'pc-recommend-manual': RecommendManual,
};

export const DECORATE_MODULE_TYPES = Object.keys(MODULE_COMPONENTS);

export default async function DecorateModule({ item }: { item: any }) {
  if (!item || item.isShow === false) return null;
  const type = String(item.type || '');
  const Component = MODULE_COMPONENTS[type];
  if (!Component) return null;
  const module = normalizeLegacyTitle(type, { ...(item.module || {}), label: item.label, frame: item.module?.frame });
  const initialData = await prefetchInitialData(type, module);
  return (
    <div className={`pc2dec-module pc2dec-module--${type}`}>
      <style href="pc2-decorate" precedence="default">
        {DECORATE_CSS}
      </style>
      <Component module={module} initialData={initialData} />
    </div>
  );
}
