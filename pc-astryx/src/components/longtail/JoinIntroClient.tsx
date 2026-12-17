'use client';

// 商家入驻申请（简化单页版，字段/载荷口径同 pc-semi JoinIntroClient 三步版）：
// GET merchant/merchant/myApply（状态）/ applyShopAgreement（协议）
// POST merchant/merchant/apply {type, baseData, merchantData, shopData}
// 图片走 POST /api/user/user/uploadImg。地区级联/分步校验为尾巴，见报告。
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiGet, apiPost, getToken } from '@/lib/api';

type Pic = { picUrl?: string; picThumb?: string };
const SUBJECT = [
  { value: 1, label: '个人' },
  { value: 3, label: '个体工商户' },
  { value: 2, label: '企业' },
];

function PicField({ label, value, onChange }: { label: string; value: Pic[]; onChange: (v: Pic[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function upload(file: File) {
    if (file.size > 10 * 1024 * 1024) { setErr('单个文件不超过 10MB'); return; }
    setBusy(true); setErr('');
    try {
      const body = new FormData();
      body.append('file', file);
      const t = getToken();
      const r = await fetch('/api/user/user/uploadImg', {
        method: 'POST', credentials: 'include', body,
        headers: t ? { Authorization: `Bearer ${t}` } : undefined,
      });
      const json: any = await r.json().catch(() => ({}));
      if (!r.ok || (json.code !== undefined && json.code !== 0)) throw new Error(json.msg || json.message || '上传失败');
      const d = json.data ?? json;
      const url = typeof d === 'string' ? d : d?.picUrl || d?.url || '';
      if (!url) throw new Error('上传返回缺少图片地址');
      onChange([...value, { picUrl: url, picThumb: d?.picThumb || url }]);
    } catch (e: any) { setErr(e?.message || '上传失败'); } finally { setBusy(false); }
  }
  return (
    <label style={{ display: 'block', fontSize: 14 }}>
      <span style={{ display: 'block', marginBottom: 6 }}>{label}</span>
      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {value.map((p, i) => (
          <span key={i} style={{ position: 'relative' }}>
            <img src={p.picThumb || p.picUrl} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} />
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))}
              style={{ position: 'absolute', top: -6, right: -6, border: 0, borderRadius: '50%', width: 20, height: 20, cursor: 'pointer' }}>×</button>
          </span>
        ))}
        <input type="file" accept="image/*" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
        {busy ? <span style={{ color: '#888' }}>上传中…</span> : null}
        {err ? <span style={{ color: '#e1251b' }}>{err}</span> : null}
      </span>
    </label>
  );
}

const FIELDS: { key: string; label: string; group: 'base' | 'merchant' | 'company'; required?: boolean; type?: string }[] = [
  { key: 'corporateName', label: '姓名/法人', group: 'base', required: true },
  { key: 'documentType', label: '证件类型（如身份证）', group: 'base' },
  { key: 'documentNumber', label: '证件号', group: 'base', required: true },
  { key: 'birthday', label: '出生日期', group: 'base', type: 'date' },
  { key: 'residentialAddress', label: '居住地址', group: 'base' },
  { key: 'contactName', label: '联系人', group: 'merchant', required: true },
  { key: 'contactPhone', label: '联系电话', group: 'merchant', required: true },
  { key: 'contactEmail', label: '联系邮箱', group: 'merchant' },
  { key: 'merchantName', label: '商户/店铺名称', group: 'merchant', required: true },
  { key: 'customerServicePhone', label: '客服电话', group: 'merchant' },
  { key: 'detailedAddress', label: '经营详细地址', group: 'merchant' },
  { key: 'bankDeposit', label: '开户行', group: 'merchant' },
  { key: 'bankBranch', label: '开户支行', group: 'merchant' },
  { key: 'bankCard', label: '结算卡号', group: 'merchant' },
  { key: 'companyName', label: '企业名称', group: 'company' },
  { key: 'businessLicenseId', label: '统一社会信用代码', group: 'company' },
  { key: 'businessLicenseAddress', label: '注册地址', group: 'company' },
  { key: 'businessScope', label: '经营范围', group: 'company' },
];

