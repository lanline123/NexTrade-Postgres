import type { UpstreamSpec } from './upstream';
import type { HomeDecorateResponse } from '@/decorate/types';
import type { HeaderBootstrapCurrency, HeaderBootstrapLocale, PcHeaderBootstrap } from '@/lib/header-bootstrap';
import {
  deriveRegionPathInfo,
  EMPTY_REGION_PATH,
  isPublicIp,
  shortenProvinceName,
  type RegionPathInfo,
  type RegionPathRow,
  type RegionSeed,
} from '@/lib/region-seed';
import i18n from '@/i18n';
import type { PcNavSeed } from '@/lib/nav-seed';

const SERVER_API_BASE = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');

interface RequestOptions {
  previewId?: number;
  revalidate?: number;
  /** 非默认语言短码（`serverDecorateLocaleCode()`）：带 `X-Locale-Code` 头让后端
   * 解析装修语言子页；语言同时并入 URL 查询串进 Data Cache 键（A 方案，
   * 2026-12-13 定案），非默认语言与默认同享 60s 共享缓存+发布秒失效，
   * 键含语言防串味。缺省/默认语言时行为与既往逐字一致。 */
  localeCode?: string;
}

/**
 * 接口不可达（网络失败 / 超时 / 网关 502·503·504）专用错误类型。
 * 与业务错误、数据为空严格区分：只有此类错误才触发整页「服务暂时不可用」
 * 提示页（见 components/ApiUnavailablePage），其余错误保持原有降级口径。
 */
export class ApiUnavailableError extends Error {
  constructor(message = 'api unavailable') {
    super(message);
    this.name = 'ApiUnavailableError';
  }
}

const API_UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

/**
 * 首页渲染前轻量健康探活（no-store）：装修 fetch 挂 Data Cache
 * （revalidate:60），后端挂时 stale-while-revalidate 会供旧缓存、fetch
 * 不抛错，ApiUnavailableError 永不命中、提示页不触发。故正式模式渲染前
 * 先直连后端 /api/health 探活：网络失败/超时/非 2xx/data 非 UP 一律判
 * 接口不可用（口径与 ApiUnavailableError 一致），整页出提示页；探活
 * 成功才走原装修取数，Data Cache 性能保留。本机直连、2 秒超时上限，
 * 正常时仅多一次本机往返，不拖慢首页。
 */
export async function probeApiHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return false;
    const json: any = await response.json().catch(() => null);
    return Boolean(json) && (json.code === undefined || json.code === 0) && json.data === 'UP';
  } catch {
    return false;
  }
}

function isApiUnavailableCause(reason: unknown): boolean {
  if (reason instanceof ApiUnavailableError) return true;
  if (reason instanceof TypeError) return true; // fetch 网络层失败
  const name = reason instanceof Error ? reason.name : '';
  return name === 'TimeoutError' || name === 'AbortError';
}

async function readData<T>(response: Response): Promise<T> {
  const text = await response.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(i18n.t('接口返回不是 JSON（HTTP {code}）', { code: response.status }) as string);
  }
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    throw new Error(json.msg || json.message || (i18n.t('请求失败（HTTP {code}）', { code: response.status }) as string));
  }
  return (json.data ?? json) as T;
}

/**
 * 首页装修 Data Cache 标签（HP-09）：正式模式（默认语言、无 previewId）的装修
 * fetch 挂此标签，装修发布后由发布侧调用 pc-semi 的 POST /api/revalidate
 * （见 app/api/revalidate/route.ts）按需失效，不再只靠 60s TTL 自然过期。
 */
export const HOME_DECORATE_TAG = 'home-decorate';

/** PC 首页装修：服务端直连后端，客户端可经 Next rewrite 走 /api。 */
export async function getHomeDecorate(options: RequestOptions = {}): Promise<HomeDecorateResponse> {
  const params = new URLSearchParams();
  if (options.previewId) params.set('previewId', String(options.previewId));
  // A 方案：语言并入 URL 进 Data Cache 键（后端 Query 忽略未知参数，语言仍以
  // X-Locale-Code 头为准解析子页）；preview 仍 no-store 不进共享缓存。
  if (!options.previewId && options.localeCode) params.set('locale', options.localeCode);
  const query = params.toString() ? `?${params.toString()}` : '';
  const localeHeaders = options.localeCode ? { 'X-Locale-Code': options.localeCode } : undefined;
  let response: Response;
  try {
    response = await fetch(`${SERVER_API_BASE}/api/home/home/pcIndex${query}`, {
      ...(localeHeaders ? { headers: localeHeaders } : {}),
      signal: AbortSignal.timeout(5000),
      ...(options.previewId
        ? { cache: 'no-store' as const }
        : { next: { revalidate: options.revalidate ?? 60, tags: [HOME_DECORATE_TAG] } }),
    });
  } catch (reason) {
    if (isApiUnavailableCause(reason)) throw new ApiUnavailableError();
    throw reason;
  }
  if (API_UNAVAILABLE_STATUSES.has(response.status)) {
    throw new ApiUnavailableError(`gateway HTTP ${response.status}`);
  }
  return readData<HomeDecorateResponse>(response);
}

/**
 * 头部公共数据：服务端并发预取 base / locales / currencies，由 RootLayout 内联给客户端，
 * 保证 Logo、语言/货币与「我的」「购物车」在同一次渲染中出现，不再各自等 hydration 后的请求。
 * 单个接口失败不影响其它字段（客户端仍会按需回退请求）。
 */
