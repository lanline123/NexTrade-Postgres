/**
 * pc-astryx 移植自 pc-semi 同名文件（口径不变，尾巴线F SEO/TDK）。
 *
 * SEO 规范 URL 形态（canonical 裁定，SEO-2）。
 *
 * 全站只认一套规范形态，sitemap / 内链 / canonical / 301 归一共用本文件，
 * 不再各写一套（审计 seo-diff 缺口 2-4）：
 * - 商品：/product/{seoIdentification}.{productSn}，无标识时 /product/{productSn}
 *   （/product/{id}、/product/{sn}、/item/{sn}、错标识形态一律 301 归一到此）
 * - 分类：/category/{seoIdentification}，无标识时 /category/{categoryId}
 *   （真落地页，不再 307 跳 /search?cat=）
 * - 品牌：/brand/{brandId}（品牌无 seo_identification 列，id 形态即规范形态）
 *
 * 纯函数无副作用，单测见 scripts/seo-canonical.test.mjs。
 */

/** seo_identification 合法形态：小写字母/数字/连字符（与后端校验同口径）。 */
const SEO_IDENTIFICATION_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeSeoIdentification(value: string | null | undefined): string {
  const text = String(value || '').trim().toLowerCase();
  return SEO_IDENTIFICATION_RE.test(text) ? text : '';
}

export function canonicalProductPath(
  productSn: string | number | null | undefined,
  seoIdentification?: string | null,
): string {
  const sn = String(productSn || '').trim();
  if (!sn) return '';
  const identification = normalizeSeoIdentification(seoIdentification);
  return identification ? `/product/${identification}.${sn}` : `/product/${sn}`;
}

export function canonicalCategoryPath(
  categoryId: string | number | null | undefined,
  seoIdentification?: string | null,
): string {
  const identification = normalizeSeoIdentification(seoIdentification);
  if (identification) return `/category/${identification}`;
  const id = Number(categoryId);
  return Number.isInteger(id) && id > 0 ? `/category/${id}` : '';
}

export function canonicalBrandPath(brandId: string | number | null | undefined): string {
  const id = Number(brandId);
  return Number.isInteger(id) && id > 0 ? `/brand/${id}` : '';
}

/**
 * 当前访问路径是否为规范形态。currentPath 为无语言前缀、无 query 的 pathname。
 * 非规范时调用方 permanentRedirect 到 canonicalPath（保留业务 query）。
 */
export function isCanonicalPath(currentPath: string, canonicalPath: string): boolean {
  if (!canonicalPath) return true;
  const current = `/${String(currentPath || '').replace(/^\/+|\/+$/g, '')}`;
  return current === canonicalPath;
}

/** sitemap 分片：单片条目上限（Google 上限 50000，取 5000 控制单文件体积与生成耗时）。 */
export const SITEMAP_SHARD_SIZE = 5000;

export function sitemapShardCount(totalEntries: number, shardSize = SITEMAP_SHARD_SIZE): number {
  const total = Math.max(0, Math.floor(Number(totalEntries) || 0));
  return Math.max(1, Math.ceil(total / shardSize));
}

export function sitemapShardSlice<T>(entries: T[], shardId: number, shardSize = SITEMAP_SHARD_SIZE): T[] {
  const id = Math.max(0, Math.floor(Number(shardId) || 0));
  return entries.slice(id * shardSize, (id + 1) * shardSize);
}

/**
 * 后端 sitemap 数据源 lastUpdate 归一：商品源为秒、文章源为毫秒（审计实锤口径不一），
 * 按量级判别统一转 Date；异常/缺失返回 undefined（不伪造生成时刻）。
 */
export function seoLastModified(value: number | string | null | undefined): Date | undefined {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const millis = num > 10_000_000_000 ? num : num * 1000;
  const date = new Date(millis);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * 商品/分类链接统一入口（移植 pc-semi src/lib/link.ts 的 productHref/categoryHref
 * 及 seoLink 解析，原版有 · SEO slug 规范形态）。
 * 后端 seoLink 形态不统一：裸标识、slug.{sn}、/product/{slug}.{sn}、
 * /item/{sn} 完整路径乃至绝对 URL；统一拆标识后按 canonical 形态重拼，
 * 不把 seoLink 原样当 href。seoIdentification 字段优先，缺失时从 seoLink 拆。
 */

const normalizeSeoPath = (value?: string | null) => {
  if (!value) return '';
  const trimmedValue = value.trim();
  if (!trimmedValue) return '';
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
  return { identification: normalizeSeoIdentification(segment), sn: '', query };
}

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
  id?: string | number | null;
  productSn?: string | number | null;
  sn?: string | number | null;
  seoIdentification?: string | null;
  seoLink?: string | null;
}

/**
 * 全站商品链接统一入口：有 SN → /product/{seoIdentification}.{sn}
 * （无标识 /product/{sn}）；无 SN 回落 /product/{productId}
 * （详情页再 308 归一到带名形态）；两者皆无返回 ''，调用方自行回落。
 */
export function productHref(
  item: ProductHrefItem | Record<string, any> | null | undefined,
): string {
  if (!item) return '';
  const parsed = parseProductSeoLink(item.seoLink);
  const sn = String(item.productSn ?? item.sn ?? '').trim() || parsed.sn;
  let identification = normalizeSeoIdentification(item.seoIdentification) || parsed.identification;
  // seoLink 恰为 SN 本身（小写形态可通过 slug 校验）时不是标识
  if (identification && sn && identification === sn.toLowerCase()) identification = '';
  const pid = item.productId ?? item.id;
  const basePath = sn
    ? canonicalProductPath(sn, identification)
    : pid !== undefined && pid !== null && pid !== ''
      ? `/product/${pid}`
      : '';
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
 * 无标识时有 fallback（如现行 /search?categoryId=…）原样返回；
 * 无 fallback 回落 /category/{id}（分类落地页）。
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

/** 商品路由段解析：slug.{sn} 取点后 SN；纯 id/sn 原样（移植 pc-semi extractProductSnFromSlug）。 */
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
