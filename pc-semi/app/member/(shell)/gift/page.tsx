import type { Metadata } from 'next';
import GiftReceivedClient from '@/components/GiftReceivedClient';

import { getServerT } from '@/i18n/server';
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = getServerT();
  return {
    title: t('我收到的礼物 · 万物新生'),
    robots: { index: false, follow: false },
  };
}

/** 我收到的礼物（我方新增）：领取人视角，无价格展示。 */
export default function MemberGiftPage() {
  return (
    <>
      <GiftReceivedClient />
    </>
  );
}
