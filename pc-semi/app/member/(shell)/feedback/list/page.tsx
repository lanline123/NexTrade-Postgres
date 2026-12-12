import type { Metadata } from 'next';
import FeedbackClient from '@/components/FeedbackClient';

export const metadata: Metadata = { title: '留言反馈', robots: { index: false, follow: false } };

export default function FeedbackPage() {
  return (
    <>
      <FeedbackClient />
    </>
  );
}
