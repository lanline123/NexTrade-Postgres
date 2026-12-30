import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input, InputNumber, Modal, Select, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import {
  ArrowRight, BadgePercent, Calculator, Check, ChevronDown, CircleCheck, GitCompareArrows,
  Link2, PencilLine, Plus, RotateCcw, Save, ShieldCheck, ShoppingBag, Trash2, UserPlus,
  UsersRound, Waypoints,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './salesman-promote-mode.css';
/** 佣金比例格式化:整数不带小数,小数保留两位 */
export const formatRate = (value: unknown): string => {
  if (value === '' || value === null || value === undefined) return '';
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
};

interface SalesmanConfigLevel {
  id?: number;
  name?: string;
  rate?: number | string;
  downSalesmanRate?: number | string;
  condition?: SalesmanLevelCondition;
}

interface SalesmanLevelConditionItem {
  checked?: boolean;
  disabled?: boolean;
  value?: number;
  title?: string;
  unit?: string;
}

interface SalesmanLevelCondition {
  selfBuyAmount?: SalesmanLevelConditionItem;
  salesAmount?: SalesmanLevelConditionItem;
  salesInviteUsers?: SalesmanLevelConditionItem;
}

export interface SalesmanConfigData {
  distributionMode?: number;
  saleType?: number;
  registerToSalesman?: number;
  recruitMethods?: number[];
  viewCustomerInfo?: number;
  /** 批次B 细粒度隐私：缺失时后端按回退总开关处理。 */
  viewCustomerMobile?: number;
  viewSubSalesmanInfo?: number;
  viewSubSalesmanMobile?: number;
  wechatBizEnabled?: boolean;
  level?: SalesmanConfigLevel[];
}

const MODE_PROMOTER = 1; // 推广员等级模式
const MODE_WECHAT_BIZ = 2; // 微商模式

const CONDITION_PRESETS = (): SalesmanLevelCondition => ({
  selfBuyAmount: { checked: false, disabled: false, value: 0, title: '自购金额', unit: '元' },
  salesAmount: { checked: false, disabled: false, value: 0, title: '推广金额', unit: '元' },
  salesInviteUsers: { checked: false, disabled: false, value: 0, title: '发展客户数', unit: '人' },
});

const conditionText = (
  condition: SalesmanLevelCondition | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): string[] => {
  if (!condition) return [];
  const out: string[] = [];
  if (condition.selfBuyAmount?.checked && Number(condition.selfBuyAmount.value) > 0) {
    out.push(t('自购金额满{value}元', { value: Number(condition.selfBuyAmount.value) }));
  }
  if (condition.salesAmount?.checked && Number(condition.salesAmount.value) > 0) {
    out.push(t('推广金额满{value}元', { value: Number(condition.salesAmount.value) }));
  }
  if (condition.salesInviteUsers?.checked && Number(condition.salesInviteUsers.value) > 0) {
    out.push(t('发展客户数满{value}人', { value: Number(condition.salesInviteUsers.value) }));
  }
  return out;
};


const keys = ['selfBuyAmount', 'salesAmount', 'salesInviteUsers'] as const;
const privacy = [
  ['viewCustomerInfo', '查看客户信息', '允许分销员查看自己的客户资料'],
  ['viewCustomerMobile', '查看客户电话', '关闭后客户电话将隐藏中间四位'],
  ['viewSubSalesmanInfo', '查看下级信息', '允许分销员查看下级分销员资料'],
  ['viewSubSalesmanMobile', '查看下级电话', '关闭后下级电话将隐藏中间四位'],
] as const;

function normalize(data: SalesmanConfigData): SalesmanConfigData {
  const fallback = Number(data.viewCustomerInfo ?? 0);
  return {
    ...data,
    distributionMode: Number(data.distributionMode ?? MODE_PROMOTER),
    saleType: Number(data.saleType ?? 1),
    registerToSalesman: Number(data.registerToSalesman ?? 0),
    recruitMethods: Array.isArray(data.recruitMethods) ? data.recruitMethods.map(Number) : [],
    viewCustomerInfo: fallback,
    viewCustomerMobile: Number(data.viewCustomerMobile ?? fallback),
    viewSubSalesmanInfo: Number(data.viewSubSalesmanInfo ?? fallback),
    viewSubSalesmanMobile: Number(data.viewSubSalesmanMobile ?? fallback),
    level: Array.isArray(data.level) ? data.level : [],
  };
}

function ruleError(level: SalesmanConfigLevel, index: number, levels: SalesmanConfigLevel[]) {
  const name = level.name?.trim();
  if (!name) return '请输入等级名';
  if (levels.slice(0, index).some(item => item.name?.trim() === name)) return '等级名不能重复';
  if (index && !keys.some(key => level.condition?.[key]?.checked && Number(level.condition[key]?.value) > 0)) return '请设置升级条件';
  return '';
}

export default function SalesmanPromoteMode() {
  const { t } = useI18n();
  const [saved, setSaved] = useState<SalesmanConfigData>();
  const [draft, setDraft] = useState<SalesmanConfigData>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [dialog, setDialog] = useState<'mode' | 'compare' | 'reset' | 'remove' | 'condition' | null>(null);
  const [editing, setEditing] = useState(0);
  const [condition, setCondition] = useState<SalesmanLevelCondition>({});
  const [conditionError, setConditionError] = useState('');
  const [preview, setPreview] = useState(0);
  const [amount, setAmount] = useState(100);
  const root = useRef<HTMLDivElement>(null);
  const dirty = !!saved && JSON.stringify(saved) !== JSON.stringify(draft);
  const levels = draft.level || [];
  const micro = draft.distributionMode === MODE_WECHAT_BIZ;
  const two = draft.saleType === 2;
  const methods = draft.recruitMethods || [];
  const previewIndex = Math.min(preview, Math.max(levels.length - 1, 0));
  const sample = levels[previewIndex];
  const patch = (change: Partial<SalesmanConfigData>) => setDraft(prev => ({ ...prev, ...change }));
  const edit = (index: number, change: Partial<SalesmanConfigLevel>) =>
    patch({ level: levels.map((level, i) => i === index ? { ...level, ...change } : level) });

  async function load() {
    setError('');
    try {
      const result = await apiGet<SalesmanConfigData>('/salesman/config/detail', { code: 'salesmanConfig' });
      const data = normalize(result || {});
      setSaved(data);
      setDraft(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('加载分销配置失败'));
    }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function reveal(selector: string) {
    requestAnimationFrame(() => {
      const el = root.current?.querySelector<HTMLElement>(selector);
      el?.scrollIntoView({ block: 'center' });
      el?.focus({ preventScroll: true });
    });
  }

  function openCondition(index: number) {
    const next = CONDITION_PRESETS();
    keys.forEach(key => {
      const current = levels[index].condition?.[key];
      const inherited = index > 1 && !!levels[index - 1].condition?.[key]?.checked;
      next[key] = { ...next[key], ...current, checked: inherited || !!current?.checked, disabled: inherited };
    });
    setCondition(next);
    setEditing(index);
    setConditionError('');
    setDialog('condition');
  }

  function applyCondition() {
    const enabled = keys.filter(key => condition[key]?.checked);
    if (!enabled.length || enabled.some(key => !(Number(condition[key]?.value) > 0))) {
      setConditionError(t('请至少选择一项条件，并为每个选中项填写大于 0 的数值'));
      return;
    }
    edit(editing, { condition });
    setDialog(null);
  }

  async function save() {
    if (!dirty || saving) return;
    setAttempted(true);
    const invalid = levels.findIndex((level, i) => ruleError(level, i, levels));
    if (invalid >= 0) {
      reveal('[data-invalid="true"]');
      return;
    }
    if (micro && !methods.length) {
      reveal('.pm-recruit');
      return;
    }
    const payload = {
      ...draft,
      recruitMethods: micro ? methods : [],
      level: levels.map((item, index) => ({
        ...item, id: index + 1, name: item.name?.trim(),
        rate: formatRate(item.rate), downSalesmanRate: formatRate(item.downSalesmanRate),
      })),
    };
    setSaving(true);
    try {
      await apiPost('/salesman/config/save?code=salesmanConfig', payload);
      setSaved(payload);
      setDraft(payload);
      setAttempted(false);
      Toast.success(t('分销设置已保存'));
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  }

  const modes = [
    { id: MODE_PROMOTER, title: t('推广员等级模式'), icon: Link2, desc: t('客户通过分享链接下单，推广员获得佣金。'), flow: [t('分享链接'), t('客户下单'), t('推广员获佣')] },
    { id: MODE_WECHAT_BIZ, title: t('微商模式'), icon: UsersRound, desc: t('绑定下级后，下级自购分销商品也能为上级带来佣金。'), flow: [t('邀请绑定'), t('下级自购'), t('上级获佣')] },
  ];
  const estimate = (rate: number | string | undefined) =>
    (Math.round(Math.round(amount * 100) * Math.round(Number(formatRate(rate)) * 100) / 10000) / 100).toFixed(2);
  const compareRows = [
    {
      label: t('计佣触发方式'),
      promote: t('客户必须通过分销员的推广链接下单'),
      micro: t('下级分销员绑定后，自行购买分销商品即触发'),
    },
    {
      label: t('上级是否需重复推广'),
      promote: t('是，每次下单都需分享链接'),
      micro: t('否，绑定一次，后续自购也计佣'),
    },
    {
      label: t('下级分销员从哪来'),
      promote: t('不支持专属招募计划'),
      micro: t('支持：消费自动开通/名片邀请开通'),
    },
    {
      label: t('典型运营场景'),
      promote: t('导购分享、KOL推广、按次结算'),
      micro: t('私域绑定、老客户复购、长期关系'),
    },
  ];

  const compareFaq = [
    {
      question: t('我希望分销员每次主动分享商品，客户点了链接才给佣金'),
      answer: t('选【推广员等级模式】'),
      example: t('场景：门店导购、达人带货、临时推广活动'),
    },
    {
      question: t('我希望绑定客户/下级后，对方自己回来买也能持续给我佣金'),
      answer: t('选【微商模式】'),
      example: t('场景：私域绑定、老客户复购、复购型商品'),
    },
    {
      question: t('分销方案(一级/二级)、等级、准入方式两种模式一样吗？'),
      answer: t('一样，两种模式只区别在「计佣方式」和「下级招募方式」。'),
      example: '',
    },
    {
      question: t('可以随时切换吗？'),
      answer: t('可以。切换后新订单按新模式计佣，历史订单不受影响。'),
      example: '',
    },
  ];



  if (!saved) return <div className="pm-panel pm-empty" role="status">
    {error ? <>{error}<Button onClick={load}>{t('重新加载')}</Button></> : <Spin tip={t('加载分销配置')} />}
  </div>;

  const rateField = (index: number, field: 'rate' | 'downSalesmanRate', title: string) => (
    <label className="pm-rate">
      <span>{title}</span>
      <InputNumber min={0} precision={2} suffix="%" hideButtons
        aria-label={title + ' LV.' + (index + 1)}
        value={Number(levels[index][field] || 0)}
        onChange={value => edit(index, { [field]: value ?? '' })} />
    </label>
  );
  const close = () => setDialog(null);
  return (
    <div className="pm-page" ref={root}>
      <div className="pm-content" {...(saving ? { inert: '' } : {})}>
        <section className="pm-panel">
          <div className="pm-between">
            <h3><Waypoints/>{t('分销模式')}</h3>
            <Button theme="borderless" icon={<GitCompareArrows size={16}/>} onClick={() => setDialog('compare')}>{t('对比模式')}</Button>
          </div>
          <div className="pm-modes">
            {modes.map(({ id, title, icon: Icon, desc, flow }) => {
              const selected = id === draft.distributionMode;
              return <button type="button" className="pm-mode" key={id} aria-pressed={selected}
                onClick={() => { if (!selected) setDialog('mode'); }}>
                <span className="pm-line"><span className="pm-icon"><Icon size={21}/></span><b>{title}</b>
                  <span className="pm-mark">{selected && <Check size={13} strokeWidth={3}/>}</span>
                </span>
                <span className="pm-desc">{desc}</span>
                <span className="pm-flow">{flow.map((step, i) => <span key={step}>
                  {i > 0 && <ArrowRight size={14}/>}
                  {i === 0 ? <Icon size={14}/> : i === 1 ? <ShoppingBag size={14}/> : <BadgePercent size={14}/>}{step}
                </span>)}</span>
              </button>;
            })}
          </div>
          <div className="pm-scheme">
            <b>{t('分销方案')}</b>
            <div className="pm-segment">
              {[1, 2].map(value => <button key={value} type="button" aria-pressed={draft.saleType === value}
                onClick={() => patch({ saleType: value })}>{t(value === 1 ? '一级分销' : '二级分销')}</button>)}
            </div>
            <span className="pm-muted">{two ? t('除商品佣金外，上一级还可获得邀请奖励。') : t('仅发放商品佣金，不发放上级邀请奖励。')}</span>
          </div>
        </section>

        <section className="pm-panel">
          <div className="pm-between">
            <h3><BadgePercent/>{t('分销等级与佣金')}<small>{levels.length} / 10</small></h3>
            <Button theme="light" icon={<Plus size={16}/>} disabled={levels.length >= 10} onClick={() => {
              patch({ level: [...levels, { id: levels.length + 1, name: '', rate: 0, downSalesmanRate: 0, condition: CONDITION_PRESETS() }] });
              reveal('.pm-level:last-child input');
            }}>{t('添加等级')}</Button>
          </div>
          {!levels.length ? <div className="pm-empty">{t('还没有分销等级，添加第一个等级后即可设置佣金。')}</div> :
            <div className={'pm-levels' + (two ? ' pm-two' : '')}>
              <div className="pm-level pm-heading">
                <span>{t('等级名称')}</span><span>{t('升级条件')}</span><span>{t('商品佣金')}</span>
                {two && <span>{t('邀请奖励')}</span>}<span>{t('操作')}</span>
              </div>
              {levels.map((level, index) => {
                const issue = attempted && ruleError(level, index, levels);
                const rules = conditionText(level.condition, t);
                return <div className="pm-level" key={index} data-invalid={!!issue} tabIndex={-1}>
                  <label className="pm-line pm-name"><strong>LV.{index + 1}</strong>
                    <Input placeholder={t('请输入等级名')} value={level.name || ''} onChange={name => edit(index, { name })}/>
                  </label>
                  {index === 0 ? <span className="pm-muted">{t('初始等级，无需升级')}</span> :
                    <button className="pm-rules" onClick={() => openCondition(index)}>
                      <span>{rules.length ? rules.join(' · ') : t('设置升级条件')}</span><PencilLine size={14}/>
                    </button>}
                  {rateField(index, 'rate', t('商品佣金'))}
                  {two && rateField(index, 'downSalesmanRate', t('邀请奖励'))}
                  {index > 0 ? <Button theme="borderless" type="danger" aria-label={t('删除等级') + (index + 1)}
                    icon={<Trash2 size={16}/>} onClick={() => { setEditing(index); setDialog('remove'); }}/> : <span className="pm-dash">—</span>}
                  {issue && <div role="alert">{t(issue)}</div>}
                </div>;
              })}
            </div>}
          {sample && <div className="pm-calc">
            <div className="pm-line">
              <b><Calculator size={16}/>{t('佣金试算')}</b>
              <Select value={previewIndex} onChange={v => setPreview(Number(v))} style={{ width: 182 }}
                optionList={levels.map((l, i) => ({ value: i, label: 'LV.' + (i + 1) + ' ' + (l.name || '') }))}/>
              <InputNumber aria-label={t('计佣金额')} hideButtons prefix="¥" precision={2} min={0} value={amount}
                style={{ width: 118 }} onChange={v => setAmount(Number(v) || 0)}/>
              <div className="pm-results" aria-live="polite">
                <span>{t(micro ? '直接上级' : '推广员')} <strong>¥{estimate(sample.rate)}</strong></span>
                {two && <span>{t(micro ? '间接上级' : '推广员上级')} <strong>¥{estimate(sample.downSalesmanRate)}</strong></span>}
              </div>
            </div>
            <p>{t('按所选等级的默认比例试算。计佣金额不含运费、税费和附加费，单独设置佣金的商品以商品配置为准。')}</p>
          </div>}
        </section>

        <div className="pm-pair">
          <section className="pm-panel">
            <h3><UserPlus/>{t('加入与招募')}</h3>
            <p>{t('成为分销员')}</p>
            {[t('管理员手动创建'), t('商城注册自动开通')].map((title, value) =>
              <label className="pm-option" key={value}>
                <input type="radio" name="pm-register" checked={draft.registerToSalesman === value}
                  onChange={() => patch({ registerToSalesman: value })}/>{title}
              </label>)}
            {micro ? <div className="pm-recruit" tabIndex={-1}>
              <p>{t('下级招募方式（至少选一项）')}</p>
              {[t('消费自动开通'), t('名片邀请开通')].map((title, i) => <div key={title}>
                <Checkbox checked={methods.includes(i + 1)} onChange={e => patch({
                  recruitMethods: e.target.checked ? [...methods, i + 1] : methods.filter(v => v !== i + 1),
                })}>{title}</Checkbox>
                <small>{i ? t('新用户扫描专属名片并注册后成为下级') : t('客户通过推广链接下单后自动成为下级')}</small>
              </div>)}
              {attempted && !methods.length && <div role="alert">{t('请至少选择一种下级招募方式')}</div>}
            </div> : <p>{t('下级招募仅在微商模式下开放。')}</p>}
          </section>
          <section className="pm-panel">
            <h3><ShieldCheck/>{t('分销隐私')}</h3>
            {privacy.map(([key, title, desc]) => <div className="pm-between pm-privacy" key={key}>
              <div>{t(title)}<small>{t(desc)}</small></div>
              <Switch aria-label={t(title)} checked={draft[key] === 1} onChange={checked => patch({ [key]: checked ? 1 : 0 })}/>
            </div>)}
          </section>
        </div>
      </div>
      <div className="pm-panel pm-between pm-footer">
        <span className="pm-line" role="status">{dirty ? <i/> : <CircleCheck size={16}/>}{saving ? t('正在保存') : dirty ? t('有未保存的修改') : t('配置已同步')}</span>
        <div className="pm-line">
          <Button theme="borderless" disabled={!dirty || saving} icon={<RotateCcw size={15}/>} onClick={() => setDialog('reset')}>{t('撤销修改')}</Button>
          <Button theme="solid" icon={<Save size={15}/>} disabled={!dirty || saving} loading={saving} onClick={save}>{t('保存设置')}</Button>
        </div>
      </div>
      <Modal title={t('分销模式功能对比')} visible={dialog === 'compare'} onCancel={close} footer={null} width="min(680px, 94vw)">
        <div className="pm-compare">
          <div className="pm-compare-row"><b>{modes[0].title}</b><b>{modes[1].title}</b></div>
          {compareRows.map(row => <div key={row.label}><strong>{row.label}</strong>
            <div className="pm-compare-row"><span>{row.promote}</span><span>{row.micro}</span></div>
          </div>)}
          {compareFaq.map(item => <details key={item.question}>
            <summary>{item.question}<ChevronDown size={16}/></summary>
            <p>{item.answer} {item.example}</p>
          </details>)}
        </div>
      </Modal>
      <Modal visible={dialog === 'mode'} title={micro ? t('切换为推广员等级模式？') : t('切换为微商模式？')}
        okText={t('确认切换')} cancelText={t('取消')} onCancel={close} width="min(440px, 94vw)"
        onOk={() => { patch({ distributionMode: micro ? MODE_PROMOTER : MODE_WECHAT_BIZ }); close(); }}>
        {micro ? t('保存后将按推广链接计佣，并清空下级招募方式。已编辑的等级与佣金会保留。') :
          t('绑定下级后，下级自购分销商品也能为上级带来佣金。请在保存前选择下级招募方式，已编辑的等级与佣金会保留。')}
      </Modal>
      <Modal visible={dialog === 'condition'} title={'LV.' + (editing + 1) + ' · ' + t('升级条件')}
        onCancel={close} onOk={applyCondition} okText={t('应用条件')} cancelText={t('取消')} width="min(480px, 94vw)">
        <div className="pm-condition">
          <p>{t('多项条件需同时满足。自购和推广金额在交易完成后统计，上一等级已启用的条件自动继承。')}</p>
          {keys.map(key => {
            const item = condition[key];
            if (!item) return null;
            return <div key={key} className="pm-between">
              <Checkbox checked={!!item.checked} disabled={item.disabled} onChange={e =>
                setCondition({ ...condition, [key]: { ...item, checked: e.target.checked } })}>{t(item.title || key)}</Checkbox>
              <InputNumber min={0} precision={key === 'salesInviteUsers' ? 0 : 2} disabled={!item.checked}
                style={{ width: 140 }} value={item.value ?? 0} suffix={t(item.unit || '')}
                onChange={v => setCondition({ ...condition, [key]: { ...item, value: Number(v) || 0 } })}/>
            </div>;
          })}
          {conditionError && <div role="alert">{conditionError}</div>}
        </div>
      </Modal>
      <Modal visible={dialog === 'remove'} title={t('删除等级') + ' LV.' + (editing + 1) + ' ' + (levels[editing]?.name || '')}
        width="min(440px, 94vw)" okType="danger" okText={t('删除')} cancelText={t('取消')} onCancel={close}
        onOk={() => {
          patch({ level: levels.filter((_, i) => i !== editing) });
          if (preview >= editing) setPreview(Math.max(0, previewIndex - 1));
          close();
        }}>
        {t('后续等级将依次前移，保存设置后生效。')}
      </Modal>
      <Modal visible={dialog === 'reset'} title={t('撤销所有未保存的修改？')} width="min(440px, 94vw)"
        okText={t('确认撤销')} cancelText={t('取消')} onCancel={close}
        onOk={() => { setDraft(saved); setAttempted(false); setPreview(0); close(); }}>
        {t('分销模式、等级佣金、加入方式和隐私权限将恢复到上次保存的状态。')}
      </Modal>
    </div>
  );
}
