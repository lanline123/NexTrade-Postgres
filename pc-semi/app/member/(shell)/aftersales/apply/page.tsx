import type { Metadata } from 'next';
import AfterSalesApplyClient from '@/components/AfterSalesApplyClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '申请售后 · 万物新生', robots: { index: false, follow: false } };

export default function AfterSalesApplyPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const read = (value: string | string[] | undefined) => Number(Array.isArray(value) ? value[0] : value) || 0;
  const orderId = read(searchParams?.orderId);
  const itemId = read(searchParams?.itemId);
  return (
    <>
      <AfterSalesApplyClient orderId={orderId} itemId={itemId} />
    </>
  );
}
