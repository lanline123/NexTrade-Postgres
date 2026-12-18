'use client';

/**
 * pc-recommend-product（算法推荐）：title/titleName、products{productSelectType,
 * productIds,productCategoryId,productTag,productNumber,algorithm{enabled,
 * useCart/useHistory/usePurchased/useFavorite/useCohort/useHot,defaultRows,
 * maxRows,infiniteScroll}}、frame{columns 默认5,itemGap,边距/圆角/背景}、
 * showProductName/showProductPrice（===1 显示）。
 * 非算法：滚动分页每页 20，上限 maxNum（按 id 选=id 个数）。
 * 算法：行为种子→偏好分类权重，cohort/hot/分类流打分入池，按行揭示。
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiGet } from '@/lib/api';
import {
  DecModuleTitle,
  FormatPrice,
  buyProduct,
  cardGateCopy,
  productDetailHref,
  productSoldOut,
  px,
  resolveInquiryState,
  usePriceAccess,
  withInquiryParam,
  type ModuleProps,
  type ProductItem,
} from '../shared';

export const ALGO_SOURCE_WEIGHT = { purchased: 3, cart: 2, favorite: 2, history: 1 } as const;

export async function collectRecommendSignals(algo: Record<string, any>): Promise<{ seedIds: Set<number>; catWeight: Map<number, number> }> {
  const seedWeight = new Map<number, number>();
  const push = (id: unknown, weight: number) => {
    const n = Number(id);
    if (!n) return;
    seedWeight.set(n, Math.max(seedWeight.get(n) || 0, weight));
  };
  const jobs: Array<Promise<void>> = [];
  if (Number(algo.useCart ?? 1) === 1)
    jobs.push(
      (async () => {
        try {
          const data: any = await apiGet('cart/cart/list');
          const groups = Array.isArray(data?.cartList) ? data.cartList : [];
          for (const group of groups) {
            const items = group?.items || group?.list || group?.products || group?.cartItems || [];
            for (const item of items) push(item?.productId, ALGO_SOURCE_WEIGHT.cart);
          }
        } catch {
          /* 未登录/无购物车时跳过 */
        }
      })(),
    );
  if (Number(algo.useHistory ?? 1) === 1)
    jobs.push(
      (async () => {
        try {
          const data: any = await apiGet('user/user/historyProduct', { page: 1, size: 20 });
          const rows = Array.isArray(data) ? data : data?.records || [];
          rows.forEach((row: any, index: number) => push(row?.productId, ALGO_SOURCE_WEIGHT.history * Math.pow(0.95, index)));
        } catch {
          /* 跳过 */
        }
      })(),
    );
  if (Number(algo.usePurchased ?? 1) === 1)
    jobs.push(
      (async () => {
        try {
          const data: any = await apiGet('user/order/list', { page: 1, size: 10 });
          const rows = Array.isArray(data) ? data : data?.records || [];
          for (const row of rows) {
            const items = row?.items || row?.orderItems || row?.products || [];
            for (const item of items) push(item?.productId, ALGO_SOURCE_WEIGHT.purchased);
          }
        } catch {
          /* 跳过 */
        }
      })(),
    );
  if (Number(algo.useFavorite ?? 1) === 1)
    jobs.push(
      (async () => {
        try {
          const data: any = await apiGet('user/collectProduct/list', { page: 1, size: 20 });
          const rows = Array.isArray(data) ? data : data?.records || [];
          for (const row of rows) push(row?.productId, ALGO_SOURCE_WEIGHT.favorite);
        } catch {
          /* 跳过 */
        }
      })(),
    );
  await Promise.all(jobs);

  const catWeight = new Map<number, number>();
  const seedIds = [...seedWeight.keys()].slice(0, 24);
  if (seedIds.length) {
    try {
      const data: any = await apiGet('product/product/list', { ids: seedIds.join(','), page: 1, size: seedIds.length });
      const records = Array.isArray(data?.records) ? data.records : [];
      for (const item of records) {
        const cat = Number(item.categoryId);
        const weight = seedWeight.get(Number(item.productId)) || 0;
        if (cat && weight) catWeight.set(cat, (catWeight.get(cat) || 0) + weight);
      }
    } catch {
      /* 无分类权重时仅热门兜底 */
    }
  }
  return { seedIds: new Set(seedIds), catWeight };
}

