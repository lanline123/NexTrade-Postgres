'use client';

/** 发票：抬头管理 / 发票申请（可合并开票）/ 申请表单 / 发票详情 / 增票资质
 *（原版有，接口照 pc-semi InvoiceTitleClient / OrderInvoiceClient /
 * InvoiceApplyClient / InvoiceDetailClient / InvoiceQualificationClient）。 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet, apiPost } from '@/lib/api';
import { Field, GoodsCell, Kv, Msg, Pager, Section, State, fmtTime, money, qs, recordsOf, useData, useMsg, usePaged } from './kit';

const emptyTitle = { titleType: 1, titleName: '', taxNo: '', companyAddress: '', companyPhone: '', bankName: '', bankAccount: '', isDefault: false };

export function InvoiceTitlePage() {
  const [titles, setTitles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<any>(null);
  const [msg, show] = useMsg();
  const load = async () => {
    setLoading(true);
    try {
      const r: any = await apiGet('user/invoiceTitle/list');
      const list = Array.isArray(r) ? r : r?.item ?? r?.data ?? recordsOf(r);
      setTitles(Array.isArray(list) ? list : []);
    } catch { setTitles([]); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const act = async (fn: () => Promise<any>, ok: string) => {
    try { await fn(); show(ok); load(); } catch (e: any) { show(e?.message || '操作失败'); }
  };
  const save = async () => {
    if (!form.titleName.trim()) return show('请填写抬头名称');
    if (Number(form.titleType) === 2 && !form.taxNo.trim()) return show('企业抬头请填写税号');
    const payload = { ...form, isDefault: form.isDefault ? 1 : 0 };
    delete payload.id;
    await act(() => form.id
      ? apiPost('user/invoiceTitle/update', { id: form.id, ...payload })
      : apiPost('user/invoiceTitle/create', payload), '保存成功');
    setForm(null);
  };
  return (
    <MemberShell>
      <Section title="发票抬头" extra={<button className="pc2-btn" style={{ padding: '8px 22px' }} onClick={() => setForm({ ...emptyTitle })}>新建抬头</button>}>
        <Msg msg={msg} />
        <State loading={loading} empty={!titles.length && !loading} emptyText="暂无发票抬头" />
        {titles.map((t: any) => (
          <div key={t.id} className="pc2-mem-card">
            <div className="pc2-mem-row" style={{ justifyContent: 'space-between' }}>
              <span><b>{t.titleName}</b>
                <span className="pc2-mem-tag" style={{ marginLeft: 8 }}>{Number(t.titleType) === 2 ? '企业' : '个人'}</span>
                {t.isDefault ? <span className="pc2-mem-tag">默认</span> : null}</span>
              <span className="pc2-mem-ops">
                {!t.isDefault && <button onClick={() => act(() => apiPost('user/invoiceTitle/setDefault', { id: t.id }), '已设为默认')}>设为默认</button>}
                <button onClick={() => setForm({ ...t, isDefault: Boolean(t.isDefault) })}>编辑</button>
                <button className="danger" onClick={() => { if (window.confirm('删除该抬头？')) act(() => apiPost('user/invoiceTitle/del', { id: t.id }), '已删除'); }}>删除</button>
              </span>
            </div>
            <div className="pc2-mem-muted" style={{ marginTop: 6 }}>
              {t.taxNo ? `税号 ${t.taxNo}　` : ''}{t.companyAddress || ''}　{t.companyPhone || ''}　{t.bankName || ''} {t.bankAccount || ''}
            </div>
          </div>
        ))}
        {form && (
          <div className="pc2-mem-card" style={{ marginTop: 16 }}>
            <b>{form.id ? '编辑抬头' : '新建抬头'}</b>
            <div className="pc2-mem-form" style={{ marginTop: 14 }}>
              <Field label="抬头类型">
                <select value={form.titleType} onChange={(e) => setForm({ ...form, titleType: Number(e.target.value) })}>
                  <option value={1}>个人</option><option value={2}>企业</option>
                </select>
              </Field>
              <Field label="抬头名称"><input value={form.titleName} onChange={(e) => setForm({ ...form, titleName: e.target.value })} /></Field>
              {Number(form.titleType) === 2 && (<>
                <Field label="税号"><input value={form.taxNo} onChange={(e) => setForm({ ...form, taxNo: e.target.value })} /></Field>
                <Field label="企业地址"><input value={form.companyAddress} onChange={(e) => setForm({ ...form, companyAddress: e.target.value })} /></Field>
                <Field label="企业电话"><input value={form.companyPhone} onChange={(e) => setForm({ ...form, companyPhone: e.target.value })} /></Field>
                <Field label="开户行"><input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></Field>
                <Field label="银行账号"><input value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value })} /></Field>
              </>)}
              <label className="pc2-mem-row" style={{ marginBottom: 14 }}>
                <input type="checkbox" checked={!!form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} /> 设为默认抬头
              </label>
              <div className="pc2-mem-row">
                <button className="pc2-btn" onClick={save}>保存</button>
                <button className="pc2-btn pc2-btn-ghost" onClick={() => setForm(null)}>取消</button>
              </div>
            </div>
          </div>
        )}
      </Section>
    </MemberShell>
  );
}

const emptyInvoiceForm = {
  invoiceType: 1, titleType: 1, amount: '', invoiceContent: '商品明细', mobile: '', email: '',
  companyName: '', companyCode: '', companyAddress: '', companyPhone: '', companyBank: '', companyAccount: '',
};
function InvoiceFormFields({ form, setForm, titles, invoiceStatus }: any) {
  const applyTitle = (t: any) => setForm({
    ...form, titleType: Number(t.titleType) === 2 ? 2 : 1, companyName: t.titleName || '',
    companyCode: t.taxNo || '', companyAddress: t.companyAddress || '', companyPhone: t.companyPhone || '',
    companyBank: t.bankName || '', companyAccount: t.bankAccount || '',
  });
  return (
    <div className="pc2-mem-form">
      <Field label="发票类型">
        <select value={form.invoiceType} onChange={(e) => setForm({ ...form, invoiceType: Number(e.target.value) })}>
          <option value={1}>电子普通发票</option>
          <option value={2}>增值税专用发票</option>
        </select>
      </Field>
      {Number(form.invoiceType) === 2 && !invoiceStatus && (
        <div className="pc2-mem-err">您还未通过增票资质申请，暂时无法开具增值税专用发票，<Link href="/member/userinvoice/confirminfo">去申请增票资质</Link></div>
      )}
      {titles.length > 0 && (
        <Field label="常用抬头">
          <span className="pc2-mem-row">
            {titles.map((t: any) => (
              <button key={t.id} type="button" className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 16px' }} onClick={() => applyTitle(t)}>
                {t.titleName}{Number(t.isDefault) === 1 ? '（默认）' : ''}
              </button>
            ))}
          </span>
        </Field>
      )}
      <Field label="抬头类型">
        <select value={form.titleType} onChange={(e) => setForm({ ...form, titleType: Number(e.target.value) })}>
          <option value={1}>个人</option><option value={2}>企业</option>
        </select>
      </Field>
      <Field label="抬头名称"><input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} /></Field>
      {Number(form.titleType) === 2 && (<>
        <Field label="税号"><input value={form.companyCode} onChange={(e) => setForm({ ...form, companyCode: e.target.value })} /></Field>
        <Field label="企业地址"><input value={form.companyAddress} onChange={(e) => setForm({ ...form, companyAddress: e.target.value })} /></Field>
        <Field label="企业电话"><input value={form.companyPhone} onChange={(e) => setForm({ ...form, companyPhone: e.target.value })} /></Field>
        <Field label="开户行"><input value={form.companyBank} onChange={(e) => setForm({ ...form, companyBank: e.target.value })} /></Field>
        <Field label="银行账号"><input value={form.companyAccount} onChange={(e) => setForm({ ...form, companyAccount: e.target.value })} /></Field>
      </>)}
      <Field label="发票内容"><input value={form.invoiceContent} onChange={(e) => setForm({ ...form, invoiceContent: e.target.value })} /></Field>
      <Field label="接收手机"><input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></Field>
      <Field label="接收邮箱"><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
    </div>
  );
}
function useTitlesAndStatus() {
  const [titles, setTitles] = useState<any[]>([]);
  const [invoiceStatus, setInvoiceStatus] = useState(false);
  useEffect(() => {
    apiGet('user/invoice/getStatus').then((r: any) => setInvoiceStatus(Boolean(r?.item ?? r))).catch(() => undefined);
    apiGet('user/invoiceTitle/list').then((r: any) => {
      const list = Array.isArray(r) ? r : r?.item ?? r?.data ?? recordsOf(r);
      if (Array.isArray(list)) setTitles(list);
    }).catch(() => undefined);
  }, []);
  return { titles, invoiceStatus };
}
const invoicePayload = (form: any) => ({
  invoiceType: form.invoiceType,
  titleType: Number(form.invoiceType) === 2 ? 2 : form.titleType,
  invoiceContent: form.invoiceContent, mobile: String(form.mobile).trim(), email: String(form.email).trim(),
  companyName: String(form.companyName).trim(), companyCode: String(form.companyCode).trim(),
  companyAddress: String(form.companyAddress).trim(), companyPhone: String(form.companyPhone).trim(),
  companyBank: String(form.companyBank).trim(), companyAccount: String(form.companyAccount).trim(),
});

/** 发票申请列表：已完成订单（orderStatus=5），单开/合并开票。 */
export function OrderInvoiceList() {
  const list = usePaged('user/order/list', { orderStatus: 5 }, 10);
  const [selected, setSelected] = useState<number[]>([]);
  const [dialog, setDialog] = useState<any>(null);
  const [form, setForm] = useState<any>({ ...emptyInvoiceForm });
  const [msg, show] = useMsg();
  const { titles, invoiceStatus } = useTitlesAndStatus();
  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const submit = async () => {
    if (!form.companyName.trim()) return show('请填写抬头名称');
    try {
      if (dialog.mode === 'merged') {
        await apiPost('user/orderInvoice/createMerged', { orderIds: dialog.orders.map((o: any) => Number(o.orderId)), ...invoicePayload(form) });
      } else if (dialog.mode === 'update') {
        await apiPost('user/orderInvoice/update', { id: dialog.invoiceId, ...invoicePayload(form) });
      } else {
        await apiPost('user/orderInvoice/create', { orderId: dialog.orders[0].orderId, ...invoicePayload(form) });
      }
      show('操作成功'); setDialog(null); setSelected([]); list.reload();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  return (
    <MemberShell>
      <Section title="发票申请" extra={selected.length > 1 ? (
        <button className="pc2-btn" style={{ padding: '8px 22px' }}
          onClick={() => { setForm({ ...emptyInvoiceForm }); setDialog({ mode: 'merged', orders: list.rows.filter((o: any) => selected.includes(o.orderId)) }); }}>
          合并开票（{selected.length} 单）
        </button>
      ) : null}>
        <Msg msg={msg} />
        <div className="pc2-mem-muted" style={{ marginBottom: 12 }}>仅已完成订单可申请发票；勾选多单可合并开票。抬头在「发票抬头」中维护。</div>
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无可开票订单" />
        {list.rows.map((o: any) => {
          const inv = o.invoice || o.orderInvoice || {};
          return (
            <div key={o.orderId} className="pc2-mem-card">
              <div className="pc2-mem-card-head">
                <span className="pc2-mem-row">
                  <input type="checkbox" checked={selected.includes(o.orderId)} onChange={() => toggle(o.orderId)} />
                  <span>订单号：{o.orderSn || o.orderId}　{fmtTime(o.addTime)}</span>
                </span>
                <span>{inv.id ? <span className="pc2-mem-tag">{inv.statusName || '已申请发票'}</span> : null}</span>
              </div>
              {(o.items || []).map((it: any, i: number) => <div key={i} style={{ marginBottom: 6 }}><GoodsCell it={it} /></div>)}
              <div className="pc2-mem-row" style={{ justifyContent: 'space-between' }}>
                <span className="pc2-mem-muted">金额 <b className="pc2-mem-price">¥{money(o.balance ?? o.totalAmount)}</b></span>
                <span className="pc2-mem-ops">
                  {inv.id
                    ? <><Link href={`/member/orderinvoice/detail?id=${inv.id}`}>发票详情</Link>
                      <button onClick={() => { setForm({ ...emptyInvoiceForm, ...inv }); setDialog({ mode: 'update', orders: [o], invoiceId: inv.id }); }}>修改申请</button></>
                    : <button onClick={() => { setForm({ ...emptyInvoiceForm }); setDialog({ mode: 'create', orders: [o] }); }}>申请发票</button>}
                </span>
              </div>
            </div>
          );
        })}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
        {dialog && (
          <div className="pc2-mem-card" style={{ marginTop: 16 }}>
            <b>{dialog.mode === 'merged' ? `合并开票（${dialog.orders.length} 单）` : dialog.mode === 'update' ? '修改发票申请' : '申请发票'}</b>
            <div style={{ marginTop: 14 }}>
              <InvoiceFormFields form={form} setForm={setForm} titles={titles} invoiceStatus={invoiceStatus} />
              <div className="pc2-mem-row">
                <button className="pc2-btn" onClick={submit}>提交申请</button>
                <button className="pc2-btn pc2-btn-ghost" onClick={() => setDialog(null)}>取消</button>
              </div>
            </div>
          </div>
        )}
      </Section>
    </MemberShell>
  );
}

/** 单订单发票申请表单页（?orderId=）。 */
export function OrderInvoiceApply() {
  const [orderId, setOrderId] = useState(0);
  const [form, setForm] = useState<any>({ ...emptyInvoiceForm });
  const [msg, show] = useMsg();
  const { titles, invoiceStatus } = useTitlesAndStatus();
  useEffect(() => { setOrderId(Number(qs('orderId') || qs('id')) || 0); }, []);
  const submit = async () => {
    if (!orderId) return show('缺少订单号');
    if (!form.companyName.trim()) return show('请填写抬头名称');
    try {
      await apiPost('user/orderInvoice/create', { orderId, amount: Number(form.amount) || undefined, ...invoicePayload(form) });
      show('发票申请已提交');
      window.location.href = '/member/orderinvoice/list';
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  return (
    <MemberShell>
      <Section title="申请发票">
        <Msg msg={msg} />
        <InvoiceFormFields form={form} setForm={setForm} titles={titles} invoiceStatus={invoiceStatus} />
        <button className="pc2-btn" onClick={submit}>提交申请</button>
      </Section>
    </MemberShell>
  );
}

/** 发票详情 + 重新申请。 */
export function OrderInvoiceDetail() {
  const [id, setId] = useState('');
  const [form, setForm] = useState<any>(null);
  const [msg, show] = useMsg();
  const { titles, invoiceStatus } = useTitlesAndStatus();
  useEffect(() => { setId(qs('id')); }, []);
  const detail = useData('user/orderInvoice/detail', id ? { id } : {});
  const d: any = detail.data || {};
  const reapply = async () => {
    const f = form || d;
    try {
      await apiPost('user/orderInvoice/reapply', { id: Number(id), ...invoicePayload({ ...emptyInvoiceForm, ...f }) });
      show('重新申请已提交'); setForm(null); detail.reload();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  let images: any[] = [];
  try { const p = JSON.parse(d.invoiceAttachment || '[]'); if (Array.isArray(p)) images = p; } catch { /* 非 JSON 忽略 */ }
  return (
    <MemberShell>
      <Section title="发票详情">
        <Msg msg={msg} />
        <State err={detail.err} loading={detail.loading || !id} empty={!d.id && !detail.loading} emptyText="发票记录不存在" />
        {d.id && (<>
          <Kv rows={[
            ['订单号', d.orderSn], ['发票类型', Number(d.invoiceType) === 2 ? '增值税专用发票' : '电子普通发票'],
            ['抬头', d.companyName], ['税号', d.companyCode], ['金额', `¥${money(d.amount ?? d.totalAmount)}`],
            ['发票内容', d.invoiceContent], ['状态', d.statusName || d.applyStatusName],
            ['接收手机', d.mobile], ['接收邮箱', d.email], ['申请时间', fmtTime(d.addTime)],
            ['驳回原因', d.rejectReason || d.applyReply],
          ]} />
          {images.map((im: any, i: number) => (
            <img key={i} src={im.picUrl || im.picThumb} alt="" style={{ maxWidth: 320, borderRadius: 8, margin: '12px 12px 0 0' }} />
          ))}
          <div style={{ marginTop: 18 }}>
            {!form
              ? <button className="pc2-btn pc2-btn-ghost" onClick={() => setForm({ ...emptyInvoiceForm, ...d })}>重新申请</button>
              : (<>
                <InvoiceFormFields form={form} setForm={setForm} titles={titles} invoiceStatus={invoiceStatus} />
                <div className="pc2-mem-row">
                  <button className="pc2-btn" onClick={reapply}>提交重新申请</button>
                  <button className="pc2-btn pc2-btn-ghost" onClick={() => setForm(null)}>取消</button>
                </div>
              </>)}
          </div>
        </>)}
      </Section>
    </MemberShell>
  );
}

/** 增票资质（user/invoice/detail|create|update）。 */
export function InvoiceQualification() {
  const [form, setForm] = useState<any>({});
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const [msg, show] = useMsg();
  const load = async () => {
    setLoading(true);
    try {
      const d: any = await apiGet('user/invoice/detail');
      setForm(d || {});
      setEditing(!d?.companyName || Number(d.status) === 3);
    } catch { setEditing(true); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const submit = async () => {
    if (!agreed) return show('请先阅读并同意增票资质须知');
    const payload = {
      invoiceContent: form.invoiceContent, companyName: form.companyName, companyCode: form.companyCode,
      companyAddress: form.companyAddress, companyPhone: form.companyPhone,
      companyBank: form.companyBank, companyAccount: form.companyAccount,
    };
    if (!payload.companyName?.trim() || !payload.companyCode?.trim()) return show('请填写企业名称与税号');
    try {
      if (form.invoiceId) await apiPost('user/invoice/update', { invoiceId: form.invoiceId, ...payload });
      else await apiPost('user/invoice/create', payload);
      show('操作成功'); setAgreed(false); setEditing(false); load();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  const statusText = ({ 0: '待审核', 1: '审核通过', 2: '审核中', 3: '审核未通过' } as any)[Number(form.status)] || '';
  const fields: Array<[string, string]> = [
    ['企业名称', 'companyName'], ['税号', 'companyCode'], ['企业地址', 'companyAddress'],
    ['企业电话', 'companyPhone'], ['开户行', 'companyBank'], ['银行账号', 'companyAccount'], ['发票内容', 'invoiceContent'],
  ];
  return (
    <MemberShell>
      <Section title="增票资质">
        <Msg msg={msg} />
        <State loading={loading} />
        {form.companyName && !editing && (<>
          <div className="pc2-mem-muted" style={{ marginBottom: 12 }}>状态：<span className="pc2-mem-tag">{statusText || '已提交'}</span>{form.applyReply ? `　${form.applyReply}` : ''}</div>
          <Kv rows={fields.map(([label, key]) => [label, form[key]])} />
          <button className="pc2-btn pc2-btn-ghost" style={{ marginTop: 16 }} onClick={() => setEditing(true)}>修改资质</button>
        </>)}
        {editing && (
          <div className="pc2-mem-form">
            {fields.map(([label, key]) => (
              <Field key={key} label={label}>
                <input value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
              </Field>
            ))}
            <label className="pc2-mem-row" style={{ marginBottom: 14 }}>
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              我已阅读并同意增票资质须知（有效增值税专用发票开票资质仅为一个）
            </label>
            <button className="pc2-btn" onClick={submit}>提交资质申请</button>
          </div>
        )}
      </Section>
    </MemberShell>
  );
}
