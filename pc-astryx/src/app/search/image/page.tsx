import type { Metadata } from 'next';
import ImageSearchClient from '@/components/storefront/ImageSearchClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '以图搜图', robots: { index: false, follow: false } };

/** 以图搜图 /search/image（原版有 · 对照 pc-semi app/search/image/page.tsx）。 */
export default function ImageSearchPage() {
  return <ImageSearchClient />;
}
