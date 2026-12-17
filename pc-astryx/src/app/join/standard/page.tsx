import type { Metadata } from 'next';
import { JoinTabs, JoinBlocks, fetchJoinSection } from '@/components/longtail/JoinSection';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '招商标准' };

// 招商标准 /join/standard。口径同 pc-semi：mobileNav?decorateSn=investmentCriteria。
export default async function Page() {
  const items = await fetchJoinSection('investmentCriteria');
  return (
    <section className="pc2-section">
      <h2>招商标准</h2>
      <JoinTabs active="standard" />
      <JoinBlocks items={items} emptyText="招商标准内容暂未配置" />
    </section>
  );
}
