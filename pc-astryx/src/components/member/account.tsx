'use client';

/** 资产：账户明细/充值记录/充值/提现/卡管理/余额/积分（原版有，接口照 pc-semi
 * account/detail|log 页、DepositClient、WithdrawClient、CardManagementClient、
 * BalanceClient、PointsClient；提现页签受 memberWithdrawalEnabled 门控）。 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet, apiPost } from '@/lib/api';
import { Field, Msg, Pager, Section, State, Tabs, fmtTime, money, recordsOf, useData, useMsg, usePaged } from './kit';

export function AccountTabs() {
  const pathname = usePathname() || '';
  const [withdrawEnabled, setWithdrawEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    apiGet('common/config/base')
      .then((d: any) => setWithdrawEnabled(Number(d?.memberWithdrawalEnabled) === 1))
      .catch(() => setWithdrawEnabled(true));
  }, []);
  const menu = [
    { label: '账户明细', url: '/member/account/detail' },
    { label: '申请记录', url: '/member/account/log' },
    { label: '充值', url: '/member/account/deposit' },
    { label: '提现', url: '/member/account/raplytocard' },
    { label: '卡管理', url: '/member/account/cardmanagement' },
  ].filter((i) => i.url !== '/member/account/raplytocard' || withdrawEnabled !== false);
  return (
    <div className="pc2-tabs pc2-mem-tabs">
      {menu.map((i) => <Link key={i.url} href={i.url} className={pathname === i.url ? 'on' : ''}>{i.label}</Link>)}
    </div>
  );
}

function AccountLogTable({ list }: { list: ReturnType<typeof usePaged> }) {
  return (<>
    <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无明细" />
    {list.rows.length > 0 && (
      <table className="pc2-table">
        <thead><tr><th>时间</th><th>变动金额</th><th>类型</th><th>说明</th><th>余额</th></tr></thead>
        <tbody>{list.rows.map((r: any, i: number) => (
          <tr key={r.logId || i}>
            <td>{fmtTime(r.changeTime || r.addTime)}</td>
            <td className="pc2-mem-price">{Number(r.balance ?? r.amount ?? 0) > 0 ? '+' : ''}{money(r.balance ?? r.amount)}</td>
            <td>{r.changeTypeName || r.type || '-'}</td>
            <td>{r.changeDesc || r.postscript || '-'}</td>
            <td>{r.afterBalance !== undefined ? `¥${money(r.afterBalance)}` : r.frozenBalance !== undefined ? `冻结 ¥${money(r.frozenBalance)}` : '-'}</td>
          </tr>
        ))}</tbody>
      </table>
    )}
    <Pager page={list.page} total={list.total} size={15} onPage={list.setPage} />
  </>);
}

/** 账户信息/明细（user/user/detail + user/account/list）。 */
export function AccountDetail() {
  const user = useData('user/user/detail');
  const list = usePaged('user/account/list', {}, 15);
  return (
    <MemberShell>
      <Section title="账户信息">
        <AccountTabs />
        <div className="pc2-mem-stats">
          <div className="pc2-mem-stat"><b>¥{money(user.data?.balance)}</b><span>账户余额</span></div>
          <div className="pc2-mem-stat"><b>¥{money(user.data?.frozenBalance)}</b><span>冻结余额</span></div>
          <Link className="pc2-mem-stat" href="/member/account/deposit"><b>充值</b><span>余额充值</span></Link>
          <Link className="pc2-mem-stat" href="/member/account/raplytocard"><b>提现</b><span>余额提现</span></Link>
        </div>
        <AccountLogTable list={list} />
      </Section>
    </MemberShell>
  );
}

/** 余额页（短路径别名面，与账户明细同源）。 */
export function BalancePage() { return <AccountDetail />; }

