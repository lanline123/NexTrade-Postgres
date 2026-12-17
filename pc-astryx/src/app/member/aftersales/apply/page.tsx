import type { Metadata } from 'next';
import { AftersalesApply } from '@/components/member/aftersales';

export const metadata: Metadata = { title: '申请售后', robots: { index: false, follow: false } };

export default function Page() {
  return <AftersalesApply />;
}
