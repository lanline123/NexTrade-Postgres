'use client';

/** 会员首页 / 订单列表 / 订单详情 / 线下认款 / 评价晒单（原版有，接口照 pc-semi
 * MemberCenterClient / MemberOrderList / OrderDetailClient / OfflineClaimClient /
 * CommentCenterClient / CommentInfoClient）。 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet, apiPost } from '@/lib/api';
import { Field, GoodsCell, Kv, Msg, Pager, Section, State, Tabs, fmtTime, money, qs, recordsOf, uploadImage, useData, useMsg, usePaged } from './kit';

/* ---------------- 会员首页 ---------------- */
export function MemberHome() {
  const center = useData('user/user/memberCenter');
  const num = useData('user/order/orderNum');
  const [rec, setRec] = useState<any[]>([]);
  useEffect(() => {
    (async () => {
      try {
        const ids: any = await apiGet('common/recommend/getProductIds');
        const csv = Array.isArray(ids) ? ids.join(',') : String(ids || '');
        if (!csv) return;
        const d: any = await apiGet('product/product/list', { page: 1, size: 10, ids: csv });
        setRec(recordsOf(d));
      } catch { /* 推荐失败不拖垮首页 */ }
    })();
  }, []);
  const info = center.data?.item || center.data || {};
  const n = num.data || {};
  return (
    <MemberShell>
      <Section title="会员中心">
        <State err={center.err} loading={center.loading} />
        <div className="pc2-mem-row" style={{ marginBottom: 18 }}>
          {info.avatar ? <img src={info.avatar} alt="" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover' }} /> : null}
          <div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{info.nickname || info.username || '会员'}</div>
            <div className="pc2-mem-muted">{info.rankName || ''}{Number(info.isCompanyAuth) === 1 ? ' · 企业已认证' : ''}</div>
          </div>
        </div>
        <div className="pc2-mem-stats">
          <Link className="pc2-mem-stat" href="/member/order/list?type=awaitPay"><b>{n.awaitPay ?? 0}</b><span>待付款</span></Link>
          <Link className="pc2-mem-stat" href="/member/order/list?type=awaitShipping"><b>{n.awaitShipping ?? 0}</b><span>待发货</span></Link>
          <Link className="pc2-mem-stat" href="/member/order/list?type=awaitReceived"><b>{n.awaitReceived ?? 0}</b><span>待收货</span></Link>
          <Link className="pc2-mem-stat" href="/member/comment/list"><b>{n.awaitComment ?? 0}</b><span>待评价</span></Link>
          <Link className="pc2-mem-stat" href="/member/account/detail"><b>¥{money(info.balance)}</b><span>余额</span></Link>
          <Link className="pc2-mem-stat" href="/member/point/list"><b>{info.points ?? 0}</b><span>积分</span></Link>
          <Link className="pc2-mem-stat" href="/member/coupon/list"><b>{info.coupon ?? info.awaitCoupon ?? 0}</b><span>优惠券</span></Link>
          <Link className="pc2-mem-stat" href="/member/return/list"><b>{n.awaitAftersalesCollect ?? n.awaitAftersales ?? 0}</b><span>售后</span></Link>
        </div>
      </Section>
      {rec.length > 0 && (
        <Section title="为你推荐">
          <div className="pc2-grid">
            {rec.map((p: any) => (
              <Link key={p.productId} className="pc2-card" href={`/product/${p.productId}`}>
                {p.picThumb ? <img src={p.picThumb} alt="" /> : null}
                <div className="pc2-card-body">
                  <div className="pc2-card-name">{p.productName}</div>
                  <div className="pc2-price">¥{money(p.productPrice ?? p.price)}</div>
                </div>
              </Link>
            ))}
          </div>
        </Section>
      )}
    </MemberShell>
  );
}

/* ---------------- 订单操作（列表/详情共用） ---------------- */
export function OrderOps({ order, onDone, show }: { order: any; onDone?: () => void; show: (m: string) => void }) {
  const a = order.availableActions || {};
  const has = (k: string, fallback: boolean) => (k in a ? !!a[k] : fallback);
  const act = async (path: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      await apiPost(path, { id: order.orderId });
      show('操作成功');
      window.dispatchEvent(new Event('member-badges-changed'));
      onDone?.();
    } catch (e: any) { show(e?.message || '操作失败'); }
  };
  const cancel = async () => {
    let description: string | undefined;
    try {
      const cfg: any = await apiGet('user/order/reasonConfig');
      const reasons: string[] = cfg?.cancelReasons || cfg?.reasons || [];
      if (reasons.length) {
        const pick = window.prompt(`取消原因（填序号）：\n${reasons.map((r, i) => `${i + 1}. ${r}`).join('\n')}`);
        if (pick === null) return;
        description = reasons[Number(pick) - 1] || pick;
      } else if (!window.confirm('确认取消该订单？')) return;
    } catch { if (!window.confirm('确认取消该订单？')) return; }
    try {
      await apiPost('user/order/cancelOrder', { id: order.orderId, ...(description ? { description } : {}) });
      show('取消订单成功'); onDone?.();
    } catch (e: any) { show(e?.message || '取消失败'); }
  };
  const buyAgain = async () => {
    try { await apiPost('user/order/buyAgain', { id: order.orderId }); window.location.href = '/order/check'; }
    catch (e: any) { show(e?.message || '操作失败'); }
  };
  return (
    <div className="pc2-mem-ops">
      <Link href={`/member/order/info?id=${order.orderId}`}>订单详情</Link>
      {has('toPay', Number(order.unpaidAmount || 0) > 0) && <Link href={`/order/pay?id=${order.orderId}`}>去支付</Link>}
      {a.cancelOrder && <button onClick={cancel}>取消订单</button>}
      {has('confirmReceipt', Number(order.orderStatus) === 2) && <button onClick={() => act('user/order/confirmReceipt', '确认要收货吗？')}>确认收货</button>}
      {a.toAftersales && <Link href={`/member/return/list`}>申请售后</Link>}
      {a.toComment && <Link href={`/member/comment/info?id=${order.orderId}`}>评价</Link>}
      {(order.trackingNo || order.logisticsName) && <Link href={`/member/order/info?id=${order.orderId}#logistics`}>查看物流</Link>}
      {a.offlinePaymentClaimDetail && <Link href={`/member/order/claiminfo?id=${order.orderId}`}>认款详情</Link>}
      <button onClick={buyAgain}>再次购买</button>
      {has('delOrder', [3, 4, 5].includes(Number(order.orderStatus))) && (
        <button className="danger" onClick={() => act('user/order/delOrder', '确认删除该订单？')}>删除订单</button>
      )}
    </div>
  );
}