/** 申请/充值记录（user/rechargeOrder/list）。 */
export function AccountLog() {
  const list = usePaged('user/rechargeOrder/list', {}, 15);
  return (
    <MemberShell>
      <Section title="申请记录">
        <AccountTabs />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无记录" />
        {list.rows.length > 0 && (
          <table className="pc2-table">
            <thead><tr><th>充值时间</th><th>充值金额</th><th>类型</th><th>备注</th><th>状态</th></tr></thead>
            <tbody>{list.rows.map((r: any, i: number) => (
              <tr key={i}><td>{fmtTime(r.addTime)}</td><td className="pc2-mem-price">¥{money(r.amount)}</td>
                <td>{r.type || '-'}</td><td>{r.postscript || '-'}</td><td>{r.statusType || r.statusName || '-'}</td></tr>
            ))}</tbody>
          </table>
        )}
        <Pager page={list.page} total={list.total} size={15} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

/** 充值（setting + paymentList + update 建单 + create 支付 + checkStatus 轮询）。
 * 二维码：pc-astryx 无 qrcode 依赖，codeUrl 以链接呈现（差异声明）。 */
export function DepositPage() {
  const [settings, setSettings] = useState<any[]>([]);
  const [payList, setPayList] = useState<string[]>([]);
  const [payType, setPayType] = useState('wechat');
  const [selected, setSelected] = useState(-1);
  const [custom, setCustom] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [codeUrl, setCodeUrl] = useState('');
  const [msg, show] = useMsg();
  const poll = useRef<any>(null);
  useEffect(() => {
    Promise.all([
      apiGet('user/rechargeOrder/setting').catch(() => []),
      apiGet('user/rechargeOrder/paymentList').catch(() => []),
    ]).then(([s, p]: any[]) => {
      setSettings(Array.isArray(s) ? s : recordsOf(s));
      const usable = (Array.isArray(p) ? p : []).filter((x: string) => x !== 'applepay');
      setPayList(usable);
      if (usable[0]) setPayType(usable[0]);
    });
    return () => clearInterval(poll.current);
  }, []);
  const amount = selected >= 0 ? Number(settings[selected]?.money || 0) : Number(custom || 0);
  const startPoll = (id: number) => {
    clearInterval(poll.current);
    poll.current = setInterval(async () => {
      try {
        const r: any = await apiGet('user/rechargeOrder/checkStatus', { id });
        if (Number(r?.payStatus) === 1) { clearInterval(poll.current); show('充值成功'); window.location.href = '/member/account/log'; }
      } catch { /* 继续轮询 */ }
    }, 2500);
  };
  const submit = async () => {
    if (!agreed) return show('请先阅读并勾选服务协议');
    if (!(amount > 0)) return show('请选择或输入充值金额');
    try {
      const created: any = await apiPost('user/rechargeOrder/update', {
        id: selected >= 0 ? settings[selected]?.rechargeId || 0 : 0, amount, money: amount, payType,
      });
      const id = Number(created?.orderId || created?.id || 0);
      if (!id) throw new Error('创建充值订单失败');
      const payResult: any = await apiPost('user/rechargeOrder/create', { id, type: payType });
      const info = payResult?.payInfo || payResult || {};
      if (typeof info.html === 'string' && info.html.includes('<form')) {
        const div = document.createElement('div');
        div.innerHTML = info.html;
        document.body.appendChild(div);
        (div.querySelector('form') as HTMLFormElement | null)?.submit();
        return;
      }
      const url = info.codeUrl || info.qrCode || info.qr_code || '';
      if (url) { setCodeUrl(url); startPoll(id); return; }
      const redirect = info.h5Url || info.url || info.payUrl || '';
      if (typeof redirect === 'string' && redirect.startsWith('http')) { window.location.href = redirect; return; }
      show('支付通道已受理'); startPoll(id);
    } catch (e: any) { show(e?.message || '充值失败'); }
  };
  return (
    <MemberShell>
      <Section title="余额充值">
        <AccountTabs />
        <Msg msg={msg} />
        <div className="pc2-mem-grid4" style={{ marginBottom: 16 }}>
          {settings.map((s: any, i: number) => (
            <button key={s.rechargeId || i} onClick={() => { setSelected(i); setCustom(''); }}
              className="pc2-mem-stat" style={{ border: selected === i ? '2px solid var(--pc2-brand)' : '2px solid transparent', cursor: 'pointer' }}>
              <b>¥{money(s.money)}</b>
              <span>{Number(s.discountMoney || 0) > 0 ? `赠送 ¥${money(s.discountMoney)}` : '充值档位'}</span>
            </button>
          ))}
        </div>
        <div className="pc2-mem-form">
          <Field label="自定义金额"><input type="number" value={custom} onChange={(e) => { setCustom(e.target.value); setSelected(-1); }} placeholder="输入充值金额" /></Field>
          <Field label="支付方式">
            <select value={payType} onChange={(e) => setPayType(e.target.value)}>
              {(payList.length ? payList : ['wechat', 'alipay']).map((p) => <option key={p} value={p}>{p === 'wechat' ? '微信支付' : p === 'alipay' ? '支付宝' : p}</option>)}
            </select>
          </Field>
          <label className="pc2-mem-row" style={{ marginBottom: 14 }}>
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> 我已阅读并同意充值服务协议
          </label>
          <button className="pc2-btn" onClick={submit}>立即充值{amount > 0 ? ` ¥${money(amount)}` : ''}</button>
          {codeUrl && <div style={{ marginTop: 16 }} className="pc2-mem-muted">请使用对应支付 App 扫码/打开链接完成支付：<a href={codeUrl} target="_blank" rel="noreferrer">{codeUrl}</a>（支付完成后自动跳转）</div>}
        </div>
      </Section>
    </MemberShell>
  );
}

const TYPE_LABELS: Record<number, string> = { 1: '银行卡', 2: '支付宝', 3: '微信' };

/** 提现（memberCenter 余额 + withdrawApply/list + apply）。 */
export function WithdrawPage() {
  const [type, setType] = useState('1');
  const [selected, setSelected] = useState<any>(null);
  const [amount, setAmount] = useState('');
  const [msg, show] = useMsg();
  const center = useData('user/user/memberCenter');
  const accounts = usePaged('user/withdrawApply/list', { accountType: Number(type) }, 50);
  useEffect(() => { setSelected(accounts.rows[0] || null); }, [accounts.rows]);
  const submit = async () => {
    if (!selected) return show('请选择提现账户（可先到卡管理添加）');
    const v = Number(amount || 0);
    if (!(v > 0)) return show('请输入提现金额');
    try {
      await apiPost('user/withdrawApply/apply', {
        accountData: { accountType: selected.accountType, accountNo: selected.accountNo, accountName: selected.accountName, bankName: selected.bankName },
        amount: v,
      });
      show('提现申请已提交'); setAmount(''); center.reload();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  return (
    <MemberShell>
      <Section title="余额提现">
        <AccountTabs />
        <Msg msg={msg} />
        <div className="pc2-mem-muted" style={{ marginBottom: 14 }}>可提现余额 <b className="pc2-mem-price">¥{money(center.data?.balance)}</b></div>
        <Tabs value={type} onChange={(k) => { setType(k); accounts.setPage(1); }}
          items={Object.entries(TYPE_LABELS).map(([k, name]) => ({ key: k, name }))} />
        <State err={accounts.err} loading={accounts.loading} empty={!accounts.rows.length} emptyText="暂无该类型账户，请先到卡管理添加" />
        {accounts.rows.map((a: any) => (
          <label key={a.accountId} className="pc2-mem-card pc2-mem-row" style={{ cursor: 'pointer' }}>
            <input type="radio" checked={selected?.accountId === a.accountId} onChange={() => setSelected(a)} />
            <span>{TYPE_LABELS[a.accountType] || ''}　{a.accountName || ''}　{a.bankName || ''}　{a.accountNo || ''}</span>
          </label>
        ))}
        <div className="pc2-mem-form" style={{ marginTop: 14 }}>
          <Field label="提现金额"><input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <button className="pc2-btn" onClick={submit}>提交提现申请</button>
        </div>
      </Section>
    </MemberShell>
  );
}

/** 卡管理（withdrawApply/list|accountDetail|createAccount|updateAccount|delAccount）。 */
export function CardManagementPage() {
  const [type, setType] = useState('1');
  const [editingId, setEditingId] = useState(0);
  const [form, setForm] = useState<any>({ accountType: 1, accountName: '', accountNo: '', bankName: '', identity: '' });
  const [msg, show] = useMsg();
  const accounts = usePaged('user/withdrawApply/list', { accountType: Number(type) }, 50);
  const save = async () => {
    if (!form.accountName.trim()) return show('请输入户名');
    if (!form.accountNo.trim()) return show(`请输入${TYPE_LABELS[form.accountType] || ''}号`);
    try {
      const payload = { ...form, accountType: editingId ? form.accountType : Number(type) };
      if (editingId) await apiPost('user/withdrawApply/updateAccount', { accountId: editingId, ...payload });
      else await apiPost('user/withdrawApply/createAccount', payload);
      show('操作成功'); setEditingId(0);
      setForm({ accountType: Number(type), accountName: '', accountNo: '', bankName: '', identity: '' });
      accounts.reload();
    } catch (e: any) { show(e?.message || '保存失败'); }
  };
  const edit = async (item: any) => {
    const detail: any = await apiGet('user/withdrawApply/accountDetail', { accountId: item.accountId }).catch(() => null);
    const cur = detail || item;
    setEditingId(item.accountId);
    setForm({ accountType: cur.accountType || 1, accountName: cur.accountName || '', accountNo: cur.accountNo || '', bankName: cur.bankName || '', identity: cur.identity || '' });
  };
  const del = async (accountId: number) => {
    if (!window.confirm('确认删除该账户？')) return;
    try { await apiPost('user/withdrawApply/delAccount', { accountId }); show('已删除'); accounts.reload(); }
    catch (e: any) { show(e?.message || '删除失败'); }
  };
  return (
    <MemberShell>
      <Section title="卡管理">
        <AccountTabs />
        <Msg msg={msg} />
        <Tabs value={type} onChange={(k) => { setType(k); accounts.setPage(1); setForm((f: any) => ({ ...f, accountType: Number(k) })); }}
          items={Object.entries(TYPE_LABELS).map(([k, name]) => ({ key: k, name }))} />
        <State err={accounts.err} loading={accounts.loading} empty={!accounts.rows.length} emptyText="暂无账户" />
        {accounts.rows.map((a: any) => (
          <div key={a.accountId} className="pc2-mem-card pc2-mem-row" style={{ justifyContent: 'space-between' }}>
            <span>{a.accountName || ''}　{a.bankName || ''}　{a.accountNo || ''}</span>
            <span className="pc2-mem-ops">
              <button onClick={() => edit(a)}>编辑</button>
              <button className="danger" onClick={() => del(a.accountId)}>删除</button>
            </span>
          </div>
        ))}
        <h3 style={{ margin: '20px 0 12px' }}>{editingId ? '编辑账户' : '添加账户'}</h3>
        <div className="pc2-mem-form">
          <Field label="户名"><input value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} /></Field>
          <Field label={`${TYPE_LABELS[Number(type)] || ''}号`}><input value={form.accountNo} onChange={(e) => setForm({ ...form, accountNo: e.target.value })} /></Field>
          {Number(type) === 1 && <Field label="开户行"><input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></Field>}
          <Field label="身份证号"><input value={form.identity} onChange={(e) => setForm({ ...form, identity: e.target.value })} /></Field>
          <div className="pc2-mem-row">
            <button className="pc2-btn" onClick={save}>{editingId ? '保存修改' : '添加'}</button>
            {editingId > 0 && <button className="pc2-btn pc2-btn-ghost" onClick={() => { setEditingId(0); setForm({ accountType: Number(type), accountName: '', accountNo: '', bankName: '', identity: '' }); }}>取消编辑</button>}
          </div>
        </div>
      </Section>
    </MemberShell>
  );
}

/** 积分明细（pointsLog/list，pageSize 口径；失败兜底 userPointLog/list）。 */
export function PointsPage() {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const base = useData('common/config/base');
  const user = useData('user/user/detail');
  const size = 15;
  useEffect(() => {
    let alive = true;
    setLoading(true); setErr('');
    apiGet('user/pointsLog/list', { page, pageSize: size })
      .catch(() => apiGet('user/userPointLog/list', { page, pageSize: size }))
      .then((d: any) => { if (!alive) return; const r = recordsOf(d); setRows(r); setTotal(Number(d?.total ?? r.length)); })
      .catch((e: any) => { if (alive) setErr(e?.message || '加载失败'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [page]);
  const name = base.data?.integralName || '积分';
  return (
    <MemberShell>
      <Section title={`${name}明细`}>
        <div className="pc2-mem-muted" style={{ marginBottom: 14 }}>当前{name} <b className="pc2-mem-price">{user.data?.points ?? 0}</b></div>
        <State err={err} loading={loading} empty={!rows.length} emptyText={`暂无${name}记录`} />
        {rows.length > 0 && (
          <table className="pc2-table">
            <thead><tr><th>时间</th><th>{name}变动</th><th>类型</th><th>说明</th></tr></thead>
            <tbody>{rows.map((r: any, i: number) => (
              <tr key={r.logId || i}><td>{fmtTime(r.changeTime || r.addTime)}</td>
                <td className="pc2-mem-price">{Number(r.points || 0) > 0 ? '+' : ''}{r.points}</td>
                <td>{r.changeTypeName || '-'}</td><td>{r.changeDesc || '-'}</td></tr>
            ))}</tbody>
          </table>
        )}
        <Pager page={page} total={total} size={size} onPage={setPage} />
      </Section>
    </MemberShell>
  );
}
