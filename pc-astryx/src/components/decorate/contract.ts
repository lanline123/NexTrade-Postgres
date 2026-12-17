/**
 * PC 装修字段契约（纯函数层，服务端预取与客户端渲染共用）。
 * 口径对齐 pc-semi src/decorate/{types,prefetch-shared}.ts、
 * components/modules/shared.tsx 的纯函数部分与 src/lib/{link,image,inquiry}.ts。
 * 28 型 = 新链 20 + 原版独有迁新链 8（旧 camelCase 类型已下线，不再兼容）。
 */

export type AnyRecord = Record<string, any>;

export interface ModuleProps<T = AnyRecord> {
  module: T;
  /** 服务端首屏预取注水数据（Decorate.tsx 按类型取数后透传）；无值时客户端自取。 */
  initialData?: any;
}

export interface ProductItem {
  productId?: number;
  categoryId?: number;
  sales?: number | string;
  productSn?: string;
  seoLink?: string;
  productName?: string;
  productBrief?: string;
  brief?: string;
  productPrice?: number | string;
  isInquiry?: number | string;
  inquiryState?: string;
  minPricedPrice?: number | string | null;
  picThumb?: string;
  picUrl?: string;
  productStock?: number;
  virtualSales?: number;
  shop?: { shopTitle?: string };
  [key: string]: any;
}

export function isRecord(value: unknown): value is AnyRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Number 有限则取之，否则回退（pc-semi px/pxNum 同语义）。 */
export function px(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/* ---------------- 链接（pc-semi lib/link.ts urlFormat/navHref 口径） ---------------- */

const SAFE_LINK_PROTOCOL = /^(https?|mailto|tel):$/i;
const DIRECT_LINK = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#|\?)/i;

export function sanitizeLinkUrl(url: string | undefined | null): string {
  if (url == null || typeof url !== 'string') return '';
  const cleaned = url.replace(/[\u0000-\u0020\u00a0\u2028\u2029]/g, '');
  if (!cleaned || cleaned.startsWith('//')) return '';
  const scheme = cleaned.match(/^[a-z][a-z0-9+.-]*:/i);
  if (scheme && !SAFE_LINK_PROTOCOL.test(scheme[0])) return '';
  return url;
}

function toInternalAbsolute(url: string): string {
  if (!url || DIRECT_LINK.test(url)) return url;
  return `/${url}`;
}

const normalizeSeoPath = (value?: string | null) => {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed);
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
    }
    if (trimmed.startsWith('//')) {
      const parsed = new URL(`https:${trimmed}`);
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
    }
  } catch {
    return '';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};

const appendQuery = (path: string, query: Record<string, string | number | undefined | null>) => {
  if (!path) return '';
  const [pathname, search = ''] = path.split('?');
  const params = new URLSearchParams(search);
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    params.set(key, String(value));
  });
  const qs = params.toString();
  const normalized = pathname || '/';
  return qs ? `${normalized}?${qs}` : normalized;
};

const resolveSeoPath = (seoLink: string | null | undefined, fallbackPath: string, allowedPrefixes?: string[]) => {
  const normalized = normalizeSeoPath(seoLink);
  if (!normalized) return fallbackPath;
  if (allowedPrefixes?.length && !allowedPrefixes.some((p) => normalized === p || normalized.startsWith(`${p}/`) || normalized.startsWith(`${p}?`))) {
    return fallbackPath;
  }
  return normalized;
};

/**
 * 对象型装修链接 → 站内路由。路径形态与 pc-semi 一致；
 * pc-astryx 尚无对应页面的路由（/item、/list、/shop 等）原样保留，
 * 待对应尾巴线补页后自动通达，不在此处改口径。
 */
