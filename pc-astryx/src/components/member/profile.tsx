'use client';

/** 账户设置：个人资料 / 账户安全 / 收货地址（含三级地区编辑）/ 实名认证
 *（原版有，接口照 pc-semi ProfileClient / SecurityClient / AddressClient +
 * MemberAddressDialog / CertificationClient）。 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet, apiPost, getToken, setToken } from '@/lib/api';
import { Field, Kv, Msg, Pager, Section, State, recordsOf, uploadImage, useData, useMsg, usePaged } from './kit';

/* ---------------- 个人资料 ---------------- */
export function ProfilePage() {
  const user = useData('user/user/detail');
  const [form, setForm] = useState<any>({ nickname: '', email: '', birthday: '' });
  const [msg, show] = useMsg();
  useEffect(() => {
    if (user.data) setForm({
      nickname: user.data.nickname || '', email: user.data.email || '',
      birthday: String(user.data.birthday || '').slice(0, 10),
    });
  }, [user.data]);
  const uploadAvatar = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) return show('头像需小于 2M');
    try {
      const body = new FormData(); body.append('file', file);
      const t = getToken();
      const r = await fetch('/api/user/user/modifyAvatar', {
        method: 'POST', credentials: 'include', body,
        headers: t ? { Authorization: `Bearer ${t}` } : undefined,
      });
      const json = await r.json().catch(() => ({}));
      if (json?.code !== undefined && json.code !== 0) throw new Error(json?.msg || '上传失败');
      show('头像已更新'); user.reload();
    } catch (e: any) { show(e?.message || '上传失败'); }
  };
  const submit = async () => {
    if (!form.birthday) return show('请选择生日');
    if (form.birthday > new Date().toISOString().slice(0, 10)) return show('生日不能晚于今天');
    if (!form.nickname.trim()) return show('请输入昵称');
    try {
      await apiPost('user/user/updateInformation', { nickname: form.nickname.trim(), email: form.email.trim(), birthday: form.birthday });
      show('资料已更新'); user.reload();
    } catch (e: any) { show(e?.message || '保存失败'); }
  };
  const d = user.data || {};
  return (
    <MemberShell>
      <Section title="个人资料">
        <Msg msg={msg} />
        <State err={user.err} loading={user.loading} />
        <div className="pc2-mem-muted" style={{ marginBottom: 16 }}>请在这里填写准确的个人信息</div>
        <div className="pc2-mem-row" style={{ marginBottom: 18 }}>
          {d.avatar ? <img src={d.avatar} alt="" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover' }} /> : null}
          <label className="pc2-btn pc2-btn-ghost" style={{ cursor: 'pointer' }}>
            更换头像
            <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAvatar(f); }} />
          </label>
          <span className="pc2-mem-muted">用户名：{d.username || '-'}</span>
        </div>
        <div className="pc2-mem-form">
          <Field label="昵称"><input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} /></Field>
          <Field label="生日"><input type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} /></Field>
          <Field label="邮箱"><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Kv rows={[
            ['手机', d.mobile ? `${d.mobile}（已绑定）` : '未绑定'],
            ['邮箱绑定', d.email ? `${d.email}（已绑定）` : '未绑定'],
          ]} />
          <div className="pc2-mem-row" style={{ marginTop: 16 }}>
            <button className="pc2-btn" onClick={submit}>保存</button>
            <Link href="/member/security/info" className="pc2-btn pc2-btn-ghost">修改手机/邮箱/密码</Link>
          </div>
        </div>
      </Section>
    </MemberShell>
  );
}

