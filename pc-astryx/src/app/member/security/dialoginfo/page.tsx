import type { Metadata } from 'next';
import { SecurityPage } from '@/components/member/profile';

export const metadata: Metadata = { title: '账户安全', robots: { index: false, follow: false } };

export default function Page() {
  return <SecurityPage />;
}