function resolveUrl(params: string | undefined | null | { path?: string; [key: string]: unknown }): string {
  if (params == null) return '';
  if (typeof params === 'string') return params;
  switch (params.path) {
    case 'product': {
      const sn = (params.sn ?? params.id) as string | number | null | undefined;
      const base = resolveSeoPath(params.seoLink as string | null | undefined, sn ? `/product/${sn}` : '', ['/item', '/product']);
      return appendQuery(base, {
        skuId: params.skuId as string | number | null | undefined,
        type: params.type as string | null | undefined,
        grouponPromotionRecordId: params.grouponPromotionRecordId as string | number | null | undefined,
        shopId: params.shopId as string | number | null | undefined,
      });
    }
    case 'exchange':
      return '/exchange/' + params.id;
    case 'list': {
      const id = params.id as string | number | null | undefined;
      const base = resolveSeoPath(params.seoLink as string | null | undefined, id ? `/category/${id}` : '', ['/list', '/category']);
      return appendQuery(base, { pId: params.pId as string | number | null | undefined });
    }
    case 'article':
      return '/article/news/list?articleId=' + params.id;
    case 'brand':
      return '/brand/' + params.id;
    case 'coupon':
      return '/coupon/list/?id=' + params.id;
    case 'shop': {
      const id = params.id as string | number | null | undefined;
      return resolveSeoPath(params.seoLink as string | null | undefined, id ? `/shop/${id}` : '', ['/shop']);
    }
    case 'shopGroup':
    case 'storeGroup': {
      const raw = params.groupIds ?? (params.data as AnyRecord | undefined)?.groupIds ?? [params.id ?? (params.data as AnyRecord | undefined)?.id];
      const values = Array.isArray(raw) ? raw : String(raw).split(',');
      const ids = [...new Set(values.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647))];
      if (!ids.length) return '';
      return (params.path === 'storeGroup' ? '/store/list' : '/shop/list') + '?groupIds=' + ids.join(',');
    }
    case 'store':
      return '/store/?id=' + params.id;
    case 'base': {
      const baseLink = String(params.link ?? '');
      if (!baseLink) return '';
      return `/${baseLink.replace(/^\/+/, '')}`;
    }
    case 'order':
      return `/member/order/info?id=${params.id}`;
    case 'custom': {
      const customLink = String(params.link ?? '');
      if (!customLink) return '';
      return /^https?:\/\//i.test(customLink) ? customLink : `/${customLink.replace(/^\/+/, '')}`;
    }
    case 'storeInfo':
      return '/store/info?shopId=' + params.shopId;
    default:
      return typeof params.path === 'string' ? params.path : '';
  }
}

/** 链接格式化总入口：安全过滤 → 解析 → 补前导斜杠（顺序不可换，防协议绕过）。 */
export function urlFormat(params: string | undefined | null | { path?: string; [key: string]: unknown }): string {
  return toInternalAbsolute(sanitizeLinkUrl(resolveUrl(params)));
}

/** 装修链接（字符串 / {link} / {data:{link}} / 对象型 path）→ 可跳转地址，空为 ''。 */
export function navHref(raw?: string | AnyRecord | null): string {
  if (!raw) return '';
  if (typeof raw === 'string') return urlFormat(raw);
  if (raw.path && raw.path !== 'custom') return urlFormat(raw as { path?: string });
  const direct = typeof raw.link === 'string' ? raw.link : typeof raw.href === 'string' ? raw.href : '';
  if (direct) return urlFormat(direct);
  if (isRecord(raw.data)) {
    const dataLink = typeof raw.data.link === 'string' ? raw.data.link : typeof raw.data.href === 'string' ? raw.data.href : '';
    if (dataLink) return urlFormat(dataLink);
  }
  return '';
}

/** 契约链接归一（字符串 / {link,title} / {data}），空返回 ''。 */
export function linkHref(link: any): string {
  if (!link) return '';
  if (typeof link === 'string') return link;
  if (typeof link === 'object') return String(link.link || link.data || '');
  return '';
}

/* ---------------- 图片 ---------------- */

/** 相对路径拼接 storageUrl；pc-astryx 无 layout 注入点，storageUrl 由环境变量提供（缺省空串=原样）。 */
const STORAGE_URL = (() => {
  const raw = (typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_STORAGE_URL : '') || '';
  const trimmed = raw.trim();
  return trimmed && !trimmed.endsWith('/') ? `${trimmed}/` : trimmed;
})();

export function imageFormat(path: string | undefined | null): string {
  if (!path) return '';
  return path.includes('http') ? path : STORAGE_URL + path;
}

export function picSrc(pic?: AnyRecord | null): string {
  return imageFormat(pic?.picUrl || pic?.picThumb || '');
}

