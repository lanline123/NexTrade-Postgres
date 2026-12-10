import type { Metadata } from 'next';
import AfterSalesDetailClient from '@/components/AfterSalesDetailClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '售后详情 · 万物新生', robots: { index: false, follow: false } };

export default function AfterSalesDetailPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const raw = searchParams?.id;
  const id = Number(Array.isArray(raw) ? raw[0] : raw) || 0;
  return (
    <>
      <AfterSalesDetailClient id={id} />
    </>
  );
}
