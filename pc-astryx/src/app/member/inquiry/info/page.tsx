import type { Metadata } from 'next';
import { InquiryInfo } from '@/components/member/service';

export const metadata: Metadata = { title: '咨询详情', robots: { index: false, follow: false } };

export default function Page() {
  return <InquiryInfo />;
}
