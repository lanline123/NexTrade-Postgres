import type { Metadata } from 'next';
import { OrderList } from '@/components/member/orders';

export const metadata: Metadata = { title: '我的订单', robots: { index: false, follow: false } };

export default function Page() {
  return <OrderList />;
}
