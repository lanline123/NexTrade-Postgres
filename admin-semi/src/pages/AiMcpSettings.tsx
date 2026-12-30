import { useEffect, useRef, useState } from 'react';
import { Button, Spin, Switch, Tabs, Toast } from '@douyinfe/semi-ui';
import {
  AlertTriangle, BarChart3, Check, Copy, Eye, EyeOff, FileText, KeyRound, LayoutTemplate,
  Link2, Package, PlugZap, RefreshCw, ShieldCheck, ShoppingBag, UsersRound,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import EmptyState from '../framework/EmptyState';
import SettingsActions from '../framework/SettingsActions';
import { confirmAction } from '../framework/confirm';
import { useSearchTab } from '../search/navigation';
import './auto-config.css';
import './AiMcpSettings.css';

const path = '/ai/mcp/settings';
const scopes = [
  ['productEnabled', '商品管理', '查询商品、调整价格与库存、上下架及导入', Package, 'blue', false],
  ['decorateEnabled', '装修管理', '查看装修页面、保存草稿和发布页面', LayoutTemplate, 'violet', false],
  ['orderEnabled', '订单管理', '查看订单和添加后台备注，不含退款或取消', ShoppingBag, 'orange', false],
  ['analyticsEnabled', '报表分析', '查看销售汇总、销量排行和库存预警', BarChart3, 'teal', true],
  ['memberEnabled', '会员查询', '搜索会员并查看会员详情', UsersRound, 'blue', true],
  ['contentEnabled', '内容查询', '查看文章、公告列表和详情', FileText, 'violet', true],
] as const;
const rules = [
  ['requireApprovalPrice', '超限改价', '改价幅度或金额超过任一阈值时审批'],
  ['requireApprovalPublish', '发布装修', '发布装修页面前审批，保存草稿不受影响'],
  ['requireApprovalBatch', '批量移除商品', '批量移入回收站或彻底删除前审批'],
  ['requireApprovalImport', '商品导入', '批量创建商品前审批'],
] as const;
const limits = [
  ['priceChangePct', '改价幅度', '%'],
  ['priceChangeAmount', '改价金额', '元'],
  ['stockChangeCap', '单次库存变更', '件'],
] as const;
type Limit = typeof limits[number][0];
type Flag = 'enabled' | 'approvalExempt' | typeof scopes[number][0] | typeof rules[number][0];
type Settings = Record<Flag, boolean> & Record<Limit, number> & { token: string; endpoint: string };
const defaults: Settings = {
  enabled: false, token: '', endpoint: '/adminapi/ai/mcp',
  productEnabled: true, decorateEnabled: false, analyticsEnabled: true,
  orderEnabled: false, memberEnabled: false, contentEnabled: false,
  priceChangePct: 10, priceChangeAmount: 1000, stockChangeCap: 1000,
  requireApprovalPrice: true, requireApprovalPublish: true, requireApprovalBatch: true,
  requireApprovalImport: true, approvalExempt: false,
};

function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setCopied(false);
  }, [value]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      Toast.error({ content: t('复制失败，请手动选择复制') });
    }
  }
  return <Button aria-label={label} disabled={!value} icon={copied ? <Check size={15}/> : <Copy size={15}/>}
    onClick={copy}>{t(copied ? '已复制' : '复制')}</Button>;
}

