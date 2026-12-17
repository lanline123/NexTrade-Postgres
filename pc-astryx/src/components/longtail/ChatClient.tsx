'use client';

// 客服聊天（简化版，接口口径同 pc-semi ChatClient）：
// GET im/conversation/conversation/list?page&size；GET im/conversation/message/list?shopId&conversationId&sortOrder=asc
// POST im/conversation/message/send {conversationId?, shopId, content:{messageType,content|product|order}}
// 入口参数 shopId/productId/orderId 自动发商品/订单卡片。WebSocket/表情/图片上传为尾巴，消息 5s 轮询。
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, getToken, money } from '@/lib/api';

interface Conversation { conversationId?: number; shopId?: number; shopTitle?: string; shopLogo?: string; lastMessage?: string; unreadCount?: number; [k: string]: any }
interface Msg { id?: number; content?: any; messageType?: string; isSelf?: boolean; senderType?: number; sendTime?: string; addTime?: string; [k: string]: any }

function kindOf(m: Msg): string {
  if (m.content && typeof m.content === 'object' && m.content.messageType) return String(m.content.messageType);
  return String(m.messageType || 'text');
}
function textOf(m: Msg): string {
  if (typeof m.content === 'string') return m.content;
  return String(m.content?.content || '');
}
function cardOf(m: Msg): any {
  if (!m.content || typeof m.content !== 'object') return null;
  return m.content.product || m.content.order || null;
}

