import type { Metadata } from 'next';
import BalanceClient from '@/components/BalanceClient';

export const metadata: Metadata = { title: '账户余额 · 万物新生', robots: { index: false, follow: false } };

export default function BalancePage() {
  return (
    <>
      <BalanceClient />
    </>
  );
}
