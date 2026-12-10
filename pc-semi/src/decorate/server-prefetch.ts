/**
 * 装修页服务端首屏预取（SSR 注水）。
 *
 * 背景：pc-semi 的「商品 / 秒杀 / 拼团 / 优惠券 / 推荐 / 商品分组 / 通栏类目」等模块
 * 原本只在浏览器挂载后 fetch 首屏数据，服务端 HTML 只有模块壳与标题，卡片随后
 * 才出现并伴随高度塌陷。本文件在服务端渲染前，按与客户端 hook **完全相同的
 * 初始查询参数**（参数构建共用 ./prefetch-shared）把首屏数据取回，挂到
 * DecorateModule.__initialData 上随页面下发；客户端组件首屏直接用它渲染。
 *
 * 边界：
 * - 只取**匿名口径**数据：不转发 cookie / 登录态。含个人口径的模块在客户端
 *   挂载后仍会按原逻辑刷新（优惠券静默刷新领取状态；推荐的个性化流原地替换
 *   匿名首屏），视觉与数据口径与改造前一致，只是首屏不再空白。
 * - 任何一步失败 / 为空都返回 undefined（不挂 __initialData），客户端自动回落
 *   到原有取数路径，行为不比改造前差。
 *
 * HP-01 分层与缓存（阶段二）：
 * - 预取按「首屏关键模块阻塞、其余非阻塞」分层：调用方经 isCritical 判定
 *   （首页口径 = 通栏模块 + 首个内容模块），只有关键模块的预取会阻塞 SSR
 *   返回；非关键模块的预取在后台继续，结果写入模块级缓存，本次渲染不注水、
 *   客户端按既有路径取数，后续请求命中缓存时直接注水。
 * - 匿名预取结果按模块（type + 配置）做短时跨请求缓存（30s）：数据全部是
 *   匿名公共口径（商品/优惠券/秒杀等），不含任何用户个性化字段，可跨访客
 *   共享；缓存键不含请求信息，个性化数据严禁进入（本文件不读 cookie/headers）。
 * - 全部预取 fetch 经统一并发闸（上限 4），不再无限制并发打后端。
 *
 * HP-CLS 修正（阶段六复测回流定性后）：分层后发现——模块缓存未命中/过期时，
 * 非关键模块本次不注水、走客户端取数，其临时态高度（pc-product 仅标题约
 * 62px、pc-product-group 按取数上限渲染的骨架约 1311px）与数据态高度
 * （420–764px / 510px）严重不一致，数据到达（约 1.3–2s）时整段高度跳变，
 * 热访问间歇产生 0.27–0.57 的 CLS（注水命中时为 0）。故非关键模块改为
 * 「宽限等待」：条目未就绪时最多再等 NONCRITICAL_GRACE_MS，宽限内就绪
 * 照常注水；只有后端慢到超宽限（或预取失败）才回落客户端取数。TTFB 的
 * 额外成本被宽限封顶，分层防慢后端拖垮 SSR 的初衷保留。
 */
import type { DecorateModule } from './types';
import { CONTRACT_ADAPTERS } from './components/contract';
import {
  apiQueryString,
  buildDecorateProductListQuery,
  contractRecommendMaxNum,
  contractRecommendPageParams,
  heroAllProductsQuery,
  heroGroupProductsQuery,
  productGroupColumns,
  productGroupTabQuery,
  pxNum,
  recommendPageParams,
} from './prefetch-shared';

const SERVER_API_BASE = process.env.PC_API_BASE || 'https://battery.recy.cc';
const FETCH_TIMEOUT_MS = 3000;

/** 预取 fetch 并发上限（HP-01）：关键与后台预取共用同一道闸。 */
const MAX_CONCURRENT_FETCHES = 4;
let activeFetches = 0;
const fetchWaiters: Array<() => void> = [];

