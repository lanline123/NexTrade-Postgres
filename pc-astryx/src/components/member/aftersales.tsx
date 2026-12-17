'use client';

/** 售后：可申请列表 / 申请 / 记录 / 详情（原版有，接口照 pc-semi
 * ReturnApplyListClient / AfterSalesApplyClient / AfterSalesListClient /
 * AfterSalesDetailClient）。 */

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiPost } from '@/lib/api';
import { Field, GoodsCell, Kv, Msg, Pager, Section, State, fmtTime, money, qs, uploadImage, useData, useMsg, usePaged } from './kit';

export function ReturnTabs({ value }: { value: string }) {
  return (
    <div className="pc2-tabs pc2-mem-tabs">
      <Link href="/member/return/list" className={value === 'apply' ? 'on' : ''}>售后申请</Link>
      <Link href="/member/return/log" className={value === 'log' ? 'on' : ''}>申请记录</Link>
    </div>
  );
}

/** 售后管理：可申请售后的订单商品（user/aftersales/list）。 */
export function ReturnList() {
  const list = usePaged('user/aftersales/list', {}, 10);
  return (
    <MemberShell>
      <Section title="售后管理">
        <ReturnTabs value="apply" />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无可申请售后的订单" />
        {list.rows.map((o: any) => (
          <div key={o.orderId} className="pc2-mem-card">
            <div className="pc2-mem-card-head">
              <span>订单号：<Link href={`/member/order/info?id=${o.orderId}`}>{o.orderSn || o.orderId}</Link></span>
              <span>{fmtTime(o.shippingTime || o.addTime)}</span>
            </div>
            {(o.items || []).map((it: any, i: number) => (
              <div key={i} className="pc2-mem-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <GoodsCell it={it} />
                <span className="pc2-mem-ops">
                  {it.aftersalesItem?.aftersaleId
                    ? <Link href={`/member/aftersales/detail?id=${it.aftersalesItem.aftersaleId}`}>查看售后</Link>
                    : <Link href={`/member/aftersales/apply?orderId=${o.orderId}&itemId=${it.itemId || ''}`}>申请售后</Link>}
                </span>
              </div>
            ))}
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

/** 申请记录（user/aftersales/getRecord）。 */
export function AftersalesRecords() {
  const list = usePaged('user/aftersales/getRecord', {}, 10);
  return (
    <MemberShell>
      <Section title="售后申请记录">
        <ReturnTabs value="log" />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无售后记录" />
        {list.rows.map((r: any) => (
          <div key={r.aftersaleId} className="pc2-mem-card">
            <div className="pc2-mem-card-head">
              <span>售后单号：{r.aftersalesSn || r.aftersaleId}　订单号：{r.orderSn || ''}　{fmtTime(r.addTime)}</span>
              <span className="pc2-mem-tag">{r.aftersalesTypeName || ''} {r.statusName || ''}</span>
            </div>
            {(r.aftersalesItems || r.items || []).map((it: any, i: number) => (
              <div key={i} style={{ marginBottom: 6 }}><GoodsCell it={it} /></div>
            ))}
            <div className="pc2-mem-row" style={{ justifyContent: 'space-between' }}>
              <span className="pc2-mem-muted">退款金额 <b className="pc2-mem-price">¥{money(r.refundAmount)}</b></span>
              <span className="pc2-mem-ops"><Link href={`/member/aftersales/detail?id=${r.aftersaleId}`}>查看详情</Link></span>
            </div>
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

/** 申请售后（config + applyData + create；运费退 applyShippingRefund）。 */
export function AftersalesApply() {
  const [orderId, setOrderId] = useState('');
  const [itemId, setItemId] = useState('');
  const [type, setType] = useState(1);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [pics, setPics] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [shipAmount, setShipAmount] = useState('');
  const [msg, show] = useMsg();
  useEffect(() => { setOrderId(qs('orderId') || qs('id')); setItemId(qs('itemId')); }, []);
  const config = useData('user/aftersales/config', orderId ? { orderId } : {});
  const data = useData('user/aftersales/applyData', orderId ? { orderId, ...(itemId ? { itemId } : {}) } : {});
  const ship = useData('user/aftersales/shippingRefundOptions', orderId ? { orderId } : {});
  const items: any[] = data.data?.list || [];
  const typeOptions = useMemo(
    () => Object.entries(config.data?.aftersaleType || { '1': '退货/退款', '2': '仅退款', '3': '换货' }),
    [config.data],
  );
  useEffect(() => {
    if (items.length && !Object.keys(quantities).length) {
      const q: Record<string, number> = {};
      items.forEach((it) => { q[it.itemId] = Number(it.canApplyQuantity ?? it.quantity ?? 1); });
      setQuantities(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);
  const refundAmount = items.reduce(
    (sum, it) => sum + Number(quantities[it.itemId] || 0) * (Number(it.attrPrice || 0) + Number(it.price || 0)), 0,
  );
  const submit = async () => {
    const selected = Object.entries(quantities).filter(([, n]) => Number(n) > 0)
      .map(([id, n]) => ({ orderItemId: Number(id), number: Number(n) }));
    if (!selected.length) return show('请选择要申请售后的商品');
    if (Number(config.data?.afterSalesReasonEnabled ?? 1) === 1 && config.data?.aftersaleReason?.length && !reason) return show('请选择售后原因');
    try {
      await apiPost('user/aftersales/create', {
        orderId: Number(orderId), aftersaleType: type, aftersaleReason: reason, description,
        pics: pics.map((picUrl) => ({ picUrl })), refundAmount: Number(refundAmount.toFixed(2)), items: selected,
      });
      show('售后申请已提交');
      window.location.replace('/member/return/log');
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  const submitShip = async () => {
    const amount = Number(shipAmount || ship.data?.shippingRefundableAmount || 0);
    if (!(amount > 0)) return show('请输入运费退款金额');
    try {
      await apiPost('user/aftersales/applyShippingRefund', {
        orderId: Number(orderId), refundAmount: Number(amount.toFixed(2)),
        aftersaleReason: reason || undefined, description: description || undefined,
      });
      show('运费退款申请已提交'); ship.reload();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  return (
    <MemberShell>
      <Section title="申请售后">
        <ReturnTabs value="apply" />
        <Msg msg={msg} />
        <State err={data.err || config.err} loading={data.loading || !orderId} empty={!items.length && !data.loading} emptyText="该订单暂无可申请售后的商品" />
        {items.map((it: any) => (
          <div key={it.itemId} className="pc2-mem-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <GoodsCell it={it} />
            <span className="pc2-mem-row">
              <span className="pc2-mem-price">¥{money(it.price)}</span>
              <input type="number" min={0} max={Number(it.canApplyQuantity ?? it.quantity ?? 1)} style={{ width: 72, height: 34, border: '1px solid #ddd', borderRadius: 8, padding: '0 8px' }}
                value={quantities[it.itemId] ?? 0}
                onChange={(e) => setQuantities((s) => ({ ...s, [it.itemId]: Number(e.target.value) }))} />
            </span>
          </div>
        ))}
        {items.length > 0 && (
          <div className="pc2-mem-form" style={{ marginTop: 16 }}>
            <Field label="售后类型">
              <select value={type} onChange={(e) => setType(Number(e.target.value))}>
                {typeOptions.map(([k, label]) => <option key={k} value={k}>{String(label)}</option>)}
              </select>
            </Field>
            {(config.data?.aftersaleReason || []).length > 0 && (
              <Field label="售后原因">
                <select value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">请选择</option>
                  {config.data.aftersaleReason.map((r: string) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
            )}
            <Field label="问题描述"><textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
            <Field label="凭证图片">
              <input type="file" accept="image/*" multiple onChange={async (e) => {
                try { const urls = await Promise.all(Array.from(e.target.files || []).map(uploadImage)); setPics((s) => [...s, ...urls]); }
                catch (err: any) { show(err?.message || '上传失败'); }
              }} />
            </Field>
            {pics.map((u) => <img key={u} src={u} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, marginRight: 8 }} />)}
            <div className="pc2-mem-muted" style={{ margin: '10px 0' }}>预计退款 <b className="pc2-mem-price">¥{money(refundAmount)}</b></div>
            <button className="pc2-btn" onClick={submit}>提交申请</button>
          </div>
        )}
        {ship.data?.available && (
          <div className="pc2-mem-card" style={{ marginTop: 22 }}>
            <b>退运费</b>
            <div className="pc2-mem-muted" style={{ margin: '6px 0 12px' }}>可退运费上限 ¥{money(ship.data.shippingRefundableAmount)}</div>
            <div className="pc2-mem-row">
              <input type="number" placeholder="退款金额" style={{ width: 160, height: 38, border: '1px solid #ddd', borderRadius: 8, padding: '0 10px' }}
                value={shipAmount} onChange={(e) => setShipAmount(e.target.value)} />
              <button className="pc2-btn pc2-btn-ghost" onClick={submitShip}>申请退运费</button>
            </div>
          </div>
        )}
      </Section>
    </MemberShell>
  );
}

/** 售后详情（detail + cancel + confirmExchange + feedback 回寄）。 */
export function AftersalesDetail() {
  const [id, setId] = useState('');
  const [form, setForm] = useState<any>({ logInfo: '', logisticsName: '', trackingNo: '', returnAddress: '' });
  const [pics, setPics] = useState<string[]>([]);
  const [msg, show] = useMsg();
  useEffect(() => { setId(qs('id')); }, []);
  const detail = useData('user/aftersales/detail', id ? { id } : {});
  const d: any = detail.data?.item || detail.data || {};
  const act = async (path: string, body: any, ok: string) => {
    try { await apiPost(path, body); show(ok); window.dispatchEvent(new Event('member-badges-changed')); detail.reload(); }
    catch (e: any) { show(e?.message || '操作失败'); }
  };
  return (
    <MemberShell>
      <Section title="售后详情">
        <ReturnTabs value="log" />
        <Msg msg={msg} />
        <State err={detail.err} loading={detail.loading || !id} empty={!d.aftersaleId && !detail.loading} emptyText="售后单不存在" />
        {d.aftersaleId && (<>
          <Kv rows={[
            ['售后单号', d.aftersalesSn || d.aftersaleId],
            ['订单号', d.orderSn],
            ['售后类型', d.aftersalesTypeName || d.aftersaleTypeName],
            ['状态', d.statusName],
            ['售后原因', d.aftersaleReason || d.aftersalesReason],
            ['问题描述', d.description],
            ['退款金额', `¥${money(d.refundAmount)}`],
            ['申请时间', fmtTime(d.addTime)],
            ['商家备注', d.adminNote || d.remark],
            ['回寄地址', d.returnAddress],
          ]} />
          <h3 style={{ margin: '18px 0 10px' }}>商品</h3>
          {(d.aftersalesItems || d.items || []).map((it: any, i: number) => (
            <div key={i} style={{ marginBottom: 6 }}><GoodsCell it={it} /></div>
          ))}
          {(d.logs || d.aftersalesLogs || []).length > 0 && (<>
            <h3 style={{ margin: '18px 0 10px' }}>处理进度</h3>
            {(d.logs || d.aftersalesLogs).map((l: any, i: number) => (
              <div key={i} className="pc2-mem-muted" style={{ padding: '4px 0' }}>{fmtTime(l.addTime || l.createTime)}　{l.logInfo || l.content || l.statusName || ''}</div>
            ))}
          </>)}
          <div className="pc2-mem-ops" style={{ marginTop: 18 }}>
            <button onClick={() => { if (window.confirm('确认撤销该售后申请？')) act('user/aftersales/cancel', { aftersaleId: d.aftersaleId }, '撤销成功'); }}>撤销申请</button>
            <button onClick={() => { if (window.confirm('确认收到换货？')) act('user/aftersales/confirmExchange', { aftersaleId: d.aftersaleId }, '确认成功'); }}>确认收到换货</button>
          </div>
          <h3 style={{ margin: '22px 0 10px' }}>填写回寄信息</h3>
          <div className="pc2-mem-form">
            <Field label="物流公司"><input value={form.logisticsName} onChange={(e) => setForm({ ...form, logisticsName: e.target.value })} /></Field>
            <Field label="物流单号"><input value={form.trackingNo} onChange={(e) => setForm({ ...form, trackingNo: e.target.value })} /></Field>
            <Field label="说明"><textarea rows={2} value={form.logInfo} onChange={(e) => setForm({ ...form, logInfo: e.target.value })} /></Field>
            <Field label="回寄凭证">
              <input type="file" accept="image/*" multiple onChange={async (e) => {
                try { const urls = await Promise.all(Array.from(e.target.files || []).map(uploadImage)); setPics((s) => [...s, ...urls]); }
                catch (err: any) { show(err?.message || '上传失败'); }
              }} />
            </Field>
            {pics.map((u) => <img key={u} src={u} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, marginRight: 8 }} />)}
            <div><button className="pc2-btn" onClick={() => act('user/aftersales/feedback', {
              id: d.aftersaleId, logInfo: form.logInfo.trim() || undefined,
              logisticsName: form.logisticsName.trim() || undefined, trackingNo: form.trackingNo.trim() || undefined,
              returnPic: pics.map((picUrl) => ({ picUrl })),
            }, '提交成功')}>提交回寄信息</button></div>
          </div>
        </>)}
      </Section>
    </MemberShell>
  );
}
