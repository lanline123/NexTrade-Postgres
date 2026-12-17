import type { Metadata } from 'next';
import { JoinTabs, JoinBlocks, fetchJoinSection } from '@/components/longtail/JoinSection';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '入驻流程' };

// 入驻流程 /join/process。口径同 pc-semi：mobileNav?decorateSn=settlingProcess。
export default async function Page() {
  const items = await fetchJoinSection('settlingProcess');
  return (
    <section className="pc2-section">
      <h2>入驻流程</h2>
      <JoinTabs active="process" />
      <JoinBlocks items={items} emptyText="入驻流程内容暂未配置" />
    </section>
  );
}