export async function getHeaderBootstrap(): Promise<PcHeaderBootstrap> {
  const request = async <T,>(path: string): Promise<T | null> => {
    try {
      const response = await fetch(`${SERVER_API_BASE}/api/${path}`, {
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) return null;
      const json: any = await response.json().catch(() => null);
      const data = json?.data ?? json ?? null;
      return (data ?? null) as T | null;
    } catch {
      return null;
    }
  };

  const [base, locales, currencies, priceDisplay, buyStyle, fontSettings, systemMode, authGate] = await Promise.all([
    request<Record<string, any>>('common/config/base'),
    request<HeaderBootstrapLocale[]>('common/i18n/getLocales'),
    request<HeaderBootstrapCurrency[]>('common/currency/getCurrency'),
    request<Record<string, any>>('common/config/priceDisplay'),
    request<Record<string, any>>('common/config/buyStyle'),
    request<Record<string, any>>('common/config/fontSettings'),
    // 系统模式（我方新增）：失败/未配置时为 null，客户端归一化为 all（全功能）
    request<Record<string, any>>('common/config/systemMode'),
    // 会员认证总开关：会员中心左栏「会员实名认证」首屏显隐（member-nav-seed 注水），
    // 与 base 同批 300s 缓存，左栏不再挂载后单独请求
    request<Record<string, any>>('common/config/authGate'),
  ]);

  return {
    base: base && typeof base === 'object' ? base : null,
    locales: Array.isArray(locales) ? locales : [],
    currencies: Array.isArray(currencies) ? currencies : [],
    priceDisplay: priceDisplay && typeof priceDisplay === 'object' ? priceDisplay : null,
    buyStyle: buyStyle && typeof buyStyle === 'object' ? buyStyle : null,
    fontSettings: fontSettings && typeof fontSettings === 'object' ? fontSettings : null,
    systemMode: systemMode && typeof systemMode === 'object' ? systemMode : null,
    authGate: authGate && typeof authGate === 'object' ? authGate : null,
  };
}

/**
 * IP 定位进程级短缓存（HP-05）：getLocationByIp 本身按访客口径必须 no-store，
 * 但同一访客 IP 的定位结果在短时间内稳定。此前无省份 cookie 的访客每次页面
 * 请求都要在布局关键路径上等一次不可缓存的 IP 定位往返（3s 超时上限）；现以
 * IP 为键在进程内缓存成功定位 60s，超时口径与地区正确性不变（缓存的只是
 * 「该 IP 定位到哪个地区」这一事实，不含任何用户数据）。只缓存成功结果，
 * 失败/未定位不缓存，下次请求照常重试。
 */
const IP_LOCATION_CACHE_TTL_MS = 60_000;
const IP_LOCATION_CACHE_MAX = 500;
const ipLocationCache = new Map<string, { at: number; regionId: number | string; regionName?: string }>();

/**
 * 顶栏地区种子：服务端在页面加载前解析访客地区，供 PcHeaderTopBar SSR 首屏直出。
 *
 * 优先级：手动选择 Cookie（userProvinceId）→ 来访 IP 定位（getLocationByIp 显式传 IP，
 * 避免反代覆写 X-Forwarded-For 时定位失效）。内网/无 IP 时不定位（返回省份列表 +
 * 空地区，顶栏回落「全国」），不使用任何硬编码默认地区。
 * 同时经 getRegionPath 派生所属省份/国家/国家代码一并种子化，顶栏定位文案
 * 按语言口径（中文只显示省份、非中文只显示国家英文名）SSR 首屏即定稿，不闪变。
 */
export async function getRegionSeed(
  ip: string | null,
  cookieProvinceId: string | null,
  options: { deferIpLocate?: boolean } = {},
): Promise<RegionSeed | null> {
  const request = async <T,>(path: string, cacheInit: RequestInit & { next?: { revalidate: number } }): Promise<T | null> => {
    try {
      const response = await fetch(`${SERVER_API_BASE}/api/${path}`, {
        ...cacheInit,
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) return null;
      const json: any = await response.json().catch(() => null);
      return ((json?.data ?? json ?? null) as T | null) ?? null;
    } catch {
      return null;
    }
  };

  const provincesRaw = await request<Array<{ regionId?: number | string; regionName?: string }>>(
    'sys/region/getProvinceList',
    { next: { revalidate: 300 } },
  );
  const provinces = (Array.isArray(provincesRaw) ? provincesRaw : [])
    .filter((item) => item && item.regionId !== undefined && item.regionId !== null)
    .map((item) => ({ regionId: item.regionId as number | string, regionName: String(item.regionName || '') }));

  // 路径派生（顶栏定位文案的语言口径用）：真实 id 走 getRegionPath 回溯
  // （城市级 → 所属省份、任意地区 → 所属国家 + 标准代码）；国外 IP 的合成
  // 国家行只有国家名（id=0），按名在国家列表里对齐 standardCode。
  const resolvePathInfo = async (regionId: string, locatedName?: string | null): Promise<RegionPathInfo> => {
    const numericId = Number(regionId);
    if (Number.isFinite(numericId) && numericId > 0) {
      const rows = await request<RegionPathRow[]>(`sys/region/getRegionPath?regionId=${encodeURIComponent(regionId)}`, {
        next: { revalidate: 300 },
      });
      if (Array.isArray(rows) && rows.length) return deriveRegionPathInfo(rows);
      return { ...EMPTY_REGION_PATH };
    }
    if (locatedName) {
      const countries = await request<RegionPathRow[]>('sys/region/getCountryList', { next: { revalidate: 300 } });
      const hit = (Array.isArray(countries) ? countries : []).find((row) => row?.regionName === locatedName);
      if (hit) {
        return {
          provinceName: null,
          countryName: String(hit.regionName),
          countryCode: hit.standardCode ? String(hit.standardCode).trim().toUpperCase() : null,
        };
      }
      return { provinceName: null, countryName: locatedName, countryCode: null };
    }
    return { ...EMPTY_REGION_PATH };
  };

  // 手动选择 Cookie 校验自愈：0/非数字/地区表无此行（路径为空且不在
  // 省份列表）视为无效——忽略并回落 IP 定位，种子带 cookieInvalid
  // 让顶栏清 Cookie。此前无效值恒压 IP、永久锁「全国」不自愈。
  // 有效的手动选择（含城市级 id、外国省份 id）仍恒优先于 IP。
  let cookieInvalid = false;
  if (cookieProvinceId) {
    const cookieId = String(cookieProvinceId).trim();
    const numericId = Number(cookieId);
    const hit = provinces.find((item) => String(item.regionId) === cookieId);
    if (Number.isFinite(numericId) && numericId > 0 && hit) {
      const pathInfo = await resolvePathInfo(cookieId);
      return { regionId: cookieId, regionName: hit.regionName ?? null, provinces, ...pathInfo };
    }
    if (Number.isFinite(numericId) && numericId > 0) {
      const rows = await request<RegionPathRow[]>(
        `sys/region/getRegionPath?regionId=${encodeURIComponent(cookieId)}`,
        { next: { revalidate: 300 } },
      );
      if (Array.isArray(rows) && rows.length) {
        return { regionId: cookieId, regionName: null, provinces, ...deriveRegionPathInfo(rows) };
      }
    }
    cookieInvalid = true;
  }

  // 性能专项阶段 1：无有效手动选择 Cookie 时 IP 定位拆出 SSR 硬等待——
  // 只回省份列表 + pendingLocate，顶栏首帧「全国」、挂载后客户端补定位。
  // 手动选择 Cookie 路径在上方已 SSR 定稿，不受影响；无效 Cookie 自愈标记照带。
  if (options.deferIpLocate) {
    return provinces.length
      ? {
          regionId: '',
          regionName: null,
          provinces,
          ...EMPTY_REGION_PATH,
          pendingLocate: true,
          ...(cookieInvalid ? { cookieInvalid: true } : {}),
        }
      : null;
  }

  if (isPublicIp(ip)) {
    const ipKey = String(ip);
    const cachedLocation = ipLocationCache.get(ipKey);
    let located: { regionId?: number | string; regionName?: string } | null =
      cachedLocation && Date.now() - cachedLocation.at < IP_LOCATION_CACHE_TTL_MS ? cachedLocation : null;
    if (!located) {
      located = await request<{ regionId?: number | string; regionName?: string }>(
        `sys/region/getLocationByIp?ip=${encodeURIComponent(ipKey)}`,
        { cache: 'no-store' },
      );
      if (located?.regionId !== undefined && located?.regionId !== null) {
        if (ipLocationCache.size >= IP_LOCATION_CACHE_MAX) {
          const oldest = ipLocationCache.keys().next().value;
          if (oldest !== undefined) ipLocationCache.delete(oldest);
        }
        ipLocationCache.set(ipKey, {
          at: Date.now(),
          regionId: located.regionId,
          regionName: located.regionName,
        });
      }
    }
    if (located?.regionId !== undefined && located?.regionId !== null) {
      const regionId = String(located.regionId);
      const hit = provinces.find((item) => String(item.regionId) === regionId);
      const pathInfo = await resolvePathInfo(regionId, located.regionName ? String(located.regionName) : null);
      return {
        regionId,
        regionName: hit?.regionName ?? (located.regionName ? shortenProvinceName(String(located.regionName)) : null),
        provinces,
        ...pathInfo,
        ...(cookieInvalid ? { cookieInvalid: true } : {}),
      };
    }
  }

  return provinces.length
    ? { regionId: '', regionName: null, provinces, ...EMPTY_REGION_PATH, ...(cookieInvalid ? { cookieInvalid: true } : {}) }
    : null;
}

/**
 * 后台「装修/设置 → 主题风格」配置。
 *
 * 返回 `{ themeStyle: "{\"--general\":\"#65c4aa\",...}" }`，`themeStyle` 是整串 CSS 变量
 * 的字符串化 JSON，与旧版 `view/pc/store/common.ts#loadThemeSettings` 消费同一份数据。
 * 这里不做解析，交由 `@/lib/theme-style` 统一处理（过滤 + 派生 `--general-rgb`）。
 *
 * 主题色属于低频变更的全站配置，用 300s ISR 缓存；接口不可用时返回 null，
 * 页面自动回落到 globals.scss 的 `--pc-primary` 兜底值。
 */
export async function getThemeSettings(): Promise<{ themeStyle?: string } | null> {
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/common/config/themeSettings`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const json: any = await response.json().catch(() => null);
    const data = json?.data ?? json ?? null;
    return data && typeof data === 'object' ? (data as { themeStyle?: string }) : null;
  } catch {
    return null;
  }
}

/** 站点积分名称（旧版 commonStore.integralName，后台可配置，缺省「积分」）。 */
export async function getIntegralName(fallback = '积分'): Promise<string> {
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/common/config/base`, { next: { revalidate: 300 } });
    const config = await readData<{ integralName?: string }>(response);
    return (config?.integralName || '').trim() || fallback;
  } catch {
    return fallback;
  }
}

