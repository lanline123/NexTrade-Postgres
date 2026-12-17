import { permanentRedirect } from 'next/navigation';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';

/**
 * /coupon 入口：归一到领券中心 /coupon/list（保留 shopId）。
 * 注：pc-semi /coupon 现为商品列表别名（re-export ../list），与其面包屑「集券中心」
 * 自相矛盾；pc2 按语义归一领券中心，商品列表走 /list。
 */
export default async function CouponPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const shopId = readParam(sp, 'shopId');
  permanentRedirect(shopId ? `/coupon/list?shopId=${encodeURIComponent(shopId)}` : '/coupon/list');
}
