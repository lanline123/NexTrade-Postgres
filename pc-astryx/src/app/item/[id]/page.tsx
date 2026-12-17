import { notFound, permanentRedirect } from 'next/navigation';
import { serverGetOrNull } from '@/lib/api';
import { canonicalProductPath, extractProductSnFromSlug } from '@/lib/seo-canonical';
import type { SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';

/**
 * 商品别名路由 /item/{sn|id|slug.sn}（原版有 · 对照 pc-semi app/item/[id]/page.tsx）：
 * 旧形态一律 308 归一到规范形态 /product/{seoIdentification}.{productSn}
 * （无标识 /product/{productSn}），保留业务 query；商品不存在真 404。
 * 取数口径同商详页：product/product/detail 先按 id/sn 猜、失败换另一键。
 */
export default async function ItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  const sp = await searchParams;
  let segment = id;
  try { segment = decodeURIComponent(id); } catch { /* 保持原样 */ }
  const key = extractProductSnFromSlug(segment);
  if (!key) notFound();
  const numeric = /^\d+$/.test(key);
  let data: any = await serverGetOrNull('product/product/detail', numeric ? { id: key } : { sn: key });
  if (!data?.item) data = await serverGetOrNull('product/product/detail', numeric ? { sn: key } : { id: key });
  const item = data?.item;
  if (!item) notFound();
  const canonical = canonicalProductPath(item.productSn, item.seoIdentification) || `/product/${item.productId ?? key}`;
  const rest = new URLSearchParams();
  for (const [k, value] of Object.entries(sp)) {
    (Array.isArray(value) ? value : [value]).forEach((v) => { if (v) rest.append(k, v); });
  }
  const suffix = rest.toString() ? `?${rest.toString()}` : '';
  permanentRedirect(`${canonical}${suffix}`);
}
