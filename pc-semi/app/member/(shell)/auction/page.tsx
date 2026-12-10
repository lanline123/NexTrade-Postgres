import type { Metadata } from 'next';
import MyAuctionClient from '@/components/MyAuctionClient';

export const metadata: Metadata = { title: '我的拍卖 · 万物新生', robots: { index: false, follow: false } };

export default function MyAuctionPage() {
  return (
    <>
      <MyAuctionClient />
    </>
  );
}
