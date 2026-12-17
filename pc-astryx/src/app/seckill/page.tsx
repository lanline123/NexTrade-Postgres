import type { Metadata } from 'next';
import { serverGetOrNull, money } from '@/lib/api';
import ProductCard from '@/components/ProductCard';
import { Pager, recordsOf, totalOf } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '限时秒杀', description: '限时秒杀，低价好物限时抢购。' };

// 秒杀 /seckill（兼容 /seckill/list）。口径同 pc-semi：home/home/getSeckill?page&size(15/30/50)。
export default async function SeckillPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const size = [15, 30, 50].includes(Number(sp.size)) ? Number(sp.size) : 15;
  const data: any = await serverGetOrNull('home/home/getSeckill', { page, size });
  const records = recordsOf(data);
  const total = totalOf(data, records.length);
  return (
    <section className="pc2-section">
      <h2>限时秒杀（{total}）</h2>
      {records.length ? (
        <div className="pc2-grid">
          {records.map((r: any, i: number) => (
            <div key={r.productId ?? i}>
              <ProductCard p={{ ...r, productPrice: r.seckillPrice ?? r.productPrice, marketPrice: r.productPrice }} />
              <div style={{ fontSize: 12, color: '#888', padding: '6px 4px 0' }}>
                {r.canJoin === false && r.restrictTip ? <span style={{ color: '#e1251b' }}>{r.restrictTip}</span>
                  : <span>已抢 {r.seckillSales ?? 0}{r.seckillStock != null ? ` · 剩余 ${r.seckillStock}` : ''}</span>}
                {r.seckillPrice != null ? <span> · 秒杀价 ¥{money(r.seckillPrice)}</span> : null}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="pc2-empty">暂无秒杀商品</div>}
      <Pager page={page} total={total} size={size} href={(p) => `/seckill?page=${p}&size=${size}`} />
    </section>
  );
}
