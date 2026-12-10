import type { Metadata } from 'next';
import DepositClient from '@/components/DepositClient';

export const metadata: Metadata = { title: '余额充值 · 万物新生', robots: { index: false, follow: false } };

export default function DepositPage() {
  return (
    <>
      <DepositClient />
    </>
  );
}
