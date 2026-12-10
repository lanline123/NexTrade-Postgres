import type { Metadata } from 'next';
import InvoiceApplyClient from '@/components/InvoiceApplyClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '申请发票 · 万物新生', robots: { index: false, follow: false } };

export default function OrderInvoiceInfoPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const raw = searchParams?.orderId || searchParams?.id;
  const orderId = Number(Array.isArray(raw) ? raw[0] : raw) || 0;
  return (
    <>
      {/* 旧版 orderInvoice/Info.vue（弹窗版）的 form-body 结构 */}
      <div className="mp-orderinvoice-info">
        <div className="info-row">
          <InvoiceApplyClient orderId={orderId} />
        </div>
      </div>
    </>
  );
}