/* ---------------- 账户安全 ---------------- */
function useCountdown(): [number, () => void] {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!n) return;
    const t = setInterval(() => setN((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [n > 0]);
  return [n, () => setN(60)];
}
const mask = (v?: string) => (v ? `${v.slice(0, 3)}****${v.slice(-4)}` : '未绑定');

export function SecurityPage() {
  const user = useData('user/user/detail');
  const [msg, show] = useMsg();
  const [pwd, setPwd] = useState({ password: '', confirm: '', code: '' });
  const [pwdCd, startPwdCd] = useCountdown();
  const [bindType, setBindType] = useState<'mobile' | 'email' | null>(null);
  const [step, setStep] = useState(1);
  const [oldCode, setOldCode] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newCode, setNewCode] = useState('');
  const [oldCd, startOldCd] = useCountdown();
  const [newCd, startNewCd] = useCountdown();
  const d = user.data || {};
  const call = async (path: string, body: any, ok: string, after?: () => void) => {
    try { await apiPost(path, body); show(ok); after?.(); }
    catch (e: any) { show(e?.message || '操作失败'); }
  };
  const submitPassword = () => {
    if (!pwd.password) return show('请输入新密码');
    if (pwd.password !== pwd.confirm) return show('两次密码不一致');
    if (!pwd.code) return show('请输入验证码');
    call('user/user/checkModifyPasswordMobileCode', { password: pwd.password, code: pwd.code }, '密码修改成功，请重新登录', () => {
      setToken(null); window.location.href = '/login';
    });
  };
  return (
    <MemberShell>
      <Section title="账户安全">
        <Msg msg={msg} />
        <State err={user.err} loading={user.loading} />
        <Kv rows={[['绑定手机', mask(d.mobile)], ['绑定邮箱', d.email ? mask(d.email) : '未绑定']]} />

        <h3 style={{ margin: '24px 0 12px' }}>修改密码</h3>
        <div className="pc2-mem-form">
          <Field label="新密码"><input type="password" value={pwd.password} onChange={(e) => setPwd({ ...pwd, password: e.target.value })} /></Field>
          <Field label="确认新密码"><input type="password" value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} /></Field>
          <Field label="手机验证码">
            <span className="pc2-mem-row">
              <input style={{ flex: 1, height: 40, border: '1px solid #ddd', borderRadius: 8, padding: '0 12px' }} value={pwd.code} onChange={(e) => setPwd({ ...pwd, code: e.target.value })} />
              <button className="pc2-btn pc2-btn-ghost" disabled={pwdCd > 0}
                onClick={() => call('user/user/sendMobileCodeByModifyPassword', {}, '验证码已发送', startPwdCd)}>
                {pwdCd > 0 ? `${pwdCd}s` : '获取验证码'}
              </button>
            </span>
          </Field>
          <button className="pc2-btn" onClick={submitPassword}>修改密码</button>
        </div>

        <h3 style={{ margin: '28px 0 12px' }}>换绑手机 / 邮箱</h3>
        <aside role="note" style={{ padding: '12px 14px', marginBottom: 14, fontSize: 13, lineHeight: 1.65, textAlign: 'left', color: '#315475', background: '#eff6ff', borderRadius: 10 }}>
          <strong>账号合并说明</strong><br />手机号、邮箱和用户名绑定在同一账号下时，共用订单、余额和积分。不同账号不会自动合并，联系方式已占用时，请登录原账号。
        </aside>
        <div className="pc2-mem-row" style={{ marginBottom: 14 }}>
          {(['mobile', 'email'] as const).map((t) => (
            <button key={t} className={`pc2-btn ${bindType === t ? '' : 'pc2-btn-ghost'}`}
              onClick={() => { setBindType(t); setStep(d[t] ? 1 : 2); setOldCode(''); setNewValue(''); setNewCode(''); }}>
              {t === 'mobile' ? '换绑手机' : '换绑邮箱'}
            </button>
          ))}
        </div>
        {bindType && step === 1 && (
          <div className="pc2-mem-form">
            <div className="pc2-mem-muted" style={{ marginBottom: 10 }}>第一步：验证当前{bindType === 'mobile' ? `手机 ${mask(d.mobile)}` : `邮箱 ${mask(d.email)}`}</div>
            <Field label="验证码">
              <span className="pc2-mem-row">
                <input style={{ flex: 1, height: 40, border: '1px solid #ddd', borderRadius: 8, padding: '0 12px' }} value={oldCode} onChange={(e) => setOldCode(e.target.value)} />
                <button className="pc2-btn pc2-btn-ghost" disabled={oldCd > 0}
                  onClick={() => call(bindType === 'mobile' ? 'user/user/sendMobileCodeByMobileValidate' : 'user/user/sendEmailCodeByEmailValidate', {}, '验证码已发送', startOldCd)}>
                  {oldCd > 0 ? `${oldCd}s` : '获取验证码'}
                </button>
              </span>
            </Field>
            <button className="pc2-btn" onClick={() => call(
              bindType === 'mobile' ? 'user/user/mobileValidate' : 'user/user/emailValidateNew',
              bindType === 'mobile' ? { code: oldCode } : { email: d.email, code: oldCode },
              '验证通过，请填写新账号', () => setStep(2),
            )}>下一步</button>
          </div>
        )}
        {bindType && step === 2 && (
          <div className="pc2-mem-form">
            <Field label={bindType === 'mobile' ? '新手机号' : '新邮箱'}>
              <input value={newValue} onChange={(e) => setNewValue(e.target.value)} />
            </Field>
            <Field label="验证码">
              <span className="pc2-mem-row">
                <input style={{ flex: 1, height: 40, border: '1px solid #ddd', borderRadius: 8, padding: '0 12px' }} value={newCode} onChange={(e) => setNewCode(e.target.value)} />
                <button className="pc2-btn pc2-btn-ghost" disabled={newCd > 0}
                  onClick={() => call(
                    bindType === 'mobile' ? 'user/user/sendMobileCodeByModifyMobile' : 'user/user/sendEmailCodeByModifyEmail',
                    bindType === 'mobile' ? { mobile: newValue } : { email: newValue },
                    '验证码已发送', startNewCd,
                  )}>{newCd > 0 ? `${newCd}s` : '获取验证码'}</button>
              </span>
            </Field>
            <button className="pc2-btn" onClick={() => call(
              bindType === 'mobile' ? 'user/user/modifyMobile' : 'user/user/modifyEmail',
              bindType === 'mobile' ? { mobile: newValue, code: newCode } : { email: newValue, code: newCode },
              '换绑成功', () => { setBindType(null); user.reload(); },
            )}>确认换绑</button>
          </div>
        )}
        <div className="pc2-mem-muted" style={{ marginTop: 22 }}>
          两步验证（2FA）在登录安全设置中管理；如需开启/关闭请在登录页完成验证后操作。
        </div>
      </Section>
    </MemberShell>
  );
}

