'use client';

/** 资产续：优惠券 / 礼品卡（兑换/卡包/详情）/ 我收到的礼物 / 我的赠品
 *（原版有+我方新增项，接口照 pc-semi CouponClient、GiftCardExchangeClient、
 * MyGiftCardsClient、MyGiftCardDetailClient、GiftReceivedClient、RechargeGiftClient）。 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet, apiPost } from '@/lib/api';
import { Field, GoodsCell, Kv, Msg, Pager, Section, State, Tabs, fmtTime, money, qs, recordsOf, useData, useMsg, usePaged } from './kit';

export function CouponPage() {
  const list = usePaged('user/coupon/list', {}, 12);
  return (
    <MemberShell>
      <Section title="我的优惠券" extra={<Link href="/coupon/list" target="_blank">领取更多优惠券</Link>}>
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无优惠券" />
        <div className="pc2-mem-grid3">
          {list.rows.map((c: any, i: number) => (
            <div key={c.id || i} style={{ background: '#fff5f5', borderRadius: 12, padding: 18 }}>
              <div className="pc2-price" style={{ fontSize: 26 }}>
                {Number(c.couponType) === 2 || c.couponDiscount ? `${c.couponDiscount}折` : `¥${money(c.couponMoney)}`}
              </div>
              <div style={{ marginTop: 6, fontWeight: 600 }}>{c.couponName}</div>
              <div className="pc2-mem-muted" style={{ marginTop: 4 }}>
                {c.couponDesc || (Number(c.minOrderAmount || 0) > 0 ? `满 ¥${money(c.minOrderAmount)} 可用` : '无门槛')}
              </div>
              <div className="pc2-mem-muted">{c.startDate || ''}{c.endDate ? ` 至 ${c.endDate}` : ''}　{c.statusName || ''}</div>
              {[1, 2].includes(Number(c.status)) && <div style={{ marginTop: 10 }}><Link href="/" className="pc2-mem-tag">去使用</Link></div>}
            </div>
          ))}
        </div>
        <Pager page={list.page} total={list.total} size={12} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function GiftCardExchange() {
  const [cardNumber, setCardNumber] = useState('');
  const [cardPassword, setCardPassword] = useState('');
  const [msg, show] = useMsg();
  const submit = async () => {
    if (!cardNumber.trim() || !cardPassword.trim()) return show('请输入卡号和卡密');
    try {
      const data: any = await apiPost('promotion/giftCardGroups/exchange', {
        cardNumber: cardNumber.trim(), cardPassword: cardPassword.trim(),
      });
      const card = data?.card ?? data ?? {};
      const groupType = Number(card.groupType ?? data?.groupType ?? 0);
      const giftCardsId = Number(card.giftCardsId ?? data?.giftCardsId ?? data?.exchangeProductToCart?.giftCardsId ?? 0);
      const giftCardSn = String(card.giftCardSn ?? data?.giftCardSn ?? '');
      if (groupType === 2) {
        if (giftCardsId) await apiPost('promotion/giftCardGroups/useCard', { giftCardsId });
        show('兑换成功');
        window.location.href = `/order/check?flowType=12${giftCardSn ? `&giftCardSn=${encodeURIComponent(giftCardSn)}` : ''}`;
        return;
      }
      show('兑换成功，已存入我的礼品卡');
      window.location.href = '/member/giftcard/list';
    } catch (e: any) { show(e?.message || '兑换失败'); }
  };
  return (
    <MemberShell>
      <Section title="礼品卡兑换">
        <Msg msg={msg} />
        <div className="pc2-mem-form">
          <Field label="卡号"><input value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} /></Field>
          <Field label="卡密"><input value={cardPassword} onChange={(e) => setCardPassword(e.target.value)} /></Field>
          <button className="pc2-btn" onClick={submit}>立即兑换</button>
        </div>
      </Section>
    </MemberShell>
  );
}

export function GiftCardList() {
  const [type, setType] = useState('0');
  const [state, setState] = useState('valid');
  const list = usePaged('promotion/giftCardGroups/myCards', {
    ...(type === '0' ? {} : { type: Number(type) }), state,
  }, 10);
  return (
    <MemberShell>
      <Section title="我的礼品卡" extra={<Link href="/member/giftcard/exchange">兑换礼品卡</Link>}>
        <Tabs value={type} onChange={(k) => { setType(k); list.setPage(1); }}
          items={[{ key: '0', name: '全部' }, { key: '1', name: '储值卡' }, { key: '2', name: '提货卡' }]} />
        <Tabs value={state} onChange={(k) => { setState(k); list.setPage(1); }}
          items={[{ key: 'valid', name: '可使用' }, { key: 'invalid', name: '已失效' }]} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无礼品卡" />
        <div className="pc2-mem-grid3">
          {list.rows.map((c: any) => (
            <Link key={c.giftCardsId} href={`/member/giftcard/detail?giftCardsId=${c.giftCardsId}`} className="pc2-mem-card" style={{ display: 'block' }}>
              {c.imageUrl ? <img src={c.imageUrl} alt="" style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} /> : null}
              <div style={{ fontWeight: 600, marginTop: 8 }}>{c.cardGroupName}</div>
              <div className="pc2-mem-muted">卡号 {c.cardNumber}　<span className="pc2-mem-tag">{c.stateText}</span></div>
              <div className="pc2-mem-muted">面额 ¥{money(c.faceAmount)}　余额 ¥{money(c.balance)}　{c.scopeDesc || ''}</div>
              <div className="pc2-mem-muted">有效期至 {fmtTime(c.expiredTime)}</div>
            </Link>
          ))}
        </div>
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function GiftCardDetail() {
  const [id, setId] = useState('');
  const [msg, show] = useMsg();
  useEffect(() => { setId(qs('giftCardsId') || qs('id')); }, []);
  const detail = useData('promotion/giftCardGroups/myCardDetail', id ? { giftCardsId: Number(id) } : {});
  const d: any = detail.data?.card || detail.data || {};
  const logs: any[] = detail.data?.logs || detail.data?.records || d.logs || [];
  const use = async () => {
    try {
      await apiPost('promotion/giftCardGroups/useCard', { giftCardsId: d.giftCardsId });
      window.location.href = `/order/check?flowType=12${d.giftCardSn ? `&giftCardSn=${encodeURIComponent(d.giftCardSn)}` : ''}`;
    } catch (e: any) { show(e?.message || '使用失败'); }
  };
  return (
    <MemberShell>
      <Section title="礼品卡详情">
        <Msg msg={msg} />
        <State err={detail.err} loading={detail.loading || !id} empty={!d.giftCardsId && !detail.loading} emptyText="礼品卡不存在" />
        {d.giftCardsId && (<>
          {d.imageUrl ? <img src={d.imageUrl} alt="" style={{ maxWidth: 420, width: '100%', borderRadius: 12, marginBottom: 16 }} /> : null}
          <Kv rows={[
            ['卡名称', d.cardGroupName], ['卡号', d.cardNumber], ['状态', d.stateText],
            ['面额', `¥${money(d.faceAmount)}`], ['余额', `¥${money(d.balance)}`],
            ['适用范围', d.scopeDesc], ['来源', d.sourceText],
            ['领取时间', fmtTime(d.addTime)], ['有效期至', fmtTime(d.expiredTime)],
            ['使用时间', d.usedTime ? fmtTime(d.usedTime) : ''],
          ]} />
          {d.isValid && <button className="pc2-btn" style={{ marginTop: 16 }} onClick={use}>立即使用</button>}
          {logs.length > 0 && (<>
            <h3 style={{ margin: '20px 0 10px' }}>使用记录</h3>
            {logs.map((l: any, i: number) => (
              <div key={i} className="pc2-mem-muted" style={{ padding: '4px 0' }}>
                {fmtTime(l.addTime || l.createTime)}　{l.changeDesc || l.description || ''}　{l.amount !== undefined ? `¥${money(l.amount)}` : ''}
              </div>
            ))}
          </>)}
        </>)}
      </Section>
    </MemberShell>
  );
}

/** 我收到的礼物（user/gift/received，无价格字段）。 */
export function GiftReceived() {
  const [rows, setRows] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiGet('user/gift/received')
      .then((d: any) => setRows(recordsOf(d)))
      .catch((e: any) => setErr(e?.message || '加载失败'))
      .finally(() => setLoading(false));
  }, []);
  return (
    <MemberShell>
      <Section title="我收到的礼物">
        <State err={err} loading={loading} empty={!rows.length} emptyText="暂无收到的礼物" />
        {rows.map((g: any) => (
          <div key={g.orderId} className="pc2-mem-card">
            <div className="pc2-mem-card-head">
              <span>来自 {g.buyerNameMasked || '好友'}　{fmtTime(g.claimTime)}</span>
              <span className="pc2-mem-tag">{g.giftStatusName || ''}</span>
            </div>
            {g.giftMessage && <div style={{ marginBottom: 10 }}>“{g.giftMessage}”</div>}
            {(g.units || []).map((u: any) => (
              <div key={u.orderId}>
                {(u.items || []).map((it: any) => <div key={it.itemId} style={{ marginBottom: 6 }}><GoodsCell it={it} /></div>)}
                <div className="pc2-mem-muted">{u.orderStatusName || ''}{u.trackingNo ? `　物流 ${u.logisticsName || ''} ${u.trackingNo}` : ''}</div>
              </div>
            ))}
          </div>
        ))}
      </Section>
    </MemberShell>
  );
}

