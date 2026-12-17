'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@astryxdesign/core/Button';
import { apiPost, getToken, money } from '@/lib/api';
import ProductCollectButton from '@/components/ProductCollectButton';
import ProductComments from '@/components/ProductComments';
import ProductCoupons from '@/components/ProductCoupons';

export default function ProductDetail({ data }: { data: any }) {
  const router = useRouter();
  const item = data?.item || {};
  const pics: any[] = data?.picList?.length ? data.picList : [{ picUrl: item.picUrl || item.picThumb }];
  const spe: any[] = data?.attrList?.spe || [];
  const skuList: any[] = data?.skuList || [];
  const [pic, setPic] = useState(0);
  const [sel, setSel] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    (data?.checkedValue || []).forEach((v: string) => {
      const [k, ...rest] = String(v).split(':');
      if (k) init[k] = rest.join(':');
    });
    spe.forEach((g: any) => { if (!init[g.attrName] && g.attrList?.[0]) init[g.attrName] = g.attrList[0].attrValue; });
    return init;
  });
  const [num, setNum] = useState(1);
  const [msg, setMsg] = useState('');
  const sku = useMemo(() => {
    if (!spe.length) return skuList[0];
    return skuList.find((s: any) =>
      Array.isArray(s.skuData) && s.skuData.length === spe.length &&
      s.skuData.every((d: any) => sel[d.name] === d.value));
  }, [sel, spe, skuList]);
  const price = sku?.skuPrice ?? sku?.price ?? item.productPrice;
  const stock = sku?.skuStock ?? item.productStock;
  const productId = Number(item.productId) || 0;
  const shopId = Number(data?.shopId ?? item.shopId) || 0;

  async function add(isQuick: number) {
    if (!getToken()) { router.push(`/login?redirect=/product/${item.productId}`); return; }
    setMsg('');
    try {
      const r: any = await apiPost('cart/cart/addToCart', {
        id: item.productId, number: num, ...(sku?.skuId ? { skuId: sku.skuId } : {}), isQuick,
      });
      if (isQuick) router.push(`/order/check?flowType=${r?.flowType || 1}`);
      else setMsg('已加入购物车');
    } catch (e: any) { setMsg(e?.message || '操作失败'); }
  }

  return (
    <div>
      <section className="pc2-section" style={{ display: 'grid', gridTemplateColumns: '460px 1fr', gap: 32 }}>
        <div>
          <img src={pics[pic]?.picUrl || pics[pic]?.picThumb || ''} alt={item.productName} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 12, background: '#fafafa' }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {pics.slice(0, 6).map((p: any, i: number) => (
              <img key={i} src={p.picThumb || p.picUrl} alt="" onMouseEnter={() => setPic(i)} onClick={() => setPic(i)}
                style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, cursor: 'pointer', outline: i === pic ? '2px solid var(--pc2-brand)' : 'none' }} />
            ))}
          </div>
        </div>
        <div>
          <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>{item.productName}</h1>
          {item.productBrief && <div style={{ color: '#888', marginBottom: 12 }}>{item.productBrief}</div>}
          <div className="pc2-price" style={{ fontSize: 32 }}>¥{money(price)}
            {item.marketPrice ? <s>¥{money(item.marketPrice)}</s> : null}
          </div>
          <div style={{ color: '#888', fontSize: 13, margin: '8px 0 20px' }}>
            库存 {stock ?? '-'} · 已售 {Number(item.sales || 0) + Number(item.virtualSales || 0)}
          </div>
          <ProductCoupons productId={productId} shopId={shopId} />
          {spe.map((g: any) => (
            <div key={g.attrName} style={{ marginBottom: 16 }}>
              <div style={{ marginBottom: 8, color: '#666' }}>{g.attrName}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(g.attrList || []).map((v: any) => (
                  <button key={v.attrValue} onClick={() => setSel({ ...sel, [g.attrName]: v.attrValue })}
                    style={{
                      padding: '8px 16px', borderRadius: 8, cursor: 'pointer', background: '#fff',
                      border: sel[g.attrName] === v.attrValue ? '2px solid var(--pc2-brand)' : '1px solid #ddd',
                    }}>{v.attrValue}</button>
                ))}
              </div>
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0' }}>
            <span style={{ color: '#666' }}>数量</span>
            <button className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 14px' }} onClick={() => setNum(Math.max(1, num - 1))}>-</button>
            <span style={{ minWidth: 32, textAlign: 'center' }}>{num}</span>
            <button className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 14px' }} onClick={() => setNum(num + 1)}>+</button>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span onClick={() => add(0)}><Button label="加入购物车" variant="secondary" /></span>
            <span onClick={() => add(1)}><Button label="立即购买" variant="primary" /></span>
            <ProductCollectButton productId={productId} shopId={shopId} />
          </div>
          {msg && <div style={{ marginTop: 12, color: msg.includes('已加入') ? '#1a9e54' : '#e1251b' }}>{msg}</div>}
        </div>
      </section>
      <section className="pc2-section">
        <h2>商品详情</h2>
        {(data?.descArr || []).map((d: any, i: number) =>
          d.pic ? <img key={i} src={d.pic} alt="" style={{ width: '100%', display: 'block' }} />
            : d.html ? <div key={i} dangerouslySetInnerHTML={{ __html: d.html }} /> : null)}
        {!data?.descArr?.length && <div className="pc2-empty">暂无详情</div>}
      </section>
      <ProductComments productId={productId} shopId={shopId} />
    </div>
  );
}
