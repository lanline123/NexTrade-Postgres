import Link from 'next/link';
import type { Metadata } from 'next';
import { JoinTabs, JoinBlocks, fetchJoinSection } from '@/components/longtail/JoinSection';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '招商入驻', description: '招商计划、合作模式、招商标准与入驻入口。' };

// 招商入驻首页 /join。口径同 pc-semi：mobileNav?decorateSn=investmentPromotionHomepage，
// items[0]=banner、[1]=平台模式、[2]=自营模式（?mode=1/2 切换）。
const COOPERATION = [
  { title: '招商计划', desc: '查询发布的热招类目和品牌', button: '查看招商计划', href: '/join/plan' },
  { title: '合作模式', desc: '了解可以合作哪些模式，各模式的优势和区别', button: '查看合作模式', href: '/join?mode=1#mode' },
  { title: '招商标准', desc: '查询自身行业所需要提交的资质', button: '查看招商标准', href: '/join/standard' },
  { title: '我要入驻', desc: '我已了解所有内容，需要立即入驻', button: '立即入驻', href: '/join/intro' },
];
export default async function JoinPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const items = await fetchJoinSection('investmentPromotionHomepage');
  const banner = items[0];
  const mode = sp.mode === '2' ? 2 : 1;
  const active = mode === 2 ? items[2] : items[1];
  return (
    <div>
      <section className="pc2-section">
        <h2>招商入驻</h2>
        <JoinTabs active="index" />
        {banner ? <JoinBlocks items={[banner]} emptyText="" /> : null}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14 }}>
          {COOPERATION.map((c) => (
            <div key={c.title} className="pc2-card" style={{ padding: 20, textAlign: 'center' }}>
              <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>{c.title}</h3>
              <p style={{ color: '#666', fontSize: 13, lineHeight: 1.6, minHeight: 42 }}>{c.desc}</p>
              <Link href={c.href} className={`pc2-btn${c.href === '/join/intro' ? '' : ' pc2-btn-ghost'}`}>{c.button}</Link>
            </div>
          ))}
        </div>
      </section>
      <section className="pc2-section" id="mode">
        <h2>合作模式</h2>
        <div className="pc2-tabs">
          <Link href="/join?mode=1#mode" className={mode === 1 ? 'on' : undefined}>平台模式</Link>
          <Link href="/join?mode=2#mode" className={mode === 2 ? 'on' : undefined}>自营模式</Link>
        </div>
        {active ? <JoinBlocks items={[active]} emptyText="合作模式内容暂未配置" />
          : <div className="pc2-empty">合作模式内容暂未配置</div>}
      </section>
    </div>
  );
}
