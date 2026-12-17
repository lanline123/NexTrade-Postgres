import type { Metadata } from 'next';
import { TermPayPage } from '@/components/member/activity';

export const metadata: Metadata = { title: '账期支付', robots: { index: false, follow: false } };

export default function Page() {
  return <TermPayPage />;
}
