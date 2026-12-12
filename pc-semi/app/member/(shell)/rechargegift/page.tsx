import type { Metadata } from 'next';
import RechargeGiftClient from '@/components/RechargeGiftClient';

export const metadata: Metadata = { title: '我的赠品', robots: { index: false, follow: false } };

export default function RechargeGiftPage() {
  return (
    <>
      <RechargeGiftClient />
    </>
  );
}