/* ---------------- 订单列表 ---------------- */
const ORDER_TABS = [
  { key: '', name: '全部订单', orderStatus: -1, commentStatus: -1 },
  { key: 'awaitPay', name: '待付款', orderStatus: 0, commentStatus: -1 },
  { key: 'awaitShipping', name: '待发货', orderStatus: 1, commentStatus: -1 },
  { key: 'awaitReceived', name: '待收货', orderStatus: 2, commentStatus: -1 },
  { key: 'awaitComment', name: '待评价', orderStatus: -1, commentStatus: 0 },
];
export function OrderList() {
  const [tab, setTab] = useState('');
  const [keyword, setKeyword] = useState('');
  const [kw, setKw] = useState('');
  const [msg, show] = useMsg();
  const nums = useData('user/order/orderNum');
  useEffect(() => { setTab(qs('type')); }, []);
  const cur = ORDER_TABS.find((t) => t.key === tab) || ORDER_TABS[0];
  const list = usePaged('user/order/list', {
    sortField: 'addTime', sortOrder: 'desc', keyword: kw, payStatus: -1,
    orderStatus: cur.orderStatus, commentStatus: cur.commentStatus, dateType: 1,
  }, 10);
  const n = nums.data || {};
  return (
    <MemberShell>
      <Section title="我的订单" extra={(
        <form className="pc2-mem-row" onSubmit={(e) => { e.preventDefault(); setKw(keyword); list.setPage(1); }}>
          <input className="pc2-input" style={{ width: 220, height: 38 }} placeholder="订单号/商品名" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          <button className="pc2-btn" style={{ padding: '8px 20px' }}>搜索</button>
        </form>
      )}>
        <Msg msg={msg} />
        <Tabs value={tab} onChange={(k) => { setTab(k); list.setPage(1); }}
          items={ORDER_TABS.map((t) => ({ key: t.key, name: t.name, badge: t.key ? Number(n[t.key] ?? 0) : 0 }))} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无订单" />
        {list.rows.map((o: any) => (
          <div key={o.orderId} className="pc2-mem-card">
            <div className="pc2-mem-card-head">
              <span>订单号：<Link href={`/member/order/info?id=${o.orderId}`}>{o.orderSn || o.orderId}</Link>　{fmtTime(o.addTime)}</span>
              <span className="pc2-mem-tag">{o.orderStatusName || o.orderStatus}</span>
            </div>
            {(o.items || []).map((it: any, i: number) => (
              <div key={i} className="pc2-mem-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <GoodsCell it={it} /><span className="pc2-mem-price">¥{money(it.price)}</span>
              </div>
            ))}
            <div className="pc2-mem-row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
              <span className="pc2-mem-muted">合计 <b className="pc2-mem-price">¥{money(o.totalAmount)}</b>{Number(o.unpaidAmount || 0) > 0 ? `（待付 ¥${money(o.unpaidAmount)}）` : ''}</span>
              <OrderOps order={o} show={show} onDone={() => { list.reload(); nums.reload(); }} />
            </div>
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

/* ---------------- 订单详情 ---------------- */
export function OrderDetail() {
  const [id, setId] = useState('');
  const [msg, show] = useMsg();
  const [ship, setShip] = useState<any>(null);
  useEffect(() => { setId(qs('id')); }, []);
  const detail = useData('user/order/detail', id ? { id } : {});
  const d: any = detail.data?.item || detail.data || {};
  useEffect(() => {
    if (!id) return;
    apiGet('user/order/shippingInfo', { id }).then(setShip).catch(() => undefined);
  }, [id]);
  const traces: any[] = Array.isArray(ship) ? ship : ship?.traces || ship?.list || ship?.records || [];
  return (
    <MemberShell>
      <Section title="订单详情">
        <Msg msg={msg} />
        <State err={detail.err} loading={detail.loading || !id} empty={!d.orderId && !detail.loading} emptyText="订单不存在" />
        {d.orderId && (<>
          <Kv rows={[
            ['订单号', d.orderSn || d.orderId],
            ['订单状态', d.orderStatusName || d.orderStatus],
            ['状态说明', d.orderStatusTip],
            ['支付状态', d.payStatusName],
            ['下单时间', fmtTime(d.addTime)],
            ['支付时间', d.payTime ? fmtTime(d.payTime) : ''],
            ['发货时间', d.shippingTime ? fmtTime(d.shippingTime) : ''],
            ['收货时间', d.receivedTime ? fmtTime(d.receivedTime) : ''],
            ['收货人', d.consignee],
            ['联系电话', d.mobile],
            ['收货地址', d.userAddress || d.address],
            ['配送方式', d.shippingTypeName],
            ['物流', d.trackingNo ? `${d.logisticsName || ''} ${d.trackingNo}` : ''],
            ['买家留言', d.buyerNote],
            ['取消原因', d.cancelRemark],
            ['商品金额', `¥${money(d.productAmount)}`],
            ['运费', `¥${money(d.shippingAmount ?? d.shippingFee)}`],
            ['优惠', Number(d.discountAmount || d.couponAmount || 0) ? `-¥${money(d.discountAmount ?? d.couponAmount)}` : ''],
            ['订单总额', `¥${money(d.totalAmount)}`],
            ['待付金额', Number(d.unpaidAmount || 0) > 0 ? `¥${money(d.unpaidAmount)}` : ''],
          ]} />
          <h3 style={{ margin: '20px 0 10px' }}>商品明细</h3>
          {(d.items || []).map((it: any, i: number) => (
            <div key={i} className="pc2-mem-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <GoodsCell it={it} />
              <span className="pc2-mem-ops">
                <span className="pc2-mem-price">¥{money(it.price)}</span>
                <Link href={`/member/aftersales/apply?orderId=${d.orderId}&itemId=${it.itemId || ''}`}>申请售后</Link>
              </span>
            </div>
          ))}
          {(d.items || []).map((it: any) => {
            const content = it.eCard?.[0]?.linkUrl;
            return content && (
              <div key={it.itemId} style={{ margin: '12px 0', overflowWrap: 'anywhere' }}>
                <strong>{it.productName} · 发放内容</strong>
                <div style={{ whiteSpace: 'pre-wrap' }}>
                  {/^https?:\/\/[^\s/]+\S*$/i.test(content)
                    ? <a href={content} target="_blank" rel="noopener noreferrer">{content}</a>
                    : content}
                </div>
                <button type="button" onClick={async () => {
                  try { await navigator.clipboard.writeText(content); show('内容已复制'); }
                  catch { show('请手动复制内容'); }
                }}>复制内容</button>
              </div>
            );
          })}
          {(d.giftCards || []).length > 0 && (<>
            <h3 style={{ margin: '20px 0 10px' }}>礼品卡</h3>
            {d.giftCards.map((c: any, i: number) => (
              <div key={i} className="pc2-mem-muted">卡号 {c.cardNumber}　卡密 {c.cardPassword || '****'}　{c.statusName || ''}</div>
            ))}
          </>)}
          <div id="logistics" style={{ marginTop: 20 }}>
            <h3 style={{ margin: '0 0 10px' }}>物流信息</h3>
            {traces.length ? traces.map((t: any, i: number) => (
              <div key={i} className="pc2-mem-muted" style={{ padding: '4px 0' }}>{fmtTime(t.time || t.acceptTime || t.addTime)}　{t.context || t.description || t.status || ''}</div>
            )) : <div className="pc2-mem-muted">{d.trackingNo ? `${d.logisticsName || ''} ${d.trackingNo}（暂无轨迹）` : '暂无物流信息'}</div>}
          </div>
          <div style={{ marginTop: 20 }}><OrderOps order={d} show={show} onDone={detail.reload} /></div>
        </>)}
      </Section>
    </MemberShell>
  );
}

/* ---------------- 线下认款 ---------------- */
export function OrderClaim() {
  const [id, setId] = useState('');
  const [form, setForm] = useState<any>({ amount: '', payTime: '', remark: '', voucher: '' });
  const [msg, show] = useMsg();
  useEffect(() => { setId(qs('id')); }, []);
  const detail = useData('user/order/offlinePaymentClaim/detail', id ? { orderId: id } : {});
  const d: any = detail.data || {};
  const submit = async () => {
    try {
      await apiPost('user/order/offlinePaymentClaim/submit', { orderId: Number(id), ...form, amount: Number(form.amount || 0) || undefined });
      show('提交成功'); detail.reload();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  return (
    <MemberShell>
      <Section title="线下付款认款">
        <Msg msg={msg} />
        <State err={detail.err} loading={detail.loading} />
        <Kv rows={[
          ['订单号', d.orderSn], ['应付金额', d.amount ?? d.totalAmount ? `¥${money(d.amount ?? d.totalAmount)}` : ''],
          ['认款状态', d.statusName || d.claimStatusName], ['审核备注', d.auditRemark || d.remark],
        ]} />
        <div className="pc2-mem-form" style={{ marginTop: 18 }}>
          <Field label="付款金额"><input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="付款时间"><input type="datetime-local" value={form.payTime} onChange={(e) => setForm({ ...form, payTime: e.target.value })} /></Field>
          <Field label="付款凭证">
            <input type="file" accept="image/*" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              try { setForm((s: any) => ({ ...s, voucher: '' })); const url = await uploadImage(f); setForm((s: any) => ({ ...s, voucher: url })); show('凭证已上传'); }
              catch (err: any) { show(err?.message || '上传失败'); }
            }} />
          </Field>
          {form.voucher && <img src={form.voucher} alt="" style={{ maxWidth: 220, borderRadius: 8, marginBottom: 12 }} />}
          <Field label="备注"><textarea rows={3} value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} /></Field>
          <button className="pc2-btn" onClick={submit}>提交认款</button>
        </div>
      </Section>
    </MemberShell>
  );
}

/* ---------------- 评价晒单 ---------------- */
export function CommentList() {
  const [tab, setTab] = useState('await');
  const [msg, show] = useMsg();
  const sub = useData('user/comment/subNum');
  // 口径照 pc-semi CommentCenterClient：待评价=user/order/list commentStatus=0，
  // 已评价=user/comment/list，晒单=user/comment/showedList isShowed=0。
  const awaitList = usePaged('user/order/list', { sortField: 'addTime', sortOrder: 'desc', payStatus: -1, orderStatus: -1, commentStatus: 0, dateType: 1 }, 10);
  const doneList = usePaged(tab === 'pics' ? 'user/comment/showedList' : 'user/comment/list', tab === 'pics' ? { isShowed: 0 } : {}, 10);
  const s = sub.data || {};
  const list = tab === 'await' ? awaitList : doneList;
  return (
    <MemberShell>
      <Section title="评价晒单">
        <Msg msg={msg} />
        <Tabs value={tab} onChange={(k) => { setTab(k); }}
          items={[
            { key: 'await', name: '待评价', badge: Number(s.awaitComment ?? 0) },
            { key: 'done', name: '已评价', badge: Number(s.commented ?? 0) },
            { key: 'pics', name: '晒单', badge: Number(s.showPics ?? 0) },
          ]} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无记录" />
        {tab === 'await' ? list.rows.map((o: any) => (
          <div key={o.orderId} className="pc2-mem-card">
            <div className="pc2-mem-card-head"><span>订单号：{o.orderSn}　{fmtTime(o.addTime)}</span>
              <Link href={`/member/comment/info?id=${o.orderId}`}>去评价</Link></div>
            {(o.items || []).map((it: any, i: number) => <div key={i} style={{ marginBottom: 6 }}><GoodsCell it={it} /></div>)}
          </div>
        )) : list.rows.map((c: any, i: number) => (
          <div key={i} className="pc2-mem-card">
            <GoodsCell it={c} />
            <div style={{ marginTop: 8 }}>{'★'.repeat(Number(c.commentRank || 0))} {c.content}</div>
            <div className="pc2-mem-muted">{fmtTime(c.addTime)}　{c.statusText || ''}{(c.commentTag || []).map((t: string) => <span key={t} className="pc2-mem-tag">{t}</span>)}</div>
            {(c.pics || c.images || []).map((p: any, j: number) => <img key={j} src={typeof p === 'string' ? p : p.picUrl || p.url} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8, marginRight: 8 }} />)}
            {(c.replies || []).map((r: any, j: number) => <div key={j} className="pc2-mem-muted">商家回复：{r.content}</div>)}
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function CommentInfo() {
  const [id, setId] = useState('');
  const [forms, setForms] = useState<Record<string, any>>({});
  const [msg, show] = useMsg();
  useEffect(() => { setId(qs('id')); }, []);
  const detail = useData('user/comment/detail', id ? { id } : {});
  const items: any[] = detail.data?.items || recordsOf(detail.data);
  const submit = async (item: any) => {
    const f = forms[item.itemId] || { rank: 5, content: '', anonymous: false, pics: [] };
    if (!String(f.content || '').trim()) return show('请填写评价内容');
    try {
      await apiPost('user/comment/evaluate', {
        productId: item.productId, orderId: item.orderId || Number(id), orderItemId: item.itemId,
        commentRank: f.rank, content: f.content, isAnonymous: f.anonymous ? 1 : 0,
        pics: (f.pics || []).map((url: string) => ({ picUrl: url })),
      });
      show('评价成功'); detail.reload();
    } catch (e: any) { show(e?.message || '评价失败'); }
  };
  return (
    <MemberShell>
      <Section title="发表评价">
        <Msg msg={msg} />
        <State err={detail.err} loading={detail.loading || !id} empty={!items.length && !detail.loading} emptyText="暂无可评价商品" />
        {items.map((item: any) => {
          const f = forms[item.itemId] || { rank: 5, content: '', anonymous: false, pics: [] };
          const set = (patch: any) => setForms((s) => ({ ...s, [item.itemId]: { ...f, ...patch } }));
          const done = item.isCommentInfo || item.commentInfo;
          return (
            <div key={item.itemId} className="pc2-mem-card">
              <GoodsCell it={item} />
              {done ? <div className="pc2-mem-muted" style={{ marginTop: 8 }}>已评价：{'★'.repeat(Number(item.commentInfo?.commentRank || 0))} {item.commentInfo?.content}</div> : (
                <div style={{ marginTop: 12 }}>
                  <div className="pc2-mem-row" style={{ fontSize: 22, marginBottom: 10 }}>
                    {[1, 2, 3, 4, 5].map((r) => (
                      <button key={r} onClick={() => set({ rank: r })} style={{ background: 'none', border: 0, cursor: 'pointer', color: r <= f.rank ? '#f5a623' : '#ccc', fontSize: 22 }}>★</button>
                    ))}
                  </div>
                  <Field label="评价内容"><textarea rows={3} value={f.content} onChange={(e) => set({ content: e.target.value })} placeholder="分享您的使用感受" /></Field>
                  <Field label="晒单图片">
                    <input type="file" accept="image/*" multiple onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      try { const urls = await Promise.all(files.map(uploadImage)); set({ pics: [...(f.pics || []), ...urls] }); }
                      catch (err: any) { show(err?.message || '上传失败'); }
                    }} />
                  </Field>
                  {(f.pics || []).map((u: string) => <img key={u} src={u} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, marginRight: 8 }} />)}
                  <label className="pc2-mem-row" style={{ margin: '10px 0' }}>
                    <input type="checkbox" checked={!!f.anonymous} onChange={(e) => set({ anonymous: e.target.checked })} /> 匿名评价
                  </label>
                  <button className="pc2-btn" onClick={() => submit(item)}>提交评价</button>
                </div>
              )}
            </div>
          );
        })}
      </Section>
    </MemberShell>
  );
}
