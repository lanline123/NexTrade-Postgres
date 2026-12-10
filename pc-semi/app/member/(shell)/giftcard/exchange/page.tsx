import type { Metadata } from 'next';
import GiftCardExchangeClient from '@/components/GiftCardExchangeClient';

export const metadata: Metadata = { title: '礼品卡兑换 · 万物新生', robots: { index: false, follow: false } };

export default function GiftCardExchangePage() {
  return (
    <>
      <GiftCardExchangeClient />
    </>
  );
}
