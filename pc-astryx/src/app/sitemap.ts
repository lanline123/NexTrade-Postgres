import type { MetadataRoute } from 'next';
import { getSeoSitemapCategories, getSeoSitemapProducts } from '@/lib/seo-data';
import {
  canonicalCategoryPath,
  canonicalProductPath,
  seoLastModified,
  sitemapShardCount,
  sitemapShardSlice,
} from '@/lib/seo-canonical';
import { absoluteUrl } from '@/lib/seo-site';

/**
 * sitemap（原版有 · 口径对齐 pc-semi app/sitemap.ts，按 pc-astryx 现有路由裁剪）：
 * 消费后端数据源 sys/seo/{products,categories}，URL 一律 canonical 规范形态
 * （商品 /product/{seoLink}.{sn}、分类 /category/{seoLink|id}），
 * generateSitemaps 分片（单片 5000），/sitemap.xml 自动为 index。
 * pc-astryx 尚无文章/品牌/店铺页，后端 articles/brands 源暂不收
 * （收了指向不存在的路由）；对应页面落地后按 pc-semi 形态补回。
 * 并行子路径部署时 URL 含 basePath（见 lib/seo-site）；切根域后自动回根形态。
 */
export const revalidate = 3600;

/** 静态可索引路由：均为 pc-astryx 真实存在的公开页。 */
const STATIC_ROUTES: Array<{
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;
  priority: number;
}> = [
  { path: '/', changeFrequency: 'hourly', priority: 1 },
  { path: '/category', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/search', changeFrequency: 'weekly', priority: 0.6 },
];

async function buildAllEntries(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: absoluteUrl(route.path),
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
  const seen = new Set(entries.map((entry) => entry.url));
  const push = (path: string, entry: Omit<MetadataRoute.Sitemap[number], 'url'>) => {
    if (!path) return;
    const url = absoluteUrl(path);
    if (seen.has(url)) return;
    seen.add(url);
    entries.push({ url, ...entry });
  };

  const [products, categories] = await Promise.all([
    getSeoSitemapProducts(),
    getSeoSitemapCategories(),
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
