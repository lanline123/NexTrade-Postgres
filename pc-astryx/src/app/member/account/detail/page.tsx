import type { Metadata } from 'next';
import { AccountDetail } from '@/components/member/account';

export const metadata: Metadata = { title: '账户信息', robots: { index: false, follow: false } };

export default function Page() {
  return <AccountDetail />;
}
