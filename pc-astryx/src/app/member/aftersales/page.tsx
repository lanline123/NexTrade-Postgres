import type { Metadata } from 'next';
import { AftersalesRecords } from '@/components/member/aftersales';

export const metadata: Metadata = { title: '售后申请记录', robots: { index: false, follow: false } };

export default function Page() {
  return <AftersalesRecords />;
}
