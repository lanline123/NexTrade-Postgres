'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiGet, apiPost } from '@/lib/client-api';
import { resolveInquiryState, withInquiryParam } from '@/lib/inquiry';
import { cardGateCopy, hasAccessToken, usePriceAccess } from '@/lib/price-gate';
import { useTranslation } from 'react-i18next';
import { CardPriceText, DecModuleTitle, buyProduct, chunk, normalizeLegacyTitle, productDetailHref, productSoldOut, px } from './shared';
import type { ModuleProps, ProductItem } from './shared';

export const ALGO_SOURCE_WEIGHT = { purchased: 3, cart: 2, favorite: 2, history: 1 } as const;

/**
 * 智能推荐（千人千面）信号采集：从购物车 / 浏览记录 / 已购订单 / 收藏四类行为取种子商品，
 * 再用商品列表接口把种子换算成「偏好分类 → 权重」。任一来源未登录或失败都静默跳过；
 * 全部为空时分类权重为空集，前台仅走热门兜底流。
 */

export async function collectRecommendSignals(algo: Record<string, any>): Promise<{ seedIds: Set<number>; catWeight: Map<number, number> }> {
  const seedWeight = new Map<number, number>();
  const push = (id: unknown, weight: number) => {
    const n = Number(id);
    if (!n) return;
    seedWeight.set(n, Math.max(seedWeight.get(n) || 0, weight));
  };
  const jobs: Array<Promise<void>> = [];
  if (Number(algo.useCart ?? 1) === 1) jobs.push((async () => {
    try {
      const data: any = await apiGet<any>('cart/cart/list');
      const groups = Array.isArray(data?.cartList) ? data.cartList : [];
      for (const group of groups) {
        const items = group?.items || group?.list || group?.products || group?.cartItems || [];
        for (const item of items) push(item?.productId, ALGO_SOURCE_WEIGHT.cart);
      }
    } catch { /* 未登录/无购物车时跳过 */ }
  })());
  if (Number(algo.useHistory ?? 1) === 1) jobs.push((async () => {
    try {
      const data: any = await apiGet<any>('user/user/historyProduct', { page: 1, size: 20 });
      const rows = Array.isArray(data) ? data : (data?.records || []);
      rows.forEach((row: any, index: number) => push(row?.productId, ALGO_SOURCE_WEIGHT.history * Math.pow(0.95, index)));
    } catch { /* 跳过 */ }
  })());
  if (Number(algo.usePurchased ?? 1) === 1) jobs.push((async () => {
    try {
      const data: any = await apiGet<any>('user/order/list', { page: 1, size: 10 });
      const rows = Array.isArray(data) ? data : (data?.records || []);
      for (const row of rows) {
        const items = row?.items || row?.orderItems || row?.products || [];
        for (const item of items) push(item?.productId, ALGO_SOURCE_WEIGHT.purchased);
      }
    } catch { /* 跳过 */ }
  })());
  if (Number(algo.useFavorite ?? 1) === 1) jobs.push((async () => {
    try {
      const data: any = await apiGet<any>('user/collectProduct/list', { page: 1, size: 20 });
      const rows = Array.isArray(data) ? data : (data?.records || []);
      for (const row of rows) push(row?.productId, ALGO_SOURCE_WEIGHT.favorite);
    } catch { /* 跳过 */ }
  })());
  await Promise.all(jobs);

  const catWeight = new Map<number, number>();
  const seedIds = [...seedWeight.keys()].slice(0, 24);
  if (seedIds.length) {
    try {
      const data = await apiGet<{ records?: ProductItem[] }>('product/product/list', { ids: seedIds.join(','), page: 1, size: seedIds.length });
      const records = Array.isArray(data?.records) ? data.records : [];
      for (const item of records) {
        const cat = Number(item.categoryId);
        const weight = seedWeight.get(Number(item.productId)) || 0;
        if (cat && weight) catWeight.set(cat, (catWeight.get(cat) || 0) + weight);
      }
    } catch { /* 无分类权重时仅热门兜底 */ }
  }
  return { seedIds: new Set(seedIds), catWeight };
}

/** PcRecommendProduct.vue：titleName、products{productSelectType,productIds,productCategoryId,
 * productTag,productNumber}、frame{columns 默认5,itemGap,boxPadding,boxPaddingTop,boxPaddingBottom,
 * boxRadius,backgroundColor}；滚动分页（本实现按 productNumber 一次取满，见报告）。 */