/** PC 公共头部：通常已经包含在 pageModule.pcHeader 中，此接口用于独立刷新。
 * `localeCode` 非默认语言时带 `X-Locale-Code` 解析头部所属首页的语言子页，
 * 语言并入 URL 进缓存键（口径同 getHomeDecorate）。正式模式同挂 HOME_DECORATE_TAG，装修
 * 发布失效时头部配置一并刷新（HP-09）。 */export async function getPcHeader(previewId?: number, localeCode?: string): Promise<Record<string, unknown> | null> {
  const params = new URLSearchParams();
  if (previewId) params.set('previewId', String(previewId));
  else if (localeCode) params.set('locale', localeCode);
  const query = params.toString() ? `?${params.toString()}` : '';
  const localeHeaders = localeCode ? { 'X-Locale-Code': localeCode } : undefined;
  const [headerResponse, configResponse] = await Promise.all([
    fetch(`${SERVER_API_BASE}/api/home/home/pcHeader${query}`, {
      ...(localeHeaders ? { headers: localeHeaders } : {}),
      ...(previewId ? { cache: 'no-store' as const } : { next: { revalidate: 60, tags: [HOME_DECORATE_TAG] } }),
    }),
    fetch(`${SERVER_API_BASE}/api/common/config/base`, {
      next: { revalidate: 300 },
    }).catch(() => null),
  ]);
  const data = await readData<{ pcHeader?: Record<string, unknown> | null }>(headerResponse);
  const header = data?.pcHeader ?? null;
  if (!header) return null;

  const logo = header.logoPic as { picUrl?: string; picThumb?: string } | undefined;
  if (!logo?.picUrl && !logo?.picThumb && configResponse) {
    try {
      const config = await readData<{ shopLogo?: string }>(configResponse);
      if (config?.shopLogo) header.logoPic = { picUrl: config.shopLogo };
    } catch {
      // 站点配置失败时保留原装修配置
    }
  }
  if (!header.logoWidth) header.logoWidth = 160;
  if (!header.logoHeight) header.logoHeight = 49;
  return header;
}

