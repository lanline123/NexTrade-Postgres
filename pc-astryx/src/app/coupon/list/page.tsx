import type { Metadata } from 'next';
import Link from 'next/link';
import { CouponCenterClient } from '@/components/storefront/CouponClient';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '领券中心' };

/** 领券中心 /coupon/list（原版有 · 对照 pc-semi app/coupon/list/page.tsx，装修模块「更多」链此）。 */
export default async function CouponCenterPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const shopId = Number(readParam(sp, 'shopId')) || 0;
  return (
    <section className="pc2-section">
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <span>领券中心</span>
      </nav>
      <h2>领券中心</h2>
      <CouponCenterClient shopId={shopId} />
    </section>
  );
}
