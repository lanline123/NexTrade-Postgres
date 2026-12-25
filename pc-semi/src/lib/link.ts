/**
 * 装修/导航链接统一解析工具。
 *
 * 移植旧版 view/pc/utils/format.ts 的 urlFormat + sanitizeLinkUrl + seo-url.ts，
 * 语义与旧版逐一对齐：
 * - sanitizeLinkUrl：协议白名单（http/https/mailto/tel），拦 javascript:/data: 等存储型 XSS；
 *   先剔除空白与控制字符再判协议，防 "java\tscript:" 绕过；协议相对地址（//host）不放行
 * - urlFormat：对象型装修链接（path=product/list/article/brand/coupon/shop/…）解析为站内路由
 * - 站内相对路径统一补前导 "/"（补斜杠必须在安全过滤之后，否则带控制字符的串会躲过协议检测）
 */

import {
  canonicalCategoryPath,
  canonicalProductPath,
  normalizeSeoIdentification,
} from './seo-canonical';

/** 允许出现在装修链接里的协议，其余（javascript:/data:/vbscript: 等）一律拦掉 */
const SAFE_LINK_PROTOCOL = /^(https?|mailto|tel):$/i;

/** 可直接使用的链接形态：带协议、协议相对、站内绝对路径、锚点、查询串 */
const DIRECT_LINK = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#|\?)/i;

export function sanitizeLinkUrl(url: string | undefined | null): string {
  // 装修 picLink 常为 null/缺 path；resolveUrl 也可能回落 undefined，这里必须先挡空值
  if (url == null || typeof url !== 'string') {
    return '';
  }
  // 浏览器会忽略 URL 中的空白与控制字符，先剔除再判协议，避免 "java\tscript:" 这类绕过
  const cleaned = url.replace(/[\u0000-\u0020\u00a0\u2028\u2029]/g, '');
  if (!cleaned || cleaned.startsWith('//')) {
    return '';
  }
  const scheme = cleaned.match(/^[a-z][a-z0-9+.-]*:/i);
  if (scheme && !SAFE_LINK_PROTOCOL.test(scheme[0])) {
    return '';
  }
  return url;
}

function toInternalAbsolute(url: string): string {
  if (!url || DIRECT_LINK.test(url)) {
    return url;
  }
  return `/${url}`;
}

// ——————————————————————————————————————————————
// SEO 路径构造（移植 utils/seo-url.ts）
// ——————————————————————————————————————————————

const normalizeSeoPath = (value?: string | null) => {
  if (!value) {
    return '';
  }
  const trimmedValue = value.trim();
  if (!trimmedValue) {
    return '';
  }
  try {
    if (/^https?:\/\//i.test(trimmedValue)) {
      const parsedUrl = new URL(trimmedValue);
      return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}` || '/';
    }
    if (trimmedValue.startsWith('//')) {
      const parsedUrl = new URL(`https:${trimmedValue}`);
      return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}` || '/';
    }
  } catch {
    return '';
  }
  return trimmedValue.startsWith('/') ? trimmedValue : `/${trimmedValue}`;
};

const appendQuery = (path: string, query: Record<string, string | number | undefined | null>) => {
  if (!path) {
    return '';
  }
  const [pathname, search = ''] = path.split('?');
  const params = new URLSearchParams(search);
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    params.set(key, String(value));
  });
  const queryString = params.toString();
  const normalizedPath = pathname || '/';
  return queryString ? `${normalizedPath}?${queryString}` : normalizedPath;
};

