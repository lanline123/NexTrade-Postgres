'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, getToken, money } from '@/lib/api';

export default function CartPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setData(await apiGet('cart/cart/list')); }
    catch (e: any) { setErr(e?.message || '加载失败'); }
  }, []);
  useEffect(() => {
    if (!getToken()) { router.replace('/login?redirect=/cart'); return; }
    load();
  }, [load, router]);

  const groups: any[] = data?.cartList || [];
  const rows = groups.flatMap((g: any) => (g.carts || []).map((c: any) => ({ ...c, shopTitle: g.shopTitle })));
  async function syncCheck(next: any[]) {
    await apiPost('cart/cart/updateCheck', { data: next.map((c) => ({ cartId: c.cartId, isChecked: c.isChecked ? 1 : 0 })) });
    load();
  }
  async function setQty(c: any, q: number) {
    if (q < 1) return;
    await apiPost('cart/cart/updateItem', { cartId: c.cartId, data: { quantity: q } });
    load();
  }
  async function remove(c: any) {
    await apiPost('cart/cart/removeItem', { cartIds: [c.cartId] });
    load();
  }
  function checkout() {
    const ids = rows.filter((c) => c.isChecked).map((c) => c.cartId).join(',');
    if (!ids) { setErr('请先勾选商品'); return; }
    router.push(`/order/check?cartIds=${ids}`);
  }
  return (
    <section className="pc2-section">
      <h2>购物车</h2>
      {err && <div style={{ color: '#e1251b', marginBottom: 12 }}>{err}</div>}
      {!data ? <div className="pc2-empty">加载中…</div> : rows.length === 0 ? (
        <div className="pc2-empty">购物车是空的，<Link href="/search">去逛逛</Link></div>
      ) : (
        <>
          <table className="pc2-table">
            <thead><tr><th></th><th>商品</th><th>单价</th><th>数量</th><th>小计</th><th>操作</th></tr></thead>
            <tbody>
              {rows.map((c: any) => (
                <tr key={c.cartId}>
                  <td><input type="checkbox" checked={Boolean(c.isChecked)}
                    onChange={(e) => syncCheck(rows.map((r) => r.cartId === c.cartId ? { ...r, isChecked: e.target.checked } : r))} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                      {c.picThumb && <img src={c.picThumb} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />}
                      <div>
                        <Link href={`/product/${c.productId}`}>{c.productName}</Link>
                        <div style={{ color: '#999', fontSize: 12 }}>
                          {(c.skuData || []).map((s: any) => s.value).join(' / ')}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>¥{money(c.price ?? c.productPrice)}</td>
                  <td>
                    <button onClick={() => setQty(c, Number(c.quantity || 1) - 1)}>-</button>
                    <span style={{ margin: '0 10px' }}>{c.quantity}</span>
                    <button onClick={() => setQty(c, Number(c.quantity || 1) + 1)}>+</button>
                  </td>
                  <td>¥{money(Number(c.price ?? c.productPrice ?? 0) * Number(c.quantity || 1))}</td>
                  <td><a href="#" onClick={(e) => { e.preventDefault(); remove(c); }}>删除</a></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 24, marginTop: 20 }}>
            <span>已选 {data.total?.checkedCount ?? 0} 件</span>
            <span className="pc2-price">¥{money(data.total?.discountAfter ?? data.total?.productAmount)}</span>
            <button className="pc2-btn" onClick={checkout}>去结算</button>
          </div>
        </>
      )}
    </section>
  );
}
