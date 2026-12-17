import type { Metadata } from 'next';
import { MemberHome } from '@/components/member/orders';

export const metadata: Metadata = { title: '会员中心', robots: { index: false, follow: false } };

export default function Page() {
  return <MemberHome />;
}