export function RecommendProduct({ module, initialData }: ModuleProps) {
    const { t } = useTranslation();
  const priceAccess = usePriceAccess();
  const frame = module.frame || {};
  const config = module.products || {};
  const columns = Number(frame.columns) > 0 ? Number(frame.columns) : 5;
  const itemGap = Number(frame.itemGap) >= 0 ? Number(frame.itemGap) : 16;
  const PAGE_SIZE = 20;
  const selectType = Number(config.productSelectType);
  const maxNum = selectType === 1
    ? (Array.isArray(config.productIds) ? config.productIds.length : 0)
    : Math.max(0, px(config.productNumber, 0));

  // —— 智能推荐（千人千面）：编辑器「算法设置」开启后接管取数（见 collectRecommendSignals） ——
  const algo = (config.algorithm || {}) as Record<string, any>;
  const algoEnabled = Number(algo.enabled) === 1;
  const algoRows = Math.min(20, Math.max(1, Number(algo.defaultRows) || 2));
  const algoMaxRows = Math.min(100, Math.max(1, Number(algo.maxRows) || 10));
  const algoInfinite = Number(algo.infiniteScroll) === 1;
  const algoCap = algoInfinite ? Number.MAX_SAFE_INTEGER : columns * algoMaxRows;
  const algoChunk = columns * algoRows;
  const algoPoolRef = useRef<ProductItem[]>([]);
  const algoSeenRef = useRef<Set<number>>(new Set());
  const algoCatWeightRef = useRef<Map<number, number>>(new Map());
  const algoStreamsRef = useRef<Array<{ categoryId?: number; kind?: 'hot' | 'cohort'; page: number; done: boolean }>>([]);
  const algoShownRef = useRef(0);
  // 服务端注水首屏（匿名口径）：首个 effect 不清空已渲染商品，个性化刷新原地整体替换
  const seededOnceRef = useRef(initialData !== undefined);
  const replaceOnRevealRef = useRef(false);

  const [products, setProducts] = useState<ProductItem[]>(() => initialData?.products ?? []);
  const [loading, setLoading] = useState(false);
  const [noMore, setNoMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef(false);
  const noMoreRef = useRef(false);
  const countRef = useRef(0);
  const pageRef = useRef(1);

  const buildParams = (pageNo: number, size: number): Record<string, unknown> => {
    const params: Record<string, unknown> = { page: pageNo, size };
    if (selectType === 1) {
      const ids = Array.isArray(config.productIds) ? config.productIds : [];
      params.ids = ids.join(',');
    } else if (selectType === 2) {
      params.categoryId = config.productCategoryId;
    } else if (selectType === 3) {
      params.introType = config.productTag;
    }
    return params;
  };

  const requestPage = async (targetPage: number): Promise<void> => {
    if (loadingRef.current || noMoreRef.current) return;
    const remaining = maxNum - countRef.current;
    if (remaining <= 0) {
      noMoreRef.current = true;
      setNoMore(true);
      return;
    }
    const size = Math.min(PAGE_SIZE, remaining);
    loadingRef.current = true;
    setLoading(true);
    try {
      const data = await apiGet<{ records?: ProductItem[] }>('product/product/list', buildParams(targetPage, size));
      const records = Array.isArray(data?.records) ? data.records : [];
      setProducts((previous) => (targetPage === 1 ? records : [...previous, ...records]));
      countRef.current = targetPage === 1 ? records.length : countRef.current + records.length;
      if (records.length < size || countRef.current >= maxNum) {
        noMoreRef.current = true;
        setNoMore(true);
      }
      pageRef.current = targetPage;
    } catch {
      noMoreRef.current = true;
      setNoMore(true);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  /** 智能推荐补货：依次推进各偏好分类流 + 热门兜底流，按「分类权重×100 + 销量」打分入池 */
  const algoFetchMore = async (): Promise<number> => {
    let added = 0;
    for (let round = 0; round < 3 && added < algoChunk; round++) {
      let progressed = false;
      for (const stream of algoStreamsRef.current) {
        if (stream.done) continue;
        progressed = true;
        let records: ProductItem[] = [];
        try {
          if (stream.kind === 'cohort') {
            // 相似用户流：后端 cohortBuys（协同过滤聚合榜，裸数组返回）；
            // 后端未发版前该接口 404，catch 后本流直接结束，不影响其他流。
            const data = await apiGet<any>('common/recommend/cohortBuys', { page: stream.page, size: 24 });
            records = Array.isArray(data) ? data : (data?.records || []);
          } else if (stream.kind === 'hot') {
            // 热销流：服务端按 virtual_sales 降序（common/recommend/guessLike sortField=sales，裸数组返回）
            const data = await apiGet<any>('common/recommend/guessLike', { page: stream.page, size: 24, sortField: 'sales' });
            records = Array.isArray(data) ? data : (data?.records || []);
          } else {
            const params: Record<string, unknown> = { page: stream.page, size: 24 };
            if (stream.categoryId) params.categoryId = stream.categoryId;
            const data = await apiGet<{ records?: ProductItem[] }>('product/product/list', params);
            records = Array.isArray(data?.records) ? data.records : [];
          }
        } catch {
          records = [];
        }
        if (records.length < 24) stream.done = true;
        stream.page += 1;
        const batch: Array<{ item: ProductItem; score: number }> = [];
        for (const item of records) {
          const id = Number(item.productId);
          if (!id || algoSeenRef.current.has(id)) continue;
          algoSeenRef.current.add(id);
          const catWeight = item.categoryId ? (algoCatWeightRef.current.get(Number(item.categoryId)) || 0) : 0;
          const sales = Number(item.virtualSales ?? item.sales ?? 0) || 0;
          // 相关性（分类权重）> 相似用户加成（60）> 热销加成（30）> 普通兜底，同级再比销量
          const streamBonus = stream.kind === 'cohort' ? 60 : stream.kind === 'hot' ? 30 : 0;
          batch.push({ item, score: catWeight * 100 + streamBonus + Math.min(sales, 500) / 10 });
        }
        batch.sort((a, b) => b.score - a.score);
        for (const entry of batch) {
          algoPoolRef.current.push(entry.item);
          added++;
        }
        if (added >= algoChunk) break;
      }
      if (!progressed) break;
    }
    return added;
  };

  /** 从候选池揭示下一段（一"屏" = 默认行数 × 列数），受最多行数上限约束（无限模式无上限） */
  const algoReveal = (): boolean => {
    const remain = algoCap - algoShownRef.current;
    if (remain <= 0) {
      noMoreRef.current = true;
      setNoMore(true);
      return false;
    }
    const take = algoPoolRef.current.splice(0, Math.min(algoChunk, remain));
    if (!take.length) return false;
    algoShownRef.current += take.length;
    setProducts((previous) => {
      // 注水首屏的第一次揭示：整体替换匿名首屏为个性化结果（不追加、也不先清空，区域不塌陷）
      if (replaceOnRevealRef.current) {
        replaceOnRevealRef.current = false;
        return take;
      }
      return [...previous, ...take];
    });
    if (algoShownRef.current >= algoCap) {
      noMoreRef.current = true;
      setNoMore(true);
    }
    return true;
  };

  const loadNextAlgo = async (): Promise<void> => {
    if (loadingRef.current || noMoreRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      /* 补满整批再揭示：池中不足一整批（chunk）时先循环补货，凑满才揭示；
         补货新增 0（货源耗尽）时才揭示池中零头尾批，池空则置 noMore。
         避免池里剩几张零头就先揭示、转圈补货后再补一截的乱批（如 12+1、+17）。 */
      for (let round = 0; round < 6; round++) {
        const remain = algoCap - algoShownRef.current;
        if (remain <= 0) {
          noMoreRef.current = true;
          setNoMore(true);
          return;
        }
        const want = Math.min(algoChunk, remain);
        if (algoPoolRef.current.length >= want) {
          algoReveal();
          return;
        }
        const added = await algoFetchMore();
        if (added === 0) {
          if (algoPoolRef.current.length > 0) algoReveal();
          else {
            noMoreRef.current = true;
            setNoMore(true);
          }
          return;
        }
        // added > 0 但仍不足整批：继续下一轮补货（上限 6 轮防死循环）
      }
      // 补货轮次用尽仍不足整批：揭示池中现有量，避免无限转圈
      if (algoPoolRef.current.length > 0) algoReveal();
      else {
        noMoreRef.current = true;
        setNoMore(true);
      }
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  const initAlgo = async (): Promise<void> => {
    loadingRef.current = true;
    setLoading(true);
    try {
      const { seedIds, catWeight } = await collectRecommendSignals(algo);
      algoSeenRef.current = new Set(seedIds);
      algoCatWeightRef.current = catWeight;
      const topCats = [...catWeight.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([categoryId]) => categoryId);
      const streams: Array<{ categoryId?: number; kind?: 'hot' | 'cohort'; page: number; done: boolean }> = topCats.map((categoryId) => ({ categoryId, page: 1, done: false }));
      if (Number(algo.useCohort ?? 1) === 1) streams.push({ kind: 'cohort', page: 1, done: false });
      if (Number(algo.useHot ?? 1) === 1) streams.push({ kind: 'hot', page: 1, done: false });
      streams.push({ categoryId: undefined, page: 1, done: false });
      algoStreamsRef.current = streams;
      await algoFetchMore();
      if (!algoReveal()) {
        noMoreRef.current = true;
        setNoMore(true);
      }
    } catch {
      noMoreRef.current = true;
      setNoMore(true);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    products.length; // 保持 lint 关闭时的显式引用
    const seeded = seededOnceRef.current;
    seededOnceRef.current = false;
    if (!seeded) setProducts([]);
    setNoMore(false);
    loadingRef.current = false;
    noMoreRef.current = false;
    countRef.current = 0;
    pageRef.current = 1;
    algoPoolRef.current = [];
    algoSeenRef.current = new Set();
    algoCatWeightRef.current = new Map();
    algoStreamsRef.current = [];
    algoShownRef.current = 0;
    if (seeded) {
      if (algoEnabled) {
        // 注水为匿名默认流：SSR 商品原地保留展示，个性化 init 的第一次揭示整体替换
        replaceOnRevealRef.current = true;
        void initAlgo();
      } else {
        // 注水即非智能模式的第 1 页结果：同步分页游标，后续滚动从第 2 页继续
        const seededList: ProductItem[] = Array.isArray(initialData?.products) ? initialData.products : [];
        countRef.current = seededList.length;
        const size = Math.min(PAGE_SIZE, maxNum);
        if (seededList.length < size || countRef.current >= maxNum) {
          noMoreRef.current = true;
          setNoMore(true);
        }
      }
      return;
    }
    if (algoEnabled) void initAlgo();
    else void requestPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(config)]);

  const requestRef = useRef(requestPage);
  requestRef.current = algoEnabled ? loadNextAlgo : requestPage;

  useEffect(() => {
    /* 触发闩锁：一轮加载被触发后闩锁关闭，关闭期间的滚动事件不再触发加载；
       重新武装条件——哨兵被观测到离开触发区（触发条件为假）一次，
       或新的滚动事件里 scrollY 相对上次触发时变化 ≥ 40px。
       防止一次滚动（惯性滚动/连续事件）在哨兵仍停留在触发区时链式连发多轮加载。
       算法模式（loadNextAlgo）与普通分页（requestPage）共用同一道闸（requestRef）。 */
    let latched = false;
    let latchedScrollY = 0;
    const onScroll = () => {
      const element = sentinelRef.current;
      if (!element) return;
      const inZone = window.scrollY + window.innerHeight >= element.offsetTop + 20;
      if (!inZone) {
        latched = false;
        return;
      }
      if (latched) {
        if (Math.abs(window.scrollY - latchedScrollY) >= 40) latched = false;
        else return;
      }
      latched = true;
      latchedScrollY = window.scrollY;
      void requestRef.current(pageRef.current + 1);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-bg-color': frame.backgroundColor || 'transparent',
    '--dec-item-gap': `${itemGap}px`,
    '--dec-columns': String(columns),
  };

  // 旧 utils/getBuyText（B2B 分支不涉及 C 端海外版）：1=加入购物车，5/6=立即预约，其余=立即购买
  const buyText = (type: unknown): string => {
    const n = Number(type ?? 1);
    if (n === 1) return '加入购物车';
    if (n === 5 || n === 6) return '立即预约';
    return '立即购买';
  };

  // 标题：只保留一条渲染路径 —— 走共享标题设置块（DecModuleTitle，与 admin 预览逐字段同构）。
  // 老数据只有 titleName、没有 title 对象时，先由 normalizeLegacyTitle 搬进契约；此处再兜一层，
  // 兼容不经 normalize 的调用方（如店铺装修 ShopHomepageClient），不再保留写死的 <h3> 双轨。
  const rawTitle = (module as any).title;
  const legacyName = typeof module.titleName === 'string' ? module.titleName.trim() : '';
  const titleObj: Record<string, any> = rawTitle && typeof rawTitle === 'object'
    ? rawTitle
    : legacyName
      ? { showTitle: 1, titleText: legacyName }
      : {};
// 商品内容开关（老数据缺省 = 显示，保持原行为）
const showName = Number((module as any).showProductName ?? 1) === 1;
const showPrice = Number((module as any).showProductPrice ?? 1) === 1;

  return (
    <div className="dec-recommend-product" style={cssVars}>
      <DecModuleTitle title={titleObj} />
      <div className="dec-recommend-product__list" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: `${itemGap}px` }}>
        {products.map((product, index) => (
          <div className="dec-recommend-product__item" key={product.productSn || product.productId || index}>
            <div className="dec-recommend-product__card">
              <div className="dec-recommend-product__flip">
                <div className="dec-recommend-product__pic">
                  <Link className="dec-recommend-product__pic-link" href={productDetailHref(product)} target="_blank">
                    <img src={product.picUrl || product.picThumb || ''} alt={product.productName || ''} loading="lazy" />
                  </Link>
                </div>
                {showName ? (
                  <div className="dec-recommend-product__name">
                    <Link href={productDetailHref(product)} target="_blank">
                      {Number((product as any).deliveryMode) === 2 && Number((product as any).deliveryType) === 1 ? (
                        <span className="dec-recommend-product__tag">{t('周期购')}</span>
                      ) : null}
                      {Number((product as any).deliveryMode) === 2 && Number((product as any).deliveryType) === 2 ? (
                        <span className="dec-recommend-product__tag">{t('次卡兑换')}</span>
                      ) : null}
                      {product.productName}
                    </Link>
                  </div>
                ) : null}
                {showPrice ? (
                  <div className="dec-recommend-product__price">
                    {resolveInquiryState(product) === 'all'
                      ? '询价'
                      : cardGateCopy(product as any, product.productPrice, priceAccess, false)
                        ? cardGateCopy(product as any, product.productPrice, priceAccess, false)?.text
                        : resolveInquiryState(product) === 'partial'
                          ? (
                            <>
                              {/* 价格对齐商品分组：￥/整数沿用 util/num（20px），小数/万/起固定 14px/400 */}
                              <CardPriceText value={product.minPricedPrice ?? product.productPrice} extraSuffix=" 起" symbolClassName="util" integerClassName="num" decClassName="decimals" />
                              <span className="dec-recommend-product__inquiry-note">部分型号询价</span>
                            </>
                          )
                          : (
                            <CardPriceText value={product.productPrice} symbolClassName="util" integerClassName="num" decClassName="decimals" />
                          )}
                  </div>
                ) : null}
              </div>
              <div className="dec-recommend-product__operate">
                <Link className="dec-recommend-product__detail" href={productDetailHref(product)} target="_blank">{t('查看详情')}</Link>
                {resolveInquiryState(product) === 'all' ? (
                  /* 全询价：购买按钮换「询价」，跳详情页自动打开留资表单 */
                  <Link className="dec-recommend-product__buy" href={withInquiryParam(productDetailHref(product))} target="_blank">
                    询价
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={`dec-recommend-product__buy${productSoldOut(product) ? ' is-disabled' : ''}`}
                    onClick={() => void buyProduct(product, { isQuick: Number((product as any).productType ?? 1) !== 1 ? 1 : 0 })}
                  >
                    {buyText((product as any).productType)}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div ref={sentinelRef}>
        {loading ? (
          <div className="dec-recommend-product__loading"><div className="gif-loading" /></div>
        ) : null}
        {noMore && products.length > 0 ? <div className="dec-recommend-product__end">{t('没有更多喽~')}</div> : null}
      </div>
    </div>
  );
}

/** PcProductGroup.vue：productGroups[]{title,titlePic,sourceType,productGroupId,productList}、
 * groupTitle.showTitle、showProductName/showSales/showProductPrice/crossedOutPrice、
 * productCardStyle/listStyle、cardPadding/cardRadius、productColor{titleColor,priceColor,backgroundColor,
 * infoLeftRightPadding}、moduleStyle{boxPadding,boxPaddingTop,boxPaddingBottom,backgroundColor}、
 * contentStyle{paddingTop,paddingBottom,paddingLeftRight,boxRadius,backgroundColor}、buyBtnStyle.showBtn。 */
