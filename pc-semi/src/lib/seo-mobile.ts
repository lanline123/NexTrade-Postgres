/**
 * PC ↔ H5 对应关系（SEO 缺口 6，原版有 · v6 mobileMappings 口径）。
 *
 * v6 由后端 `sys/seo/page` 下发 h5Url，PC 输出
 * `<link rel="alternate" media="only screen and (max-width: 640px)">`
 * 并在 SSR 中间件按手机 UA 302 到 H5 对应页。我方无该枢纽消费，
 * 故在 PC 侧以同一映射表实现：alternate（layout/各页 metadata 的
 * `alternates.media`，Next 14 原生支持）与 middleware 手机 UA 跳转
 * 共用本模块，避免两处映射漂移。客户端 MobileRedirect 亦复用。
 *
 * 映射范围与 v6 mobileMappings 一致：home / product / category /
 * article（资讯+帮助）/ shop。无法映射的路径返回 null——不输出
 * alternate、服务端不跳转（宁缺勿错指）。
 *
 * 本模块必须保持 edge 安全（middleware 引用）：无 Node 专属 API、
 * 不引用 i18n/api 等带副作用模块。
 */

export const MOBILE_ALTERNATE_MEDIA = 'only screen and (max-width: 640px)';

const MOBILE_UA_PATTERN =
  /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile|phone|harmonyos|openharmony|hm os|arkweb/i;

/**
 * 爬虫 UA 永不服务端跳转：手机版爬虫（Googlebot smartphone 等）须拿到
 * PC 页 + alternate 信号自行决定移动版收录，302 会把 PC 页从索引里
 * 顶掉。收录检查的 TigshopSeoCheck 手机 UA 不含下列词，照常跳转。
 */
const CRAWLER_UA_PATTERN =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|sogou|yandex|duckduck|applebot|petalbot|bytespider|gptbot|claudebot|ccbot|amazonbot|semrush|ahrefs|mj12|dotbot|headless/i;

export function isMobileUserAgent(ua: string | null | undefined): boolean {
  return MOBILE_UA_PATTERN.test(String(ua || ''));
}

export function isCrawlerUserAgent(ua: string | null | undefined): boolean {
  return CRAWLER_UA_PATTERN.test(String(ua || ''));
}

/** 商品 slug 取 SN：最后一段含 "." 时取点后部分（与 extractProductSnFromSlug 同口径）。 */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function extractSn(segment: string): string {
  const last = segment.split('/').filter(Boolean).pop() || '';
  const dot = last.lastIndexOf('.');
  if (dot < 0 || dot === last.length - 1) return last;
  return last.slice(dot + 1);
}

function toSearchParams(search: string | URLSearchParams | null | undefined): URLSearchParams {
  if (!search) return new URLSearchParams();
  if (search instanceof URLSearchParams) return search;
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
}

/**
 * PC 内部路径（已剥语言前缀）+ query → H5 路径后缀（相对 H5 根，
 * 如 `/pages/product/index?sn=xxx`；首页为 ''）。无法映射返回 null。
 */
export function mapPcPathToH5(
  pathname: string,
  search?: string | URLSearchParams | null,
): string | null {
  const path = (pathname || '/').replace(/\/+$/, '') || '/';
  const params = toSearchParams(search);
  const param = (key: string) => (params.get(key) || '').trim();

  if (path === '/' || path === '/index') return '';

  // 商品：/item/{sn} 恒按 sn（v6 与收录检查期望 pages/product/index?sn=）；
  // /product/{seo片段}.{sn} 取 sn；/product/{纯数字} 是站内 id 形态，
  // H5 商品页同时认 id/sn，数字段按 id 传，避免拿 id 当 sn 查不到。
  const itemMatch = path.match(/^\/item\/(.+)$/);
  if (itemMatch) {
    const sn = extractSn(safeDecode(itemMatch[1]));
    return sn ? `/pages/product/index?sn=${encodeURIComponent(sn)}` : null;
  }
  const productMatch = path.match(/^\/product\/(.+)$/);
  if (productMatch) {
    const segment = safeDecode(productMatch[1]);
    const sn = extractSn(segment);
    if (!sn) return null;
    if (!segment.includes('.') && /^\d+$/.test(sn)) {
      return `/pages/product/index?id=${encodeURIComponent(sn)}`;
    }
    return `/pages/product/index?sn=${encodeURIComponent(sn)}`;
  }

  // 分类：/list?cat=、/search?cat=、/category/...?cat= → H5 搜索结果（认 cat）。
  // 只有 seoLink slug、无 cat 时本地无法解析分类 id，不映射（不猜）。
  if (path === '/category') return '/pages/productCate/index';
  if (path === '/list' || path === '/search' || path.startsWith('/category/')) {
    const cat = param('cat') || param('categoryId');
    if (cat) return `/pages/search/result?cat=${encodeURIComponent(cat)}`;
    if (path.startsWith('/category/')) return null;
    const keyword = param('keyword');
    if (keyword) return `/pages/search/result?keyword=${encodeURIComponent(keyword)}`;
    const brand = param('brand') || param('brandId');
    if (brand) return `/pages/search/result?brandId=${encodeURIComponent(brand)}`;
    return path === '/search' ? '/pages/search/index' : '/pages/search/result';
  }

  // 文章：资讯/帮助详情 H5 认 id；列表态对应 H5 列表页。
  if (path === '/article/news/list' || path === '/article/news/info') {
    const articleId = param('articleId');
    if (articleId) return `/pages/article/news/detail?id=${encodeURIComponent(articleId)}`;
    const categorySn = param('categoryId') || param('categorySn');
    return categorySn
      ? `/pages/article/news/list?id=${encodeURIComponent(categorySn)}`
      : '/pages/article/news/list';
  }
  if (path === '/article/issue/info') {
    const articleId = param('articleId');
    if (articleId) return `/pages/article/issue/detail?id=${encodeURIComponent(articleId)}`;
    return '/pages/article/issue/list';
  }
  if (path === '/article/issue' || path === '/help') return '/pages/article/issue/list';
  if (path === '/article' || path === '/article/news') return '/pages/article/news/list';

  // 店铺：/shop/{id}、店铺街、店铺分类。
  const shopMatch = path.match(/^\/shop\/(\d+)$/);
  if (shopMatch) return `/pages/shop/index?shopId=${shopMatch[1]}`;
  if (path === '/shop' || path === '/shop/list') return '/pages/shop/list';
  const shopCategoryMatch = path.match(/^\/shopcategory\/(\d+)$/);
  if (shopCategoryMatch) return `/pages/shop/category?shopId=${shopCategoryMatch[1]}`;

  return null;
}

