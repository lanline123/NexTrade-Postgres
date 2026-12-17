'use client';

// 商详优惠券面板：GET product/product/getCoupon?id=&shopId= + POST user/coupon/claim { couponId }。
// getCoupon 返回数据库原始下划线字段（coupon_money / min_order_amount …，现网实测），
// 且不带 isReceive/receiveNum（只带全站 receivedCount）；登录时用「我的优惠券」
// user/coupon/list 交叉计数标记已领取，口径同 pc-semi CouponCenter 的 couponStatus：
// limitNum===0 已领→已领取；limitNum>0 领满→已领取、未满→再次领取。

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiGet, apiPost, getToken, money } from '@/lib/api';

interface Coupon {
  couponId: number;
  couponName: string;
  couponMoney: number;
  couponDiscount: number;
  couponType: number;
  couponDesc: string;
  minOrderAmount: number;
  limitNum: number;
  useDay: number;
  useEndDate: number;
  /** 本人已领取张数（我的优惠券交叉计数；未登录为 0） */
  myCount: number;
}

function pick(row: Record<string, any>, ...keys: string[]) {
  for (const k of keys) if (row[k] !== undefined && row[k] !== null) return row[k];
  return undefined;
}

function normalize(list: unknown): Coupon[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((raw) => {
      const row = (raw ?? {}) as Record<string, any>;
      return {
        couponId: Number(pick(row, 'couponId', 'coupon_id') ?? 0),
        couponName: String(pick(row, 'couponName', 'coupon_name') ?? ''),
        couponMoney: Number(pick(row, 'couponMoney', 'coupon_money') ?? 0),
        couponDiscount: Number(pick(row, 'couponDiscount', 'coupon_discount') ?? 0),
        couponType: Number(pick(row, 'couponType', 'coupon_type') ?? 1),
        couponDesc: String(pick(row, 'couponDesc', 'coupon_desc') ?? ''),
        minOrderAmount: Number(pick(row, 'minOrderAmount', 'min_order_amount') ?? 0),
        limitNum: Number(pick(row, 'limitNum', 'limit_num') ?? 0),
        useDay: Number(pick(row, 'useDay', 'use_day') ?? 0),
        useEndDate: Number(pick(row, 'useEndDate', 'use_end_date') ?? 0),
        myCount: 0,
      };
    })
    .filter((c) => c.couponId > 0);
}

function claimState(c: Coupon): { label: string; disabled: boolean } {
  if (c.myCount <= 0) return { label: '立即领取', disabled: false };
  if (c.limitNum > 0 && c.myCount < c.limitNum) return { label: '再次领取', disabled: false };
  return { label: '已领取', disabled: true };
}

function validity(c: Coupon): string {
  if (c.useEndDate > 946684800) {
    const d = new Date(c.useEndDate * 1000);
    if (!Number.isNaN(d.getTime())) return `有效期至 ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  if (c.useDay > 0) return `领取后 ${c.useDay} 天内可用`;
  return '';
}

export default function ProductCoupons({ productId, shopId }: { productId: number; shopId?: number }) {
  const router = useRouter();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [claimingId, setClaimingId] = useState(0);
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    if (!productId) return;
    let alive = true;
    apiGet<unknown>('product/product/getCoupon', { id: productId, shopId: shopId || undefined })
      .then(async (list) => {
        const rows = normalize(list);
        if (getToken() && rows.length) {
          try {
            const mine: any = await apiGet('user/coupon/list', { page: 1, size: 100 });
            const records: any[] = mine?.records || mine?.list || (Array.isArray(mine) ? mine : []);
            const counts = new Map<number, number>();
            records.forEach((r) => {
              const id = Number(r?.couponId ?? r?.coupon_id ?? 0);
              if (id) counts.set(id, (counts.get(id) || 0) + 1);
            });
            rows.forEach((c) => { c.myCount = counts.get(c.couponId) || 0; });
          } catch { /* 交叉标记失败不挡领券，后端 claim 仍会校验限领 */ }
        }
        if (alive) setCoupons(rows);
      })
      .catch(() => { if (alive) setCoupons([]); });
    return () => { alive = false; };
  }, [productId, shopId]);

  useEffect(() => {
    const cleanup = load();
    const onAuth = () => load();
    window.addEventListener('pc2-auth-change', onAuth);
    return () => {
      cleanup?.();
      window.removeEventListener('pc2-auth-change', onAuth);
    };
  }, [load]);

  async function claim(c: Coupon) {
    if (!getToken()) { router.push(`/login?redirect=/product/${productId}`); return; }
    if (claimingId) return;
    setClaimingId(c.couponId);
    setMsg('');
    try {
      await apiPost('user/coupon/claim', { couponId: c.couponId });
      setCoupons((list) => list.map((row) => (row.couponId === c.couponId ? { ...row, myCount: row.myCount + 1 } : row)));
      setMsg('领取成功，可在「我的优惠券」查看');
    } catch (e: any) {
      setMsg(e?.message || '领取失败');
    } finally {
      setClaimingId(0);
    }
  }

  if (!coupons.length) return null;
  const visible = expanded ? coupons : coupons.slice(0, 3);

  return (
    <div style={{ margin: '0 0 20px' }}>
      <div style={{ color: '#666', marginBottom: 8 }}>优惠券</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {visible.map((c) => {
          const state = claimState(c);
          const desc = c.couponDesc || (c.minOrderAmount > 0 ? `满 ${money(c.minOrderAmount)} 可用` : '无门槛可用');
          const valid = validity(c);
          return (
            <div
              key={c.couponId}
              style={{
                display: 'flex', alignItems: 'center', gap: 16, padding: '10px 16px',
                background: state.disabled ? '#f7f7f7' : '#fff5f5', borderRadius: 10,
                border: '1px dashed #f3c2c2', opacity: state.disabled ? 0.75 : 1,
              }}
            >
              <div className="pc2-price" style={{ fontSize: 24, marginTop: 0, minWidth: 96 }}>
                {c.couponType === 2 ? `${c.couponDiscount}折` : `¥${money(c.couponMoney)}`}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14 }}>{c.couponName || '优惠券'}</div>
                <div style={{ color: '#999', fontSize: 12, marginTop: 2 }}>
                  {desc}{valid ? ` · ${valid}` : ''}
                </div>
              </div>
              <button
                type="button"
                className="pc2-btn"
                disabled={state.disabled || claimingId === c.couponId}
                onClick={() => void claim(c)}
                style={{ padding: '7px 20px', fontSize: 14 }}
              >
                {claimingId === c.couponId ? '领取中…' : state.label}
              </button>
            </div>
          );
        })}
      </div>
      {coupons.length > 3 && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          style={{ marginTop: 8, background: 'none', border: 0, color: 'var(--pc2-brand)', cursor: 'pointer', fontSize: 13, padding: 0 }}
        >
          {expanded ? '收起' : `查看全部优惠券（${coupons.length}）`}
        </button>
      )}
      {msg && (
        <div style={{ marginTop: 8, fontSize: 13, color: msg.includes('成功') ? '#1a9e54' : '#e1251b' }}>{msg}</div>
      )}
    </div>
  );
}