export default function JoinIntroClient() {
  const [loading, setLoading] = useState(true);
  const [apply, setApply] = useState<any>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [type, setType] = useState(2);
  const [front, setFront] = useState<Pic[]>([]);
  const [back, setBack] = useState<Pic[]>([]);
  const [license, setLicense] = useState<Pic[]>([]);
  const [permit, setPermit] = useState<Pic[]>([]);
  const [extra, setExtra] = useState<Pic[]>([]);
  const [agreement, setAgreement] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!getToken()) { setLoading(false); return; }
    apiGet<any>('merchant/merchant/myApply').then(setApply).catch(() => setApply(null)).finally(() => setLoading(false));
    apiGet<any>('merchant/merchant/applyShopAgreement')
      .then((r) => setAgreement(typeof r === 'string' ? r : r?.content || r?.agreement || r?.html || ''))
      .catch(() => setAgreement(''));
  }, []);

  if (loading) return <div className="pc2-empty">加载中…</div>;
  if (!getToken()) {
    return <div className="pc2-empty">入驻申请需先<Link href="/login?redirect=/join/intro" style={{ color: 'var(--pc2-brand)' }}>登录</Link></div>;
  }
  if (apply && (apply.id || apply.merchantApplyId || apply.status != null)) {
    return (
      <div style={{ textAlign: 'center', padding: '32px 0' }}>
        <h3 style={{ fontSize: 20 }}>{Number(apply.status) === 1 ? '恭喜您，您的申请审核通过' : apply.statusName || '申请已受理'}</h3>
        {apply.auditRemark ? <p style={{ color: '#666' }}>{apply.auditRemark}</p> : null}
        {apply.account ? <p>商户账号：{apply.account}（密码请查收平台通知）</p> : null}
        <p style={{ marginTop: 16 }}><Link href="/shop" style={{ color: 'var(--pc2-brand)' }}>去店铺街</Link></p>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const missing = FIELDS.filter((f) => f.required && !form[f.key]?.trim());
    if (missing.length) { setErr(`请填写：${missing.map((f) => f.label).join('、')}`); return; }
    if (!agreed) { setErr('请先阅读并同意商户入驻协议'); return; }
    setBusy(true); setErr('');
    const g = (group: string) => Object.fromEntries(FIELDS.filter((f) => f.group === group).map((f) => [f.key, (form[f.key] || '').trim()]));
    try {
      await apiPost('merchant/merchant/apply', {
        type,
        baseData: {
          type, ...g('base'), ...g('company'),
          sex: 1, certificateValidityPeriod: 1, certificateValidityPeriodDate: '', certificateValidityPeriodEnd: '',
          frontOfPhoto: front, backOfPhoto: back,
          operatingTermType: 1, operatingTermTypeDate: '', operatingTermTypeEnd: '', licenseAddrProvince: '',
          supplementaryInformation: extra,
        },
        merchantData: {
          ...g('merchant'), businessAddress: '', businessAddressName: '',
          accountOpeningPermit: permit, businessLicenseImg: license,
        },
        shopData: {
          shopTitle: (form.merchantName || '').trim(),
          contactName: (form.contactName || '').trim(),
          contactMobile: (form.contactPhone || '').trim(),
          contactEmail: (form.contactEmail || '').trim(),
        },
      });
      const r = await apiGet<any>('merchant/merchant/myApply').catch(() => null);
      setApply(r || { statusName: '申请已受理' });
    } catch (ex: any) { setErr(ex?.message || '提交失败'); } finally { setBusy(false); }
  }

  const groupBlock = (group: string, title: string) => (
    <fieldset style={{ border: '1px solid #eee', borderRadius: 12, padding: 20, margin: 0 }}>
      <legend style={{ fontWeight: 700, padding: '0 8px' }}>{title}</legend>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {FIELDS.filter((f) => f.group === group).map((f) => (
          <label key={f.key} style={{ fontSize: 14 }}>
            <span style={{ display: 'block', marginBottom: 6 }}>{f.label}{f.required ? ' *' : ''}</span>
            <input className="pc2-input" type={f.type || 'text'} value={form[f.key] || ''}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', gap: 24, fontSize: 15 }}>
        <span style={{ fontWeight: 700 }}>主体类型</span>
        {SUBJECT.map((s) => (
          <label key={s.value}><input type="radio" name="type" checked={type === s.value} onChange={() => setType(s.value)} /> {s.label}</label>
        ))}
      </div>
      {groupBlock('base', '主体信息')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <PicField label="证件照正面" value={front} onChange={setFront} />
        <PicField label="证件照反面" value={back} onChange={setBack} />
      </div>
      {groupBlock('merchant', '联系人 / 结算 / 商户信息')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <PicField label="营业执照" value={license} onChange={setLicense} />
        <PicField label="开户许可证" value={permit} onChange={setPermit} />
        <PicField label="补充材料" value={extra} onChange={setExtra} />
      </div>
      {type !== 1 ? groupBlock('company', '企业信息') : null}
      {agreement ? (
        <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid #eee', borderRadius: 12, padding: 16, fontSize: 13, lineHeight: 1.8 }}
          dangerouslySetInnerHTML={{ __html: agreement }} />
      ) : null}
      <label style={{ fontSize: 14 }}>
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> 我已阅读并同意商户入驻协议
      </label>
      {err ? <div style={{ color: '#e1251b', fontSize: 14 }}>{err}</div> : null}
      <button type="submit" className="pc2-btn" disabled={busy} style={{ alignSelf: 'flex-start' }}>
        {busy ? '提交中…' : '提交入驻申请'}
      </button>
    </form>
  );
}
