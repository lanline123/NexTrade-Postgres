import type { Metadata } from 'next';
import InvoiceTitleClient from '@/components/InvoiceTitleClient';

export const metadata: Metadata = { title: '发票抬头 · 万物新生', robots: { index: false, follow: false } };

export default function InvoiceTitlePage() {
  return (
    <>
      <InvoiceTitleClient />
    </>
  );
}
