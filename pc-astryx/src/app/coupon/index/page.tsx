import type { Metadata } from 'next';
import Link from 'next/link';
import { CouponDetailClient } from '@/components/storefront/CouponClient';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '优惠券详情', robots: { index: false, follow: false } };

/** 优惠券详情 /coupon/index?id=（原版有 · 对照 pc-semi app/coupon/index/page.tsx）。 */
export default async function CouponDetailPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  return (
    <section className="pc2-section">
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <Link href="/coupon/list">集券中心</Link> / <span>优惠券详情</span>
      </nav>
      <h2>优惠券详情</h2>
      <CouponDetailClient couponId={readParam(sp, 'id')} />
    </section>
  );
}
