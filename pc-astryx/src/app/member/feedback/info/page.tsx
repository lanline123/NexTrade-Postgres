import type { Metadata } from 'next';
import { FeedbackPage } from '@/components/member/service';

export const metadata: Metadata = { title: '留言/咨询', robots: { index: false, follow: false } };

export default function Page() {
  return <FeedbackPage />;
}
