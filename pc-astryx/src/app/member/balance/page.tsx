import type { Metadata } from 'next';
import { BalancePage } from '@/components/member/account';

export const metadata: Metadata = { title: '账户余额', robots: { index: false, follow: false } };

export default function Page() {
  return <BalancePage />;
}
