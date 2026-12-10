import type { Metadata } from 'next';
import WithdrawClient from '@/components/WithdrawClient';

export const metadata: Metadata = { title: '余额提现 · 万物新生', robots: { index: false, follow: false } };

export default function WithdrawPage() {
  return (
    <>
      <WithdrawClient />
    </>
  );
}
