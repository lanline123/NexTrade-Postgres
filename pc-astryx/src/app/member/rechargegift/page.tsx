import type { Metadata } from 'next';
import { RechargeGift } from '@/components/member/assets';

export const metadata: Metadata = { title: '我的赠品', robots: { index: false, follow: false } };

export default function Page() {
  return <RechargeGift />;
}
