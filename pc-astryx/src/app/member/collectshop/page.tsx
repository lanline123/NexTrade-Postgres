import type { Metadata } from 'next';
import { CollectShop } from '@/components/member/collect';

export const metadata: Metadata = { title: '收藏的店铺', robots: { index: false, follow: false } };

export default function Page() {
  return <CollectShop />;
}
