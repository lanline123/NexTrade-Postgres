import type { Metadata } from 'next';
import AfterSalesListClient from '@/components/AfterSalesListClient';

export const metadata: Metadata = { title: '售后服务 · 万物新生', robots: { index: false, follow: false } };

export default function AfterSalesPage() {
  return (
    <>
      <AfterSalesListClient />
    </>
  );
}
