/**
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
