'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { apiGet, getToken, money } from '@/lib/api';

export default function PayPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [channel, setChannel] = useState('');
  const [codeUrl, setCodeUrl] = useState('');
  const [err, setErr] = useState('');
  const orderId = useRef('');

  useEffect(() => {
    if (!getToken()) { router.replace('/login?redirect=/order/pay'); return; }
    orderId.current = new URLSearchParams(window.location.search).get('id') || '';
    apiGet('order/pay/index', { id: orderId.current })
      .then((d: any) => {
        setData(d);
        const list = (d?.paymentList || []).map((p: any) => (typeof p === 'string' ? p : p.type)).filter(Boolean);
        setChannel(list.includes('wechat') ? 'wechat' : list[0] || '');
      })
      .catch((e: any) => setErr(e?.message || '加载失败'));
  }, [router]);

  async function pay() {
    setErr(''); setCodeUrl('');
    try {
      const r: any = await apiGet('order/pay/create', { id: orderId.current, type: channel, code: 'pc' });
      const info = r?.payInfo || r || {};
      if (info.url) { window.location.href = info.url; return; }
      if (info.html) {
        const div = document.createElement('div');
        div.innerHTML = info.html;
        document.body.appendChild(div);
        div.querySelector('form')?.submit();
        return;
      }
      if (info.codeUrl) {
        setCodeUrl(info.codeUrl);
        const timer = setInterval(async () => {
          const s: any = await apiGet('order/pay/checkStatus', { id: orderId.current }).catch(() => null);
          if (Number(s) === 1) { clearInterval(timer); router.push('/member/order'); }
        }, 2000);
        setTimeout(() => clearInterval(timer), 100000);
        return;
      }
      setErr('支付渠道未返回支付信息');
    } catch (e: any) { setErr(e?.message || '支付创建失败'); }
  }

  const list = (data?.paymentList || []).map((p: any) => (typeof p === 'string' ? { type: p, name: p } : p));
  return (
    <section className="pc2-section">
      <h2>收银台</h2>
      {!data ? <div className="pc2-empty">加载中…</div> : (
        <>
          <div style={{ marginBottom: 16 }}>
            订单 {data.order?.orderSn || orderId.current} · 应付{' '}
            <span className="pc2-price">¥{money(data.order?.unpaidAmount ?? data.order?.orderAmount)}</span>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
            {list.map((p: any) => (
              <button key={p.type} onClick={() => setChannel(p.type)}
                style={{
                  padding: '12px 24px', borderRadius: 10, cursor: 'pointer', background: '#fff', fontSize: 15,
                  border: channel === p.type ? '2px solid var(--pc2-brand)' : '1px solid #ddd',
                }}>{p.name || p.typeName || p.type}</button>
            ))}
          </div>
          {err && <div style={{ color: '#e1251b', marginBottom: 12 }}>{err}</div>}
          <button className="pc2-btn" disabled={!channel} onClick={pay}>立即支付</button>
          {codeUrl && (
            <div style={{ marginTop: 20 }}>
              <div>请使用对应 App 扫码支付：</div>
              <img alt="支付二维码" style={{ width: 220, height: 220, marginTop: 8 }}
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(codeUrl)}`} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
