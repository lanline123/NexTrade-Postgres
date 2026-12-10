import type { Metadata } from 'next';
import InvoiceQualificationClient from '@/components/InvoiceQualificationClient';

export const metadata: Metadata = { title: '增票资质 · 万物新生', robots: { index: false, follow: false } };

export default function UserInvoicePage() {
  return (
    <>
      <InvoiceQualificationClient />
    </>
  );
}