const isSupportedPathPrefix = (path: string, allowedPrefixes: string[]) => {
  return allowedPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`));
};

const resolveSeoPath = (
  seoLink: string | null | undefined,
  fallbackPath: string,
  options?: { allowedPrefixes?: string[] },
) => {
  const normalizedSeoPath = normalizeSeoPath(seoLink);
  if (!normalizedSeoPath) {
    return fallbackPath;
  }
  if (options?.allowedPrefixes?.length && !isSupportedPathPrefix(normalizedSeoPath, options.allowedPrefixes)) {
    return fallbackPath;
  }
  return normalizedSeoPath;
};

/**
 * 后端 seoLink 形态不统一（各接口历史口径）：可能是裸标识（slug）、
 * slug.{sn}、/product/{slug}.{sn}、/item/{sn} 完整路径乃至绝对 URL。
 * 统一拆出 { identification, sn } 后按 canonical 形态重拼，
 * 不再把 seoLink 原样当 href（裸 slug 原样输出会落到 /{slug} 兜底页）。
 * 拆不出标识时 identification 为 ''，调用方回落无名规范形态。
 */
function parseProductSeoLink(seoLink: string | null | undefined): {
  identification: string;
  sn: string;
  query: string;
} {
  const raw = String(seoLink || '').trim();
  if (!raw) return { identification: '', sn: '', query: '' };
  let segment = raw;
  let query = '';
  if (/^(?:https?:)?\/\//i.test(raw) || raw.startsWith('/')) {
    const normalized = normalizeSeoPath(raw);
    const path = normalized.split(/[?#]/)[0];
    const match = path.match(/^\/(?:product|item)\/(.+?)\/?$/i);
    if (!match) return { identification: '', sn: '', query: '' };
    segment = match[1].split('/').filter(Boolean).pop() || '';
    const queryIndex = normalized.indexOf('?');
    if (queryIndex >= 0) query = normalized.slice(queryIndex + 1).split('#')[0];
  }
  try {
    segment = decodeURIComponent(segment);
  } catch {
    /* 保持原样 */
  }
  const dot = segment.lastIndexOf('.');
  if (dot > 0 && dot < segment.length - 1) {
    return {
      identification: normalizeSeoIdentification(segment.slice(0, dot)),
      sn: segment.slice(dot + 1),
      query,
    };
  }
  // 纯数字段是 id、含大写的段是 SN 本身（标识恒小写），都不是 slug
  if (/^\d+$/.test(segment) || segment !== segment.toLowerCase()) {
    return { identification: '', sn: segment, query };
  }
  // 裸标识：整段即 slug（SN 本身由调用方另行提供；与 SN 撞形时在 productHref 内排除）
  return { identification: normalizeSeoIdentification(segment), sn: '', query };
}

/**
 * 分类 seoLink 同理：裸标识、/category/{slug}，或旧形态 /list?categoryId=…、
 * /search?cat=…（拆出 id 供无标识时拼 /category/{id}）。数字段是 id、不是标识。
 */
function parseCategorySeoLink(seoLink: string | null | undefined): {
  identification: string;
  id: string;
} {
  const raw = String(seoLink || '').trim();
  if (!raw) return { identification: '', id: '' };
  let segment = raw;
  if (/^(?:https?:)?\/\//i.test(raw) || raw.startsWith('/')) {
    const normalized = normalizeSeoPath(raw);
    const path = normalized.split(/[?#]/)[0];
    const match = path.match(/^\/(?:category|list)\/(.+?)\/?$/i);
    if (!match) {
      const queryIndex = normalized.indexOf('?');
      const params = new URLSearchParams(
        queryIndex >= 0 ? normalized.slice(queryIndex + 1).split('#')[0] : '',
      );
      return { identification: '', id: params.get('categoryId') || params.get('cat') || '' };
    }
    segment = match[1].split('/').filter(Boolean).pop() || '';
  }
  try {
    segment = decodeURIComponent(segment);
  } catch {
    /* 保持原样 */
  }
  if (/^\d+$/.test(segment)) return { identification: '', id: segment };
  return { identification: normalizeSeoIdentification(segment), id: '' };
}

export interface ProductHrefItem {
  productId?: string | number | null;
  productSn?: string | number | null;
  sn?: string | number | null;
  seoIdentification?: string | null;
  seoLink?: string | null;
}

/**
 * 全站商品链接统一入口（SEO slug 规范形态，原版有）：
 * 有 SN → canonicalProductPath（/product/{seoIdentification}.{sn}，无标识 /product/{sn}）；
 * 无 SN 回落 /product/{productId}（详情页再 301 归一到带名形态）；
 * 两者皆无返回 ''（与 buildProductPath 空口径一致，调用方自行回落 /search 等）。
 * seoIdentification 优先，缺失时从 seoLink（裸 slug / slug.sn / 完整路径）拆标识。
 */
export function productHref(
  item: ProductHrefItem | Record<string, any> | null | undefined,
): string {
  if (!item) return '';
  const parsed = parseProductSeoLink(item.seoLink);
  const sn = String(item.productSn ?? item.sn ?? '').trim() || parsed.sn;
  let identification = normalizeSeoIdentification(item.seoIdentification) || parsed.identification;
  // seoLink 恰为 SN 本身（小写形态可通过 slug 校验）时不是标识，避免拼成 /product/{sn小写}.{sn}
  if (identification && sn && identification === sn.toLowerCase()) identification = '';
  const basePath = sn
    ? canonicalProductPath(sn, identification)
    : item.productId !== undefined && item.productId !== null && item.productId !== ''
      ? `/product/${item.productId}`
      : '';
  // seoLink 完整路径自带的业务 query（skuId/type 等）原样保留
  return basePath && parsed.query ? `${basePath}?${parsed.query}` : basePath;
}

export interface CategoryHrefItem {
  categoryId?: string | number | null;
  id?: string | number | null;
  seoIdentification?: string | null;
  seoLink?: string | null;
}

/**
 * 全站分类链接统一入口：有标识 → /category/{seoIdentification}；
 * 无标识时有 fallback（如现行 /list?categoryId=…、/search?categoryId=…）原样返回，
 * 不改坏现行可用形态；无 fallback 回落 canonicalCategoryPath（/category/{id}）。
 */
export function categoryHref(
  item: CategoryHrefItem | Record<string, any> | null | undefined,
  fallback?: string,
): string {
  const parsed = parseCategorySeoLink(item?.seoLink);
  const identification =
    normalizeSeoIdentification(item?.seoIdentification) || parsed.identification;
  const categoryId = item?.categoryId ?? item?.id ?? (parsed.id || undefined);
  if (identification) {
    return canonicalCategoryPath(categoryId, identification);
  }
  if (fallback !== undefined) return fallback;
  return canonicalCategoryPath(categoryId);
}

export const buildProductPath = ({
  seoLink,
  seoIdentification,
  sn,
  skuId,
  type,
  grouponPromotionRecordId,
  shopId,
}: {
  seoLink?: string | null;
  seoIdentification?: string | null;
  sn?: string | number | null;
  skuId?: string | number | null;
  type?: string | null;
  grouponPromotionRecordId?: string | number | null;
  shopId?: string | number | null;
}) => {
  // 与 productHref 同口径：规范形态 /product/{slug}.{sn}，不再产出 /item/{sn}
  const basePath = productHref({ productSn: sn, seoIdentification, seoLink });
  return appendQuery(basePath, { skuId, type, grouponPromotionRecordId, shopId });
};

export const buildCategoryPath = ({
  seoLink,
  seoIdentification,
  id,
  pId,
}: {
  seoLink?: string | null;
  seoIdentification?: string | null;
  id?: string | number | null;
  pId?: string | number | null;
}) => {
  // 与 categoryHref 同口径：有标识 /category/{slug}，无标识 /category/{id}
  const basePath = categoryHref({ categoryId: id, seoIdentification, seoLink });
  return appendQuery(basePath, { pId });
};

export const buildShopPath = ({
  seoLink,
  id,
}: {
  seoLink?: string | null;
  id?: string | number | null;
}) => {
  const fallbackPath = id ? `/shop/${id}` : '';
  return resolveSeoPath(seoLink, fallbackPath, { allowedPrefixes: ['/shop'] });
};

/** 店铺分组链接（移植 utils/shop-group.ts groupLinkUrl） */
function groupLinkUrl(link: { path?: string; groupIds?: unknown; id?: unknown; data?: Record<string, unknown> }): string {
  const raw = link.groupIds ?? (link.data as { groupIds?: unknown } | undefined)?.groupIds ?? [link.id ?? (link.data as { id?: unknown } | undefined)?.id];
  const values = Array.isArray(raw) ? raw : String(raw).split(',');
  const ids = [...new Set(values.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647))];
  if (!ids.length) return '';
  return (link.path === 'storeGroup' ? '/store/list' : '/shop/list') + '?groupIds=' + ids.join(',');
}

function resolveUrl(params: string | undefined | null | { path?: string; [key: string]: unknown }): string {
  if (params == null) {
    return '';
  }
  if (typeof params === 'string') {
    return params;
  }
  switch (params.path) {
    case 'product':
      return buildProductPath({
        seoLink: params.seoLink as string | null | undefined,
        seoIdentification: params.seoIdentification as string | null | undefined,
        sn: (params.sn ?? params.id) as string | number | null | undefined,
        skuId: params.skuId as string | number | null | undefined,
        type: params.type as string | null | undefined,
        grouponPromotionRecordId: params.grouponPromotionRecordId as string | number | null | undefined,
        shopId: params.shopId as string | number | null | undefined,
      });
    case 'exchange':
      return '/exchange/' + params.id;
    case 'list':
      return buildCategoryPath({
        seoLink: params.seoLink as string | null | undefined,
        seoIdentification: params.seoIdentification as string | null | undefined,
        id: (params.id ?? (params.data as { id?: unknown } | undefined)?.id) as string | number | null | undefined,
        pId: params.pId as string | number | null | undefined,
      });
    case 'article':
      // 咨询页面
      return '/article/news/list?articleId=' + params.id;
    case 'brand':
      // 品牌搜索
      return '/brand/' + params.id;
    case 'coupon':
      // 优惠券详情
      return '/coupon/list/?id=' + params.id;
    case 'shop':
      // 店铺页面
      return buildShopPath({
        seoLink: params.seoLink as string | null | undefined,
        id: params.id as string | number | null | undefined,
      });
    case 'shopGroup':
    case 'storeGroup':
      return groupLinkUrl(params);
    case 'store':
      return '/store/?id=' + params.id;
    case 'base': {
      // 基础页面：统一补前导 "/"，并去掉 link 自带的多余斜杠。
      // 首页配置常为 link:"/"，若直接拼接会得到 "//"，再被 sanitizeLinkUrl 当成协议相对地址拦成空串。
      const baseLink = String(params.link ?? '');
      if (!baseLink) return '';
      return `/${baseLink.replace(/^\/+/, '')}`;
    }
    case 'order':
      return `/member/order/info?id=${params.id}`;
    case 'custom': {
      // 自定义页面：外链原样返回；站内相对路径补前导 "/"（与 base 分支保持一致）。
      const customLink = String(params.link ?? '');
      if (!customLink) return '';
      // 必须按前缀判外链："javascript:alert('http://')" 这类串也会包含 http，不能用 indexOf 判
      return /^https?:\/\//i.test(customLink) ? customLink : `/${customLink.replace(/^\/+/, '')}`;
    }
    case 'storeInfo':
      return '/store/info?shopId=' + params.shopId;
    default:
      return typeof params.path === 'string' ? params.path : '';
  }
}

/** 链接格式化总入口：安全过滤 → 解析 → 补前导斜杠 */
export function urlFormat(params: string | undefined | null | { path?: string; [key: string]: unknown }): string {
  // 补前导斜杠必须放在安全过滤之后：否则 "java\tscript:alert(1)" 这类含控制字符的串会因开头被改成 "/" 而躲过协议检测
  return toInternalAbsolute(sanitizeLinkUrl(resolveUrl(params)));
}

/**
 * 导航/装修链接对象（{ link, appLink, path, id, data… }）→ 站内可跳转地址。
 * 组合 urlFormat：对象型走全量 path 分支，纯字符串走安全过滤 + 补斜杠。
 */
export function navLinkHref(item: { link?: unknown } | null | undefined): string {
  const link = item?.link;
  if (link == null) return '';
  if (typeof link === 'string') return urlFormat(link);
  if (typeof link === 'object') {
    const obj = link as Record<string, unknown>;
    // 对象带 path 分支信息 → 全量解析；只有 link 字符串 → 按自定义链接处理
    if (obj.path && obj.path !== 'custom') return urlFormat(obj as { path?: string });
    return urlFormat(String(obj.link ?? ''));
  }
  return '';
}
