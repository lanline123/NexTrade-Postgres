import type { Metadata } from 'next';
import { GiftCardDetail } from '@/components/member/assets';

export const metadata: Metadata = { title: '礼品卡详情', robots: { index: false, follow: false } };

export default function Page() {
  return <GiftCardDetail />;
}
