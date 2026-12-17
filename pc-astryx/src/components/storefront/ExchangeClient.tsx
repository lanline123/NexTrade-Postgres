'use client';

/**
 * 积分兑换交互（原版有 · 口径对齐 pc-semi ExchangeCouponButton/ExchangeDetailClient）：
 * - 券型兑换品（exchangeType=2）不进详情/购物车：确认后 POST
 *   product/exchange/exchangeCoupon {id}（后端单事务扣积分+发券），成功刷新列表。
 * - 商品型详情：规格组 attrList.spe + skuList 匹配 skuId；
 *   「立即兑换」POST product/exchange/addToCart {id, number, skuId, isQuick:1}
 *   → /order/check?flowType=&skuId=；「加入购物车」isQuick:0。
 *   未登录跳 /login?redirect=当前页。
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiPost, getToken, money } from '@/lib/api';

export function ExchangeCouponButton({ exchangeId, couponName, points, integralName, integralSource }: {
  exchangeId: number; couponName: string; points: number; integralName: string; integralSource?: string;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const onExchange = async () => {
    if (submitting) return;
    if (!window.confirm(`使用 ${points} ${integralName}兑换「${couponName}」${integralSource === 'platform' ? '（按平台统一比折算）' : ''}？`)) return;
    setSubmitting(true);
    setNotice(null);
    try {
      await apiPost('product/exchange/exchangeCoupon', { id: exchangeId });
      setNotice({ ok: true, text: '兑换成功，优惠券已发放到您的账户' });
      router.refresh();
    } catch (e) {
      const m = e instanceof Error ? e.message : '兑换失败';
      if (m.includes('登录') || m.includes('401')) {
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      setNotice({ ok: false, text: m });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <button type="button" className="pc2-btn" style={{ padding: '7px 26px', fontSize: 14 }} disabled={submitting} onClick={() => void onExchange()}>
        {submitting ? '兑换中…' : '立即兑换'}
      </button>
      {notice ? <div style={{ color: notice.ok ? '#0a8a4a' : '#cc0c1c', fontSize: 13, marginTop: 8 }}>{notice.text}</div> : null}
    </div>
  );
}

function pick(row: any, keys: string[], fallback: any) {
  for (const k of keys) {
    const v = row?.[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return fallback;
}

export function ExchangeDetailClient({ data, integralName }: { data: any; integralName: string }) {
  const item = data?.item || {};
  const info = data?.exchangeInfo || item;
  const activityId = Number(pick(info, ['id', 'exchangeId'], 0));
  const productId = Number(pick(info, ['productId'], pick(item, ['productId'], 0)));
  const activitySkuId = Number(pick(info, ['skuId'], 0));
  const name = String(pick(info, ['productName'], pick(item, ['productName'], '积分兑换商品')));
  const pic = String(pick(info, ['picThumb', 'picUrl'], pick(item, ['picThumb', 'picUrl'], '')));
  const pics: string[] = (Array.isArray(item.picList) ? item.picList : [])
    .map((p: any) => String(p?.picUrl || p?.picThumb || p || '')).filter(Boolean);
  const gallery = pics.length ? pics : pic ? [pic] : [];
  const exchangeIntegral = Number(pick(info, ['exchangeIntegral'], 0));
  const deductedAmount = Number(pick(info, ['pointsDeductedAmount'], 0));
  const exchangePrice = Number(pick(info, ['discountsPrice'], pick(item, ['productPrice'], 0)));
  const marketPrice = Number(pick(info, ['marketPrice'], pick(item, ['marketPrice'], 0)));
  const brief = String(pick(item, ['productBrief'], ''));

  const skuGroups = useMemo(() => ((data?.attrList?.spe || []) as any[])
    .map((g) => ({
      name: String(g?.attrName ?? ''),
      values: ((g?.attrList || []) as any[])
        .map((v) => ({ value: String(v?.attrValue ?? ''), stock: Number(v?.skuStock ?? -1) }))
        .filter((v) => v.value),
    }))
    .filter((g) => g.name && g.values.length > 0), [data]);
  const skuRows: any[] = data?.skuList || [];

  const [selected, setSelected] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState<'cart' | 'buy' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [activePic, setActivePic] = useState(0);

  const selectedSku = useMemo(() => {
    if (!skuGroups.length) return undefined;
    if (skuGroups.some((g) => !selected[g.name])) return undefined;
    return skuRows.find((sku) => {
      const rows = sku.skuData || [];
      return rows.length === skuGroups.length
        && skuGroups.every((g) => rows.some((r: any) => String(r?.name || '') === g.name && String(r?.value || '') === selected[g.name]));
    });
  }, [skuGroups, selected, skuRows]);

  const requireSku = skuGroups.length > 0 && !selectedSku;
  const stock = Number(selectedSku?.skuStock ?? pick(info, ['productStock'], pick(item, ['productStock'], 0)));
  const skuId = selectedSku?.skuId ?? (activitySkuId > 0 ? activitySkuId : undefined);

  const submit = async (next: 'cart' | 'buy') => {
    setNotice(null);
    if (!activityId) { setNotice({ ok: false, text: '兑换活动不存在' }); return; }
    if (requireSku) { setNotice({ ok: false, text: '请先选择商品规格' }); return; }
    if (stock <= 0) { setNotice({ ok: false, text: '该商品积分已兑完' }); return; }
    if (!getToken()) {
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      return;
    }
    setSubmitting(next);
    try {
      const result: any = await apiPost('product/exchange/addToCart', {
        id: activityId, number: quantity, ...(skuId ? { skuId: Number(skuId) } : {}), isQuick: next === 'buy' ? 1 : 0,
      });
      if (next === 'buy') {
        const q = new URLSearchParams();
        if (Number(result?.flowType)) q.set('flowType', String(Number(result.flowType)));
        if (skuId) q.set('skuId', String(skuId));
        window.location.href = `/order/check${q.toString() ? `?${q.toString()}` : ''}`;
        return;
      }
      setNotice({ ok: true, text: '已加入购物车' });
      window.dispatchEvent(new Event('pc-cart-change'));
    } catch (e) {
      const m = e instanceof Error ? e.message : '兑换失败';
      if (m.includes('登录') || m.includes('401')) {
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      setNotice({ ok: false, text: m });
    } finally {
      setSubmitting(null);
    }
  };

  const descHtml = (Array.isArray(data?.descArr) ? data.descArr : [])
    .map((d: any) => (d?.type === 'pic' || d?.pic
      ? `<p><img src="${String(d.pic || d.html || '')}" alt="" style="max-width:100%" /></p>`
      : String(d?.html || '')))
    .join('');

  return (
    <div>
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <Link href="/exchange">积分兑换</Link> / <span>{name}</span>
      </nav>
      <section className="pc2-section" style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: 28 }}>
        <div>
          {gallery[activePic]
            ? <img src={gallery[activePic]} alt={name} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 12, background: '#fafafa' }} />
            : <div style={{ aspectRatio: '1', background: '#fafafa', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>暂无图片</div>}
          {gallery.length > 1 ? (
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              {gallery.slice(0, 6).map((g, i) => (
                <img key={i} src={g} alt="" onClick={() => setActivePic(i)}
                  style={{ width: 60, height: 60, objectFit: 'cover', borderRadius: 8, cursor: 'pointer', border: i === activePic ? '2px solid var(--pc2-brand)' : '2px solid transparent' }} />
              ))}
            </div>
          ) : null}
        </div>
        <div>
          <h2 style={{ fontSize: 22, marginBottom: 8 }}>{name}</h2>
          {brief ? <p style={{ color: '#666', margin: '0 0 14px' }}>{brief}</p> : null}
          <div style={{ background: '#fff7f5', borderRadius: 12, padding: 16 }}>
            <span style={{ background: '#ff8a00', color: '#fff', fontSize: 12, borderRadius: 10, padding: '2px 10px' }}>{integralName}兑换</span>
            <div style={{ marginTop: 10, fontSize: 16 }}>
              <strong style={{ color: '#e1251b', fontSize: 30 }}>{exchangeIntegral}</strong> {integralName}
              {deductedAmount > 0 || exchangePrice > 0 ? (
                <span> + <strong style={{ color: '#e1251b', fontSize: 22 }}>¥{money(deductedAmount || exchangePrice)}</strong></span>
              ) : null}
            </div>
            {marketPrice > 0 ? <div style={{ color: '#999', fontSize: 13, marginTop: 6 }}>市场价：<s>¥{money(marketPrice)}</s></div> : null}
            <div style={{ color: '#888', fontSize: 13, marginTop: 6 }}>库存：{stock > 0 ? `${stock} 件可兑` : '已兑完'}</div>
          </div>

          {skuGroups.map((g) => (
            <div key={g.name} style={{ marginTop: 16 }}>
              <div style={{ color: '#888', fontSize: 14, marginBottom: 8 }}>{g.name}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {g.values.map((v) => {
                  const on = selected[g.name] === v.value;
                  return (
                    <button key={v.value} type="button" disabled={v.stock === 0}
                      onClick={() => setSelected((p) => ({ ...p, [g.name]: v.value }))}
                      style={{
                        border: `1px solid ${on ? 'var(--pc2-brand)' : '#ddd'}`, background: on ? '#eef1ff' : '#fff',
                        color: v.stock === 0 ? '#bbb' : on ? 'var(--pc2-brand)' : '#333',
                        borderRadius: 8, padding: '7px 16px', cursor: v.stock === 0 ? 'not-allowed' : 'pointer', fontSize: 14,
                      }}>
                      {v.value}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 18 }}>
            <span style={{ color: '#888', fontSize: 14 }}>数量</span>
            <button type="button" className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 14px' }} onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button>
            <input value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))} className="pc2-input" style={{ width: 70, textAlign: 'center' }} />
            <button type="button" className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 14px' }} onClick={() => setQuantity(stock > 0 ? Math.min(stock, quantity + 1) : quantity + 1)}>+</button>
          </div>

          {notice ? <p style={{ color: notice.ok ? '#0a8a4a' : '#cc0c1c', marginTop: 14 }}>{notice.text}
            {notice.ok ? <> <Link href="/cart" style={{ color: 'var(--pc2-brand)' }}>去购物车</Link></> : null}</p> : null}

          <div style={{ display: 'flex', gap: 12, marginTop: 18 }}>
            <button type="button" className="pc2-btn" disabled={submitting !== null} onClick={() => void submit('buy')}>
              {submitting === 'buy' ? '提交中…' : '立即兑换'}
            </button>
            <button type="button" className="pc2-btn pc2-btn-ghost" disabled={submitting !== null} onClick={() => void submit('cart')}>
              {submitting === 'cart' ? '加入中…' : '加入购物车'}
            </button>
            {productId ? <Link href={`/product/${productId}`} style={{ alignSelf: 'center', fontSize: 14, color: 'var(--pc2-brand)' }}>查看商品详情</Link> : null}
          </div>
        </div>
      </section>
      {descHtml ? (
        <section className="pc2-section">
          <h2>商品详情</h2>
          <div dangerouslySetInnerHTML={{ __html: descHtml }} />
        </section>
      ) : null}
    </div>
  );
}
