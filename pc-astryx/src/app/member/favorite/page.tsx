import type { Metadata } from 'next';
import { CollectProduct } from '@/components/member/collect';

export const metadata: Metadata = { title: '心愿单', robots: { index: false, follow: false } };

export default function Page() {
  return <CollectProduct />;
}
