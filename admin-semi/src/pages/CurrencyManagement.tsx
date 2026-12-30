import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input, Modal, Pagination, Select, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { IconArrowUpRight, IconClock, IconDeleteStroked, IconEditStroked, IconPlus, IconRefresh, IconSearch, IconSettingStroked } from '@douyinfe/semi-icons';
import { apiGet, apiPost } from '../api';
import { confirmAction, confirmDelete } from '../framework/confirm';
import { useI18n } from '../i18n';
import './currency-management.css';

interface Currency {
  id: number;
  name: string;
  symbol: string;
  code: string;
  rate: string;
  isDefault: number;
}
type Code = Pick<Currency, 'code' | 'name'>;
interface Config { autoSync: number; appId: string; syncIntervalHours: number; lastSyncTime: string }
interface SyncResult { success: boolean; message?: string; updatedCount?: number; skippedCount?: number }
const empty: Currency = { id: 0, name: '', symbol: '', code: '', rate: '1', isDefault: 0 };
const api = '/lang/currency/';
const pageSize = 10;
const symbols: Record<string, string> = { CNY: '¥', USD: '$', EUR: '€', JPY: '¥', GBP: '£', HKD: 'HK$', AUD: 'A$', CAD: 'C$', SGD: 'S$', KRW: '₩', INR: '₹', THB: '฿', TWD: 'NT$', RUB: '₽' };
const amountFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const message = (e: unknown, fallback: string) => e instanceof Error ? e.message : fallback;
const positive = (s: string) => /^(\d+\.?\d*|\.\d+)$/.test(s) && Number.isFinite(Number(s)) && Number(s) > 0;

async function currencies() {
  const rows: Currency[] = [];
  for (let page = 1; ; page++) {
    const result = await apiGet<{ records: Currency[]; total: number } | Currency[]>(api + 'list', { page, size: 100 });
    const batch = Array.isArray(result) ? result : result.records;
    rows.push(...batch);
    if (Array.isArray(result) || !batch.length || rows.length >= result.total || !result.total) break;
  }
  return rows.map(row => ({ ...row, isDefault: Number(row.isDefault), rate: String(row.rate ?? ''),
    code: row.code || '', symbol: row.symbol || '', name: row.name || '' }));
}

function CoinArt({ symbol }: { symbol: string }) {
  return <svg className="fx-art" viewBox="0 0 168 110" aria-hidden="true">
    <defs>
      <linearGradient id="fx-face" x2="0.8" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#93b7ff"/></linearGradient>
      <linearGradient id="fx-rim" x2="1" y2="1"><stop stopColor="#b5d2ff"/><stop offset="1" stopColor="#486cd7"/></linearGradient>
    </defs>
    {[0,1,2,3].map(i => <ellipse key={i} cx="100" cy={83-i*7} rx="34" ry="11" fill="url(#fx-rim)" stroke="#dceaff"/>)}
    <ellipse cx="100" cy="61" rx="34" ry="11" fill="url(#fx-face)"/>
    <g transform="rotate(-24 72 52)">
      <ellipse cx="77" cy="54" rx="32" ry="39" fill="url(#fx-rim)"/>
      <ellipse cx="71" cy="50" rx="32" ry="39" fill="url(#fx-face)" stroke="#fff" strokeWidth="2"/>
      <ellipse cx="71" cy="50" rx="26" ry="32" stroke="#8faef0" fill="none"/>
      <text x="71" y="62" textAnchor="middle" fill="#5277d9" fontWeight="700" fontSize={symbol.length > 1 ? 17 : 35}>{symbol}</text>
    </g>
    <path fill="#87aaff" d="M121 12l3 10 10 3-10 3-3 10-3-10-10-3 10-3zM29 64l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>
  </svg>;
}