/* ---------------- 标题归一（平铺旧字段 → title 契约） ---------------- */

export function normalizeLegacyTitle(type: string, m: AnyRecord): AnyRecord {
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
    const legacyName = typeof m.titleName === 'string' ? m.titleName.trim() : '';
    legacy = legacyName ? { showTitle: 1, titleText: legacyName } : null;
  }
  if (!legacy) return m;
  const defined = Object.fromEntries(Object.entries(legacy).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const current = m.title && typeof m.title === 'object' ? m.title : {};
  return { ...m, title: { ...defined, ...current } };
}

/* ---------------- 商品取数参数（prefetch-shared 同口径） ---------------- */

/**
 * 商品楼层查询串：1 指定 ids / 2 分类 / 3 标签 / 4 全部商品。
 * 返回 null = 不发请求（size=0，未配置选品）。
 */
export function buildDecorateProductListQuery(config: AnyRecord, columns: number, shopId: unknown): string | null {
  const productSelectType = Number(config.productSelectType || 0);
  const params = new URLSearchParams({ page: '1' });
  if (productSelectType === 1) {
    const rawIds = config.productIds;
    const ids = Array.isArray(rawIds) ? rawIds : typeof rawIds === 'string' && rawIds ? rawIds.split(',').filter(Boolean) : [];
    if (ids.length) {
      params.set('ids', ids.join(','));
      params.set('size', String(ids.length));
    } else {
      params.set('size', '0');
    }
  } else if (productSelectType === 2) {
    params.set('categoryId', String(config.productCategoryId ?? ''));
    params.set('size', String(px(config.productNumber, columns * 2)));
  } else if (productSelectType === 3) {
    params.set('introType', String(config.productTag ?? ''));
    params.set('size', String(px(config.productNumber, columns * 2)));
  } else if (productSelectType === 4) {
    const num = px(config.productNumber, 0);
    params.set('size', String(num > 0 ? num : columns * 2));
  } else {
    params.set('size', '0');
  }
  if (Number(shopId) > 0) params.set('shopId', String(shopId));
  if (params.get('size') === '0') return null;
  return params.toString();
}

export function decorateProductListExpectedSize(config: AnyRecord, columns: number): number {
  const productSelectType = Number(config.productSelectType || 0);
  if (productSelectType === 1) {
    const rawIds = config.productIds;
    const ids = Array.isArray(rawIds) ? rawIds : typeof rawIds === 'string' && rawIds ? rawIds.split(',').filter(Boolean) : [];
    return ids.length;
  }
  if (productSelectType === 2 || productSelectType === 3) return px(config.productNumber, columns * 2);
  if (productSelectType === 4) {
    const num = px(config.productNumber, 0);
    return num > 0 ? num : columns * 2;
  }
  return 0;
}

export function recommendPageParams(config: AnyRecord, pageNo: number, size: number): Record<string, unknown> {
  const selectType = Number(config.productSelectType);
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
}

export function recommendManualMaxNum(config: AnyRecord): number {
  const selectType = Number(config.productSelectType) || 0;
  const ids: unknown[] = Array.isArray(config.productIds) ? config.productIds : [];
  return selectType === 1 ? ids.length : Math.max(0, px(config.productNumber, 0));
}

export function recommendManualPageParams(config: AnyRecord, pageNo: number): Record<string, unknown> {
  const selectType = Number(config.productSelectType) || 0;
  const maxNum = recommendManualMaxNum(config);
  const size = 20 * pageNo < maxNum ? 20 : Math.max(0, maxNum - 20 * (pageNo - 1));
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
}

export function productGroupColumns(module: AnyRecord): number {
  const listStyle = Number(module.listStyle ?? 4);
  return listStyle === 6 ? 5 : listStyle === 7 ? 6 : 4;
}

