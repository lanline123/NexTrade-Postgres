import type { Metadata } from 'next';
import { OrderDetail } from '@/components/member/orders';

export const metadata: Metadata = { title: '订单详情', robots: { index: false, follow: false } };

export default function Page() {
  return <OrderDetail />;
}
