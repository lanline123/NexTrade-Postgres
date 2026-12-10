import type { Metadata } from 'next';
import OrderDetailClient from '@/components/OrderDetailClient';

import { getServerT } from '@/i18n/server';
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = getServerT();
  return {
  title: t('订单详情 · 万物新生'),
  robots: { index: false, follow: false },
};
}

export default function MemberOrderDetailPage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
  const raw = searchParams?.id;
  const orderId = Number(Array.isArray(raw) ? raw[0] : raw) || 0;

  return (
    <>
      <OrderDetailClient orderId={orderId} />
    </>
  );
}
