import type { Metadata } from 'next';
import { AuctionPage } from '@/components/member/activity';

export const metadata: Metadata = { title: '我的拍卖', robots: { index: false, follow: false } };

export default function Page() {
  return <AuctionPage />;
}
