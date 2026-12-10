import type { Metadata } from 'next';
import InvoiceDetailClient from '@/components/InvoiceDetailClient';
import { MemberTitleOverride } from '@/components/MemberFrame';

import { getServerT } from '@/i18n/server';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '发票详情 · 万物新生', robots: { index: false, follow: false } };

export default function OrderInvoiceDetailPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
    const t = getServerT();
  const read = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] || '' : value || '');
  const id = read(searchParams?.id);
  const mode = read(searchParams?.type) === 'reapply' ? 'reapply' : 'info';
  return (
    <>
      <MemberTitleOverride title={mode === 'reapply' ? t('重新申请发票') : '发票详情'} />
      <InvoiceDetailClient invoiceId={id} mode={mode} />
    </>
  );
}
