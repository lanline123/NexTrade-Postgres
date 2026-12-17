import type { Metadata } from 'next';
import { PinList } from '@/components/member/activity';

export const metadata: Metadata = { title: '拼团订单', robots: { index: false, follow: false } };

export default function Page() {
  return <PinList />;
}
