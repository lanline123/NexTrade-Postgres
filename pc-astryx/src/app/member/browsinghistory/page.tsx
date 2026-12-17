import type { Metadata } from 'next';
import { BrowsingHistory } from '@/components/member/collect';

export const metadata: Metadata = { title: '浏览历史', robots: { index: false, follow: false } };

export default function Page() {
  return <BrowsingHistory />;
}
