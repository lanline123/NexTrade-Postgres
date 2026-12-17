import type { Metadata } from 'next';
import { WithdrawPage } from '@/components/member/account';

export const metadata: Metadata = { title: '余额提现', robots: { index: false, follow: false } };

export default function Page() {
  return <WithdrawPage />;
}
