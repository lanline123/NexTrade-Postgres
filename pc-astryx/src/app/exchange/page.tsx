import type { Metadata } from 'next';
import Link from 'next/link';
import { money, serverGetOrNull } from '@/lib/api';
import { ExchangeCouponButton } from '@/components/storefront/ExchangeClient';
import { PageNumbers, readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '积分换购', description: '积分换购商品列表，积分加金额兑换好物。' };

/**
 * 积分兑换列表（原版有 · 对照 pc-semi app/exchange/page.tsx）：
 * GET product/exchange/list {page, size(20|40|60), sortField:id, sortOrder:desc, isEnabled:1}；
 * exchangeType=2 为券型兑换品（确认即扣积分发券），其余商品型跳 /exchange/{id}；
 * 积分名称取 common/config/base integralName。
 */
const PAGE_SIZES = [20, 40, 60];

export default async function ExchangePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(readParam(sp, 'page')) || 1);
  const sizeRaw = Number(readParam(sp, 'size')) || 20;
  const size = PAGE_SIZES.includes(sizeRaw) ? sizeRaw : 20;
  const [data, base]: any[] = await Promise.all([
    serverGetOrNull('product/exchange/list', { page, size, sortField: 'id', sortOrder: 'desc', isEnabled: 1 }),
    serverGetOrNull('common/config/base'),
  ]);
  const integralName = String(base?.integralName || '').trim() || '积分';
  const records: any[] = data?.records || (Array.isArray(data) ? data : []);
  const total = Number(data?.total || records.length);
  const pages = Math.max(1, Math.ceil(total / size));
  const hrefFor = (p: number, s = size) => {
    const q = new URLSearchParams();
    if (p > 1) q.set('page', String(p));
    if (s !== 20) q.set('size', String(s));
    const qs = q.toString();
    return qs ? `/exchange?${qs}` : '/exchange';
  };

  return (
    <section className="pc2-section">
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <span>{integralName}兑换</span>
      </nav>
      <h2>{integralName}换购{data ? `（${total}）` : ''}</h2>
      {data === null ? (
        <div className="pc2-empty">兑换商品加载失败，请稍后重试<br /><Link href={hrefFor(page)} style={{ color: 'var(--pc2-brand)' }}>重新加载</Link></div>
      ) : records.length ? (
        <>
          <div className="pc2-grid">
            {records.map((item) => Number(item.exchangeType) === 2 ? (
              <div key={item.id} className="pc2-card">
                <div style={{ aspectRatio: '1', background: 'var(--pc2-brand)', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <span style={{ fontSize: 15 }}>优惠券</span>
                  <span style={{ fontSize: 38, fontWeight: 700 }}>
                    {Number(item.couponMoney || 0) > 0 ? `¥${money(item.couponMoney)}` : '折扣券'}
                  </span>
                  <span style={{ fontSize: 13 }}>
                    {Number(item.minOrderAmount || 0) > 0 ? `满 ¥${money(item.minOrderAmount)} 可用` : '无门槛'}
                  </span>
                </div>
                <div className="pc2-card-body">
                  <div className="pc2-card-name">{item.couponName}</div>
                  <div style={{ fontSize: 14, margin: '8px 0' }}>
                    所需{integralName}：<strong style={{ color: '#e1251b' }}>{Number(item.exchangeIntegral || 0)}</strong> {integralName}
                    {item.integralSource === 'platform' ? <span style={{ color: '#999', fontSize: 12 }}>（平台统一比）</span> : null}
                  </div>
                  <ExchangeCouponButton
                    exchangeId={item.id}
                    couponName={item.couponName || ''}
                    points={Number(item.exchangeIntegral || 0)}
                    integralName={integralName}
                    integralSource={item.integralSource}
                  />
                </div>
              </div>
            ) : (
              <div key={item.id} className="pc2-card">
                <Link href={`/exchange/${item.id}`}>
                  {item.picThumb || item.picUrl
                    ? <img src={item.picThumb || item.picUrl} alt={item.productName || ''} loading="lazy" />
                    : <div style={{ aspectRatio: '1', background: '#fafafa' }} />}
                </Link>
                <div className="pc2-card-body">
                  <Link href={`/exchange/${item.id}`} className="pc2-card-name" style={{ display: 'block' }}>{item.productName}</Link>
                  <div style={{ color: '#999', fontSize: 13, marginTop: 6 }}>原价：<s>¥{money(item.productPrice)}</s></div>
                  <div style={{ fontSize: 14, margin: '6px 0 10px' }}>
                    {integralName}价：<strong style={{ color: '#e1251b' }}>¥{money(item.discountsPrice)}</strong>
                    {' + '}<strong style={{ color: '#e1251b' }}>{Number(item.exchangeIntegral || 0)}</strong> {integralName}
                  </div>
                  <Link href={`/exchange/${item.id}`} className="pc2-btn" style={{ padding: '7px 26px', fontSize: 14 }}>立即兑换</Link>
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 20, fontSize: 13 }}>
            <span style={{ color: '#999' }}>每页</span>
            {PAGE_SIZES.map((s) => (
              <Link key={s} href={hrefFor(1, s)} style={{ color: s === size ? 'var(--pc2-brand)' : '#666', fontWeight: s === size ? 700 : 400 }}>{s}</Link>
            ))}
          </div>
          <PageNumbers page={page} pages={pages} href={(p) => hrefFor(p)} />
        </>
      ) : (
        <div className="pc2-empty">暂时没有符合条件的商品！</div>
      )}
    </section>
  );
}
