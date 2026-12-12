import type { MetadataRoute } from 'next';
import { getShopList } from '@/lib/api';
import {
  getSeoSitemapArticles,
  getSeoSitemapBrands,
  getSeoSitemapCategories,
  getSeoSitemapProducts,
} from '@/lib/seo-data';
import {
  canonicalBrandPath,
  canonicalCategoryPath,
  canonicalProductPath,
  seoLastModified,
  sitemapShardCount,
  sitemapShardSlice,
} from '@/lib/seo-canonical';
import { DEFAULT_LOCALE, LOCALE_URL_PREFIXES, localizedPath } from '@/i18n/locale';

const BASE = (process.env.PC_SITE_URL || 'https://battery.recy.cc').replace(/\/$/, '');

/**
 * sitemap（SEO-2）：消费后端四数据源（/api/sys/seo/{products,categories,articles,brands}），
 * URL 一律规范形态（与 canonical/内链同口径，见 lib/seo-canonical），
 * generateSitemaps 分片（单片 5000），/sitemap.xml 自动为 index。
 * 此前前端分页拼商品/文章/店铺各 1000 封顶、无分类/品牌、含 307 的 /help。
 */
export const revalidate = 3600;

/** 静态可索引路由：均为真实 200 且 canonical 自指（/help 307、/seckill canonical 指 list，均不收原形态）。 */
const STATIC_ROUTES: Array<{
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;
  priority: number;
}> = [
  { path: '', changeFrequency: 'hourly', priority: 1 },
  { path: '/search', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/article', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/article/news/list', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/article/issue', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/coupon/list', changeFrequency: 'weekly', priority: 0.5 },
  { path: '/activity', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/seckill/list', changeFrequency: 'daily', priority: 0.8 },
  { path: '/exchange', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/shop', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/shop/license', changeFrequency: 'monthly', priority: 0.3 },
  { path: '/join', changeFrequency: 'monthly', priority: 0.4 },
  { path: '/joining', changeFrequency: 'monthly', priority: 0.4 },
];

type SitemapEntry = MetadataRoute.Sitemap[number];

function toAbsolute(path: string): string {
  return `${BASE}${path || '/'}`;
}

/** 某无前缀路径的全部语言版本（hreflang）：默认语言无前缀，其余按 LOCALE_URL_PREFIXES。 */
function languageAlternates(path: string): { languages: Record<string, string> } {
  const languages: Record<string, string> = {
    [DEFAULT_LOCALE]: toAbsolute(path),
  };
  for (const [locale, prefix] of Object.entries(LOCALE_URL_PREFIXES)) {
    languages[prefix] = `${BASE}${localizedPath(path || '/', locale)}`;
  }
  languages['x-default'] = toAbsolute(path);
  return { languages };
}

async function buildAllEntries(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: toAbsolute(route.path),
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
    alternates: languageAlternates(route.path),
  }));
  const seen = new Set(entries.map((entry) => entry.url));
  const push = (path: string, entry: Omit<SitemapEntry, 'url' | 'alternates'>) => {
    if (!path) return;
    const url = toAbsolute(path);
    if (seen.has(url)) return;
    seen.add(url);
    entries.push({ url, ...entry, alternates: languageAlternates(path) });
  };

  const [products, categories, articles, brands] = await Promise.all([
    getSeoSitemapProducts(),
    getSeoSitemapCategories(),
    getSeoSitemapArticles(),
    getSeoSitemapBrands(),
  ]);

  for (const product of products || []) {
    push(canonicalProductPath(product.productSn, product.seoLink), {
      lastModified: seoLastModified(product.lastUpdate) || now,
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  }
  for (const category of categories || []) {
    push(canonicalCategoryPath(category.id, category.seoLink), {
      lastModified: seoLastModified(category.lastUpdate) || now,
      changeFrequency: 'weekly',
      priority: 0.7,
    });
  }
  for (const brand of brands || []) {
    push(canonicalBrandPath(brand.id), {
      lastModified: seoLastModified(brand.lastUpdate) || now,
      changeFrequency: 'weekly',
      priority: 0.6,
    });
  }
  for (const article of articles || []) {
    if (!article?.id) continue;
    // 后端文章源无资讯/帮助类型区分，沿用帮助形态（与资讯 canonical 形态差异为已知尾巴）
    push(`/article/issue/info?articleId=${article.id}`, {
      lastModified: seoLastModified(article.lastUpdate) || now,
      changeFrequency: 'monthly',
      priority: 0.5,
    });
  }

  // 店铺无后端 sitemap 数据源，沿用店铺列表接口分页（上限 5 页×200，规模变大再补后端源）
  try {
    for (let page = 1; page <= 5; page += 1) {
      const data = await getShopList({ page, size: 200 });
      const records = Array.isArray(data?.records) ? data.records : [];
      for (const shop of records) {
        if (!shop?.shopId) continue;
        push(`/shop/${shop.shopId}`, { lastModified: now, changeFrequency: 'weekly', priority: 0.6 });
      }
      if (records.length < 200) break;
    }
  } catch {
    // 店铺接口失败不阻断 sitemap
  }

  return entries;
}

export async function generateSitemaps(): Promise<Array<{ id: number }>> {
  const entries = await buildAllEntries();
  return Array.from({ length: sitemapShardCount(entries.length) }, (_, id) => ({ id }));
}

export default async function sitemap({ id }: { id: number }): Promise<MetadataRoute.Sitemap> {
  const entries = await buildAllEntries();
  return sitemapShardSlice(entries, id);
}
