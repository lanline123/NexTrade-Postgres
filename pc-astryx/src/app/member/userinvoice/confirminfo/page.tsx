import type { Metadata } from 'next';
import { InvoiceQualification } from '@/components/member/invoice';

export const metadata: Metadata = { title: '增票资质', robots: { index: false, follow: false } };

export default function Page() {
  return <InvoiceQualification />;
}