export default function CurrencyManagement() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Currency[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [config, setConfig] = useState<Config>();
  const [configError, setConfigError] = useState(false);
  const [settings, setSettings] = useState<Config>();
  const [dictionary, setDictionary] = useState<Code[]>([]);
  const [draft, setDraft] = useState<Currency>();
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [query, setQuery] = useState('');
  const [amount, setAmount] = useState('100');
  const [selected, setSelected] = useState<number[]>([]);
  const [page, setPage] = useState(1);
  const request = useRef(0);
  const base = rows.find(r => r.isDefault === 1);
  const filtered = rows.filter(r => [r.name, r.code, r.symbol].some(v => v.toLowerCase().includes(query.trim().toLowerCase())));
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const available = visible.filter(r => !r.isDefault).map(r => r.id);
  const checked = available.filter(id => selected.includes(id)).length;

  async function load() {
    const seq = ++request.current;
    setLoading(true);
    setError('');
    try {
      const result = await currencies();
      if (seq === request.current) { setRows(result); setSelected([]); }
    } catch (e) {
      if (seq === request.current) setError(message(e, t('币种加载失败')));
    } finally {
      if (seq === request.current) setLoading(false);
    }
  }
  async function loadConfig() {
    setConfigError(false);
    try {
      const data = await apiGet<Config>(api + 'exchangeRateConfig');
      setConfig({ autoSync: Number(data?.autoSync) === 1 ? 1 : 0, appId: data?.appId || '',
        syncIntervalHours: Number(data?.syncIntervalHours) || 1, lastSyncTime: data?.lastSyncTime || '' });
    } catch { setConfigError(true); }
  }
  useEffect(() => {
    void load();
    void loadConfig();
    apiGet<Code[]>(api + 'dictionary').then(data => setDictionary(Array.isArray(data) ? data : [])).catch(() => setDictionary([]));
  }, []);

  function sync() {
    if (!config) return;
    if (!config.appId.trim()) { setSettings(config); Toast.info(t('请先配置 App ID')); return; }
    confirmAction({ title: t('立即更新汇率？'), content: t('将从 Open Exchange Rates 拉取最新汇率，覆盖非默认币种的现有汇率。'),
      okText: t('立即更新'), onOk: async () => {
        setSyncing(true);
        try {
          const result = await apiPost<SyncResult | boolean>(api + 'syncExchangeRateNow', {});
          if (result === true || (result && result.success)) {
            Toast.success(typeof result === 'object' && result.message || t('汇率更新成功'));
            await Promise.all([load(), loadConfig()]);
          } else Toast.error(typeof result === 'object' && result?.message || t('汇率更新失败'));
        } catch (e) { Toast.error(message(e, t('汇率更新失败'))); }
        finally { setSyncing(false); }
      } });
  }

  function remove(ids: number[]) {
    const targets = rows.filter(row => ids.includes(row.id) && !row.isDefault);
    if (!targets.length) return;
    confirmDelete({ title: t('确认删除币种？'), content: targets.map(row => row.name + ' ' + row.code).join('、'),
      okText: t('删除'), onOk: async () => {
        try {
          if (await apiPost(api + 'batch', { type: 'del', ids: targets.map(r => r.id) }) === false) throw new Error(t('删除失败'));
          Toast.success(t('删除成功'));
          await load();
        } catch (e) { Toast.error(message(e, t('删除失败'))); }
      } });
  }

  const duplicate = !!draft?.code.trim() && rows.some(row => row.id !== draft.id && row.code.toUpperCase() === draft.code.trim().toUpperCase());

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      if (settings) {
        const { autoSync, syncIntervalHours } = settings;
        const appId = settings.appId.trim();
        if (autoSync && !appId) return void Toast.warning(t('请输入 App ID'));
        if (!Number.isInteger(syncIntervalHours) || syncIntervalHours < 1 || syncIntervalHours > 720)
          return void Toast.warning(t('更新周期应为 1 至 720 的整数'));
        await apiPost(api + 'saveExchangeRateConfig', { autoSync, appId, syncIntervalHours });
        setSettings(undefined);
        await loadConfig();
      } else if (draft) {
        const { id, isDefault } = draft;
        const name = draft.name.trim(), symbol = draft.symbol.trim(), code = draft.code.trim().toUpperCase(), rate = draft.rate.trim();
        if (!name || !symbol || !code) return void Toast.warning(t('请填写币种名称、符号和代号'));
        if (!positive(rate)) return void Toast.warning(t('汇率必须大于 0'));
        if (duplicate) return void Toast.warning(t('币种代号已存在'));
        const result = await apiPost(api + (id ? 'update' : 'create'), { ...(id ? { id } : { isDefault }), name, symbol, code, rate });
        if (result === false) throw new Error(t('保存失败'));
        setDraft(undefined);
        setQuery(''); setSelected([]);
        if (!id) setPage(Math.ceil((rows.length + 1) / pageSize));
        await load();
      }
      Toast.success(t('保存成功'));
    } catch (e) { Toast.error(message(e, t('保存失败'))); }
    finally { setSaving(false); }
  }

  const options = dictionary.map(item => ({ label: item.code + ' · ' + item.name, value: item.code }));
  if (draft?.code && !options.some(item => item.value === draft.code)) options.unshift({ label: draft.code, value: draft.code });
  const hint = t('默认币种是商品、订单和账户余额的计价基准。频繁切换可能影响历史金额换算和财务对账。');
  return <div className="fx-page">
    <header className="fx-head">
      <h1>{t('币种管理')}</h1>
      <Button theme="solid" icon={<IconPlus />} onClick={() => setDraft({ ...empty, isDefault: rows.length ? 0 : 1 })} disabled={loading || !!error}>{t('添加币种')}</Button>
    </header>
    <div className="fx-overview">
      <section className="fx-base">
        <CoinArt symbol={base?.symbol || '¤'} />
        <div>{t('默认币种')}</div>
        <strong>{base?.name || (loading || error ? '—' : t('未设置'))} <small>{base?.code}</small></strong>
        <a href="?page=baseProductManage">{t('商品计价设置')} <IconArrowUpRight /></a>
      </section>
      <section className="fx-sync">
        <div className="fx-between">
          <h2>{t('汇率同步')}</h2>
          {configError ? <Button size="small" onClick={loadConfig}>{t('重新加载配置')}</Button> :
            <Button type="tertiary" theme="borderless" icon={<IconSettingStroked />} disabled={!config || syncing} onClick={() => setSettings(config)}>{t('同步设置')}</Button>}
        </div>
        <div className="fx-between fx-status">
          <div><b className={config?.autoSync ? 'is-auto' : ''}>{configError ? t('配置加载失败') : !config ? '—' : config.autoSync ? t('自动更新') + ' · ' + config.syncIntervalHours + t(' 小时一次') : t('手动维护')}</b>
            <span><IconClock />{t('上次同步')}　{config?.lastSyncTime || t('尚未同步')}</span></div>
          <Button icon={<IconRefresh />} theme="outline" loading={syncing} disabled={configError || !config || loading} onClick={sync}>{t('更新汇率')}</Button>
        </div>
      </section>
    </div>
    <details className="fx-note"><summary>{t('修改默认币种前，请确认商品计价设置与默认币种一致')}</summary>{hint}</details>
    <section className="fx-list">
      <div className="fx-tools">
        <h2>{t('币种列表')} <small>{filtered.length}</small></h2>
        <Input prefix={<IconSearch />} showClear value={query} placeholder={t('搜索名称、代号或符号')} aria-label={t('搜索币种')}
          onChange={v => { setQuery(v); setPage(1); setSelected([]); }} />
        {base && <label className="fx-amount">{t('换算试算')}<Input aria-label={t('试算金额')} value={amount} inputMode="decimal" suffix={base.code}
          onChange={v => { if (/^\d{0,12}(\.\d{0,6})?$/.test(v)) setAmount(v); }} /></label>}
      </div>
      {!!selected.length && <div className="fx-selected">{t('已选')} {selected.length} {t('项')}
        <Button size="small" theme="borderless" onClick={() => setSelected([])}>{t('取消选择')}</Button>
        <Button type="danger" size="small" onClick={() => remove(selected)}>{t('批量删除')}</Button></div>}
      {loading ? <div className="fx-empty"><Spin /></div> : error ? <div className="fx-empty">{error} <Button onClick={load}>{t('重试')}</Button></div> :
        !visible.length ? <div className="fx-empty">{query ? t('未找到匹配币种') : t('暂无币种')}
          {query && <Button theme="borderless" onClick={() => setQuery('')}>{t('清空搜索')}</Button>}</div> :
        <><div className="fx-row fx-labels">
          <Checkbox aria-label={t('全选本页')} disabled={!available.length} checked={checked > 0 && checked === available.length}
            indeterminate={checked > 0 && checked < available.length} onChange={e => setSelected(e.target.checked ? [...new Set([...selected,...available])] : selected.filter(id => !available.includes(id)))} />
          <span>{t('币种名称')}</span><span>{t('国际代号')}</span><span>{t('汇率')}</span><span>{t('换算金额')}</span><span>{t('操作')}</span>
        </div>
        {visible.map(row => <div className={'fx-row fx-data' + (selected.includes(row.id) ? ' is-selected' : '')} key={row.id}>
          <Checkbox aria-label={row.name} disabled={!!row.isDefault} checked={selected.includes(row.id)}
            onChange={e => setSelected(e.target.checked ? [...selected,row.id] : selected.filter(id => id !== row.id))} />
          <div className="fx-name"><i data-code={row.code}>{row.symbol || '¤'}</i><strong>{row.name || '—'}</strong>{!!row.isDefault && <em>{t('默认')}</em>}</div>
          <span className="fx-code">{row.code || '—'}</span>
          <span className="fx-rate"><small>{t('汇率')} </small>{row.rate || '—'}</span>
          <span className="fx-result">{base && amount && amount !== '.' && positive(row.rate) ? row.symbol + ' ' + amountFormat.format(Number(amount) * Number(row.rate)) : '—'}</span>
          <div className="fx-actions">
            <Button theme="borderless" size="small" icon={<IconEditStroked />} onClick={() => setDraft(row)}>{t('编辑')}</Button>
            <Button theme="borderless" type="tertiary" size="small" icon={<IconDeleteStroked />} aria-label={t('删除') + row.name}
              title={row.isDefault ? t('默认币种不可删除') : t('删除')} disabled={!!row.isDefault} onClick={() => remove([row.id])} />
          </div>
        </div>)}</>}
      {filtered.length > pageSize && <Pagination currentPage={current} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />}
    </section>
    <Modal visible={!!draft || !!settings} width="min(480px, calc(100vw - 28px))" className="fx-modal"
      title={t(settings ? '同步设置' : draft?.id ? '编辑币种' : '添加币种')} confirmLoading={saving} okButtonProps={{ disabled: duplicate }}
      okText={t('保存')} cancelText={t('取消')} onOk={save} onCancel={() => { if (!saving) { setDraft(undefined); setSettings(undefined); } }}>
      {draft && <div className="fx-fields">
        <label>{t('国际通用代号')}
          {dictionary.length ? <Select filter optionList={options} placeholder={t('搜索币种名称或代号')} value={draft.code || undefined}
            onChange={value => {
              const code = String(value);
              const entry = dictionary.find(item => item.code === code);
              setDraft({ ...draft, code, name: entry?.name || draft.name, symbol: symbols[code] || (draft.code === code ? draft.symbol : '') });
            }} /> : <Input value={draft.code} placeholder="CNY / USD" onChange={code => setDraft({ ...draft, code: code.toUpperCase() })} />}
        </label>
        {duplicate && <span role="alert" style={{ color: 'var(--danger)' }}>{t('币种代号已存在')}</span>}
        <div className="fx-pair">
          <label>{t('币种名称')}<Input value={draft.name} placeholder={t('例如：人民币')} onChange={name => setDraft({ ...draft, name })} /></label>
          <label>{t('币种符号')}<Input value={draft.symbol} placeholder="¥ / $" onChange={symbol => setDraft({ ...draft, symbol })} /></label>
        </div>
        <label>{t('汇率')}<Input value={draft.rate} inputMode="decimal" disabled={!!draft.isDefault} onChange={rate => setDraft({ ...draft, rate })} /></label>
        {!!draft.isDefault ? <p>{hint}</p> : base && <p>1 {base.code} = {positive(draft.rate) ? draft.rate : '—'} {draft.code}</p>}
      </div>}
      {settings && <div className="fx-fields">
        <div className="fx-between"><strong>{t('自动更新汇率')}</strong><Switch aria-label={t('自动更新汇率')} checked={!!settings.autoSync}
          onChange={v => setSettings({ ...settings, autoSync: Number(v) })} /></div>
        {settings.autoSync === 1 && <label>{t('更新周期')}<Input suffix={t('小时')} value={String(settings.syncIntervalHours || '')}
          onChange={v => { if (/^\d{0,3}$/.test(v)) setSettings({ ...settings, syncIntervalHours: Number(v) }); }} /></label>}
        <label>Open Exchange Rates App ID<Input mode="password" autoComplete="off" placeholder={t('请输入 App ID')} value={settings.appId}
          onChange={appId => setSettings({ ...settings, appId })} /></label>
        <p>{t('手动和自动同步均需 App ID。请根据服务配额安排更新周期。')} <a target="_blank" rel="noopener noreferrer" href="https://openexchangerates.org/">{t('获取 App ID')} ↗</a></p>
      </div>}
    </Modal>
  </div>;
}