/** 我的赠品（user/rechargeGift/list + claim 选地址）。 */
export function RechargeGift() {
  const list = usePaged('user/rechargeGift/list', {}, 50);
  const [claiming, setClaiming] = useState<any>(null);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addressId, setAddressId] = useState(0);
  const [msg, show] = useMsg();
  const openClaim = async (record: any) => {
    try {
      const res: any = await apiGet('user/address/list', { page: 1, size: 50 });
      const rows = recordsOf(res);
      if (!rows.length) { show('请先添加收货地址'); window.location.href = '/member/address/list'; return; }
      setAddresses(rows);
      setAddressId((rows.find((a: any) => a.isDefault) || rows[0]).addressId);
      setClaiming(record);
    } catch (e: any) { show(e?.message || '加载地址失败'); }
  };
  const claim = async () => {
    try {
      await apiPost('user/rechargeGift/claim', { recordId: claiming.recordId, addressId });
      show('领取成功，商家将尽快发货'); setClaiming(null); list.reload();
    } catch (e: any) { show(e?.message || '领取失败'); }
  };
  return (
    <MemberShell>
      <Section title="我的赠品">
        <Msg msg={msg} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无赠品" />
        {list.rows.map((r: any) => (
          <div key={r.recordId} className="pc2-mem-card pc2-mem-row" style={{ justifyContent: 'space-between' }}>
            <span className="pc2-mem-row">
              {r.giftPic ? <img src={r.giftPic} alt="" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8 }} /> : null}
              <span>{r.giftName} ×{r.quantity}<br /><span className="pc2-mem-muted">{r.statusText || ''}{r.consignee ? `　${r.consignee} ${r.addressText || ''}` : ''}</span></span>
            </span>
            {Number(r.status) === 0 && <button className="pc2-btn" style={{ padding: '8px 22px' }} onClick={() => openClaim(r)}>领取</button>}
          </div>
        ))}
        {claiming && (
          <div className="pc2-mem-card" style={{ marginTop: 16 }}>
            <b>选择收货地址</b>
            {addresses.map((a: any) => (
              <label key={a.addressId} className="pc2-mem-row" style={{ padding: '8px 0', cursor: 'pointer' }}>
                <input type="radio" checked={addressId === a.addressId} onChange={() => setAddressId(a.addressId)} />
                <span>{a.consignee} {a.mobile}　{(a.regionNames || []).join(' ')} {a.address}</span>
              </label>
            ))}
            <div className="pc2-mem-row" style={{ marginTop: 10 }}>
              <button className="pc2-btn" onClick={claim}>确认领取</button>
              <button className="pc2-btn pc2-btn-ghost" onClick={() => setClaiming(null)}>取消</button>
            </div>
          </div>
        )}
      </Section>
    </MemberShell>
  );
}