/** 搜索页风格系统配置（admin 装修『搜索页风格』写入：1=经典版 classic，2=新版 modern）。 */
export async function getSearchStyle(): Promise<{ searchStyleType: number }> {
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/common/config/searchStyle`, {
      next: { revalidate: 300 },
    });
    const data = await readData<{ searchStyleType?: number }>(response);
    return { searchStyleType: Number(data?.searchStyleType) === 2 ? 2 : 1 };
  } catch {
    return { searchStyleType: 1 };
  }
}

export interface ProductDetailResponse {
  item: Record<string, any>;
  skuList: Array<Record<string, any>>;
  picList: Array<Record<string, any>>;
  attrList?: {
    normal?: Array<Record<string, any>>;
    spe?: Array<Record<string, any>>;
    extra?: Array<Record<string, any>>;
  };
  descArr?: Array<{ type?: string; pic?: string; html?: string }>;
  serviceList?: Array<Record<string, any>>;
  deliveryModeText?: string;
  shopId?: number;
}

/** 商品详情：服务端 SSR 拉取，SEO 和首屏都走服务端。 */
/**
 * 商品详情（按商品编号 sn 取数）
 * 源码对照：pages/product/[...slug].vue + pages/item/src/Product.vue
 * —— 旧版前台 URL 使用商品 SN，后端 `product/product/detail` 支持 `sn` 参数。
 */
/**
 * 商品详情页风格（后台「装修 → PC端装修 → 商品页风格」productDetailStyleType）
 * 源码对照：api/common.getProductDetailStyle → GET /api/common/config/productDetailStyle
 * 1=经典版(old) / 2=国内标准版(new) / 3=跨境简约版(overseas)
 * 后台未配置时 Java / Rust 后端均回落 1，故这里异常兜底也统一为 old，避免端上风格与后台不一致。
 */
export type ProductUiStyle = 'old' | 'new' | 'overseas';

export async function getProductDetailStyle(): Promise<ProductUiStyle> {
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/common/config/productDetailStyle`, { cache: 'no-store' });
    const json: any = await response.json().catch(() => null);
    const value = Number(json?.data ?? json);
    if (value === 2) return 'new';
    if (value === 3) return 'overseas';
    return 'old';
  } catch {
    return 'old';
  }
}

/**
 * 源码 pages/item/[id].vue：?uiStyle= 仅在 import.meta.dev 生效，
 * 生产一律以后台 productDetailStyleType 为准，避免 URL 参数覆盖后台配置。
 */
export function resolveUiStyle(param: string | undefined | null, configured: ProductUiStyle): ProductUiStyle {
  if (process.env.NODE_ENV === 'production') return configured;
  const value = String(param || '').toLowerCase();
  if (value === 'old' || value === 'new' || value === 'overseas') return value;
  return configured;
}

export async function getProductDetailBySn(sn: string): Promise<ProductDetailResponse> {
  const response = await fetch(`${SERVER_API_BASE}/api/product/product/detail?sn=${encodeURIComponent(sn)}`, {
    cache: 'no-store',
  });
  return readData<ProductDetailResponse>(response);
}

/** 源码 utils/seo-url.ts extractProductSnFromSlug：取最后一段，若含 "." 则取点后部分 */
export function extractProductSnFromSlug(slug?: string | string[] | null): string {
  const segments = (Array.isArray(slug) ? slug : typeof slug === 'string' ? [slug] : [])
    .map((item) => String(item || '').trim())
    .filter(Boolean);
  const last = segments[segments.length - 1] || '';
  if (!last) return '';
  const dot = last.lastIndexOf('.');
  if (dot < 0 || dot === last.length - 1) return last;
  return last.slice(dot + 1);
}

/** 数字则按 id 取，否则按 sn 取；id 失败再回落 sn，sn 失败再回落 id */
export async function loadProductBySlug(sn: string): Promise<ProductDetailResponse | null> {
  if (!sn) return null;
  const numeric = Number(sn);
  if (Number.isFinite(numeric) && numeric > 0) {
    const byId = await getProductDetail(numeric).catch(() => null);
    if (byId?.item) return byId;
  }
  const bySn = await getProductDetailBySn(sn).catch(() => null);
  if (bySn?.item) return bySn;
  return null;
}

/** 与优惠券并行加载，首屏直接显示规格，避免购买按钮在用户点击时移位。 */
export async function getProductSpecs(productId: number): Promise<UpstreamSpec[] | null> {
  if (!productId) return null;
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/product/upstream/specs?productId=${productId}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    const rows = await readData<UpstreamSpec[]>(response);
    return Array.isArray(rows) ? rows : null;
  } catch {
    // 超时或接口失败时由客户端重试。
    return null;
  }
}

/**
 * 商品页优惠券（product/product/getCoupon）：服务端无登录态预取，供商品页
 * 首屏注水（此前 ProductDetailClient 挂载后才客户端请求，优惠券区块后补
 * 并顶动下方布局）。返回原始行（下划线字段），归一化仍在客户端组件内。
 * 失败返回 null 与「无券 []」区分：null 时客户端回落挂载后请求。
 * 登录态专属状态（isReceive / 会员等级过滤）服务端拿不到（token 只存
 * localStorage），登录用户客户端仍会带 token 刷新一次校正按钮状态。
 */
