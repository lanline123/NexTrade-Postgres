import type { Metadata } from 'next';
import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';
import { AuctionListClient } from '@/components/storefront/AuctionClient';
import { PageNumbers, readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '拍卖专区', description: '冻结保证金后即可参与竞价，出价最高者中标；未中标保证金自动解冻。' };

/**
 * 拍卖专区（我方新增 · 对照 pc-semi app/auction/page.tsx）：
 * GET promotion/auction/sessions 场次 + GET promotion/auction/items
 * {tab=all|preview|running|finished, sessionId, sort=ending|newest|priceAsc|priceDesc,
 *  page, pageSize=20}。
 */
const TABS = [
  { key: 'all', label: '全部' },
  { key: 'preview', label: '即将开始' },
  { key: 'running', label: '竞价中' },
  { key: 'finished', label: '已结束' },
];
const SORTS = [
  { key: 'ending', label: '即将结束' },
  { key: 'newest', label: '最新上架' },
  { key: 'priceAsc', label: '价格从低到高' },
  { key: 'priceDesc', label: '价格从高到低' },
];
const PAGE_SIZE = 20;

export default async function AuctionPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const tab = TABS.some((x) => x.key === readParam(sp, 'tab')) ? readParam(sp, 'tab') : 'all';
  const sort = SORTS.some((x) => x.key === readParam(sp, 'sort')) ? readParam(sp, 'sort') : 'ending';
  const sessionId = Number(readParam(sp, 'sessionId')) || 0;
  const page = Math.max(1, Number(readParam(sp, 'page')) || 1);

  const [sessionsRaw, data]: any[] = await Promise.all([
    serverGetOrNull('promotion/auction/sessions', undefined),
    serverGetOrNull('promotion/auction/items', {
      tab, sort, page, pageSize: PAGE_SIZE, ...(sessionId ? { sessionId } : {}),
    }),
  ]);
  const sessions: any[] = Array.isArray(sessionsRaw) ? sessionsRaw : [];
  const records: any[] = data?.records || (Array.isArray(data) ? data : []);
  const total = Number(data?.total || records.length);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const buildHref = (patch: { tab?: string; sessionId?: number; sort?: string; page?: number }) => {
    const q = new URLSearchParams();
    const t = patch.tab ?? tab;
    const s = patch.sessionId !== undefined ? patch.sessionId : sessionId;
    const so = patch.sort ?? sort;
    const p = patch.page ?? 1;
    if (t !== 'all') q.set('tab', t);
    if (s) q.set('sessionId', String(s));
    if (so !== 'ending') q.set('sort', so);
    if (p > 1) q.set('page', String(p));
    const qs = q.toString();
    return qs ? `/auction?${qs}` : '/auction';
  };
  const chip = (on: boolean): React.CSSProperties => ({
    border: `1px solid ${on ? 'var(--pc2-brand)' : '#ddd'}`, borderRadius: 16, padding: '5px 16px',
    fontSize: 14, color: on ? 'var(--pc2-brand)' : '#333', fontWeight: on ? 700 : 400, background: on ? '#eef1ff' : '#fff',
  });

  return (
    <section className="pc2-section">
      <h2 style={{ marginBottom: 4 }}>拍卖专区</h2>
      <p style={{ color: '#888', fontSize: 14, margin: '0 0 16px' }}>冻结保证金后即可参与竞价，出价最高者中标；未中标保证金自动解冻。</p>
      {sessions.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          <Link href={buildHref({ sessionId: 0 })} style={chip(!sessionId)}>全部场次</Link>
          {sessions.map((s) => (
            <Link key={s.sessionId} href={buildHref({ sessionId: s.sessionId })} style={chip(sessionId === s.sessionId)}>
              {s.sessionName}
              {s.startTimeText ? <span style={{ color: '#999', fontSize: 12, marginLeft: 8 }}>{s.startTimeText} ~ {s.endTimeText}</span> : null}
              {s.itemCount !== undefined ? <span style={{ color: '#999', fontSize: 12, marginLeft: 6 }}>{s.itemCount} 件</span> : null}
            </Link>
          ))}
        </div>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'center', paddingBottom: 14, borderBottom: '1px solid #f0f0f0', fontSize: 15 }}>
        {TABS.map((x) => (
          <Link key={x.key} href={buildHref({ tab: x.key })} style={{ color: tab === x.key ? 'var(--pc2-brand)' : '#333', fontWeight: tab === x.key ? 700 : 400 }}>{x.label}</Link>
        ))}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 18, fontSize: 14 }}>
          {SORTS.map((x) => (
            <Link key={x.key} href={buildHref({ sort: x.key })} style={{ color: sort === x.key ? 'var(--pc2-brand)' : '#666', fontWeight: sort === x.key ? 700 : 400 }}>{x.label}</Link>
          ))}
        </span>
      </div>
      <div style={{ marginTop: 18 }}>
        {data === null
          ? <div className="pc2-empty">拍品加载失败，请稍后重试<br /><Link href={buildHref({ page })} style={{ color: 'var(--pc2-brand)' }}>重新加载</Link></div>
          : <AuctionListClient records={records} />}
      </div>
      <PageNumbers page={page} pages={pages} href={(p) => buildHref({ page: p })} />
    </section>
  );
}
