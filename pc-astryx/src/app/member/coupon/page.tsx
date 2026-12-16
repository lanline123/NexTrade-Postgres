'use client';

import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet, money } from '@/lib/api';

export default function MemberCouponPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    apiGet('user/coupon/list', { page: 1, size: 50 })
      .then((d: any) => setRows(d?.records || d?.list || (Array.isArray(d) ? d : [])))
      .catch((e: any) => setErr(e?.message || '加载失败'));
  }, []);
  return (
    <MemberShell>
      <section className="pc2-section">
        <h2>我的优惠券</h2>
        {err && <div style={{ color: '#e1251b' }}>{err}</div>}
        {rows.length === 0 ? <div className="pc2-empty">暂无优惠券</div> : (
          <div className="pc2-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
            {rows.map((c: any, i: number) => (
              <div key={i} style={{ background: '#fff5f5', borderRadius: 12, padding: 16 }}>
                <div className="pc2-price" style={{ fontSize: 24 }}>
                  {c.couponType === 2 || c.couponDiscount ? `${c.couponDiscount}折` : `¥${money(c.couponMoney)}`}
                </div>
                <div style={{ marginTop: 6 }}>{c.couponName}</div>
                <div style={{ color: '#999', fontSize: 12, marginTop: 4 }}>{c.couponDesc || ''}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </MemberShell>
  );
}
