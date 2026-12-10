import type { Metadata } from 'next';
import BrowsingHistoryClient from '@/components/BrowsingHistoryClient';

export const metadata: Metadata = { title: '浏览历史 · 万物新生', robots: { index: false, follow: false } };

export default function BrowsingHistoryPage() {
  return (
    <>
      <BrowsingHistoryClient />
    </>
  );
}
