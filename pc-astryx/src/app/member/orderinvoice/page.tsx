import type { Metadata } from 'next';
import { OrderInvoiceList } from '@/components/member/invoice';

export const metadata: Metadata = { title: '发票申请', robots: { index: false, follow: false } };

export default function Page() {
  return <OrderInvoiceList />;
}
