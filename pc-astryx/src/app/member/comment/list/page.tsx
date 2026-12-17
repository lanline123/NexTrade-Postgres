import type { Metadata } from 'next';
import { CommentList } from '@/components/member/orders';

export const metadata: Metadata = { title: '评价晒单', robots: { index: false, follow: false } };

export default function Page() {
  return <CommentList />;
}
