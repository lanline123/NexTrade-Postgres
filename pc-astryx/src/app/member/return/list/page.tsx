import type { Metadata } from 'next';
import { ReturnList } from '@/components/member/aftersales';

export const metadata: Metadata = { title: '售后管理', robots: { index: false, follow: false } };

export default function Page() {
  return <ReturnList />;
}
