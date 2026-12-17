import type { Metadata } from 'next';
import { OrderInvoiceApply } from '@/components/member/invoice';

export const metadata: Metadata = { title: '申请发票', robots: { index: false, follow: false } };

export default function Page() {
  return <OrderInvoiceApply />;
}
