'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, getToken, money } from '@/lib/api';

export default function CheckoutPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [addrs, setAddrs] = useState<any[]>([]);
  const [addressId, setAddressId] = useState(0);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const idem = useRef<string>('');
  const flowType = useRef(1);

  const formState = useCallback((addrId: number) => ({
    addressId: addrId,
    shippingType: data?.item?.shippingType || {},
    payTypeId: data?.item?.payTypeId || 0,
    usePoint: 0, useBalance: 0, useCredit: 0,
    useCouponIds: [], selectUserCouponIds: [],
    buyerNote: note,
    invoiceData: { invoiceType: 0, titleType: 1, invoiceContent: '商品明细' },
    useGiftCardId: 0, useGiftCardSn: '',
  }), [data, note]);

  useEffect(() => {
    if (!getToken()) { router.replace('/login?redirect=/order/check'); return; }
    idem.current = crypto.randomUUID();
    flowType.current = Number(new URLSearchParams(window.location.search).get('flowType') || 1);
    (async () => {
      try {
        const [check, addr]: any[] = await Promise.all([
          apiPost('order/check/index', { flowType: flowType.current }),
          apiGet('user/address/list', { page: 1, size: 99 }).catch(() => null),
        ]);
        setData(check);
        const records = addr?.records || [];
        setAddrs(records);
        setAddressId(check?.item?.addressId || records.find((a: any) => a.isDefault)?.addressId || records[0]?.addressId || 0);
      } catch (e: any) { setErr(e?.message || '结算加载失败'); }
    })();
  }, [router]);

  async function submit() {
    setBusy(true); setErr('');
    try {
      const r: any = await apiPost('order/check/submit', { ...formState(addressId), idempotencyKey: idem.current });
      if (r?.returnType === 2) router.push('/member/order');
      else if (r?.orderId) router.push(`/order/pay?id=${r.orderId}`);
      else router.push('/member/order');
    } catch (e: any) { setErr(e?.message || '提交失败'); }
    finally { setBusy(false); }
  }

  const rows = (data?.cartList || []).flatMap((g: any) => g.carts || []);
  return (
    <div>
      <section className="pc2-section">
        <h2>收货地址</h2>
        {addrs.length === 0 ? <div className="pc2-empty">暂无地址，请先到会员中心添加</div> : addrs.map((a: any) => (
          <label key={a.addressId} style={{ display: 'block', padding: '10px 0', borderBottom: '1px solid #f5f5f5', cursor: 'pointer' }}>
            <input type="radio" name="addr" checked={addressId === a.addressId} onChange={() => setAddressId(a.addressId)} />{' '}
            <b>{a.consignee}</b> {a.mobile} · {a.fullAddress || a.formattedAddress || `${a.regionName || ''} ${a.address || ''}`}
            {a.isDefault ? '（默认）' : ''}
          </label>
        ))}
      </section>
      <section className="pc2-section">
        <h2>商品清单</h2>
        {!data ? <div className="pc2-empty">加载中…</div> : (
          <table className="pc2-table">
            <tbody>
              {rows.map((c: any, i: number) => (
                <tr key={i}>
                  <td>{c.picThumb && <img src={c.picThumb} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, verticalAlign: 'middle', marginRight: 12 }} />}{c.productName}</td>
                  <td>¥{money(c.price ?? c.productPrice)} × {c.quantity}</td>
                  <td>¥{money(Number(c.price ?? c.productPrice ?? 0) * Number(c.quantity || 1))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <input className="pc2-input" style={{ marginTop: 16 }} placeholder="买家留言（选填）" maxLength={50}
          value={note} onChange={(e) => setNote(e.target.value)} />
      </section>
      <section className="pc2-section" style={{ textAlign: 'right' }}>
        {err && <div style={{ color: '#e1251b', marginBottom: 12 }}>{err}</div>}
        <div style={{ marginBottom: 8 }}>商品金额 ¥{money(data?.total?.productAmount)} · 运费 ¥{money(data?.total?.shippingFee)} · 优惠 -¥{money(data?.total?.discounts)}</div>
        <span className="pc2-price" style={{ fontSize: 26, marginRight: 24 }}>应付 ¥{money(data?.total?.unpaidAmount ?? data?.total?.paidAmount)}</span>
        <button className="pc2-btn" disabled={busy || !data} onClick={submit}>{busy ? '提交中…' : '提交订单'}</button>
      </section>
    </div>
  );
}
