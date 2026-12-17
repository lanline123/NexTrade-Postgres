'use client';
import type { CSSProperties } from 'react';

// 发票区：摘要行 + 修改弹窗。
// invoiceType 0 不开 / 1 电子普通 / 2 增值税专用（须 user/invoice/getStatus 资质，未通过禁用）；
// titleType 1 个人 / 2 企业（企业必填纳税人识别号）；专票另必填地址/电话/开户行/账号。
// 打开弹窗时父级调 order/check/getInvoice 预填上次发票；保存只写本地 invoiceData，随 submit 提交
//（发票不参与金额重算，pc-semi 同口径）。
import { useState} from 'react';
import { EMPTY_INVOICE, type InvoiceData} from './types';

interface Props {
invoiceData: InvoiceData;
/** 增票资质是否已通过（user/invoice/getStatus） */
qualified: boolean;
/** 打开弹窗时的预填基底（父级已并入收货人姓名/邮箱/手机） */
buildBase: () => InvoiceData;
/** 拉上次发票信息预填，失败返回 null 不阻断 */
fetchLast: (base: InvoiceData) => Promise<Partial<InvoiceData> | null>;
onSave: (next: InvoiceData) => void;
}

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, color: '#666', marginBottom: 6};
const fieldStyle: CSSProperties = { marginBottom: 14};

export function invoiceSummary(d: InvoiceData): string {
if (Number(d.invoiceType) === 1) return `电子普通发票 · ${Number(d.titleType) === 2? '企业': '个人'}`;
if (Number(d.invoiceType) === 2) return '增值税专用发票';
return '不开发票';
}

export default function InvoiceSection({ invoiceData, qualified, buildBase, fetchLast, onSave}: Props) {
const [open, setOpen] = useState(false);
const [form, setForm] = useState<InvoiceData>(EMPTY_INVOICE);
const [err, setErr] = useState('');

const set = (patch: Partial<InvoiceData>) => setForm((prev) => ({...prev,...patch}));

const openModal = () => {
const base = buildBase();
setForm(base);
setErr('');
setOpen(true);
void fetchLast(base).then((row) => {
if (!row) return;
setForm((prev) => ({
...prev,
companyName: String(row.companyName || prev.companyName || ''),
companyCode: String(row.companyCode || prev.companyCode || ''),
companyAddress: String(row.companyAddress || prev.companyAddress || ''),
companyPhone: String(row.companyPhone || prev.companyPhone || ''),
companyBank: String(row.companyBank || prev.companyBank || ''),
companyAccount: String(row.companyAccount || prev.companyAccount || ''),
email: String(row.email || prev.email || ''),
invoiceContent: String(row.invoiceContent || prev.invoiceContent || ''),
}));
}).catch(() => { /* 预填失败不阻断开票 */});
};

const confirm = () => {
const next = {...form};
if (Number(next.invoiceType) === 0) {
onSave({...EMPTY_INVOICE, invoiceType: 0});
setOpen(false);
return;
}
if (Number(next.invoiceType) === 2 &&!qualified) {
setErr('增值税专用发票需先通过增票资质审核');
return;
}
if (!String(next.companyName || '').trim()) {
setErr(Number(next.titleType) === 1? '请输入个人名称': '请输入企业名称');
return;
}
if ((Number(next.titleType) === 2 || Number(next.invoiceType) === 2)
&&!String(next.companyCode || '').trim()) {
setErr('请输入纳税人识别号');
return;
}
if (Number(next.invoiceType) === 2) {
const required: Array<[keyof InvoiceData, string]> = [
['companyAddress', '请输入单位地址'],
['companyPhone', '请输入单位电话'],
['companyBank', '请输入开户银行'],
['companyAccount', '请输入银行账户'],
];
for (const [key, message] of required) {
if (!String(next[key] || '').trim()) { setErr(message); return;}
}
}
onSave(next);
setOpen(false);
};

const type = Number(form.invoiceType || 0);
const title = Number(form.titleType || 1);

return (
<section className="pc2-section">
<div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginBottom: 12}}>
<h2 style={{ margin: 0}}>发票信息</h2>
<span style={{ color: '#999', fontSize: 13}}>开企业抬头发票须填写纳税人识别号，以免影响报销</span>
</div>
<div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 14}}>
<span>{invoiceSummary(invoiceData)}</span>
{Number(invoiceData.invoiceType)!== 0 && invoiceData.companyName && (
<span style={{ color: '#666'}}>{invoiceData.companyName}</span>
)}
<button type="button" className="pc2-btn pc2-btn-ghost"
style={{ padding: '6px 18px', fontSize: 13}} onClick={openModal}>修改</button>
</div>

