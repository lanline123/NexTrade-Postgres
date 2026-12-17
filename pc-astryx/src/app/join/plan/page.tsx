import type { Metadata } from 'next';
import { JoinTabs, JoinBlocks, fetchJoinSection } from '@/components/longtail/JoinSection';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '招商计划' };

// 招商计划 /join/plan。口径同 pc-semi：mobileNav?decorateSn=investmentPlan。
export default async function Page() {
  const items = await fetchJoinSection('investmentPlan');
  return (
    <section className="pc2-section">
      <h2>招商计划</h2>
      <JoinTabs active="plan" />
      <JoinBlocks items={items} emptyText="招商计划内容暂未配置" />
    </section>
  );
}