export function RecommendProduct({ module, initialData }: ModuleProps) {
  const priceAccess = usePriceAccess();
  const frame = module.frame || {};
  const config = module.products || {};
  const columns = Number(frame.columns) > 0 ? Number(frame.columns) : 5;
  const itemGap = Number(frame.itemGap) >= 0 ? Number(frame.itemGap) : 16;
  const PAGE_SIZE = 20;
  const selectType = Number(config.productSelectType);
  const maxNum = selectType === 1 ? (Array.isArray(config.productIds) ? config.productIds.length : 0) : Math.max(0, px(config.productNumber, 0));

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
      const data: any = await apiGet('product/product/list', buildParams(targetPage, size));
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
            const data: any = await apiGet('common/recommend/cohortBuys', { page: stream.page, size: 24 });
            records = Array.isArray(data) ? data : data?.records || [];
          } else if (stream.kind === 'hot') {
            const data: any = await apiGet('common/recommend/guessLike', { page: stream.page, size: 24, sortField: 'sales' });
            records = Array.isArray(data) ? data : data?.records || [];
          } else {
            const params: Record<string, unknown> = { page: stream.page, size: 24 };
            if (stream.categoryId) params.categoryId = stream.categoryId;
            const data: any = await apiGet('product/product/list', params);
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
          const catWeight = item.categoryId ? algoCatWeightRef.current.get(Number(item.categoryId)) || 0 : 0;
          const sales = Number(item.virtualSales ?? item.sales ?? 0) || 0;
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
      }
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
        replaceOnRevealRef.current = true;
        void initAlgo();
      } else {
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
  };

  const buyText = (type: unknown): string => {
    const n = Number(type ?? 1);
    if (n === 1) return '加入购物车';
    if (n === 5 || n === 6) return '立即预约';
    return '立即购买';
  };

  const rawTitle = module.title;
  const legacyName = typeof module.titleName === 'string' ? module.titleName.trim() : '';
  const titleObj: Record<string, any> = rawTitle && typeof rawTitle === 'object' ? rawTitle : legacyName ? { showTitle: 1, titleText: legacyName } : {};
  const showName = Number(module.showProductName ?? 1) === 1;
  const showPrice = Number(module.showProductPrice ?? 1) === 1;

  return (
    <div className="pc2dec-recommend" style={cssVars}>
      <DecModuleTitle title={titleObj} />
      <div className="pc2dec-recommend__list" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: `${itemGap}px` }}>
        {products.map((product, index) => {
          const gate = cardGateCopy(product, product.productPrice, priceAccess, false);
          return (
            <div className="pc2dec-recommend__card" key={product.productSn || product.productId || index}>
              <div className="pc2dec-recommend__pic">
                <Link href={productDetailHref(product)} target="_blank">
                  <img src={product.picUrl || product.picThumb || ''} alt={product.productName || ''} loading="lazy" />
                </Link>
              </div>
              {showName ? (
                <div className="pc2dec-recommend__name">
                  <Link href={productDetailHref(product)} target="_blank">
                    {Number(product.deliveryMode) === 2 && Number(product.deliveryType) === 1 ? <span className="pc2dec-recommend__tag">周期购</span> : null}
                    {Number(product.deliveryMode) === 2 && Number(product.deliveryType) === 2 ? <span className="pc2dec-recommend__tag">次卡兑换</span> : null}
                    {product.productName}
                  </Link>
                </div>
              ) : null}
              {showPrice ? (
                <div className="pc2dec-recommend__price">
                  {resolveInquiryState(product) === 'all' ? (
                    '询价'
                  ) : gate ? (
                    gate.text
                  ) : resolveInquiryState(product) === 'partial' ? (
                    <>
                      {/* 整数随 22px 价格字号，小数/后缀/「起」固定 14px/400（同商品分组） */}
                      <FormatPrice value={product.minPricedPrice ?? product.productPrice} suffix=" 起" />
                      <span className="pc2dec-inquiry-note">部分型号询价</span>
                    </>
                  ) : (
                    <FormatPrice value={product.productPrice} />
                  )}
                </div>
              ) : null}
              <div className="pc2dec-recommend__operate">
                <Link className="pc2dec-recommend__detail" href={productDetailHref(product)} target="_blank">
                  查看详情
                </Link>
                {resolveInquiryState(product) === 'all' ? (
                  <Link className="pc2dec-recommend__buy" href={withInquiryParam(productDetailHref(product))} target="_blank">
                    询价
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={`pc2dec-recommend__buy${productSoldOut(product) ? ' is-disabled' : ''}`}
                    onClick={() => void buyProduct(product, { isQuick: Number(product.productType ?? 1) !== 1 ? 1 : 0 })}
                  >
                    {buyText(product.productType)}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div ref={sentinelRef}>
        {loading ? <div className="pc2dec-recommend__loading">加载中…</div> : null}
        {noMore && products.length > 0 ? <div className="pc2dec-recommend__end">没有更多喽~</div> : null}
      </div>
    </div>
  );
}