{open && (
<div
style={{
position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 100,
display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
}}
onClick={() => setOpen(false)}
>
<div
style={{
background: '#fff', borderRadius: 12, padding: 24, width: 560, maxWidth: '100%',
maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box',
}}
onClick={(e) => e.stopPropagation()}
>
<h3 style={{ margin: '0 0 18px', fontSize: 18}}>发票信息</h3>
<div style={fieldStyle}>
<label style={labelStyle}>发票类型</label>
<select className="pc2-input" value={type}
onChange={(e) => set({ invoiceType: Number(e.target.value)})}>
<option value={0}>不开发票</option>
<option value={1}>电子普通发票</option>
<option value={2} disabled={!qualified}>
增值税专用发票{qualified? '': '（需资质审核）'}
</option>
</select>
</div>
{type!== 0 && (
<>
<div style={fieldStyle}>
<label style={labelStyle}>抬头类型</label>
<select className="pc2-input" value={title}
onChange={(e) => set({ titleType: Number(e.target.value)})}>
<option value={1}>个人</option>
<option value={2}>企业</option>
</select>
</div>
<div style={fieldStyle}>
<label style={labelStyle}>{title === 1? '个人名称': '企业名称'}</label>
<input className="pc2-input" value={String(form.companyName || '')}
onChange={(e) => set({ companyName: e.target.value})} />
</div>
{(title === 2 || type === 2) && (
<div style={fieldStyle}>
<label style={labelStyle}>纳税人识别号</label>
<input className="pc2-input" value={String(form.companyCode || '')}
onChange={(e) => set({ companyCode: e.target.value})} />
</div>
)}
{type === 2 && (
<>
<div style={fieldStyle}>
<label style={labelStyle}>单位地址</label>
<input className="pc2-input" value={String(form.companyAddress || '')}
onChange={(e) => set({ companyAddress: e.target.value})} />
</div>
<div style={fieldStyle}>
<label style={labelStyle}>单位电话</label>
<input className="pc2-input" value={String(form.companyPhone || '')}
onChange={(e) => set({ companyPhone: e.target.value})} />
</div>
<div style={fieldStyle}>
<label style={labelStyle}>开户银行</label>
<input className="pc2-input" value={String(form.companyBank || '')}
onChange={(e) => set({ companyBank: e.target.value})} />
</div>
<div style={fieldStyle}>
<label style={labelStyle}>银行账户</label>
<input className="pc2-input" value={String(form.companyAccount || '')}
onChange={(e) => set({ companyAccount: e.target.value})} />
</div>
</>
)}
<div style={fieldStyle}>
<label style={labelStyle}>收票人邮箱</label>
<input className="pc2-input" value={String(form.email || '')}
placeholder="选填，用于接收电子发票"
onChange={(e) => set({ email: e.target.value})} />
</div>
<div style={fieldStyle}>
<label style={labelStyle}>发票内容</label>
<input className="pc2-input" value={String(form.invoiceContent || '')}
onChange={(e) => set({ invoiceContent: e.target.value})} />
</div>
</>
)}
{!qualified && (
<div style={{ color: '#999', fontSize: 13, marginBottom: 14}}>
增值税专用发票需先在会员中心完成增票资质审核。
</div>
)}
{err && <div style={{ color: '#e1251b', fontSize: 14, marginBottom: 14}}>{err}</div>}
<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12}}>
<button type="button" className="pc2-btn pc2-btn-ghost" onClick={() => setOpen(false)}>取消</button>
<button type="button" className="pc2-btn" onClick={confirm}>保存</button>
</div>
</div>
</div>
)}
</section>
);
}
