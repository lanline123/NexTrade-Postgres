import type { Metadata } from 'next';

import { getServerT } from '@/i18n/server';
import DecoratePreview from '@/components/DecoratePreview';
import { getPcHeader } from '@/lib/api';
import type { PcHeaderConfig } from '@/decorate/types';

export async function generateMetadata(): Promise<Metadata> {
  const t = getServerT();
  return {
  title: t('装修模块回归 · 万物新生'),
  robots: { index: false, follow: false },
};
}

export default async function DecoratePreviewPage() {
  // 裸挂修复：此前头部无 config 恒跨境风，现服务端补取全站头部装修配置
  const headerConfig = (await getPcHeader().catch(() => null)) as PcHeaderConfig | null;
  return <DecoratePreview headerConfig={headerConfig} />;
}
