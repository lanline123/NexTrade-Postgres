import type { Metadata } from 'next';
import { serverGetOrNull, money } from '@/lib/api';
import ProductCard from '@/components/ProductCard';
import { Pager, recordsOf, totalOf } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '拼团', description: '拼团低价，邀好友一起拼。' };

// 拼团 /joining（兼容 /joining/list）。口径同 pc-semi app/joining：
// promotion/groupon/imageList（横幅）+ promotion/groupon/itemList?page&size&keyword。
export default async function JoiningPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const size = 20;
  const keyword = sp.keyword || '';
  const [bannersRaw, data]: any[] = await Promise.all([
    serverGetOrNull('promotion/groupon/imageList'),
    serverGetOrNull('promotion/groupon/itemList', { page, size, ...(keyword ? { keyword } : {}) }),
  ]);
  const banners = recordsOf(bannersRaw).map((b: any) => b?.pcGrouponImage || b?.image || '').filter(Boolean);
  const records = recordsOf(data);
  const total = totalOf(data, records.length);
  return (
    <div>
      {banners.length ? (
        <section className="pc2-section pc2-banner"><img src={banners[0]} alt="拼团" /></section>
      ) : null}
      <section className="pc2-section">
        <h2>拼团（{total}）</h2>
        <form method="get" action="/joining" style={{ display: 'flex', gap: 8, maxWidth: 480, marginBottom: 16 }}>
          <input name="keyword" defaultValue={keyword} placeholder="搜索拼团商品" className="pc2-input" />
          <button type="submit" className="pc2-btn">搜索</button>
        </form>
        {records.length ? (
          <div className="pc2-grid">
            {records.map((r: any, i: number) => (
              <div key={r.grouponPromotionItemId ?? r.productId ?? i}>
                <ProductCard p={{ ...r, productPrice: r.grouponPrice ?? r.productPrice, marketPrice: r.productPrice }} />
                <div style={{ fontSize: 12, color: '#888', padding: '6px 4px 0' }}>
                  {r.canJoin === false && r.restrictTip ? <span style={{ color: '#e1251b' }}>{r.restrictTip}</span>
                    : <span>{r.minGroupNum ? `${r.minGroupNum}人团` : '拼团'}{r.joinNumCount != null ? ` · 已拼 ${r.joinNumCount}` : ''}</span>}
                  {r.grouponPrice != null ? <span> · 拼团价 ¥{money(r.grouponPrice)}</span> : null}
                  {r.endTime ? <div>截止 {String(r.endTime).slice(0, 16)}</div> : null}
                </div>
              </div>
            ))}
          </div>
        ) : <div className="pc2-empty">暂无拼团商品</div>}
        <Pager page={page} total={total} size={size} href={(p) => `/joining?page=${p}${keyword ? `&keyword=${encodeURIComponent(keyword)}` : ''}`} />
      </section>
    </div>
  );
}