export function productGroupTabQuery(group: AnyRecord | undefined, columns: number): string | null {
  if (!group) return null;
  if (group.sourceType === 'productGroup' && group.productGroupId) {
    return new URLSearchParams({ page: '1', size: String(columns * 3), productGroupId: String(group.productGroupId) }).toString();
  }
  if (group.sourceType === 'all') {
    return new URLSearchParams({ page: '1', size: String(columns * 3) }).toString();
  }
  const fromList = Array.isArray(group.productList) ? group.productList : [];
  const ids = fromList.map((item: any) => item.productId ?? item.id).filter((id: any) => Boolean(id) && String(id) !== '0');
  if (!ids.length) return null;
  return new URLSearchParams({ ids: ids.join(','), size: String(ids.length) }).toString();
}

export function decorateIdList(value: unknown): number[] {
  return (Array.isArray(value) ? value : [])
    .map((item: any) => px(typeof item === 'object' && item !== null ? item.productId ?? item.id : item, 0))
    .filter((id) => id > 0);
}

/** pc-cat-product-wide 取数配置：productIds 优先，否则 categoryId（数组取首个）拉 8 个。 */
export function catProductWideConfig(module: AnyRecord): AnyRecord {
  const productIds = decorateIdList(module.productIds);
  const categoryId = px(Array.isArray(module.categoryId) ? module.categoryId[0] : module.categoryId, 0);
  return productIds.length
    ? { productSelectType: 1, productIds, productNumber: productIds.length }
    : { productSelectType: 2, productCategoryId: categoryId, productNumber: 8 };
}

/** pc-cat-product-simple 取数配置：products 归一（缺省 selectType=1、数量 8）。 */
export function catProductSimpleConfig(module: AnyRecord): AnyRecord {
  const p = (module.products || {}) as AnyRecord;
  return {
    productSelectType: px(p.productSelectType, 1),
    productCategoryId: px(p.productCategoryId, 0),
    productNumber: px(p.productNumber, 8),
    productIds: decorateIdList(p.productIds),
    productTag: p.productTag,
  };
}

/** pc-recommend-manual 取数配置：products 归一（缺省 selectType=0、数量 50）。 */
export function recommendManualConfig(module: AnyRecord): AnyRecord {
  const p = (module.products || {}) as AnyRecord;
  return {
    productSelectType: px(p.productSelectType, 0),
    productIds: decorateIdList(p.productIds),
    productCategoryId: px(p.productCategoryId, 0),
    productTag: p.productTag,
    productNumber: px(p.productNumber, 50),
  };
}

/* ---------------- 商品/价格/询价 ---------------- */

export function productDetailHref(product: any): string {
  const sn = product?.productSn || '';
  return product?.seoLink || (sn ? `/product/${sn}` : `/product/${product?.productId ?? ''}`);
}

export function productSoldOut(product: any): boolean {
  if (!product) return false;
  if (Number(product.isSeckill) === 1) return Number(product.seckillStock ?? 1) === 0;
  return Number(product.productStock ?? 1) === 0;
}

export function productSkuList(product: any): any[] {
  const raw = product?.productSku;
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') return [raw];
  return [];
}

export type InquiryState = 'none' | 'partial' | 'all';

export function resolveInquiryState(product?: AnyRecord | null): InquiryState {
  if (!product) return 'none';
  const state = String(product.inquiryState ?? '');
  if (state === 'all' || state === 'partial' || state === 'none') return state;
  return Number(product.isInquiry) === 1 ? 'all' : 'none';
}

export function withInquiryParam(href: string): string {
  if (!href) return href;
  return href.includes('?') ? `${href}&inquiry=1` : `${href}?inquiry=1`;
}

/**
 * 展示价（CNY 口径）：空值返回 ''；≥1 万按万缩写（与 pc-semi currency
 * 中文阶梯同向，pc-astryx 暂无币种配置层，固定 ¥）。
 */
export function formatDisplayPrice(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  const num = Number(String(value).replace(/^[¥￥]/, ''));
  if (!Number.isFinite(num)) return String(value);
  const abs = Math.abs(num);
  if (abs >= 100000000) return `¥${trimZeros((num / 100000000).toFixed(2))}亿`;
  if (abs >= 10000) return `¥${trimZeros((num / 10000).toFixed(2))}万`;
  return `¥${num.toFixed(2)}`;
}

function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

