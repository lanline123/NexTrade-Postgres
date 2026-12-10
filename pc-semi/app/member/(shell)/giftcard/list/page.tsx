import type { Metadata } from 'next';
import MyGiftCardsClient from '@/components/MyGiftCardsClient';

export const metadata: Metadata = { title: '我的礼品卡 · 万物新生', robots: { index: false, follow: false } };

export default function MyGiftCardsPage() {
  return (
    <>
      <MyGiftCardsClient />
    </>
  );
}
