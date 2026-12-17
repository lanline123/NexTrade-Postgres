import type { Metadata } from 'next';
import { AftersalesDetail } from '@/components/member/aftersales';

export const metadata: Metadata = { title: '售后详情', robots: { index: false, follow: false } };

export default function Page() {
  return <AftersalesDetail />;
}