export function splitDisplayPrice(value: unknown): { symbol: string; integer: string; decimals: string; suffix: string } {
  const formatted = formatDisplayPrice(value);
  const match = formatted.match(/^([^\d\s-]*?)\s*(-?[\d,]+(?:\.(\d+))?)(.*)$/);
  if (!match) return { symbol: '', integer: formatted, decimals: '', suffix: '' };
  const numeric = match[2].replace(/,/g, '');
  const dot = numeric.indexOf('.');
  const integer = dot >= 0 ? numeric.slice(0, dot) : numeric;
  const frac = dot >= 0 ? numeric.slice(dot + 1) : match[3] || '';
  const abbreviated = Boolean(match[4]);
  const decimals = abbreviated ? (frac ? `.${frac}` : '') : `.${(frac || '00').padEnd(2, '0').slice(0, 2)}`;
  return { symbol: match[1], integer, decimals, suffix: match[4] || '' };
}

/** 旧默认品牌红视为未自定义，跟随主题（pc-semi themeAwareColor）。 */
export const LEGACY_BRAND_REDS = new Set(['#ff4e4e', '#e1251b', '#e60012', '#ff4141']);

export function themeAwareColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  return LEGACY_BRAND_REDS.has(value.trim().toLowerCase()) ? fallback : value;
}

/** 秒杀/拼团列宽：style1=4列、2/3=5列、4/6=6列（扣列间距）。 */
export function decorateGoodsItemWidth(style: number, gap: number): string {
  const g = Math.max(0, Number.isFinite(gap) ? gap : 0);
  if (style === 1) return g > 0 ? `calc(25% - ${(g * 3) / 4}px)` : '25%';
  if (style === 2 || style === 3) return g > 0 ? `calc(20% - ${(g * 4) / 5}px)` : '20%';
  return g > 0 ? `calc(16.6667% - ${(g * 5) / 6}px)` : '16.6667%';
}

export const ACTIVITY_TYPE_TEXT: Record<number, string> = {
  1: '秒杀',
  3: '满减',
  4: '满折',
  5: '满赠',
  6: '限时折扣',
  7: '拼团',
};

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

export function countdownParts(remainingMs: number) {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** 热区 position 字符串（"left:10px;top:10px"）→ React style。 */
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

/* ---------------- Hero 分类楼层映射 ---------------- */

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

export function categoryListHref(categoryId: unknown, catFloorId: unknown, seoLink?: unknown): string {
  const seo = seoLink ? String(seoLink) : '';
  if (seo) return seo;
  return `/list?categoryId=${encodeURIComponent(String(categoryId ?? ''))}&pId=${encodeURIComponent(String(catFloorId ?? ''))}`;
}

export function resolveCategoryLink(rawLink: string, fallback: string): string {
  const link = String(rawLink || '').trim();
  if (!link || link === 'list') return fallback;
  return navHref(link) || fallback;
}

export function resolveCatNodeHref(cat: any, catFloorId: unknown): string {
  const fallback = categoryListHref(cat?.categoryId ?? cat?.id, catFloorId, cat?.seoLink);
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
  const firstFallback = categoryListHref(firstCat?.categoryId ?? firstCat?.id, catFloorId, firstCat?.seoLink);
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
  const title = nameLinks.length ? nameLinks.slice(0, 3).map((name) => name.categoryTitleName).join(' / ') : floorName || '类目';
  const firstPic = typeof firstCat?.pic === 'string' ? firstCat.pic : '';
  const imageUrl = typeof floor.imageUrl === 'string' ? floor.imageUrl : typeof firstCat?.categoryPic === 'string' ? firstCat.categoryPic : firstPic;
  return {
    id: String(catFloorId),
    title,
    iconFont: typeof floor.floorIcoFont === 'string' ? floor.floorIcoFont : undefined,
    imageUrl,
    useImage: Number(floor.useImage ?? (imageUrl ? 1 : 0)),
    catFloorNames: nameLinks,
    catList,
    entryLink,
  };
}

export function mapCatFloorJson(json: any): HeroCatItem[] {
  const raw = json?.data?.catFloor ?? json?.catFloor ?? [];
  return Array.isArray(raw)
    ? raw.map((floor: any, index: number) => toHeroCatItem(floor, index)).filter((item: HeroCatItem | null): item is HeroCatItem => item !== null)
    : [];
}
