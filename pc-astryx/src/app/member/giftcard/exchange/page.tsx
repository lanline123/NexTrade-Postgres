import type { Metadata } from 'next';
import { GiftCardExchange } from '@/components/member/assets';

export const metadata: Metadata = { title: '礼品卡兑换', robots: { index: false, follow: false } };

export default function Page() {
  return <GiftCardExchange />;
}
