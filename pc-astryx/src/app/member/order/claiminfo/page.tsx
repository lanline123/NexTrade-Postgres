import type { Metadata } from 'next';
import { OrderClaim } from '@/components/member/orders';

export const metadata: Metadata = { title: '线下付款认款', robots: { index: false, follow: false } };

export default function Page() {
  return <OrderClaim />;
}
