import type { Metadata } from 'next';
import { AccountLog } from '@/components/member/account';

export const metadata: Metadata = { title: '申请记录', robots: { index: false, follow: false } };

export default function Page() {
  return <AccountLog />;
}
