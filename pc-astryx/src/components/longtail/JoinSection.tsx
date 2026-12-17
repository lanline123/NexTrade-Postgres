import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';
import { Tabs, recordsOf } from './shared';

// 商家入驻共享：子页导航 + mobileNav 装修段渲染（口径同 pc-semi getJoinSection：
// home/home/mobileNav?decorateSn=，段含 title/content/image/images）。
export function JoinTabs({ active }: { active: string }) {
  const items = [
    { key: 'index', label: '招商入驻', href: '/join' },
    { key: 'plan', label: '招商计划', href: '/join/plan' },
    { key: 'standard', label: '招商标准', href: '/join/standard' },
    { key: 'process', label: '入驻流程', href: '/join/process' },
    { key: 'intro', label: '立即入驻', href: '/join/intro' },
  ];
  return <Tabs items={items.map((i) => ({ label: i.label, href: i.href, on: i.key === active }))} />;
}

export async function fetchJoinSection(decorateSn: string): Promise<any[]> {
  const data: any = await serverGetOrNull('home/home/mobileNav', { decorateSn });
  return recordsOf(data?.data ?? data);
}

export function JoinBlocks({ items, emptyText }: { items: any[]; emptyText: string }) {
  if (!items.length) {
    return <div className="pc2-empty">{emptyText}，可直接<Link href="/join/intro" style={{ color: 'var(--pc2-brand)' }}>提交入驻申请</Link></div>;
  }
  return (
    <div>
      {items.map((item: any, i: number) => (
        <div key={i} style={{ marginBottom: 24 }}>
          {item.images?.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(item.images.length, 3)},1fr)`, gap: 12, marginBottom: 12 }}>
              {item.images.map((img: any, j: number) => (
                <a key={j} href={img.picLink || '#'} target="_blank" rel="noreferrer">
                  <img src={img.picUrl || img.picThumb} alt={item.title || ''} style={{ width: '100%', borderRadius: 12, display: 'block' }} />
                </a>
              ))}
            </div>
          ) : item.image ? <img src={item.image} alt={item.title || ''} style={{ width: '100%', borderRadius: 12, marginBottom: 12 }} /> : null}
          {item.title ? <h3 style={{ fontSize: 18, margin: '0 0 8px' }}>{item.title}</h3> : null}
          {item.content ? <div style={{ lineHeight: 1.9, fontSize: 15 }} dangerouslySetInnerHTML={{ __html: item.content }} /> : null}
        </div>
      ))}
    </div>
  );
}
