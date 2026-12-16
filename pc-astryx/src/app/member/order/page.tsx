'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet, money } from '@/lib/api';

const TABS = [
  { key: '', name: '全部' }, { key: 'awaitPay', name: '待付款' },
  { key: 'awaitShipping', name: '待发货' }, { key: 'awaitReceived', name: '待收货' },
  { key: 'awaitComment', name: '待评价' },
];

export default function MemberOrderPage() {
  const [tab, setTab] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('type') || '';
    setTab(t);
    apiGet('user/order/list', {
        page: 1, size: 20, sortField: 'addTime', sortOrder: 'desc', payStatus: -1, dateType: 1,
        orderStatus: ({ awaitPay: 0, awaitShipping: 1, awaitReceived: 2 } as any)[t] ?? -1,
        commentStatus: t === 'awaitComment' ? 0 : -1,
      })
      .then((d: any) => setRows(d?.records || d?.list || (Array.isArray(d) ? d : [])))
      .catch((e: any) => setErr(e?.message || '加载失败'));
  }, []);
  return (
    <MemberShell>
      <section className="pc2-section">
        <h2>我的订单</h2>
        <div className="pc2-tabs">
          {TABS.map((t) => (
            <Link key={t.key} href={`/member/order${t.key ? `?type=${t.key}` : ''}`} className={tab === t.key ? 'on' : ''}>{t.name}</Link>
          ))}
        </div>
        {err && <div style={{ color: '#e1251b' }}>{err}</div>}
        {rows.length === 0 ? <div className="pc2-empty">暂无订单</div> : (
          <table className="pc2-table">
            <thead><tr><th>订单号</th><th>商品</th><th>金额</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              {rows.map((o: any, i: number) => (
                <tr key={i}>
                  <td>{o.orderSn || o.orderId}</td>
                  <td>{(o.items || o.orderItems || []).map((it: any) => it.productName).join('、') || o.productName || ''}</td>
                  <td>¥{money(o.totalAmount ?? o.orderAmount ?? o.unpaidAmount)}</td>
                  <td>{o.orderStatusName || o.statusName || o.orderStatus}</td>
                  <td>{Number(o.unpaidAmount || 0) > 0 && <Link href={`/order/pay?id=${o.orderId}`}>去支付</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </MemberShell>
  );
}