/** 信号量：满额时排队；释放时把名额直接移交队首等待者（计数不变，避免抢占超额）。 */
async function withFetchSlot<T>(run: () => Promise<T>): Promise<T> {
  if (activeFetches >= MAX_CONCURRENT_FETCHES) {
    await new Promise<void>((resolve) => fetchWaiters.push(resolve));
  } else {
    activeFetches += 1;
  }
  try {
    return await run();
  } finally {
    const next = fetchWaiters.shift();
    if (next) next();
    else activeFetches -= 1;
  }
}

type AnyRecord = Record<string, any>;

/** 服务端取数：与客户端 apiGet 的 readData 同口径拆信封（裸数组接口原样返回）；异常返回 null */
async function fetchData(path: string): Promise<any> {
  return withFetchSlot(async () => {
    try {
      const response = await fetch(`${SERVER_API_BASE}/api/${path}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const json: any = await response.json().catch(() => null);
      if (!json || typeof json !== 'object') return null;
      if ('code' in json && Number(json.code) !== 0) return null;
      if ('data' in json && json.data !== undefined) return json.data;
      return json;
    } catch {
      return null;
    }
  });
}

/** 原始 fetch（不拆信封）：getCatFloor 的 icoDefinedCss 在信封顶层/ data 层都有可能出现 */
async function fetchRawJson(path: string): Promise<any> {
  return withFetchSlot(async () => {
    try {
      const response = await fetch(`${SERVER_API_BASE}/api/${path}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      return await response.json().catch(() => null);
    } catch {
      return null;
    }
  });
}

/** product/list 首屏（与 useDecorateProductList 同一构建器）；null ⇔ 客户端本就不取数 */
async function prefetchProductList(
  config: AnyRecord,
  columns: number,
  shopId: unknown,
): Promise<ProductItemLike[] | undefined> {
  const query = buildDecorateProductListQuery(config, columns, shopId);
  if (query === null) return undefined;
  const data = await fetchData(`product/product/list?${query}`);
  if (data == null) return undefined;
  const records = (data as AnyRecord)?.records || data;
  return Array.isArray(records) ? records : undefined;
}

type ProductItemLike = AnyRecord;

/* ---------------- 各模块的预取口径（与 modules.tsx 客户端实现逐项对齐） ---------------- */

/** 商品（pc-product）/ 契约 Product / 分类商品简版·宽版：共享 hook 口径 */
async function prefetchViaProductHook(
  config: AnyRecord,
  columns: number,
  shopId: unknown,
): Promise<ProductItemLike[] | undefined> {
  return prefetchProductList(config || {}, columns, shopId);
}

/** 优惠券（pc-home-coupon）：home/home/getCoupon 无参，取 data（数组或 records），截前 4 */
async function prefetchCoupon(): Promise<any[] | undefined> {
  const data = await fetchData('home/home/getCoupon');
  if (data == null) return undefined;
  const list = Array.isArray(data) ? data : ((data as AnyRecord)?.records ?? []);
  return Array.isArray(list) ? list.slice(0, 4) : undefined;
}

/** 秒杀（pc-home-seckill）：getSeckill?page=1&size=10，严格 records 口径 */
async function prefetchSeckill(): Promise<any[] | undefined> {
  const data = await fetchData('home/home/getSeckill?page=1&size=10');
  if (data == null) return undefined;
  const records = (data as AnyRecord)?.records;
  return Array.isArray(records) ? records : undefined;
}

/** 拼团（pc-home-groupon）：无 promotionId 时客户端本就渲染为空；有则取 itemList 第 1 页 20 条 */
async function prefetchGroupon(module: AnyRecord): Promise<any[] | undefined> {
  const promotionId = module?.grouponActivityItem?.grouponPromotionId
    ? String(module.grouponActivityItem.grouponPromotionId)
    : '';
  if (!promotionId) return [];
  const data = await fetchData(
    `promotion/groupon/itemList?page=1&size=20&grouponPromotionId=${encodeURIComponent(promotionId)}`,
  );
  if (data == null) return undefined;
  const records = (data as AnyRecord)?.records;
  return Array.isArray(records) ? records : undefined;
}

/** 商品分组（pc-product-group）：只预取默认签（groups[0]），切签仍走客户端 */
async function prefetchProductGroup(module: AnyRecord): Promise<{ products: ProductItemLike[] } | undefined> {
  const groups: AnyRecord[] = Array.isArray(module.productGroups) ? module.productGroups : [];
  const group = groups[0];
  if (!group) return undefined;
  const columns = productGroupColumns(module);
  const query = productGroupTabQuery(group, columns);
  if (query === null) {
    // ids 分支且清单为空：客户端直接用清单兜底（空数组），无请求
    const fromList: AnyRecord[] = Array.isArray(group.productList) ? group.productList : [];
    return { products: fromList };
  }
  const data = await fetchData(`product/product/list?${query}`);
  if (data == null) {
    // ids 分支客户端在取数失败时回落清单商品；分组分支失败则保持空白（回落客户端重试）
    if (group.sourceType === 'productGroup' && group.productGroupId) return undefined;
    const fromList: AnyRecord[] = Array.isArray(group.productList) ? group.productList : [];
    return { products: fromList };
  }
  const records = (data as AnyRecord)?.records || data;
  return { products: Array.isArray(records) ? records : [] };
}

/**
 * 推荐（pc-recommend-product / 契约 RecommendProduct 同组件）：
 * - 非智能模式：与客户端 requestPage(1) 完全相同的参数取第 1 页；
 * - 智能模式：匿名复刻客户端 initAlgo 的首屏——无登录信号 ⇒ 无种子分类流，
 *   并发拉 cohort → hot → 普通兜底三条流（各第 1 页 24 条），再按客户端同一
 *   顺序与去重 / 打分 / 排序规则入池，揭示首个 algoChunk 条作为匿名默认流。
 *   登录用户的个性化结果由客户端挂载后 initAlgo 原地替换。
 */
async function prefetchRecommend(module: AnyRecord): Promise<{ products: ProductItemLike[]; algo: boolean } | undefined> {
  const frame = module.frame || {};
  const config = module.products || {};
  const columns = Number(frame.columns) > 0 ? Number(frame.columns) : 5;
  const algo = (config.algorithm || {}) as AnyRecord;

  if (Number(algo.enabled) !== 1) {
    // 与客户端 requestPage(1) 同口径：第 1 页 size = min(20, maxNum)，maxNum<=0 时不取数
    const selectType = Number(config.productSelectType);
    const maxNum = selectType === 1
      ? (Array.isArray(config.productIds) ? config.productIds.length : 0)
      : Math.max(0, pxNum(config.productNumber, 0));
    if (maxNum <= 0) return { products: [], algo: false };
    const params = recommendPageParams(config, 1, Math.min(20, maxNum));
    const data = await fetchData(`product/product/list?${apiQueryString(params)}`);
    if (data == null) return undefined;
    const records = (data as AnyRecord)?.records;
    return { products: Array.isArray(records) ? records : [], algo: false };
  }

  const algoRows = Math.min(20, Math.max(1, Number(algo.defaultRows) || 2));
  const algoChunk = columns * algoRows;
  const seen = new Set<number>();
  const pool: ProductItemLike[] = [];
  const streams: Array<{ kind?: 'cohort' | 'hot' }> = [];
  if (Number(algo.useCohort ?? 1) === 1) streams.push({ kind: 'cohort' });
  if (Number(algo.useHot ?? 1) === 1) streams.push({ kind: 'hot' });
  streams.push({});

  // HP-01：三条流改并发拉取（经统一并发闸），此前串行依次拉取、单模块最坏
  // 约 9s 且 await 在整页关键路径上。合并 / 去重 / 打分仍严格按
  // cohort → hot → 普通的原顺序逐流执行，最终入池结果与串行口径一致。
  const streamRecords = await Promise.all(
    streams.map(async (stream): Promise<ProductItemLike[]> => {
      if (stream.kind === 'cohort') {
        const data = await fetchData('common/recommend/cohortBuys?page=1&size=24');
        return Array.isArray(data) ? data : (data?.records || []);
      }
      if (stream.kind === 'hot') {
        const data = await fetchData('common/recommend/guessLike?page=1&size=24&sortField=sales');
        return Array.isArray(data) ? data : (data?.records || []);
      }
      const data = await fetchData('product/product/list?page=1&size=24');
      return Array.isArray(data?.records) ? data.records : [];
    }),
  );

  for (let streamIndex = 0; streamIndex < streams.length; streamIndex += 1) {
    const stream = streams[streamIndex];
    const records: ProductItemLike[] = streamRecords[streamIndex];
    const batch: Array<{ item: ProductItemLike; score: number }> = [];
    for (const item of Array.isArray(records) ? records : []) {
      const id = Number(item.productId);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const sales = Number(item.virtualSales ?? item.sales ?? 0) || 0;
      // 匿名无分类权重：cohort +60 / hot +30 / 普通 +0，再加销量分（与客户端公式一致）
      const streamBonus = stream.kind === 'cohort' ? 60 : stream.kind === 'hot' ? 30 : 0;
      batch.push({ item, score: streamBonus + Math.min(sales, 500) / 10 });
    }
    batch.sort((a, b) => b.score - a.score);
    for (const entry of batch) pool.push(entry.item);
    if (pool.length >= algoChunk) break;
  }
  return { products: pool.slice(0, algoChunk), algo: true };
}

/** 契约推荐（pcRecommendProduct → ContractRecommendProduct）：第 1 页（size 按 maxNum 推导） */
async function prefetchContractRecommend(module: AnyRecord): Promise<ProductItemLike[] | undefined> {
  const config = (module.products || {}) as AnyRecord;
  const maxNum = contractRecommendMaxNum(config);
  if (maxNum <= 0) return undefined;
  const params = contractRecommendPageParams(config, 1);
  if (params === null) return undefined;
  const data = await fetchData(`product/product/list?${apiQueryString(params)}`);
  if (data == null) return undefined;
  const records = (data as AnyRecord)?.records;
  return Array.isArray(records) ? records : undefined;
}

/**
 * 营销通栏（pc-home-hero）：中心卡商品在装修数据内（已 SSR），只补两处客户端取数：
 * 左侧类目楼层 getCatFloor（整包 JSON 下发，客户端用同一映射函数消费）与
 * productSource=productGroup 的卡位分组商品（按卡位下标对齐）；
 * productSource=all 的卡位（全部商品，我方新增）同位补拉无过滤前 2 个。
 */
async function prefetchHomeHero(
  module: AnyRecord,
): Promise<{ catRaw?: any; groupProducts?: Record<number, any[]> } | undefined> {
  const out: { catRaw?: any; groupProducts?: Record<number, any[]> } = {};
  const jobs: Array<Promise<void>> = [];

  jobs.push(
    (async () => {
      const raw = await fetchRawJson('common/pc/getCatFloor');
      if (raw && typeof raw === 'object') out.catRaw = raw;
    })(),
  );

  const centerCards: AnyRecord[] = Array.isArray(module.centerCards) ? module.centerCards : [];
  const leftCard: AnyRecord | undefined = module.leftCard;
  const allCards: AnyRecord[] = [...centerCards];
  if (leftCard && typeof leftCard === 'object' && Object.keys(leftCard).length > 0) allCards.push(leftCard);
  const groupProducts: Record<number, any[]> = {};
  allCards.forEach((card, idx) => {
    if (card?.productSource === 'productGroup' && card?.productGroupId) {
      jobs.push(
        (async () => {
          const query = heroGroupProductsQuery(card.productGroupId);
          const data = query ? await fetchData(`product/product/list?${query}`) : null;
          // 客户端口径：取数失败该卡位记空数组（渲染回落卡位自带商品）
          const records = (data as AnyRecord)?.records || data;
          groupProducts[idx] = Array.isArray(records) ? records : [];
        })(),
      );
    } else if (card?.productSource === 'all') {
      jobs.push(
        (async () => {
          const query = heroAllProductsQuery();
          const data = query ? await fetchData(`product/product/list?${query}`) : null;
          const records = (data as AnyRecord)?.records || data;
          groupProducts[idx] = Array.isArray(records) ? records : [];
        })(),
      );
    }
  });
  await Promise.all(jobs);
  if (Object.keys(groupProducts).length) out.groupProducts = groupProducts;
  return out.catRaw !== undefined || out.groupProducts ? out : undefined;
}

/* ---------------- 分发：与 DecorateRenderer 相同的两级查找 ---------------- */

async function prefetchForItem(item: DecorateModule): Promise<unknown> {
  const rawModule = (item.module || {}) as AnyRecord;

  // 1) 新版 kebab 注册表类型
  switch (item.type) {
    case 'pc-product': {
      const columns = Number(rawModule.style) === 2 ? 5 : 4;
      return prefetchViaProductHook(rawModule.products || {}, columns, rawModule.shopId);
    }
    case 'pc-home-coupon':
      return prefetchCoupon();
    case 'pc-home-seckill':
      return prefetchSeckill();
    case 'pc-home-groupon':
      return prefetchGroupon(rawModule);
    case 'pc-product-group':
      return prefetchProductGroup(rawModule);
    case 'pc-recommend-product':
      return prefetchRecommend(rawModule);
    case 'pc-home-hero':
      return prefetchHomeHero(rawModule);
    default:
      break;
  }

  // 2) 旧版 camelCase 契约类型：先经适配器得到渲染器键名 + 已转换 module，再按组件分发
  const adapter = CONTRACT_ADAPTERS[item.type];
  if (!adapter) return undefined;
  let plan;
  try {
    plan = adapter(item);
  } catch {
    return undefined;
  }
  const m = plan.module as AnyRecord;
  switch (plan.component) {
    case 'Product': {
      const columns = Number(m.style) === 2 ? 5 : 4;
      return prefetchViaProductHook(m.products || {}, columns, m.shopId);
    }
    case 'ContractCatProductSimple':
      return prefetchViaProductHook(m.product || {}, 4, m.shopId);
    case 'ContractCatProductWide':
      return prefetchViaProductHook(m.product || { productSelectType: 1, productIds: m.productIds }, 5, m.shopId);
    case 'Coupon':
      return prefetchCoupon();
    case 'Seckill':
      return prefetchSeckill();
    case 'Groupon':
      return prefetchGroupon(m);
    case 'RecommendProduct':
      return prefetchRecommend(m);
    case 'ContractRecommendProduct':
      return prefetchContractRecommend(m);
    default:
      return undefined;
  }
}

/* ---------------- 模块级跨请求缓存（HP-01） ---------------- */

/** 匿名预取结果缓存时长：与装修 60s TTL 同量级，压住每次访问全额重付预取的成本。 */
const MODULE_CACHE_TTL_MS = 30_000;
const MODULE_CACHE_MAX = 300;

/**
 * 非关键模块的宽限等待上限（HP-CLS）：条目未就绪时 SSR 最多再等这么久，
 * 宽限内就绪即注水。实测匿名取数单发约 250–350ms、经并发闸 4 路并行后
 * 整页十余个模块通常在 1s 内全部就绪；1200ms 封顶保证慢后端时 TTFB
 * 不被拖垮（超时即回落客户端取数，与分层改造后的行为一致）。
 */
const NONCRITICAL_GRACE_MS = 1200;

interface ModuleCacheEntry {
  at: number;
  promise: Promise<unknown>;
  settled: boolean;
  value: unknown;
}

const moduleResultCache = new Map<string, ModuleCacheEntry>();

/** 稳定序列化（对象键排序），使同一模块配置在不同请求间得到同一缓存键。 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? '';
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  const record = value as AnyRecord;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

/** 缓存键 = 模块类型 + 完整配置。只含装修配置（匿名公共数据），不含任何请求/用户信息。 */
function moduleCacheKey(item: DecorateModule): string {
  return `${item.type}|${stableStringify(item.module ?? {})}`;
}

function modulePrefetchEntry(item: DecorateModule): ModuleCacheEntry {
  const key = moduleCacheKey(item);
  const now = Date.now();
  const existing = moduleResultCache.get(key);
  if (existing && now - existing.at < MODULE_CACHE_TTL_MS) return existing;
  const entry: ModuleCacheEntry = {
    at: now,
    settled: false,
    value: undefined,
    // 失败隔离与改造前一致：单模块异常吞为 undefined（不挂注水、回落客户端取数），promise 永不 reject
    promise: (async () => {
      try {
        return await prefetchForItem(item);
      } catch {
        return undefined;
      }
    })(),
  };
  entry.promise.then((value) => {
    entry.settled = true;
    entry.value = value;
  });
  moduleResultCache.set(key, entry);
  if (moduleResultCache.size > MODULE_CACHE_MAX) {
    const oldest = moduleResultCache.keys().next().value;
    if (oldest !== undefined && oldest !== key) moduleResultCache.delete(oldest);
  }
  return entry;
}

export interface PrefetchDecorateOptions {
  /**
   * 判定模块是否为首屏关键模块（按数组顺序逐个调用）。关键模块的预取阻塞
   * SSR 返回；非关键模块不无条件阻塞——条目未就绪时进入宽限等待
   * （NONCRITICAL_GRACE_MS 内就绪即注水，超时才回落客户端取数，预取在
   * 后台完成并写入模块缓存）。HP-CLS 修正前非关键模块一律不等待、缓存
   * 未命中即走客户端取数并产生高度跳变，见文件头注释。
   * 缺省（不传）时全部模块按关键处理，与分层改造前的行为一致。
   */
  isCritical?: (item: DecorateModule, index: number) => boolean;
}

/**
 * 遍历页面模块预取首屏数据，成功者挂 __initialData 后返回新数组（不改原对象）。
 * 隐藏模块（isShow=false，渲染器本就过滤）跳过；单模块失败不影响其他模块。
 */
export async function prefetchDecorateModules(
  modules: DecorateModule[],
  options: PrefetchDecorateOptions = {},
): Promise<DecorateModule[]> {
  if (!Array.isArray(modules) || modules.length === 0) return modules;
  const jobs = modules.map((item, index) => {
    if (!item || item.isShow === false) return null;
    const entry = modulePrefetchEntry(item);
    // isCritical 对每个可见模块按序调用（判定可含位置语义，如「首个内容模块」，
    // 不能因某模块缓存已就绪而跳过调用、让位置错位到下一个模块）；
    // 缓存已就绪的条目在结果阶段直接取已结算值，不占用关键路径等待。
    const critical = options.isCritical ? options.isCritical(item, index) : true;
    return { entry, wait: critical };
  });
  // HP-CLS：非关键模块的宽限截止点（自本次预取开始计时，全页共用一个）
  const graceDeadline = Date.now() + NONCRITICAL_GRACE_MS;
  const results = await Promise.all(
    jobs.map(async (job) => {
      if (!job) return undefined;
      if (job.entry.settled) return job.entry.value;
      if (job.wait) return job.entry.promise;
      // 非关键且未就绪：宽限内等它就绪并注水；超时回落客户端取数（原分层行为）
      const remaining = graceDeadline - Date.now();
      if (remaining <= 0) return undefined;
      return Promise.race([
        job.entry.promise,
        new Promise<undefined>((resolve) => {
          setTimeout(() => resolve(undefined), remaining);
        }),
      ]);
    }),
  );
  return modules.map((item, index) =>
    results[index] !== undefined ? { ...item, __initialData: results[index] } : item,
  );
}
