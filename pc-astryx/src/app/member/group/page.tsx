import type { Metadata } from 'next';
import { GroupList } from '@/components/member/activity';

export const metadata: Metadata = { title: '我的拼团', robots: { index: false, follow: false } };

export default function Page() {
  return <GroupList />;
}
