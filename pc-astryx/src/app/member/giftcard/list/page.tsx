import type { Metadata } from 'next';
import { GiftCardList } from '@/components/member/assets';

export const metadata: Metadata = { title: '我的礼品卡', robots: { index: false, follow: false } };

export default function Page() {
  return <GiftCardList />;
}
