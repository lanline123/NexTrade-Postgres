import type { Metadata } from 'next';
import { InvoiceTitlePage } from '@/components/member/invoice';

export const metadata: Metadata = { title: '发票抬头', robots: { index: false, follow: false } };

export default function Page() {
  return <InvoiceTitlePage />;
}
