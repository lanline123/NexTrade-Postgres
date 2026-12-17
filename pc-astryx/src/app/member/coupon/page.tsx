import type { Metadata } from 'next';
import { CouponPage } from '@/components/member/assets';

export const metadata: Metadata = { title: '我的优惠券', robots: { index: false, follow: false } };

export default function Page() {
  return <CouponPage />;
}