/** 规整域名配置为 origin（补 https、去尾斜杠与路径）；非法返回 ''。 */
export function normalizeOrigin(raw: string | null | undefined): string {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!value) return '';
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).origin;
  } catch {
    return '';
  }
}

/**
 * 拼 H5 绝对地址：h5Domain 配置优先（可带 /mobile 等路径根），
 * 缺省回落 PC 同域 /mobile（v6 h5Root 口径）。h5Domain 与 PC 同域
 * 且路径为根时按 /mobile 处理，防配置成 PC 域名把手机用户跳回 PC 首页。
 */
export function buildH5Url(
  h5Domain: string | null | undefined,
  suffix: string,
  fallbackOrigin: string,
): string {
  const fallback = `${normalizeOrigin(fallbackOrigin) || fallbackOrigin.replace(/\/+$/, '')}/mobile`;
  let root = fallback;
  const configured = String(h5Domain || '').trim().replace(/\/+$/, '');
  if (configured) {
    try {
      const url = new URL(/^https?:\/\//i.test(configured) ? configured : `https://${configured}`);
      const sameOrigin = normalizeOrigin(fallbackOrigin) === url.origin;
      if (!(sameOrigin && (url.pathname === '/' || url.pathname === ''))) {
        root = `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
      }
    } catch {
      root = fallback;
    }
  }
  return suffix ? `${root}${suffix}` : `${root}/`;
}

/** metadata `alternates.media` 片段；无法映射时返回 undefined（不输出）。 */
export function mobileAlternateMedia(
  pathname: string,
  search: string | URLSearchParams | null | undefined,
  h5Domain: string | null | undefined,
  fallbackOrigin: string,
): Record<string, string> | undefined {
  const suffix = mapPcPathToH5(pathname, search);
  if (suffix === null) return undefined;
  return { [MOBILE_ALTERNATE_MEDIA]: buildH5Url(h5Domain, suffix, fallbackOrigin) };
}

export interface SeoBaseConfig {
  autoRedirect: boolean;
  h5Domain: string;
  pcDomain: string;
}

const API_BASE = (process.env.PC_API_BASE || 'https://battery.recy.cc').replace(/\/$/, '');

let baseConfigMemo: { at: number; ttl: number; value: SeoBaseConfig | null } | null = null;

/**
 * 读后台 base 配置（现有公开链 GET /api/common/config/base，与
 * MobileRedirect/getHeaderBootstrap 同源），进程内缓存 60s。
 * 读不到返回 null：调用方默认关（不跳转；alternate/robots 回落 env），
 * 失败只缓存 10s 避免后端抖动时长时间误关。
 */
export async function fetchSeoBaseConfig(): Promise<SeoBaseConfig | null> {
  const now = Date.now();
  if (baseConfigMemo && now - baseConfigMemo.at < baseConfigMemo.ttl) {
    return baseConfigMemo.value;
  }
  try {
    const response = await fetch(`${API_BASE}/api/common/config/base`, {
      // no-store 防 Next Data Cache 把配置冻住；新鲜度由上方进程内 memo 控制
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json: any = await response.json().catch(() => null);
    const data = json?.data ?? json ?? {};
    const value: SeoBaseConfig = {
      autoRedirect: Number(data?.autoRedirect) === 1,
      h5Domain: String(data?.h5Domain || ''),
      pcDomain: String(data?.pcDomain || ''),
    };
    baseConfigMemo = { at: now, ttl: 60_000, value };
    return value;
  } catch {
    baseConfigMemo = { at: now, ttl: 10_000, value: null };
    return null;
  }
}

/**
 * 给已有 alternates（canonical/languages）补 media alternate。
 * 页面级 generateMetadata 返回 alternates 会整段覆盖布局的，故凡
 * 自带 alternates 的可映射页面都须经此补齐，否则 alternate 丢失。
 */
export async function withMobileAlternate<T extends Record<string, unknown>>(
  alternates: T,
  pathname: string,
  search: string | URLSearchParams | null | undefined,
  fallbackOrigin: string,
): Promise<T & { media?: Record<string, string> }> {
  const config = await fetchSeoBaseConfig();
  const media = mobileAlternateMedia(pathname, search, config?.h5Domain, fallbackOrigin);
  return media ? { ...alternates, media } : alternates;
}
