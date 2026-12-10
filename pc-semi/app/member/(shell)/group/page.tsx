import type { Metadata } from 'next';
import MyGrouponClient from '@/components/MyGrouponClient';

export const metadata: Metadata = { title: '我的拼团 · 万物新生', robots: { index: false, follow: false } };

export default function MyGroupPage() {
  return (
    <>
      <MyGrouponClient />
    </>
  );
}
