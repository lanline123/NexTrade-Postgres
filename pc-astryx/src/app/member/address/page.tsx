'use client';

import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet } from '@/lib/api';

export default function MemberAddressPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    apiGet('user/address/list', { page: 1, size: 99 })
      .then((d: any) => setRows(d?.records || []))
      .catch((e: any) => setErr(e?.message || '加载失败'));
  }, []);
  return (
    <MemberShell>
      <section className="pc2-section">
        <h2>收货地址</h2>
        {err && <div style={{ color: '#e1251b' }}>{err}</div>}
        {rows.length === 0 ? <div className="pc2-empty">暂无地址</div> : rows.map((a: any) => (
          <div key={a.addressId} style={{ padding: '12px 0', borderBottom: '1px solid #f5f5f5' }}>
            <b>{a.consignee}</b> {a.mobile} {a.isDefault ? '（默认）' : ''}
            <div style={{ color: '#666', marginTop: 4 }}>{a.fullAddress || a.formattedAddress || `${a.regionName || ''} ${a.address || ''}`}</div>
          </div>
        ))}
      </section>
    </MemberShell>
  );
}
