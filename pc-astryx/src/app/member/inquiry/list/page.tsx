import type { Metadata } from 'next';
import { InquiryList } from '@/components/member/service';

export const metadata: Metadata = { title: '我的询价单', robots: { index: false, follow: false } };

export default function Page() {
  return <InquiryList />;
}