export async function getProductCoupons(productId: number, shopId: number): Promise<unknown[] | null> {
  if (!productId) return null;
  try {
    const response = await fetch(
      `${SERVER_API_BASE}/api/product/product/getCoupon?id=${productId}&shopId=${shopId || 0}`,
      { cache: 'no-store', signal: AbortSignal.timeout(3000) },
    );
    if (!response.ok) return null;
    const json: any = await response.json().catch(() => null);
    if (!json || (json.code !== undefined && json.code !== 0)) return null;
    const data = json.data ?? json;
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/**
 * PC 登录页装修配置
 * 源码对照：composables/usePcLoginDecorate.ts + api/decorate/pcHeader.getPcLogin
 * 接口 home/home/pcLogin → moduleList[].module（type=pcLogin）
 * - loginMode 1=经典(BaseLogin) / 2=现代(OverseasLogin) / 3=当前双栏扫码版
 * - loginModeVersion>=2 才启用显式 1/2；旧数据没有版本标记时按 3 保持当前线上表现
 * - backgroundPic / backgroundColor / headerHeight / logoWidth / logoHeight / headerShadow / showWelcome
 */
export interface PcLoginDecorate {
  loginMode?: 1 | 2 | 3 | number | string;
  loginModeVersion?: number | string;
  backgroundPic?: { picUrl?: string; picThumb?: string } | null;
  backgroundColor?: string;
  headerHeight?: number | string;
  logoWidth?: number | string;
  logoHeight?: number | string;
  headerShadow?: boolean | number | string;
  showWelcome?: boolean | number | string;
  warpHeight?: number | string;
  [key: string]: unknown;
}

export async function getPcLoginDecorate(localeCode?: string): Promise<PcLoginDecorate | null> {
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/home/home/pcLogin`, {
      cache: 'no-store',
      ...(localeCode ? { headers: { 'X-Locale-Code': localeCode } } : {}),
    });
    const json: any = await response.json().catch(() => null);
    const list = json?.data?.moduleList || json?.moduleList || [];
    const item = (Array.isArray(list) ? list : []).find((row: any) => row?.type === 'pcLogin') || list?.[0];
    const module = item?.module || item;
    return module && typeof module === 'object' && Object.keys(module).length ? (module as PcLoginDecorate) : null;
  } catch {
    return null;
  }
}

export async function getProductDetail(id: number): Promise<ProductDetailResponse> {
  const response = await fetch(`${SERVER_API_BASE}/api/product/product/detail?id=${id}`, {
    cache: 'no-store',
  });
  return readData<ProductDetailResponse>(response);
}

/** 加入购物车：客户端调用，依赖登录 cookie。 */
export async function addToCart(payload: {
  id: number;
  number: number;
  skuId?: number;
  isQuick?: number;
  /** 带价附加属性 id 串（attr_type=2），对齐旧版 checkedAttrs.filter(Boolean).join(",") */
  extraAttrIds?: string;
  /** 拼团上下文（参团/开团） */
  grouponData?: Record<string, any>;
}): Promise<Record<string, unknown>> {
  const { apiPost } = await import('./client-api');
  return apiPost<Record<string, unknown>>('cart/cart/addToCart', payload);
}

export interface ProductListItem {
  productId: number;
  productName?: string;
  productSn?: string;
  productPrice?: number | string;
  /* 询价契约（后端下发）：商品级开关 / 派生态（none|partial|all）/ 有价型号最低价 */
  isInquiry?: number | string;
  inquiryState?: string;
  minPricedPrice?: number | string | null;
  picThumb?: string;
  picUrl?: string;
  brief?: string;
  productStock?: number;
  sales?: number;
  /** 上架时间（Unix 秒；列表接口有下发，sitemap lastModified 用） */
  addTime?: number;
}

export interface ProductListResponse {
  records: ProductListItem[];
  total: number;
}

/** 商品列表：搜索页 / 分类页 SSR 共用。 */
export async function getProducts(params: {
  page?: number;
  size?: number;
  keyword?: string;
  categoryId?: number | string;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
  priceMin?: string | number;
  priceMax?: string | number;
}): Promise<ProductListResponse> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 24));
  if (params.keyword) query.set('keyword', params.keyword);
  if (params.categoryId) query.set('categoryId', String(params.categoryId));
  if (params.sortField) query.set('sortField', params.sortField);
  if (params.sortOrder) query.set('sortOrder', params.sortOrder);
  if (params.priceMin !== undefined && params.priceMin !== '') query.set('priceMin', String(params.priceMin));
  if (params.priceMax !== undefined && params.priceMax !== '') query.set('priceMax', String(params.priceMax));
  const response = await fetch(`${SERVER_API_BASE}/api/product/product/list?${query.toString()}`, {
    cache: 'no-store',
  });
  const data = await readData<{ records?: ProductListItem[]; total?: number }>(response);
  return { records: data.records || [], total: Number(data.total || 0) };
}

export interface FooterData {
  config: Record<string, any> | null;
  bottomNav: Array<Record<string, any>>;
  friendLinks: Array<Record<string, any>>;
  helpCategories: Array<Record<string, any>>;
}

async function fetchJson<T>(path: string): Promise<T | null> {
  // 性能专项阶段 1：补 3s 超时（与头部 bootstrap 同口径）——此前无超时，
  // 冷缓存/后端挂起时页脚可无限拖住整页返回；超时走既有降级（该段为空）。
  const response = await fetch(`${SERVER_API_BASE}/api/${path}`, {
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  if (!response) return null;
  try {
    return await readData<T>(response);
  } catch {
    return null;
  }
}

/** PC 脚注：站点信息 / 底部导航 / 友情链接 / 帮助分类。
 * currencies 此前取回但 PcFooter 从未消费（语言货币 toolbar 已移除），
 * 性能专项阶段 1 停取；头部货币走 bootstrap 的 getCurrency，不受影响。 */
export async function getFooterData(): Promise<FooterData> {
  const [config, nav, friendLinks, helpCategories] = await Promise.all([
    fetchJson<Record<string, any>>('common/config/initConfigSettings'),
    fetchJson<Record<string, any>>('common/pc/getNav'),
    fetchJson<Array<Record<string, any>>>('home/home/friendLinks'),
    fetchJson<Array<Record<string, any>>>('article/category/indexBzzxList?categorySize=5&articleSize=4'),
  ]);
  return {
    config,
    bottomNav: Array.isArray(nav?.bottomNav) ? nav.bottomNav : [],
    friendLinks: Array.isArray(friendLinks) ? friendLinks : [],
    helpCategories: Array.isArray(helpCategories) ? helpCategories : [],
  };
}

/**
 * 头部导航种子（性能专项阶段 1）：服务端预取 getNav 的 mainNav/topBarNav，
 * 300s 缓存 + 3s 超时，与 PcFooter 的 bottomNav 同一份接口同一新鲜度口径
 * （同 URL 同 revalidate，Next Data Cache 共享）。失败返 null，头部回落
 * 客户端 fetch 降级；成功（含空数组）即权威值，客户端不再重取。
 */
export async function getPcNavSeed(): Promise<PcNavSeed | null> {
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/common/pc/getNav`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const json: any = await response.json().catch(() => null);
    const data = json?.data ?? json ?? null;
    if (!data || typeof data !== 'object') return null;
    return {
      mainNav: Array.isArray(data.mainNav) ? data.mainNav : [],
      topBarNav: Array.isArray(data.topBarNav) ? data.topBarNav : [],
      sidebarNav: Array.isArray(data.sidebarNav) ? data.sidebarNav : [],
    };
  } catch {
    return null;
  }
}

export async function getArticleIssueInfo(articleId: number): Promise<Record<string, any> | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/article/article/issueInfo?id=${articleId}`, {
    next: { revalidate: 300 },
  }).catch(() => null);
  if (!response) return null;
  try {
    return await readData<Record<string, any>>(response);
  } catch {
    return null;
  }
}

export interface ArticleItem {
  articleId: number;
  articleTitle: string;
  articleCategoryId: number;
  articleThumb?: string;
  articleAuthor?: string;
  description?: string;
  clickCount?: number;
  addTime?: number;
}

export interface ArticleListResponse {
  records: ArticleItem[];
  total: number;
  page?: number;
  pageSize?: number;
}

/** 资讯列表：服务端直连后端。 */
export async function getArticleList(
  params: { page?: number; pageSize?: number; categoryId?: number; keyword?: string } = {},
): Promise<ArticleListResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('size', String(params.pageSize));
  if (params.categoryId) query.set('articleCategoryId', String(params.categoryId));
  if (params.keyword) query.set('keyword', params.keyword);
  const response = await fetch(`${SERVER_API_BASE}/api/article/article/list?${query.toString()}`, {
    cache: 'no-store',
  });
  return readData<ArticleListResponse>(response);
}


export interface SeckillRecord {
  productId: number;
  productName?: string;
  productSn?: string;
  skuSn?: string;
  seoLink?: string;
  picThumb?: string;
  picUrl?: string;
  productPrice?: number | string;
  seckillPrice?: number | string;
  seckillSales?: number;
  seckillStock?: number;
  canJoin?: boolean;
  restrictTip?: string;
  shopId?: number;
  [key: string]: unknown;
}

export interface SeckillListResponse {
  records: SeckillRecord[];
  total: number;
}

/** 拍卖场次（我方新增）：服务端 SSR 拉取，公开接口。 */
export async function getAuctionSessions(): Promise<import('./auction').AuctionSession[]> {
  const response = await fetch(`${SERVER_API_BASE}/api/promotion/auction/sessions`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return Array.isArray(data) ? data : [];
}

/** 拍卖拍品列表（我方新增）：服务端 SSR 拉取，公开接口。tab=all/preview/running/finished。 */
export async function getAuctionItems(params: {
  tab?: string;
  sessionId?: number;
  sort?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<{ records: import('./auction').AuctionItem[]; total: number }> {
  const query = new URLSearchParams();
  if (params.tab) query.set('tab', params.tab);
  if (params.sessionId) query.set('sessionId', String(params.sessionId));
  if (params.sort) query.set('sort', params.sort);
  query.set('page', String(params.page || 1));
  query.set('pageSize', String(params.pageSize || 20));
  const response = await fetch(`${SERVER_API_BASE}/api/promotion/auction/items?${query.toString()}`, {
    cache: 'no-store',
  });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : [],
    total: Number(data?.total || (Array.isArray(data) ? data.length : 0)),
  };
}

/** 拍卖拍品详情（我方新增）：服务端 SSR 首屏拉取（无登录态，我的状态字段由客户端补拉）。 */
export async function getAuctionDetail(id: number): Promise<import('./auction').AuctionItemDetail | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/promotion/auction/detail?id=${encodeURIComponent(String(id))}`, {
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data = await readData<any>(response).catch(() => null);
  return data && typeof data === 'object' ? (data as import('./auction').AuctionItemDetail) : null;
}

/** 限时秒杀列表：服务端 SSR 拉取。 */
export async function getSeckill(params: { page?: number; size?: number } = {}): Promise<SeckillListResponse> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 20));
  const response = await fetch(`${SERVER_API_BASE}/api/home/home/getSeckill?${query.toString()}`, {
    cache: 'no-store',
  });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : [],
    total: Number(data?.total || (Array.isArray(data) ? data.length : 0)),
  };
}


