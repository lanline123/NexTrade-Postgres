import type { Metadata } from 'next';
import OrderInvoiceClient from '@/components/OrderInvoiceClient';

export const metadata: Metadata = { title: '发票申请 · 万物新生', robots: { index: false, follow: false } };

export default function OrderInvoicePage() {
  return (
    <>
      <OrderInvoiceClient />
    </>
  );
}