/* ---------------- 收货地址 ---------------- */
export function AddressPage() {
  const list = usePaged('user/address/list', {}, 10);
  const [editing, setEditing] = useState<any>(null);
  const [msg, show] = useMsg();
  const act = async (path: string, body: any, ok: string) => {
    try { await apiPost(path, body); show(ok); list.reload(); }
    catch (e: any) { show(e?.message || '操作失败'); }
  };
  return (
    <MemberShell>
      <Section title="收货地址" extra={
        <button className="pc2-btn" style={{ padding: '8px 22px' }}
          onClick={() => setEditing({ consignee: '', mobile: '', telephone: '', email: '', address: '', regionIds: [], isDefault: 0 })}>
          新增地址
        </button>
      }>
        <Msg msg={msg} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无地址" />
        {list.rows.map((a: any) => (
          <div key={a.addressId} className="pc2-mem-card">
            <div className="pc2-mem-row" style={{ justifyContent: 'space-between' }}>
              <span><b>{a.consignee}</b>　{a.mobileAreaCode || ''}{a.mobile}
                {a.isDefault ? <span className="pc2-mem-tag" style={{ marginLeft: 8 }}>默认</span> : null}</span>
              <span className="pc2-mem-ops">
                {!a.isDefault && <button onClick={() => act('user/address/update', { id: a.addressId, addressId: a.addressId, isDefault: 1 }, '操作成功')}>设为默认</button>}
                <button onClick={() => setEditing({ ...a })}>编辑</button>
                <button className="danger" onClick={() => { if (window.confirm('确认删除该地址？')) act('user/address/del', { id: a.addressId }, '删除成功'); }}>删除</button>
              </span>
            </div>
            <div className="pc2-mem-muted" style={{ marginTop: 6 }}>
              {a.fullAddress || a.formattedAddress || `${(a.regionNames || []).join(' ') || a.regionName || ''} ${a.address || ''}`}
            </div>
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
        {editing && <AddressForm initial={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); list.reload(); }} show={show} />}
      </Section>
    </MemberShell>
  );
}

function AddressForm({ initial, onClose, onDone, show }: { initial: any; onClose: () => void; onDone: () => void; show: (m: string) => void }) {
  const [form, setForm] = useState<any>({
    consignee: initial.consignee || '', mobile: initial.mobile || '', mobileAreaCode: initial.mobileAreaCode || '',
    telephone: initial.telephone || '', email: initial.email || '', address: initial.address || '',
    regionIds: initial.regionIds || [], isDefault: initial.isDefault || 0,
  });
  const [levels, setLevels] = useState<any[][]>([[], [], []]);
  const loadLevel = async (idx: number, parentId: number) => {
    const rows: any = await apiGet('sys/region/getRegionListByRegionId', { regionId: parentId }).catch(() => []);
    setLevels((s) => { const next = [...s]; next[idx] = recordsOf(rows); return next; });
    return recordsOf(rows);
  };
  useEffect(() => {
    (async () => {
      await loadLevel(0, 1);
      if (form.regionIds[0]) await loadLevel(1, form.regionIds[0]);
      if (form.regionIds[1]) await loadLevel(2, form.regionIds[1]);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pick = async (idx: number, value: number) => {
    const ids = form.regionIds.slice(0, idx);
    if (value) ids[idx] = value;
    setForm({ ...form, regionIds: ids });
    setLevels((s) => s.map((l, i) => (i > idx ? [] : l)));
    if (value && idx < 2) await loadLevel(idx + 1, value);
  };
  const save = async () => {
    if (!form.consignee.trim()) return show('请填写收货人姓名');
    if (!form.regionIds[0] || !form.regionIds[1]) return show('请选择收货人所在地区（至少到市）');
    if (levels[2].length > 0 && !form.regionIds[2]) return show('请选择收货人所在区县');
    if (form.address.trim().length < 3) return show('收货人地址过短');
    if (!/^1[3-9]\d{9}$/.test(form.mobile.trim())) return show('请输入正确的手机号码');
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return show('请输入正确的邮箱地址');
    try {
      await apiPost(initial.addressId ? 'user/address/update' : 'user/address/create', {
        ...form, addressId: initial.addressId || undefined,
      });
      show('操作成功'); onDone();
    } catch (e: any) { show(e?.message || '保存失败'); }
  };
  return (
    <div className="pc2-mem-card" style={{ marginTop: 18 }}>
      <b>{initial.addressId ? '编辑地址' : '新增地址'}</b>
      <div className="pc2-mem-form" style={{ marginTop: 14 }}>
        <Field label="收货人"><input maxLength={20} value={form.consignee} onChange={(e) => setForm({ ...form, consignee: e.target.value })} /></Field>
        <Field label="所在地区">
          <span className="pc2-mem-row">
            {['省', '市', '区/县'].map((label, idx) => (
              <select key={label} style={{ flex: 1, height: 40, border: '1px solid #ddd', borderRadius: 8, padding: '0 8px' }}
                value={form.regionIds[idx] || ''} onChange={(e) => pick(idx, Number(e.target.value))}>
                <option value="">{label}</option>
                {levels[idx].map((r: any) => <option key={r.regionId} value={r.regionId}>{r.regionName}</option>)}
              </select>
            ))}
          </span>
        </Field>
        <Field label="详细地址"><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
        <Field label="手机号码"><input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></Field>
        <Field label="固定电话"><input value={form.telephone} onChange={(e) => setForm({ ...form, telephone: e.target.value })} /></Field>
        <Field label="邮箱地址"><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <label className="pc2-mem-row" style={{ marginBottom: 14 }}>
          <input type="checkbox" checked={!!form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked ? 1 : 0 })} /> 设为默认地址
        </label>
        <div className="pc2-mem-row">
          <button className="pc2-btn" onClick={save}>保存</button>
          <button className="pc2-btn pc2-btn-ghost" onClick={onClose}>取消</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 实名认证 ---------------- */
export function CertificationPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<any>({ type: 1, companyData: {} });
  const [msg, show] = useMsg();
  const load = async () => {
    setLoading(true);
    let d: any = await apiGet('user/company/detail').catch(() => null);
    if (!d) d = await apiGet('user/company/myApply').catch(() => null);
    const normalized = d ? { ...d, companyData: d.companyData || d } : null;
    setData(normalized);
    if (normalized) setForm({ type: Number(normalized.type) || 1, companyData: { ...(normalized.companyData || {}) } });
    setLoading(false);
  };
  useEffect(() => { load(); }, []);
  const cd = form.companyData || {};
  const setCd = (patch: any) => setForm({ ...form, companyData: { ...cd, ...patch } });
  const submit = async () => {
    if (!cd.corporateName?.trim()) return show('请填写姓名/法人姓名');
    if (!cd.contactPhone?.trim()) return show('请填写联系电话');
    try {
      await apiPost('user/company/apply', {
        type: Number(form.type) || 1, contactName: cd.corporateName, contactMobile: cd.contactPhone,
        companyName: cd.companyName || cd.corporateName, companyData: cd,
      });
      show('提交成功，等待审核'); load();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  const statusText = data ? (data.statusName || ({ 0: '待审核', 1: '已认证', 2: '已驳回' } as any)[Number(data.status)] || '') : '';
  const imgField = (label: string, key: string) => (
    <Field label={label}>
      <input type="file" accept="image/*" onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        try { setCd({ [key]: await uploadImage(f) }); show('已上传'); }
        catch (err: any) { show(err?.message || '上传失败'); }
      }} />
      {cd[key] ? <img src={cd[key]} alt="" style={{ maxWidth: 200, borderRadius: 8, marginTop: 8 }} /> : null}
    </Field>
  );
  return (
    <MemberShell>
      <Section title="会员实名认证">
        <Msg msg={msg} />
        <State loading={loading} />
        {data && <div className="pc2-mem-muted" style={{ marginBottom: 14 }}>当前状态：<span className="pc2-mem-tag">{statusText || '已提交'}</span>{data.auditRemark ? `　${data.auditRemark}` : ''}</div>}
        <div className="pc2-mem-form">
          <Field label="认证类型">
            <select value={form.type} onChange={(e) => setForm({ ...form, type: Number(e.target.value) })}>
              <option value={1}>个人认证</option>
              <option value={2}>企业认证</option>
            </select>
          </Field>
          <Field label={Number(form.type) === 2 ? '法人姓名' : '真实姓名'}><input value={cd.corporateName || ''} onChange={(e) => setCd({ corporateName: e.target.value })} /></Field>
          <Field label="证件类型">
            <select value={cd.documentType || '身份证'} onChange={(e) => setCd({ documentType: e.target.value })}>
              <option>身份证</option><option>护照</option><option>营业执照</option>
            </select>
          </Field>
          <Field label="证件号码"><input value={cd.documentNumber || ''} onChange={(e) => setCd({ documentNumber: e.target.value })} /></Field>
          <Field label="联系电话"><input value={cd.contactPhone || ''} onChange={(e) => setCd({ contactPhone: e.target.value })} /></Field>
          {Number(form.type) === 2 && (<>
            <Field label="企业名称"><input value={cd.companyName || ''} onChange={(e) => setCd({ companyName: e.target.value })} /></Field>
            <Field label="营业执照号"><input value={cd.businessLicenseId || ''} onChange={(e) => setCd({ businessLicenseId: e.target.value })} /></Field>
            <Field label="营业执照地址"><input value={cd.businessLicenseAddress || ''} onChange={(e) => setCd({ businessLicenseAddress: e.target.value })} /></Field>
            {imgField('营业执照图片', 'businessLicensePic')}
          </>)}
          {imgField('证件正面图片', 'documentFrontPic')}
          {imgField('证件反面图片', 'documentBackPic')}
          <button className="pc2-btn" onClick={submit}>提交认证</button>
        </div>
      </Section>
    </MemberShell>
  );
}
