import type { Metadata } from 'next';
import { UserMessagePage } from '@/components/member/service';

export const metadata: Metadata = { title: '站内信', robots: { index: false, follow: false } };

export default function Page() {
  return <UserMessagePage />;
}
