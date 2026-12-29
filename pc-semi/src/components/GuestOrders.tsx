"use client";

import { useEffect, useState } from 'react';
import { guestAction, guestGrant, type GuestCredentials, type GuestOrder } from '@/lib/guest';
import DigitalGiftPanel from './DigitalGiftPanel';
import './guest.css';

export function GuestFields({ value, change, lookup = false }: {
  value: GuestCredentials; change: (v: GuestCredentials) => void; lookup?: boolean;
}) {
  return <section className="nt-guest-panel">
    {!lookup && <h3>购买者信息 <small>游客购买</small></h3>}
    <div className="nt-guest-inputs">
      <label>手机号或邮箱<input required autoComplete="off" maxLength={128} placeholder="用于查找订单"
        value={value.contact} onChange={e => change({ ...value, contact: e.target.value })} /></label>
      <label>订单查询密码<input required type="password" autoComplete="new-password" minLength={6} maxLength={64}
        placeholder={lookup ? '请输入下单时设置的密码' : '为本次订单设置 6 至 64 位密码'}
        value={value.password} onChange={e => change({ ...value, password: e.target.value })} /></label>
    </div>
    <p>手机号或邮箱与密码都相同的订单会一起显示。{!lookup && '请妥善保存密码，勿使用登录密码。'}</p>
  </section>;
}

export default function GuestOrders() {
  const [value, setValue] = useState({ contact: '', password: '' });
  const [rows, setRows] = useState<GuestOrder[]>([]);
  const [message, setMessage] = useState('');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [member, setMember] = useState(false);
  const [editing, setEditing] = useState(0);
  const [password, setPassword] = useState('');
  useEffect(() => { setMember(!!localStorage.getItem('accessToken')); }, []);
  function clear() {
    setRows([]); setMore(false); setEditing(0); setPassword(''); setMessage('');
  }
  async function run(action: 'orders' | 'claim' | 'password', append = false) {
    if (busy) return;
    if (!append && action === 'orders') clear();
    setBusy(true); setMessage('');
    try {
      const data = await guestAction(action, action === 'claim' ? { token: guestGrant() } :
        action === 'password' ? { ...value, orderId: editing, newPassword: password } :
        { ...value, before: append ? rows[rows.length - 1]?.orderId : undefined });
      if (action === 'orders') {
        setRows(append ? [...rows, ...data.records] : data.records);
        setMore(data.more);
        if (!data.records.length) setMessage('没有匹配的订单');
      } else {
        clear(); setValue({ ...value, password: '' });
        setMessage(action === 'claim' ? '已关联到会员账号，请在我的订单中查看。' : '本单密码已更新，其他订单不受影响。');
      }
    } catch (err) { setMessage(err instanceof Error ? err.message : '操作失败，请重试'); }
    finally { setBusy(false); }
  }
  return <main className="nt-guest-orders">
    <h1>游客查单</h1>
    <form onSubmit={e => { e.preventDefault(); void run('orders'); }}>
      <fieldset disabled={busy}>
        <GuestFields value={value} change={v => { clear(); setValue(v); }} lookup />
        <button>查询订单</button>
      </fieldset>
    </form>
    <p role="status">{busy ? '处理中…' : message}</p>
    {!!rows.length && (member
      ? <button disabled={busy} onClick={() => run('claim')}>关联全部匹配订单到已验证账号</button>
      : <a href="/register">用相同联系方式注册，自动关联本次查询匹配的订单</a>)}
    {rows.map(row => <article key={row.orderId} className="nt-guest-panel">
      <header><strong>{row.orderSn}</strong><span>{row.orderStatusName} · {row.payStatusName}</span></header>
      <p>{row.addTime}</p>
      {row.items.map((item, i) => <div key={i}>{item.productName} × {item.quantity}
        {item.virtualSample && <p>{item.virtualSample}</p>}
        {item.upstream?.contents.map((content,j) => <p key={j}>{content}</p>)}
        {item.upstream?.resultText && <p>{item.upstream.resultText}</p>}
        {item.upstream?.fulfillUrl && <a href={item.upstream.fulfillUrl}>填写履约信息</a>}
        {item.deliveryFiles?.map(file => file.url && <a key={file.url} href={file.url}>{file.fileName}</a>)}
        {item.eCard?.map((card, j) => <p key={j} style={{overflowWrap: 'anywhere'}}>
          {card.linkUrl || [card.cardNumber, card.cardPassword || card.cardPwd].filter(Boolean).join('　')}
        </p>)}
      </div>)}
      <DigitalGiftPanel guest access={row.digitalAccess} orderId={row.orderId} refresh={() => void run("orders")} />
      {row.trackingNo && <p>{row.logisticsName}　{row.trackingNo}</p>}
      <footer><strong>¥{Number(row.totalAmount).toFixed(2)}</strong>
        <button className="minor" onClick={() => { setEditing(row.rootId); setPassword(''); }}>修改本单密码</button>
        {!!row.toPay && !member && <a href={'/order/pay?id=' + row.orderId}>继续付款</a>}
      </footer>
      {editing === row.rootId && <form onSubmit={e => {e.preventDefault(); void run('password');}}>
        <label>新查询密码（同次结算的拆单共用）<input type="password" autoComplete="new-password" required
          minLength={6} maxLength={64} value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button disabled={busy}>保存新密码</button>
      </form>}
    </article>)}
    {more && <button disabled={busy} onClick={() => run('orders', true)}>加载更多</button>}
  </main>;
}
