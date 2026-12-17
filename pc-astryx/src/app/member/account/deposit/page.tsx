import type { Metadata } from 'next';
import { DepositPage } from '@/components/member/account';

export const metadata: Metadata = { title: '余额充值', robots: { index: false, follow: false } };

export default function Page() {
  return <DepositPage />;
}
