"use client";

import { useState } from 'react';
import { apiPost } from '@/lib/client-api';
import { guestGrant, type DigitalAccess } from '@/lib/guest';

export default function DigitalGiftPanel({ access, orderId, guest, refresh }: {
  access?: DigitalAccess; orderId: number; guest?: boolean; refresh: () => void;
}) {
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!access?.paid || access.mode === 'opened') return null;
  const sealed = access.mode === 'sealed' && !url;
  const pending = access.giftStatus === 1 || (access.mode === 'sealed' && url);
  async function decide(share: boolean) {
    if (busy || !window.confirm(share ? sealed ? '确认将整单送给好友？送出后你将无法查看内容。' :
      '生成新链接后，之前的链接和二维码都会失效。确认继续？' : '查看后，整单将不能再转赠。确认查看？')) return;
    setBusy(true);
    try {
      let result: { token?: string };
      if (guest) {
        const response = await fetch('/api/order/gift/decision', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Guest ' + guestGrant() },
          body: JSON.stringify({ orderId, share }), cache: 'no-store',
        });
        const data = await response.json();
        if (data.code !== 0) throw new Error(data.msg || data.message || '操作失败');
        result = data.data;
      } else {
        result = await apiPost('order/gift/decision', { orderId, share });
      }
      if (result.token) setUrl(window.location.origin + '/mobile/pages/order/giftClaim?token=' + encodeURIComponent(result.token));
      else refresh();
    } catch (e) { setNote(e instanceof Error ? e.message : '操作失败，请刷新重试'); }
    finally { setBusy(false); }
  }
  return <div style={{ background: '#fff4e9', borderRadius: 14, padding: 18, margin: '12px 0', color: '#793b2b', lineHeight: 1.8 }}>
    <strong>{sealed ? '确认查看后，整单将不能再转赠' : pending ? '专属礼物 · 仅收礼人可提取' : access.giftStatus === 2 ? '礼物已领取' : '礼物暂不可领取'}</strong>
    <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
      {sealed && <button type="button" disabled={busy || !access.ready} onClick={() => decide(false)}>{access.ready ? '自己查看' : '待交付'}</button>}
      {!url && (sealed || pending) && <button type="button" disabled={busy} onClick={() => decide(true)}>{sealed ? '送给好友' : '生成专属链接'}</button>}
      {url && pending && <><input readOnly value={url} onFocus={e => e.target.select()} /><button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setNote('已复制'); } catch { setNote('请选中链接手动复制'); }
      }}>复制链接</button></>}
    </div>
    {note && <div role="status">{note}</div>}
  </div>;
}
