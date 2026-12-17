import type { Metadata } from 'next';
import { getSeoTemplateSettings, resolveSeoTdk } from './seo-template';

/**
 * pc-astryx SEO 站点基准（我方新增，口径对齐 pc-semi）：
 * - SITE_URL = PC2_SITE_URL 优先；否则 PC_SITE_URL（默认 https://shop.recy.cc）
 *   + PC2_BASE_PATH（并行子路径部署如 /pc2，构建期与 next.config 同源）。
 *   metadata 的 canonical/OG/sitemap/robots 全部以此为基准拼绝对地址，
 *   切根域正式部署时 PC2_BASE_PATH 留空即自动回到根形态。
 * - PC2_SEO_NOINDEX=1：并行验证期可选全站 noindex（默认关）。
 *   注意 /pc2/robots.txt 不在域名根、爬虫不读；并行期防重复收录靠
 *   本开关或根站（pc-semi）robots 屏蔽 /pc2，二选一须主聊裁定。
 */

const ORIGIN = (process.env.PC_SITE_URL || 'https://shop.recy.cc').replace(/\/$/, '');
const BASE_PATH = (process.env.PC2_BASE_PATH || '').replace(/\/$/, '');

export const SITE_URL = (process.env.PC2_SITE_URL || `${ORIGIN}${BASE_PATH}`).replace(/\/$/, '');
export const SITE_BASE_PATH = BASE_PATH;
export const SEO_NOINDEX = process.env.PC2_SEO_NOINDEX === '1';

/** 站内路径 → 绝对 URL（含 basePath）；path 为 '' 或 '/' 时为站点根。 */
export function absoluteUrl(path: string): string {
  if (!path || path === '/') return `${SITE_URL}/`;
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

/** 关键词串（逗号/中文逗号分隔）→ 数组；空返回 undefined 不输出空 meta。 */
export function splitKeywords(raw: string | null | undefined): string[] | undefined {
  const list = String(raw || '')
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
  return list.length ? list : undefined;
}

/**
 * 普通页（other 类）TDK：消费 admin 五类模板 other 类
 * （{pageName}/{siteName}），absolute 绕根 layout 站名模板避免双后缀。
 * 私有/交易页传 noindex；公开页传 canonicalPath 自指。
 */
export async function pageMetadata(
  pageName: string,
  options: { description?: string; canonicalPath?: string; noindex?: boolean } = {},
): Promise<Metadata> {
  const settings = await getSeoTemplateSettings();
  const tdk = resolveSeoTdk(settings, 'other', { pageName }, { fallbackSiteName: 'NexTrade' });
  const description = options.description || tdk.description || undefined;
  return {
    title: { absolute: tdk.title || pageName },
    ...(description ? { description } : {}),
    ...(options.canonicalPath
      ? { alternates: { canonical: absoluteUrl(options.canonicalPath) } }
      : {}),
    ...(options.noindex || SEO_NOINDEX ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: 'website',
      title: tdk.title || pageName,
      ...(description ? { description } : {}),
      ...(options.canonicalPath ? { url: absoluteUrl(options.canonicalPath) } : {}),
      ...(tdk.shareImage ? { images: [tdk.shareImage] } : {}),
    },
  };
}
