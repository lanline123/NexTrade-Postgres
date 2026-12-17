import type { Metadata } from 'next';
import { JoinTabs } from '@/components/longtail/JoinSection';
import JoinIntroClient from '@/components/longtail/JoinIntroClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '入驻申请' };

// 商户入驻申请 /join/intro（需登录，客户端守卫同 pc-semi MemberAuthGuard 口径）。
export default function JoinIntroPage() {
  return (
    <section className="pc2-section">
      <h2>入驻申请</h2>
      <JoinTabs active="intro" />
      <JoinIntroClient />
    </section>
  );
}