export default function AiMcpSettings() {
  const { t } = useI18n();
  const [saved, setSaved] = useState<Settings>();
  const [draft, setDraft] = useState(defaults);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState<'save' | 'token'>();
  const [reveal, setReveal] = useState(false);
  const [tab, setTab] = useState('access');
  const [inputs, setInputs] = useState<Partial<Record<Limit, string>>>({});
  const root = useRef<HTMLDivElement>(null);
  useSearchTab(setTab, ['access', 'rules']);

  useEffect(() => {
    let active = true;
    setError('');
    void apiGet<Settings>(path).then(data => {
      if (!active) return;
      const next = { ...defaults, ...data, token: data.token || '' };
      setDraft(next);
      setSaved(next);
    }).catch(e => { if (active) setError(e.message || t('加载失败')); });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    if (!reveal) return;
    const timer = window.setTimeout(() => setReveal(false), 30000);
    const hide = () => { if (document.hidden) setReveal(false); };
    document.addEventListener('visibilitychange', hide);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', hide); };
  }, [reveal]);

  if (error) return <EmptyState variant="error" description={error} onAction={() => retry(n => n + 1)} />;
  if (!saved) return <div className="settings-loading"><Spin /></div>;

  const url = new URL(draft.endpoint || defaults.endpoint, window.location.origin).href;
  const count = scopes.filter(([key]) => draft[key]).length;
  const invalid = (key: Limit) => {
    const raw = inputs[key] ?? String(draft[key]);
    return !raw.trim() || !Number.isFinite(Number(raw)) || Number(raw) < 0 ||
      (key === 'stockChangeCap' && !Number.isSafeInteger(Number(raw)));
  };
  const changed = (key: keyof Settings) => saved[key] !== draft[key] ||
    (limits.some(([k]) => k === key) && invalid(key as Limit));
  const changes = (Object.keys(defaults) as (keyof Settings)[]).filter(changed).length;
  const update = (key: Flag, value: boolean) => setDraft(prev => ({ ...prev, [key]: value }));
  function toggle(key: Flag, label: string, disabled = false) {
    return <Switch aria-label={t(label)} checked={draft[key]} disabled={!!busy || disabled}
      onChange={next => {
        if (key === 'approvalExempt' && next) {
          confirmAction({ title: t('允许所有 MCP 操作免审核？'), danger: true,
            content: t('保存后，已授权的改价、库存变更、发布及批量操作都将直接执行。审批中心也会同步开启免审核。'),
            okText: t('开启免审核'), cancelText: t('取消'), onOk: () => update(key, true) });
        } else update(key, next);
      }} />;
  }

  async function rotate() {
    setBusy('token');
    setReveal(false);
    try {
      const result = await apiPost<{token: string}>(path + '/token');
      if (!result.token) throw new Error(t('生成失败'));
      // 令牌独立即时生效。撤销其他修改时也必须保留新令牌。
      setDraft(prev => ({ ...prev, token: result.token }));
      setSaved(prev => prev && ({ ...prev, token: result.token }));
      Toast.success({ content: t('新 Token 已生效，请更新客户端配置') });
    } catch (e) {
      Toast.error({ content: (e as Error).message || t('生成失败') });
    } finally { setBusy(undefined); }
  }

  async function save() {
    if (busy) return;
    const bad = limits.find(([key]) => invalid(key));
    if (bad) {
      setTab('rules');
      requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>('#mcp-' + bad[0])?.focus());
      Toast.error({ content: t('请检查风控阈值') });
      return;
    }
    if (!changes && draft.token) {
      Toast.info({ content: t('当前设置已保存') });
      return;
    }
    setBusy('save');
    try {
      const result = await apiPost<{token: string}>(path, draft);
      const next = { ...draft, token: result.token || draft.token };
      setSaved(next);
      setDraft(next);
      setInputs({});
      setReveal(false);
      Toast.success({ content: t('保存成功') });
    } catch (e) {
      Toast.error({ content: (e as Error).message || t('保存失败') });
    } finally { setBusy(undefined); }
  }

  return <div className="mcp-settings settings-form" ref={root}>
    <section className="mcp-connection">
      <div className="mcp-head" data-search-target="config:enabled">
        <div className="mcp-mark"><PlugZap size={25}/></div>
        <div className="mcp-intro">
          <h3>{t('MCP 服务')}<span className="mcp-status" data-on={saved.enabled}>
            {t(saved.enabled ? '已启用' : '未启用')}</span></h3>
          <p>{t(changed('enabled') ? (draft.enabled ? '保存后允许客户端访问已授权的功能。' : '保存后将拒绝所有 MCP 请求。')
            : '通过 MCP 连接 AI 客户端，按授权范围访问商城功能。')}</p>
        </div>
        <div className="mcp-enable">{t('启用 MCP')}{toggle('enabled', '启用 MCP')}</div>
      </div>
      <div className="mcp-credentials">
        <div data-search-target="config:endpoint">
          <label htmlFor="mcp-address"><Link2 size={15}/>{t('MCP 地址')}</label>
          <div className="mcp-line"><input id="mcp-address" readOnly value={url} onFocus={e => e.currentTarget.select()}/>
            <CopyButton value={url} label={t('复制 MCP 地址')}/></div>
        </div>
        <div data-search-target="config:token">
          <label htmlFor="mcp-token"><KeyRound size={15}/>{t('访问 Token')}</label>
          <div className="mcp-line">
            <div className="mcp-secret">
              <input id="mcp-token" type={reveal ? 'text' : 'password'} readOnly autoComplete="off"
                placeholder={t('尚未生成')} value={draft.token} onFocus={e => e.currentTarget.select()}/>
              <button type="button" disabled={!draft.token} aria-label={t(reveal ? '隐藏 Token' : '显示 Token')}
                onClick={() => setReveal(!reveal)}>{reveal ? <EyeOff size={16}/> : <Eye size={16}/>}</button>
            </div>
            <CopyButton value={draft.token} label={t('复制 Token')}/>
            <Button theme="borderless" type="tertiary" icon={<RefreshCw size={14}/>} loading={busy === 'token'}
              disabled={!!busy} onClick={() => draft.token ? confirmAction({
                title: t('重新生成访问 Token？'), content: t('旧 Token 会立即失效，已连接的客户端需要更新凭证。撤销页面修改无法恢复旧 Token。'),
                danger: true, okText: t('重新生成'), cancelText: t('取消'), onOk: rotate,
              }) : void rotate()}>{t(draft.token ? '重新生成' : '生成 Token')}</Button>
          </div>
        </div>
      </div>
      <div className="mcp-help">{t('客户端请求头')} <code>Authorization: Bearer &lt;Token&gt;</code></div>
    </section>
    <section className="mcp-controls">
      <Tabs activeKey={tab} onChange={setTab} type="line">
        <Tabs.TabPane itemKey="access" tab={<span className="mcp-tab">{t('权限范围')}<small>{count} / {scopes.length}</small></span>}/>
        <Tabs.TabPane itemKey="rules" tab={<span className="mcp-tab">{t('审批与风控')}{draft.approvalExempt && <AlertTriangle size={15}/>}</span>}/>
      </Tabs>
      {tab === 'access' ? <>
        <div className="mcp-caption">{t('选择客户端可使用的功能。只读权限仅允许查询数据。')}</div>
        <div className="mcp-scopes">{scopes.map(([key, title, hint, Icon, color, readOnly]) =>
          <div key={key} className="mcp-scope" data-search-target={'config:' + key} data-on={draft[key]} data-changed={changed(key)}>
            <div className="mcp-scope-top"><span className="mcp-icon" data-color={color}><Icon size={19}/></span>
              <strong>{t(title)}</strong>{readOnly && <small>{t('只读')}</small>}{toggle(key, title)}
            </div>
            <p>{t(hint)}</p>
          </div>)}</div>
      </> : <div className="mcp-risk">
        <div className="mcp-exempt" data-alert={draft.approvalExempt} data-search-target="config:approvalExempt">
          <ShieldCheck size={21}/><div><strong>{t('全部免审核')}</strong>
            <p>{t(draft.approvalExempt ? '所有已授权操作将直接执行。下方规则已暂停，关闭免审核后恢复。' : '与审批中心同步。开启后将跳过下方所有审批规则。')}</p></div>
          {toggle('approvalExempt', '全部免审核')}
        </div>
        <div className="mcp-rules">{rules.map(([key, title, hint]) =>
          <div key={key} data-search-target={'config:' + key} data-changed={changed(key)}>
            <div><strong>{t(title)}</strong><p>{t(hint)}</p></div>
            {toggle(key, title, draft.approvalExempt)}
          </div>)}</div>
        <div className="mcp-limits">{limits.map(([key, label, unit]) => {
          const paused = draft.approvalExempt || (key !== 'stockChangeCap' && !draft.requireApprovalPrice);
          return <div key={key} data-search-target={'config:' + key} data-changed={changed(key)}>
            <label htmlFor={'mcp-' + key}><strong>{t(label)}</strong>{paused && <small>{t('已暂停')}</small>}</label>
            <div className="mcp-number">
              <input id={'mcp-' + key} type="number" min={0} step={key === 'stockChangeCap' ? 1 : 'any'}
                disabled={!!busy || (paused && !invalid(key))} aria-invalid={invalid(key)}
                value={inputs[key] ?? draft[key]} onChange={e => {
                  const value = e.target.value;
                  setInputs(prev => ({ ...prev, [key]: value }));
                  setDraft(prev => ({ ...prev, [key]: Number(value) }));
                }} /><span>{t(unit)}</span>
            </div>
            {invalid(key) && <p role="alert">{t(key === 'stockChangeCap' ? '请输入非负整数' : '请输入非负数')}</p>}
          </div>;
        })}</div>
        <p className="mcp-limit-note">{t('设为 0 表示不限制。单次库存增减量超过上限时，也会进入审批。')}</p>
      </div>}
    </section>
    <SettingsActions changes={changes} saving={!!busy} onSave={save} sections={[]} onJump={() => {}}
      onRestore={() => { setDraft(saved); setInputs({}); setReveal(false); }}>
      <span className="mcp-summary"><ShieldCheck size={15}/>{t(draft.approvalExempt ? '全部免审核' : '按规则审批')}</span>
    </SettingsActions>
  </div>;
}
