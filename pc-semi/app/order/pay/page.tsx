import type { Metadata } from 'next';
import PcHeader from '@/components/PcHeader';
import PayClient from '@/components/PayClient';
import { getPcHeader } from '@/lib/api';
import PcFooter from '@/components/PcFooter';

import { getServerT, serverDecorateLocaleCode } from '@/i18n/server';
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = getServerT();
  return {
  title: t('支付订单 · 万物新生'),
  robots: { index: false, follow: false },
};
}

export default async function PayPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const raw = searchParams?.id;
  const orderId = Number(Array.isArray(raw) ? raw[0] : raw) || 0;
  const header = await getPcHeader(undefined, serverDecorateLocaleCode()).catch(() => null);

  return (
    <>
      <PcHeader config={header as any} />
      <main className="pc-pay-page">
        <div className="pc-container">
          {/* 源码 pay.vue 页头只有 CommonPageHeader + CommonHeader「支付订单」，无面包屑 */}
          <PayClient orderId={orderId} />
        </div>
      </main>
      <PcFooter />
    </>
  );
}
