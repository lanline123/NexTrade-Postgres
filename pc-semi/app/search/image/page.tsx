import type { Metadata } from 'next';
import ImageSearchClient from '@/components/ImageSearchClient';
import PcFooter from '@/components/PcFooter';
import { getPcHeader } from '@/lib/api';
import type { PcHeaderConfig } from '@/decorate/types';

export const metadata: Metadata = {
  title: '以图搜图 · 万物新生',
  robots: { index: false, follow: false },
};

export default async function ImageSearchPage() {
  // 裸挂修复：此前头部无 config 恒跨境风，现服务端补取全站头部装修配置
  const headerConfig = (await getPcHeader().catch(() => null)) as PcHeaderConfig | null;
  return <ImageSearchClient footer={<PcFooter />} headerConfig={headerConfig} />;
}