export interface ShopListingProduct {
  productId?: number;
  productSn?: string;
  productName?: string;
  productPrice?: number | string;
  picThumb?: string;
  picUrl?: string;
  seoLink?: string;
}

export interface ShopListItem {
  shopId: number;
  shopTitle?: string;
  shopLogo?: string;
  shopStar?: number;
  collectCount?: number;
  seoLink?: string;
  listingProduct?: ShopListingProduct[];
  /** 店铺街推荐排序：平台置顶（前端显示「精选」标） */
  isTop?: boolean;
  /** 店铺街推荐排序：付费推广（前端须显示「推广」标） */
  isPromoted?: boolean;
  /** 店铺街推荐排序：推荐理由（如「你买过这家店」） */
  recommendReason?: string;
  /** 店铺标签（本平台新增）：平台分配的展示标签，紧贴店铺名 */
  labels?: { labelId?: number; labelName?: string; color?: string }[];
  [key: string]: unknown;
}

export interface ShopListResponse {
  records: ShopListItem[];
  total: number;
}

/**
 * 店铺街列表：服务端 SSR 拉取。
 *
 * `authToken`：店铺街页（app/shop/page.tsx）从 `accessToken` cookie 读出后透传，
 * 后端 public 域自带 optional_auth 中间件——带合法令牌才有 user_id 供
 * sortField=recommend 的千人千面打分；无令牌/令牌失效一律按游客处理，
 * 不影响综合/评分/keyword 的原有行为。不传（sitemap 等）即游客口径。
 */
export async function getShopList(params: { page?: number; size?: number; keyword?: string; sortField?: string; authToken?: string } = {}): Promise<ShopListResponse> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 10));
  if (params.keyword) query.set('keyword', params.keyword);
  if (params.sortField) query.set('sortField', params.sortField);
  const headers: Record<string, string> = {};
  if (params.authToken) headers.Authorization = `Bearer ${params.authToken}`;
  const response = await fetch(`${SERVER_API_BASE}/api/shop/shop/list?${query.toString()}`, { cache: 'no-store', headers });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : [],
    total: Number(data?.total || (Array.isArray(data) ? data.length : 0)),
  };
}


export interface ShopDetail {
  shopId?: number;
  shopTitle?: string;
  shopLogo?: string;
  shopStar?: number;
  collectCount?: number;
  collectShop?: boolean;
  description?: string;
  seoLink?: string;
  [key: string]: unknown;
}

export async function getShopDetail(shopId: number): Promise<ShopDetail> {
  const response = await fetch(`${SERVER_API_BASE}/api/shop/shop/detail?shopId=${shopId}`, { cache: 'no-store' });
  return readData<ShopDetail>(response);
}

export interface ShopCategoryNode {
  categoryId: number;
  categoryName?: string;
  children?: ShopCategoryNode[];
}

export async function getShopCategories(shopId: number): Promise<ShopCategoryNode[]> {
  const response = await fetch(`${SERVER_API_BASE}/api/shop/category/tree?shopId=${shopId}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return Array.isArray(data) ? data : Array.isArray(data?.records) ? data.records : [];
}

export async function getShopProducts(params: {
  shopId: number;
  page?: number;
  size?: number;
  categoryId?: number | string;
  keyword?: string;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
  /** 价格区间（旧版 shopcategory/ShopFilter 价格筛选） */
  minPrice?: number | string;
  maxPrice?: number | string;
}): Promise<ProductListResponse> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 20));
  query.set('shopId', String(params.shopId));
  if (params.categoryId) query.set('categoryId', String(params.categoryId));
  if (params.keyword) query.set('keyword', params.keyword);
  if (params.sortField) query.set('sortField', params.sortField);
  if (params.sortOrder) query.set('sortOrder', params.sortOrder);
  if (params.minPrice !== undefined && params.minPrice !== '') query.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined && params.maxPrice !== '') query.set('maxPrice', String(params.maxPrice));
  const response = await fetch(`${SERVER_API_BASE}/api/product/product/list?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : [],
    total: Number(data?.total || 0),
  };
}


