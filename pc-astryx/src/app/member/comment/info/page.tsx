import type { Metadata } from 'next';
import { CommentInfo } from '@/components/member/orders';

export const metadata: Metadata = { title: '发表评价', robots: { index: false, follow: false } };

export default function Page() {
  return <CommentInfo />;
}
