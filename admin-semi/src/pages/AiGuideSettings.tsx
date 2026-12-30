import { useLayoutEffect, useRef, useState } from 'react';
import { Switch } from '@douyinfe/semi-ui';
import {
  ArrowUpRight, Bot, ChevronDown, CircleHelp, Clock3, Gauge, Layers3,
  MessageCircle, MessagesSquare, RotateCcw, ShieldCheck, Sparkles, Store, Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import AutoConfigPage from './AutoConfigPage';
import '../../../shared/guide-bubbles.css';
import './ai-guide-settings.css';

const BUDGET_LABELS = {
  sessionTokens: '单会话 Token 预算',
  userDailyTokens: '单用户每日 Token 预算',
  globalDailyTokens: '全局每日 Token 预算',
};

const BUDGET_KEYS = ['sessionTokens', 'userDailyTokens', 'globalDailyTokens'] as const;

// 成本守卫（AI3 子线2，【原版有·v6.0.1】AiCostGuard 口径）：与导购四键
// 同存 config.aiGuideSettings。预算 0 = 不限（默认，保持现行）；
// 限流 0 = 不限流。覆盖导购/AI 帮回/消息翻译/AI 接待用量合计。
const COST_LABELS = {
  platformDailyTokens: '平台每日 Token 上限',
  platformMonthlyTokens: '平台每月 Token 上限',
  shopDailyTokens: '单店每日 Token 上限',
  shopMonthlyTokens: '单店每月 Token 上限',
  suggestPerMinute: 'AI 帮回每分钟上限（每客服）',
  translatePerMinute: '消息翻译每分钟上限（每客服）',
  receptionPerMinute: 'AI 接待每分钟上限（每买家）',
  guidePerMinute: '买家导购每分钟上限（每买家）',
  shopAiPerMinute: '单店 AI 调用每分钟上限',
};

const def = {
  title: '导购配置',
  getApi: '/ai/guide/settings',
  saveApi: '/ai/guide/settings',
  sections: [
    { title: '导购开关', fields: ['enabled'] },
    {
      title: '用量预算（Token）',
      fields: ['sessionTokens', 'userDailyTokens', 'globalDailyTokens'],
    },
    {
      title: '成本守卫预算（Token，0 = 不限）',
      fields: [
        'platformDailyTokens',
        'platformMonthlyTokens',
        'shopDailyTokens',
        'shopMonthlyTokens',
      ],
    },
    {
      title: 'AI 调用限流（每分钟，0 = 不限流）',
      fields: [
        'suggestPerMinute',
        'translatePerMinute',
        'receptionPerMinute',
        'guidePerMinute',
        'shopAiPerMinute',
      ],
    },
  ],
  labels: {
    enabled: '启用导购',
    ...BUDGET_LABELS,
    ...COST_LABELS,
  },
  // 与后端引擎内置默认逐字一致（config 无行时的生效值）。
  defaults: {
    enabled: true,
    sessionTokens: 60000,
    userDailyTokens: 200000,
    globalDailyTokens: 5000000,
    // 成本守卫默认与后端 CostSettings::default 逐字一致。
    platformDailyTokens: 0,
    platformMonthlyTokens: 0,
    shopDailyTokens: 0,
    shopMonthlyTokens: 0,
    suggestPerMinute: 10,
    translatePerMinute: 20,
    receptionPerMinute: 10,
    guidePerMinute: 10,
    shopAiPerMinute: 60,
  },
};

type Key = Exclude<keyof typeof def.defaults, 'enabled'>;
type Props = {
  values: Record<string, unknown>;
  changed: Set<string>;
  update: (key: string, value: unknown) => void;
};

const tabs = [
  { title: '导购预算', icon: MessagesSquare, keys: BUDGET_KEYS,
    hint: '输入和输出的 Token 合并计数。预算须大于 0，每日额度在北京时间零点重置。' },
  { title: '平台与店铺', icon: ShieldCheck,
    keys: ['platformDailyTokens', 'platformMonthlyTokens', 'shopDailyTokens', 'shopMonthlyTokens'],
    hint: '按北京时间自然日或自然月统计。填 0 表示不限，转人工和退款代办不受影响。' },
  { title: '调用频率', icon: Gauge,
    keys: ['guidePerMinute', 'receptionPerMinute', 'suggestPerMinute', 'translatePerMinute', 'shopAiPerMinute'],
    hint: '限制每分钟可发起的请求次数。填 0 表示不限，超出上限后需稍后再试。' },
] as const;
const fields: Record<Key, [string, string, typeof Users]> = {
  sessionTokens: ['单次会话', '同一会话累计使用，达到上限后需开启新会话。', MessageCircle],
  userDailyTokens: ['单个买家每日', '合并该买家当天的所有导购会话。', Users],
  globalDailyTokens: ['全平台每日', '所有买家共享，达到上限后当天暂停导购。', Layers3],
  platformDailyTokens: ['平台每日', '合计导购、帮回、翻译与 AI 接待用量。', Layers3],
  platformMonthlyTokens: ['平台每月', '所有店铺与平台导购共享，每月 1 日重置。', Layers3],
  shopDailyTokens: ['单店每日', '每家店单独统计帮回、翻译和 AI 接待。', Store],
  shopMonthlyTokens: ['单店每月', '每家店单独计算，不含平台导购用量。', Store],
  guidePerMinute: ['导购提问', '每位买家向 AI 导购提问的次数。', MessageCircle],
  receptionPerMinute: ['AI 接待', '每位买家收到的 AI 接待回复次数。', Bot],
  suggestPerMinute: ['AI 帮回', '每位客服生成回复建议的次数。', Sparkles],
  translatePerMinute: ['消息翻译', '每位客服翻译消息和回复的合计次数。', MessagesSquare],
  shopAiPerMinute: ['单店调用合计', '每家店的帮回、翻译和 AI 接待调用总次数。', Store],
};

// 与 guide.rs 中的买家提示对应。预览不创建会话，不请求模型。
const scenarios = [
  ['sessionTokens', '会话预算用尽', '本次导购会话的用量已达上限，请开启新会话继续咨询，或点击「转人工」由人工客服为您服务。'],
  ['userDailyTokens', '买家日预算用尽', '今日导购用量已达上限，请明天再来咨询，或点击「转人工」由人工客服为您服务。'],
  ['globalDailyTokens', '导购日预算用尽', '导购服务今日用量已达上限，请明天再来咨询，或点击「转人工」由人工客服为您服务。'],
  ['platformDailyTokens', '平台日预算用尽', 'AI 服务用量已达上限，暂时不可用，请点击「转人工」由人工客服为您服务。'],
  ['platformMonthlyTokens', '平台月预算用尽', 'AI 服务用量已达上限，暂时不可用，请点击「转人工」由人工客服为您服务。'],
  ['guidePerMinute', '导购提问过快', '您发送得太频繁了，请稍后再试；如需立即帮助，请点击「转人工」由人工客服为您服务。'],
] as const;
const disabledReply = '导购功能暂未开放，敬请期待。如需帮助，请点击「转人工」由人工客服为您服务。';
const fmt = new Intl.NumberFormat('zh-CN');
const unit = (key: Key) => key.endsWith('Tokens') ? 'Token' : '次/分钟';
function errorFor(key: Key, value: unknown) {
  const positive = BUDGET_KEYS.some(k => k === key);
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < (positive ? 1 : 0)) {
    return positive ? '请输入大于 0 的整数' : '请输入非负整数，0 表示不限';
  }
  return '';
}

