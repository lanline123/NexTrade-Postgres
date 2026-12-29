import { useEffect, useState } from 'react';
import { Button, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { Check, CircleCheck, Clock3, Coins, LayoutGrid, Minus, Plus, RotateCcw, Search, SlidersHorizontal, Sparkles, Store } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { AD_POSITIONS } from './adCampaignShared';
import './AdSettings.css';

const rules = [
  { key: 'minDays', name: '最短购买天数', hint: '每笔投放至少购买的天数', min: 1, max: 30 },
  { key: 'pinLimit', name: '置顶位上限', hint: '店铺街置顶店铺数，设为 0 关闭置顶', min: 0, max: 10 },
  { key: 'promotedPerPage', name: '每页推广上限', hint: '店铺街每页的推广店铺数，超出后顺延', min: 0, max: 10 },
] as const;
type Rule = (typeof rules)[number]['key'];
type Settings = Record<Rule, number> & {
  prices: Record<string, number>;
  recommendEnabled: boolean;
  needAudit: boolean;
};
const icons = [Store, Search, LayoutGrid, Sparkles];
const money = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const validPrice = (price: number) => price >= 0 && price <= 100000;
const validRule = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

export default function AdSettingsPage() {
  const { t } = useI18n();
  const [saved, setSaved] = useState<Settings>();
  const [draft, setDraft] = useState<Settings>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    apiGet<Settings>('/setting/config/adSettings').then(data => {
      if (!active) return;
      if (!data?.prices || AD_POSITIONS.some(p => !Number.isFinite(data.prices[p.value])) ||
          rules.some(r => !Number.isFinite(data[r.key])) ||
          typeof data.needAudit !== 'boolean' || typeof data.recommendEnabled !== 'boolean') {
        throw new Error('投流配置不完整，请重新加载');
      }
      setSaved(data);
      setDraft(data);
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : '加载失败');
    });
    return () => { active = false; };
  }, [attempt]);

  if (error) return <div role="alert" className="ap-panel">{t(error)} <Button onClick={() => setAttempt(attempt + 1)}>{t('重试')}</Button></div>;
  if (!draft || !saved) return <Spin />;

  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const invalid = rules.some(r => !validRule(draft[r.key], r.min, r.max)) ||
    AD_POSITIONS.some(p => !validPrice(draft.prices[p.value]));
  const days = validRule(draft.minDays, 1, 30) ? Math.max(period, draft.minDays) : 0;
  const save = async () => {
    if (!dirty || saving || invalid) return;
    setSaving(true);
    try {
      await apiPost('/setting/config/saveAdSettings', draft);
      setSaved(draft);
      Toast.success(t('投流定价已保存'));
    } catch (err) {
      Toast.error(err instanceof Error ? err.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ap-settings">
      <div className="ap-layout">
        <section className="ap-panel ap-prices">
          <h3><Coins size={19} />{t('投放位定价')}</h3>
          <p>{t('按天计费，调价只影响新订单。')}</p>
          <div className="ap-trial">
            <strong>{t('费用试算')}</strong>
            <div className="ap-period">
              {[0, 7, 14, 30].map(n => (
                <button key={n} disabled={n > 0 && n < draft.minDays}
                  aria-pressed={n === (period < draft.minDays ? 0 : period)}
                  onClick={() => setPeriod(n)}>
                  {n ? n + ' ' + t('天') : t('起购天数')}
                </button>
              ))}
            </div>
          </div>
          <div className="ap-line ap-head">
            <span>{t('投放位')}</span><span>{t('单价（元/天）')}</span>
            <span>{days || '—'} {t('天合计')}</span>
          </div>
          {AD_POSITIONS.map(({ value, label }, index) => {
            const Icon = icons[index];
            const price = draft.prices[value];
            const valid = validPrice(price);
            return (
              <div className="ap-line ap-price" key={value}>
                <strong><i className={'ap-icon ap-' + value}><Icon size={21} /></i>{t(label)}</strong>
                <div>
                  <label className="ap-input">
                    ¥<input type="number" min={0} max={100000} step="any" inputMode="decimal"
                      aria-label={t(label) + t('单价（元/天）')} aria-invalid={!valid}
                      disabled={saving} value={Number.isFinite(price) ? price : ''}
                      onChange={e => setDraft({ ...draft, prices: { ...draft.prices, [value]: e.target.valueAsNumber } })} />
                  </label>
                  {!valid && <small role="alert">{t('请输入 0 至 100000')}</small>}
                </div>
                <b>{valid && days ? '¥' + money.format(price * days) : '—'}</b>
              </div>
            );
          })}
        </section>
        <section className="ap-panel ap-rules">
          <h3><SlidersHorizontal size={18} />{t('投放规则')}</h3>
          {rules.map(({ key, name, hint, min, max }) => {
            const value = draft[key];
            const valid = validRule(value, min, max);
            const change = (v: number) => setDraft({ ...draft, [key]: v });
            return (
              <div className="ap-row" key={key}>
                <div><strong>{t(name)}</strong><p>{t(hint)}</p>
                  {!valid && <small role="alert">{t('请输入整数')}（{min}–{max}）</small>}
                </div>
                <div className="ap-input ap-step">
                  <button disabled={saving || value <= min} aria-label={t('减少') + t(name)}
                    onClick={() => change(valid ? value - 1 : min)}><Minus size={15} /></button>
                  <input type="number" inputMode="numeric" aria-label={t(name)} min={min} max={max}
                    aria-invalid={!valid} disabled={saving} value={Number.isFinite(value) ? value : ''}
                    onChange={e => change(e.target.valueAsNumber)} />
                  <button disabled={saving || value >= max} aria-label={t('增加') + t(name)}
                    onClick={() => change(valid ? value + 1 : min)}><Plus size={15} /></button>
                </div>
              </div>
            );
          })}
          <hr />
          <div className="ap-row">
            <div><strong>{t('智能推荐')}</strong><p>{draft.recommendEnabled ? t('结合用户行为推荐店铺') : t('按置顶、推广和店铺质量排序')}</p></div>
            <Switch aria-label={t('智能推荐')} checked={draft.recommendEnabled} disabled={saving}
              onChange={recommendEnabled => setDraft({ ...draft, recommendEnabled })} />
          </div>
          <div className="ap-row">
            <div><strong>{t('投放需要审核')}</strong><p>{draft.needAudit ? t('商家付款后，平台审核通过才生效') : t('商家付款后直接排期')}</p></div>
            <Switch aria-label={t('投放需要审核')} checked={draft.needAudit} disabled={saving}
              onChange={needAudit => setDraft({ ...draft, needAudit })} />
          </div>
        </section>
      </div>
      <div className="ap-panel ap-actions" data-dirty={dirty}>
        <span role="status">{dirty ? <Clock3 size={16} /> : <CircleCheck size={16} />}
          {invalid ? t('请检查输入') : dirty ? t('有未保存的修改') : t('已保存')}</span>
        <Button icon={<RotateCcw size={15} />} disabled={!dirty || saving} theme="borderless"
          onClick={() => setDraft(saved)}>{t('撤销修改')}</Button>
        <Button theme="solid" icon={<Check size={16} />} disabled={!dirty || invalid}
          loading={saving} onClick={save}>{t('保存设置')}</Button>
      </div>
    </div>
  );
}
