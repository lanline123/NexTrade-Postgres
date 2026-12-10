import type { Metadata } from 'next';
import MemberOrderList from '@/components/MemberOrderList';

import { getServerT } from '@/i18n/server';
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = getServerT();
  return {
  title: t('我的订单 · 万物新生'),
  robots: { index: false, follow: false },
};
}

export default function MemberOrderListPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  // 旧版 MemberOrderList.vue：?type=awaitPay 等初始化 Tab
  const rawType = searchParams?.type;
  const initialType = Array.isArray(rawType) ? rawType[0] : rawType;
  return (
    <>
      <MemberOrderList initialType={initialType} />
    </>
  );
}
