import type { Metadata } from 'next';
import CollectShopClient from '@/components/CollectShopClient';

export const metadata: Metadata = { title: '收藏的店铺 · 万物新生', robots: { index: false, follow: false } };

export default function CollectShopPage() {
  return (
    <>
      <CollectShopClient />
    </>
  );
}
