import type { Metadata } from 'next';
import MyGiftCardDetailClient from '@/components/MyGiftCardDetailClient';

export const metadata: Metadata = { title: '礼品卡详情', robots: { index: false, follow: false } };

export default function MyGiftCardDetailPage() {
  return (
    <>
      <MyGiftCardDetailClient />
    </>
  );
}