function GuideForm({ values, changed, update }: Props) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [scene, setScene] = useState(0);
  const [editing, setEditing] = useState<Key>();
  const root = useRef<HTMLDivElement>(null);
  const enabled = values.enabled === true;
  const [limit, , reply] = scenarios[scene];
  const amount = Number(values[limit]);
  useLayoutEffect(() => {
    const node = root.current!;
    const reveal = (event: Event) => setActive(Number((event.target as HTMLElement).dataset.searchReveal));
    node.addEventListener('search-reveal', reveal);
    return () => node.removeEventListener('search-reveal', reveal);
  }, []);

  function field(key: Key) {
    const [label, help, Icon] = fields[key];
    const value = values[key];
    const error = errorFor(key, value);
    const custom = value !== def.defaults[key];
    const index = scenarios.findIndex(([k]) => k === key);
    const formatted = editing === key || error ? String(value ?? '') : fmt.format(Number(value));
    return <div key={key} className="ags-field" data-search-target={'config:' + key}
      data-changed={changed.has(key)} data-error={!!error}>
      <div className="ags-label">
        <Icon size={17} aria-hidden="true"/>
        <div><label htmlFor={'ags-' + key}>{t(label)}</label><p id={'hint-' + key}>{t(help)}</p></div>
      </div>
      <div className="ags-control">
        <div className="ags-number">
          <input id={'ags-' + key} inputMode="numeric" autoComplete="off" value={formatted}
            aria-invalid={!!error} aria-describedby={(error ? 'error-' : 'hint-') + key}
            onFocus={e => {
              if (index >= 0) setScene(index);
              e.currentTarget.select();
            }}
            onBlur={() => setEditing(undefined)}
            onChange={e => {
              setEditing(key);
              const raw = e.target.value.replace(/[,，]/g, '').trim();
              const n = Number(raw);
              update(key, /^\d+$/.test(raw) && Number.isSafeInteger(n) ? n : raw);
            }}/>
          <span>{t(unit(key))}</span>
        </div>
        {error ? <small id={'error-' + key} role="alert">{t(error)}</small> : null}
        {custom ? <button className="ags-reset" type="button" aria-label={t(label) + ' · ' + t('恢复默认值')}
          onClick={() => update(key, def.defaults[key])}><RotateCcw size={12}/>{t('恢复默认')} · {def.defaults[key] ? fmt.format(def.defaults[key]) : t('不限')}</button>
          : <span className="ags-default">{value === 0 ? t('默认不限') : t('默认值')}</span>}
      </div>
    </div>;
  }

  return <div ref={root} className="ags">
    <section className="ags-status" data-search-target="config:enabled" data-changed={changed.has('enabled')}>
      <div className="ags-logo"><Bot size={28}/></div>
      <div className="ags-title">
        <h2>{t('AI 导购')}<span data-enabled={enabled}>{t(enabled ? '已开启' : '已关闭')}</span></h2>
        <p>{t(enabled ? '使用平台默认渠道和对话模型，保存后从下一轮对话生效。' : '关闭后不再调用模型，买家仍可查看历史会话或转人工。')}</p>
      </div>
      <Switch aria-label={t('启用导购')} checked={enabled} onChange={v => update('enabled', v)}/>
    </section>
    <div className="ags-layout">
      <section className="ags-config">
        <nav aria-label={t('导购配置')}>
          {tabs.map(({ title, icon: Icon, keys }, i) => <button key={title} type="button" aria-pressed={i === active}
            onClick={() => { setActive(i); setScene([0, 3, 5][i]); }}>
            <Icon size={17}/>{t(title)}
            {keys.some(k => changed.has(k)) && <i aria-label={t('未保存')}/>}
          </button>)}
        </nav>
        {tabs.map(({ title, keys, hint }, i) => <div key={title} hidden={i !== active} data-search-reveal={i}>
          <div className="ags-note"><Clock3 size={15}/>{t(hint)}</div>
          {keys.map(field)}
        </div>)}
        <details>
          <summary><CircleHelp size={15}/>{t('多项限制同时生效时如何计算？')}<ChevronDown size={15}/></summary>
          <p>{t('每次提问先检查会话、买家和全平台导购预算，再检查平台 AI 总预算与提问频率。任一项达到上限就会暂停本次调用。店铺额度单独统计，不限制平台导购。')}</p>
        </details>
      </section>
      <aside>
        <section className="ags-preview">
          <h3><MessagesSquare size={18}/>{t('买家提示预览')}</h3>
          <div className="ags-select">
            <select aria-label={t('预览场景')} disabled={!enabled} value={enabled ? scene : -1}
              onChange={e => setScene(Number(e.target.value))}>
              {!enabled && <option value={-1}>{t('导购已关闭')}</option>}
              {scenarios.map(([key, name], i) => <option key={key} value={i}>{t(name)}</option>)}
            </select><ChevronDown size={15}/>
          </div>
          <div className="ags-chat" aria-live="polite">
            <div className="guide-row guide-row--user"><div className="guide-bubble">{t('帮我推荐一款电池')}</div></div>
            <div className="ags-agent"><Bot size={15}/>{t('AI 导购')}</div>
            <div className="guide-row guide-row--assistant"><div className="guide-bubble">{t(enabled ? reply : disabledReply)}</div></div>
          </div>
          <div className="ags-limit"><Gauge size={16}/>
            {!enabled ? t('关闭期间不消耗 Token') : errorFor(limit, values[limit]) ? t('请先修正上限') :
              amount === 0 ? t('当前不限，此提示不会触发') :
              <>{t('触发上限')}<b>{fmt.format(amount)} {t(unit(limit))}</b></>}
          </div>
        </section>
        <section className="ags-links">
          <a href="?page=aiChannels" target="_blank" rel="noopener noreferrer"><Layers3 size={16}/>{t('渠道与模型')}<ArrowUpRight size={15}/></a>
          <a href="?page=aiUsage" target="_blank" rel="noopener noreferrer"><Gauge size={16}/>{t('用量记录')}<ArrowUpRight size={15}/></a>
        </section>
      </aside>
    </div>
  </div>;
}

export default function AiGuideSettings() {
  const { t } = useI18n();
  const form = useRef<HTMLDivElement>(null);
  return <div ref={form}>
    <AutoConfigPage {...def} validate={values => {
      for (const { keys } of tabs) {
        for (const key of keys) {
          const error = errorFor(key, values[key]);
          if (!error) continue;
          const input = form.current?.querySelector<HTMLInputElement>('#ags-' + key);
          input?.closest('[data-search-reveal]')?.dispatchEvent(new Event('search-reveal', { bubbles: true }));
          requestAnimationFrame(() => {
            input?.scrollIntoView({ block: 'center' });
            input?.focus({ preventScroll: true });
          });
          return t(def.labels[key]) + ' · ' + t(error);
        }
      }
      return null;
    }} renderSettings={context => <GuideForm {...context}/>}/>
  </div>;
}
