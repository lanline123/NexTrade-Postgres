/**
 * pc-astryx 移植自 pc-semi 同名文件（口径不变，尾巴线F SEO/TDK）。
 *
 * SEO 服务端取数（SEO-2）：消费后端既有数据源，不再前端另拼一套。
 * - sitemap 四源：GET /api/sys/seo/{products,categories,articles,brands}
 * - 分类反查：GET /api/sys/seo/getCategoryIdBySeoLink
 * - 分类 seo 字段 + 祖先链：GET /api/category/category/parentTree?id=
 *   （CategoryParentTreeVO 已补 seoIdentification/seoTitle/keywords/categoryDesc）
 *
 * 失败口径：数据源失败返回 null（与「真的没有」区分），调用方据此降级而非误判 404。
 */

const SERVER_API_BASE = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');

async function fetchSeoJson<T>(path: string, revalidate = 3600): Promise<T | null> {
  try {
    const response = await fetch(`${SERVER_API_BASE}${path}`, { next: { revalidate } });
    if (!response.ok) return null;
    const json: any = await response.json().catch(() => null);
    if (!json || (json.code !== undefined && json.code !== 0)) return null;
    return (json.data ?? json) as T;
  } catch {
    return null;
  }
}

export interface SeoSitemapProduct {
  productSn: string;
  productName?: string;
  seoLink?: string | null;
  lastUpdate?: number | null;
  picUrl?: string;
}

export interface SeoSitemapCategory {
  id: string;
  categoryName?: string;
  seoLink?: string | null;
  lastUpdate?: number | null;
}

export interface SeoSitemapArticle {
  id: string;
  articleTitle?: string;
  lastUpdate?: number | null;
}

export interface SeoSitemapBrand {
  id: string;
  brandName?: string;
  seoLink?: string | null;
  lastUpdate?: number | null;
}

export const getSeoSitemapProducts = () => fetchSeoJson<SeoSitemapProduct[]>('/api/sys/seo/products');
export const getSeoSitemapCategories = () => fetchSeoJson<SeoSitemapCategory[]>('/api/sys/seo/categories');
export const getSeoSitemapArticles = () => fetchSeoJson<SeoSitemapArticle[]>('/api/sys/seo/articles');
export const getSeoSitemapBrands = () => fetchSeoJson<SeoSitemapBrand[]>('/api/sys/seo/brands');

/** 分类 seoLink（标识或 /category/<标识>）反查分类 ID；未命中/失败返回 0。 */
export async function resolveCategoryIdBySeoLink(seoLink: string): Promise<number> {
  const data = await fetchSeoJson<number>(
    `/api/sys/seo/getCategoryIdBySeoLink?seoLink=${encodeURIComponent(seoLink)}`,
    300,
  );
  const id = Number(data);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

export interface CategorySeoNode {
  categoryId: number;
  categoryName: string;
  parentId: number;
  seoIdentification?: string | null;
  seoTitle?: string | null;
  keywords?: string | null;
  categoryDesc?: string | null;
}

/**
 * 分类祖先链（根→自身）+ 自身 seo 字段。parentTree 后端按 parentId 升序返回，
 * 这里按链深重排为根在前，供面包屑与 canonical 判定共用。
 * 分类不存在返回 null；接口失败返回 null（调用方不误判时须结合反查结果）。
 */
export async function getCategorySeoChain(categoryId: number): Promise<CategorySeoNode[] | null> {
  if (!Number.isInteger(categoryId) || categoryId <= 0) return null;
  const data = await fetchSeoJson<CategorySeoNode[]>(
    `/api/category/category/parentTree?id=${categoryId}`,
    300,
  );
  if (!Array.isArray(data) || !data.length) return null;
  const byId = new Map(data.map((node) => [Number(node.categoryId), node]));
  if (!byId.has(categoryId)) return null;
  const chain: CategorySeoNode[] = [];
  let current: CategorySeoNode | undefined = byId.get(categoryId);
  const seen = new Set<number>();
  while (current && !seen.has(Number(current.categoryId))) {
    seen.add(Number(current.categoryId));
    chain.unshift(current);
    current = byId.get(Number(current.parentId));
  }
  return chain;
}

/** 品牌名（sitemap 品牌源含 id+name）；源失败返回 null，未命中返回 undefined。 */
export async function getBrandSeo(brandId: number): Promise<SeoSitemapBrand | null | undefined> {
  const brands = await getSeoSitemapBrands();
  if (!brands) return null;
  return brands.find((brand) => Number(brand.id) === brandId);
}