export default function ChatClient() {
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [active, setActive] = useState<Conversation | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const cardSentRef = useRef(false);

  async function loadConvs(selectShopId?: number) {
    try {
      const r: any = await apiGet('im/conversation/conversation/list', { page: 1, size: 50 });
      const list: Conversation[] = r?.records || [];
      setConvs(list);
      setActive((cur) => cur || list.find((c) => selectShopId && Number(c.shopId) === selectShopId) || list[0] || null);
    } catch { setConvs([]); } finally { setLoading(false); }
  }
  async function loadMsgs(conv: Conversation | null) {
    if (!conv) return;
    try {
      const r: any = await apiGet('im/conversation/message/list', {
        shopId: conv.shopId || 0, conversationId: conv.conversationId || 0, sortOrder: 'asc',
      });
      setMsgs(r?.records || []);
    } catch { setMsgs([]); }
  }

  useEffect(() => {
    if (!getToken()) { setLoading(false); return; }
    const q = new URLSearchParams(window.location.search);
    const shopId = Number(q.get('shopId')) || 0;
    const productId = Number(q.get('productId')) || 0;
    const orderId = Number(q.get('orderId')) || 0;
    void loadConvs(shopId || undefined);
    if ((productId || orderId) && !cardSentRef.current) {
      cardSentRef.current = true;
      (async () => {
        try {
          let payload: any;
          if (productId) {
            const r: any = await apiGet('product/product/detail', { id: productId });
            const row = r?.item || r || {};
            payload = { shopId: shopId || row.shopId || 0, content: { messageType: 'custom', product: {
              messageType: 'custom', productId: row.productId, picUrl: row.picThumb || row.picUrl || '',
              productName: row.productName || '', productSn: row.productSn || '', productPrice: Number(row.productPrice || 0),
            } } };
          } else {
            const r: any = await apiGet('user/order/detail', { id: orderId });
            const items = r?.items || [];
            payload = { shopId, content: { messageType: 'custom', order: {
              orderId: r?.orderId, orderSn: r?.orderSn || '', picUrl: items[0]?.picThumb || '',
              productName: items[0]?.productName || '', productNum: items.length,
              totalAmount: Number(r?.totalAmount || 0), orderStatusName: r?.orderStatusName || '',
            } } };
          }
          await apiPost('im/conversation/message/send', payload);
          void loadConvs(shopId || undefined);
        } catch { /* 首条卡片失败不打断页面，同 pc-semi */ }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadMsgs(active);
    const t = window.setInterval(() => void loadMsgs(active), 5000);
    return () => window.clearInterval(t);
  }, [active]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  if (loading) return <div className="pc2-empty">加载中…</div>;
  if (!getToken()) {
    return <div className="pc2-empty">客服聊天需先<Link href="/login?redirect=/chat" style={{ color: 'var(--pc2-brand)' }}>登录</Link></div>;
  }

  async function send() {
    if (!active || !input.trim() || sending) return;
    setSending(true); setErr('');
    try {
      await apiPost('im/conversation/message/send', {
        conversationId: active.conversationId, shopId: active.shopId || 0,
        content: { messageType: 'text', content: input.trim() },
      });
      setInput('');
      await loadMsgs(active);
      void loadConvs();
    } catch (e: any) { setErr(e?.message || '发送失败'); } finally { setSending(false); }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 0, minHeight: 560 }}>
      <aside style={{ borderRight: '1px solid #f0f0f0', paddingRight: 16 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>聊天列表</h3>
        {convs.length ? convs.map((c) => (
          <div key={c.conversationId} onClick={() => setActive(c)}
            style={{ display: 'flex', gap: 10, padding: '10px 8px', borderRadius: 8, cursor: 'pointer',
              background: active?.conversationId === c.conversationId ? '#eef1ff' : undefined }}>
            {c.shopLogo ? <img src={c.shopLogo} alt="" style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }} /> : null}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{c.shopTitle || '平台客服'}
                {Number(c.unreadCount || 0) > 0 ? <span style={{ color: '#fff', background: '#e1251b', borderRadius: 10, padding: '0 6px', fontSize: 11, marginLeft: 6 }}>{Number(c.unreadCount) > 99 ? '99+' : c.unreadCount}</span> : null}
              </div>
              <div style={{ color: '#999', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.lastMessage || ''}</div>
            </div>
          </div>
        )) : <div style={{ color: '#999', fontSize: 14 }}>暂无会话，可从店铺页或商品页联系客服发起</div>}
      </aside>
      <div style={{ display: 'flex', flexDirection: 'column', paddingLeft: 16 }}>
        <div style={{ fontWeight: 700, paddingBottom: 10, borderBottom: '1px solid #f0f0f0' }}>
          {active ? (active.shopTitle || '平台客服') : '选择会话'}
          {active?.shopId ? <Link href={`/shop/${active.shopId}`} style={{ fontWeight: 400, fontSize: 13, marginLeft: 12, color: 'var(--pc2-brand)' }}>进入店铺</Link> : null}
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 0', maxHeight: 480 }}>
          {msgs.map((m, i) => {
            const self = m.isSelf || Number(m.senderType) === 1;
            const card = cardOf(m);
            return (
              <div key={m.id ?? i} style={{ display: 'flex', justifyContent: self ? 'flex-end' : 'flex-start', margin: '10px 0' }}>
                <div style={{ maxWidth: '70%', background: self ? 'var(--pc2-brand)' : '#f5f5f5', color: self ? '#fff' : '#1a1a1a',
                  borderRadius: 12, padding: '10px 14px', fontSize: 14, lineHeight: 1.6 }}>
                  {card ? (
                    <div>
                      {card.picUrl ? <img src={card.picUrl} alt="" style={{ width: 120, borderRadius: 8, display: 'block', marginBottom: 6 }} /> : null}
                      <div>{card.productName || (card.orderSn ? `订单 ${card.orderSn}` : '卡片')}</div>
                      {card.productPrice != null ? <div>¥{money(card.productPrice)}</div> : null}
                      {card.totalAmount != null ? <div>¥{money(card.totalAmount)} {card.orderStatusName || ''}</div> : null}
                    </div>
                  ) : kindOf(m) === 'image' ? (
                    <img src={textOf(m)} alt="图片消息" style={{ maxWidth: 240, borderRadius: 8, display: 'block' }} />
                  ) : textOf(m)}
                </div>
              </div>
            );
          })}
          {!msgs.length && active ? <div className="pc2-empty">暂无消息，发一句打个招呼吧</div> : null}
          <div ref={bottomRef} />
        </div>
        {err ? <div style={{ color: '#e1251b', fontSize: 13 }}>{err}</div> : null}
        <div style={{ display: 'flex', gap: 8, paddingTop: 12, borderTop: '1px solid #f0f0f0' }}>
          <input className="pc2-input" value={input} placeholder="输入消息，Enter 发送"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void send(); }} />
          <button type="button" className="pc2-btn" disabled={!active || sending} onClick={() => void send()}>{sending ? '发送中…' : '发送'}</button>
        </div>
      </div>
    </div>
  );
}
