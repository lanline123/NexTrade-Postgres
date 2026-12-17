import type { Metadata } from 'next';
import { GroupInfo } from '@/components/member/activity';

export const metadata: Metadata = { title: '拼团详情', robots: { index: false, follow: false } };

export default function Page() {
  return <GroupInfo />;
}
