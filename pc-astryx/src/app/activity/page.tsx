import Link from 'next/link';
import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import DecorateModule from '@/components/Decorate';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '活动专题', description: '活动专题装修页面。' };

// 活动专题 /activity?id=&previewId=。口径同 pc-semi：home/home/pcIndex?id&previewId，
// moduleList 交现有 Decorate 渲染器（新链 kebab + 旧链 camelCase 已覆盖主要模块，未知降级隐藏）。
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const id = Number(sp.id) > 0 ? sp.id : undefined;
  const previewId = Number(sp.previewId) > 0 ? sp.previewId : undefined;
  const data: any = await serverGetOrNull('home/home/pcIndex', { ...(id ? { id } : {}), ...(previewId ? { previewId } : {}) });
  const modules: any[] = (data?.moduleList || []).filter((m: any) => m?.isShow !== false);
  if (!modules.length) {
    return (
      <section className="pc2-section">
        <h2>活动专题</h2>
        <div className="pc2-empty">活动页暂无装修内容，去看看 <Link href="/seckill">限时秒杀</Link> / <Link href="/joining">拼团</Link></div>
      </section>
    );
  }
  return <div>{modules.map((item, i) => <DecorateModule key={i} item={item} />)}</div>;
}
