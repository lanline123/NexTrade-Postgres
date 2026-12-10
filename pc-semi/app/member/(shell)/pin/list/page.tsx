import type { Metadata } from 'next';
import PinListClient from '@/components/PinListClient';

import { getServerT } from '@/i18n/server';
export const metadata: Metadata = { title: '我的团购 · 万物新生', robots: { index: false, follow: false } };

/** 源码 pages/member/pin/List.vue */
export default function PinListPage() {
    const t = getServerT();
  return (
    <>
      {/* 旧版 pin/List.vue:7-11  <div class="info-row"><div class="title-or-tabs"><span>我的团购</span></div><div class="page-info-body"> */}
      <div className="info-row mp-pin-list">
        <div className="title-or-tabs"><span>{t('我的团购')}</span></div>
        <PinListClient />
      </div>
    </>
  );
}