export interface ShopHeadConfig {
  pcDefaultStyle?: string | number;
  [key: string]: unknown;
}

export async function getShopHead(shopId: number): Promise<ShopHeadConfig | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/shop/shop/head?shopId=${shopId}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return data || null;
}

export interface ShopDecorateData {
  decorateId?: number;
  moduleList?: Array<{
    type: string;
    url?: string;
    /** 模块标题（旧版装修契约字段，contract.ts 适配层会消费） */
    label?: string;
    moduleIndex?: number | string;
    isShow?: boolean;
    fixed?: boolean;
    module?: Record<string, any>;
  }>;
  pageModule?: Record<string, any>;
  [key: string]: unknown;
}

export async function getShopDecorate(shopId: number): Promise<ShopDecorateData | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/shop/shop/decorate?shopId=${shopId}`, { cache: 'no-store' });
  return readData<ShopDecorateData>(response);
}

export async function getShopModuleProducts(shopId: number, size = 8): Promise<ProductListResponse> {
  return getShopProducts({ shopId, page: 1, size });
}


export interface ExchangeItem {
  id: number;
  productId?: number;
  productName?: string;
  picThumb?: string;
  picUrl?: string;
  productPrice?: number | string;
  discountsPrice?: number | string;
  exchangeIntegral?: number;
  /** 兑换类型（我方新增）：1=商品 2=优惠券 */
  exchangeType?: number;
  couponId?: number;
  couponName?: string;
  couponMoney?: number | string;
  couponDiscount?: number | string;
  minOrderAmount?: number | string;
  couponShopId?: number;
  /** 积分价来源：self=单品自设 / platform=平台统一比折算 */
  integralSource?: string;
  [key: string]: unknown;
}

export async function getExchangeList(params: { page?: number; size?: number } = {}): Promise<{ records: ExchangeItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 20));
  query.set('sortField', 'id');
  query.set('sortOrder', 'desc');
  query.set('isEnabled', '1');
  const response = await fetch(`${SERVER_API_BASE}/api/product/exchange/list?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : [],
    total: Number(data?.total || 0),
  };
}


export async function getExchangeDetail(id: number): Promise<Record<string, any> | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/product/exchange/detail?id=${id}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return data || null;
}


export async function getActivityDecorate(params: { id?: number; previewId?: number } = {}): Promise<HomeDecorateResponse> {
  const query = new URLSearchParams();
  if (params.id) query.set('id', String(params.id));
  if (params.previewId) query.set('previewId', String(params.previewId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const response = await fetch(`${SERVER_API_BASE}/api/home/home/pcIndex${suffix}`, { cache: 'no-store' });
  return readData<HomeDecorateResponse>(response);
}


export interface JoinNavItem {
  title?: string;
  content?: string;
  image?: string;
  images?: Array<{ picUrl?: string; picThumb?: string; picLink?: string }>;
}

export async function getJoinData(): Promise<JoinNavItem[]> {
  const response = await fetch(`${SERVER_API_BASE}/api/home/home/mobileNav?decorateSn=investmentPromotionHomepage`, { cache: 'no-store' });
  const data = await readData<any>(response);
  const list = data?.data || data;
  return Array.isArray(list) ? list : [];
}


export async function getJoinSection(decorateSn: string): Promise<JoinNavItem[]> {
  const response = await fetch(`${SERVER_API_BASE}/api/home/home/mobileNav?decorateSn=${encodeURIComponent(decorateSn)}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  const list = data?.data || data;
  return Array.isArray(list) ? list : [];
}


export interface GiftCardProduct {
  productId: number;
  productName?: string;
  picUrl?: string;
  skuPrice?: number | string;
  productPrice?: number | string;
  seoLink?: string;
}

export interface GiftCardInfo {
  giftCardSn?: string;
  cardNumber?: string;
  cardGroupName?: string;
  cardGroupsId?: number;
  shopTitle?: string;
  shopId?: number;
  imageUrl?: string;
  expiredTime?: number | string;
  status?: number;
  isExchange?: string;
  giftCardProducts?: GiftCardProduct[];
  giftCardGroups?: {
    cardGroupsId?: number;
    cardGroupName?: string;
    imageUrl?: string;
    giftCardProducts?: GiftCardProduct[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export async function getGiftCardDetail(giftCardSn: string): Promise<GiftCardInfo | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/promotion/giftCardGroups/detail?giftCardSn=${encodeURIComponent(giftCardSn)}`, { cache: 'no-store' });
  return readData<GiftCardInfo>(response);
}


export interface ArticleListItem {
  articleId: number;
  articleTitle?: string;
  articleThumb?: string;
  description?: string;
  articleTag?: string;
  addTime?: string;
  [key: string]: unknown;
}

export async function getArticleNewsList(params: { page?: number; size?: number; categorySn?: string } = {}): Promise<{ records: ArticleListItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 20));
  if (params.categorySn) query.set('categorySn', params.categorySn);
  const response = await fetch(`${SERVER_API_BASE}/api/article/article/list?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : [],
    total: Number(data?.total || 0),
  };
}

export async function getArticleNewsDetail(articleId: number): Promise<Record<string, any> | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/article/article/newsInfo?id=${articleId}`, { cache: 'no-store' });
  return readData<Record<string, any>>(response);
}


export interface AccountChangeItem {
  changeTime?: string;
  balance?: number | string;
  frozenBalance?: number | string;
  changeTypeName?: string;
  changeDesc?: string;
}

export async function getAccountChanges(params: { page?: number; size?: number } = {}): Promise<{ records: AccountChangeItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 15));
  const response = await fetch(`${SERVER_API_BASE}/api/user/account/list?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : [],
    total: Number(data?.total || 0),
  };
}


export async function getUserDetail(): Promise<Record<string, any> | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/user/user/detail`, { cache: 'no-store' });
  return readData<Record<string, any>>(response);
}


export interface RechargeOrderItem {
  addTime?: string;
  amount?: number | string;
  type?: string;
  postscript?: string;
  statusType?: string;
  [key: string]: unknown;
}

