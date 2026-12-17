import type { Metadata } from 'next';
import { OrderInvoiceDetail } from '@/components/member/invoice';

export const metadata: Metadata = { title: '发票详情', robots: { index: false, follow: false } };

export default function Page() {
  return <OrderInvoiceDetail />;
}
