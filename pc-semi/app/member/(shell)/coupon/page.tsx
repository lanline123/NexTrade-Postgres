import type { Metadata } from 'next';
import CouponClient from '@/components/CouponClient';

export const metadata: Metadata = { title: '我的优惠券 · 万物新生', robots: { index: false, follow: false } };

export default function CouponPage() {
  return (
    <>
      <CouponClient />
    </>
  );
}