export async function getRechargeOrders(params: { page?: number; size?: number } = {}): Promise<{ records: RechargeOrderItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 15));
  const response = await fetch(`${SERVER_API_BASE}/api/user/rechargeOrder/list?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return {
    records: Array.isArray(data?.records) ? data.records : [],
    total: Number(data?.total || 0),
  };
}


export interface InquiryItem {
  id: number;
  content?: string;
  status?: number;
  createTime?: string;
  product?: { productId?: number; productName?: string; picThumb?: string };
  replies?: Array<{ content?: string; createTime?: string; replyType?: number }>;
  [key: string]: unknown;
}

export async function getInquiryList(params: { page?: number; size?: number; status?: number } = {}): Promise<{ records: InquiryItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 10));
  if (params.status !== undefined) query.set('status', String(params.status));
  const response = await fetch(`${SERVER_API_BASE}/api/user/priceInquiry/list?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return { records: Array.isArray(data?.records) ? data.records : [], total: Number(data?.total || 0) };
}

export async function getInquiryDetail(id: number): Promise<Record<string, any> | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/user/priceInquiry/detail?id=${id}`, { cache: 'no-store' });
  return readData<Record<string, any>>(response);
}


export interface CreditOrderItem {
  orderId: number;
  orderSn?: string;
  orderTime?: string;
  creditAmount?: number | string;
  totalQuantity?: number;
  settlementStatus?: number;
  settlementStatusText?: string;
  riskStatus?: number;
  riskStatusText?: string;
  items?: Array<{ productId?: number; productName?: string; picThumb?: string; quantity?: number; price?: number | string }>;
}

export interface CreditDetail {
  creditLimit?: number | string;
  usedAmount?: number | string;
  availableAmount?: number | string;
  settlementType?: number;
  settlementDays?: number;
  remainingDays?: number;
  pendingOrders?: CreditOrderItem[];
  settledOrders?: CreditOrderItem[];
}

export async function getCreditDetail(): Promise<CreditDetail | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/user/user/creditDetail`, { cache: 'no-store' });
  return readData<CreditDetail>(response);
}


export interface GrouponRecordDetail {
  grouponPromotionRecordId?: number;
  productId?: number;
  productName?: string;
  picThumb?: string;
  grouponImage?: string;
  productPrice?: number | string;
  minGrouponPrice?: number | string;
  minGroupNum?: number;
  joinNumCount?: number;
  joinStatus?: number;
  joinStatusDesc?: string;
  endTime?: string;
  orderId?: number;
  shopTitle?: string;
  joinUsers?: Array<{ userId?: number; nickname?: string; avatar?: string; leader?: boolean; classIcon?: string }>;
  [key: string]: unknown;
}

export async function getGrouponRecordDetail(recordId: number): Promise<GrouponRecordDetail | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/promotion/groupon/record/details?grouponPromotionRecordId=${recordId}`, { cache: 'no-store' });
  return readData<GrouponRecordDetail>(response);
}


export async function getGrouponBanners(): Promise<string[]> {
  const response = await fetch(`${SERVER_API_BASE}/api/promotion/groupon/imageList`, { cache: 'no-store' });
  const data = await readData<any>(response);
  const records = Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : [];
  return records.map((item: any) => String(item?.pcGrouponImage || '')).filter(Boolean);
}

export interface GrouponListItem {
  productId?: number;
  grouponPromotionItemId?: number;
  productName?: string;
  picThumb?: string;
  grouponPrice?: number | string;
  productPrice?: number | string;
  minGroupNum?: number;
  joinNumCount?: number;
  /** 拼团活动结束时间（旧版 JoiningGoodsList 倒计时用） */
  endTime?: string;
  /** 是否允许参与（false 显示「仅限会员」灰态） */
  canJoin?: boolean;
  restrictTip?: string;
  /** 阶梯团档位 JSON（[{groupNumKey, groupNum}]） */
  groupNum?: string;
  [key: string]: unknown;
}

export async function getGrouponItems(params: { page?: number; size?: number; keyword?: string } = {}): Promise<{ records: GrouponListItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 20));
  if (params.keyword) query.set('keyword', params.keyword);
  const response = await fetch(`${SERVER_API_BASE}/api/promotion/groupon/itemList?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return { records: Array.isArray(data?.records) ? data.records : [], total: Number(data?.total || 0) };
}


export interface FeedbackListItem {
  id?: number;
  content?: string;
  addTime?: string;
  reply?: { content?: string; addTime?: string };
  [key: string]: unknown;
}

export async function getFeedbackList(params: { page?: number; size?: number; orderId?: number; orderSn?: string } = {}): Promise<{ records: FeedbackListItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 10));
  if (params.orderId) query.set('orderId', String(params.orderId));
  if (params.orderSn) query.set('orderSn', params.orderSn);
  const response = await fetch(`${SERVER_API_BASE}/api/user/feedback/list?${query.toString()}`, { cache: 'no-store' });
  const data = await readData<any>(response);
  return { records: Array.isArray(data?.records) ? data.records : [], total: Number(data?.total || 0) };
}


export interface AftersalesRecordItem {
  aftersalesId?: number;
  /** 售后单号（Rust AftersalesVO.aftersales_sn） */
  aftersalesSn?: string;
  /** 售后类型名（Rust AftersalesVO.aftersales_type_name） */
  aftersalesTypeName?: string;
  orderSn?: string;
  addTime?: string;
  statusName?: string;
  /** 退款金额（Rust AftersalesVO.refund_amount，字符串） */
  refundAmount?: string;
  aftersalesItems?: Array<{ productId?: number; productName?: string; productSn?: string; picThumb?: string; quantity?: number }>;
  [key: string]: unknown;
}

export async function getAftersalesRecords(params: { page?: number; size?: number; authToken?: string } = {}): Promise<{ records: AftersalesRecordItem[]; total: number }> {
  const query = new URLSearchParams();
  query.set('page', String(params.page || 1));
  query.set('size', String(params.size || 10));
  // 该接口要求登录：服务端调用必须透传 accessToken cookie（与 getShopList 的 authToken 同口径）。
  // 此前裸 fetch 无 Authorization，后端恒拒、页面 catch 吞成空列表，售后记录页永远显示「暂无」（2026-11-22 体检修复）
  const headers: Record<string, string> = {};
  if (params.authToken) headers.Authorization = `Bearer ${params.authToken}`;
  const response = await fetch(`${SERVER_API_BASE}/api/user/aftersales/getRecord?${query.toString()}`, { cache: 'no-store', headers });
  const data = await readData<any>(response);
  return { records: Array.isArray(data?.records) ? data.records : [], total: Number(data?.total || 0) };
}
