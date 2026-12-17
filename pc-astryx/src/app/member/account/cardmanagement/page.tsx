import type { Metadata } from 'next';
import { CardManagementPage } from '@/components/member/account';

export const metadata: Metadata = { title: '卡管理', robots: { index: false, follow: false } };

export default function Page() {
  return <CardManagementPage />;
}
