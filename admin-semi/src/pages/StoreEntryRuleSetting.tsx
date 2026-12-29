import { useEffect, useState } from 'react';
import { Button, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { Check, ChevronDown, CircleCheck, Compass, House, LocateFixed, MapPin, Navigation, RotateCcw, Smartphone, Store } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './StoreEntryRuleSetting.css';

interface StoreEntryRuleData {
  entryMode: number;
  firstEntry: number;
  closestStoreEnabled: number;
  specifiedStoreId?: number;
}

const defaults = { entryMode: 1, firstEntry: 1, closestStoreEnabled: 1 };

export function StoreEntryRuleSetting() {
  const { t } = useI18n();
  const [saved, setSaved] = useState<StoreEntryRuleData>(defaults);
  const [form, setForm] = useState<StoreEntryRuleData>(defaults);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiGet<Partial<StoreEntryRuleData>>('/setting/config/storeEntryRuleSettings')
      .then(data => {
        if (!active) return;
        const next = { ...defaults, ...data };
        next.entryMode = Number(next.entryMode);
        next.firstEntry = Number(next.firstEntry);
        next.closestStoreEnabled = Number(next.closestStoreEnabled);
        setSaved(next);
        setForm(next);
      })
      .catch(err => { if (active) setError(err instanceof Error && err.message || t('加载配置失败')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  if (loading) return <div className="entry-message"><Spin size="large" /></div>;
  if (error) return <div className="entry-message" role="alert">{error}<Button onClick={() => setAttempt(n => n + 1)}>{t('重新加载')}</Button></div>;

  const address = form.entryMode > 2;
  const switchable = form.entryMode % 2 === 1;
  const nearest = form.closestStoreEnabled === 1;
  const dirty = form.entryMode !== saved.entryMode || form.firstEntry !== saved.firstEntry ||
    form.closestStoreEnabled !== saved.closestStoreEnabled;
  const updateMode = (showAddress: boolean, allowSwitch: boolean) =>
    setForm({ ...form, entryMode: (showAddress ? 3 : 1) + (allowSwitch ? 0 : 1) });

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await apiPost('/setting/config/saveStoreEntryRule', form);
      setSaved(form);
      Toast.success({ content: t('进店规则已保存') });
    } catch (err) {
      Toast.error({ content: err instanceof Error ? err.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const displays = [
    { icon: Store, title: t('当前门店'), detail: t('显示当前门店名称') },
    { icon: MapPin, title: t('定位或收货地址'), detail: t('显示买家所在位置或收货地址') },
  ];
  const strategies = [
    { icon: Compass, title: t('按规则进店'), detail: t('系统自动为买家匹配门店，买家在该门店下单。') },
    { icon: Store, title: t('按指定门店访问'), detail: t('买家首次访问时直接进入指定门店。') },
    { icon: House, title: t('先进入品牌主页'), detail: t('买家选择自提、外卖、堂食或快递后，再匹配门店。') },
  ];
  const DisplayIcon = address ? MapPin : Store;
  const choices = (items: typeof displays, group: string, selected: number, change: (index: number) => void) =>
    items.map(({ icon: Icon, title, detail }, index) => (
      <label className="entry-choice" key={index}>
        <input type="radio" name={group} checked={index === selected} onChange={() => change(index)} />
        <span className="entry-symbol"><Icon size={21} /></span>
        <span><strong>{title}</strong><small>{detail}</small></span>
        <span className="entry-tick">{index === selected && <Check size={12} strokeWidth={3} />}</span>
      </label>
    ));

  return (
    <div className="entry-rules">
      <div className="entry-layout">
        <fieldset disabled={saving} className="entry-editor">
          <section className="entry-panel">
            <h3><span>01</span>{t('进店模式')}</h3>
            <p>{t('选择买家进入门店后，页面顶部显示的内容。')}</p>
            <div className="entry-displays" role="radiogroup" aria-label={t('顶部显示内容')}>
              {choices(displays, 'entry-display', Number(address), i => updateMode(i === 1, switchable))}
            </div>
            <div className="entry-toggle">
              <div><strong>{t('允许切换门店')}</strong><small>{t('买家可点击页面顶部，切换到其他门店下单。')}</small></div>
              <Switch aria-label={t('允许切换门店')} disabled={saving} checked={switchable} onChange={v => updateMode(address, v)} />
            </div>
          </section>
          <section className="entry-panel">
            <h3><span>02</span>{t('首次进店')}</h3>
            <p>{t('设置买家首次访问时如何选择门店。')}</p>
            <div className="entry-strategies" role="radiogroup" aria-label={t('首次进店')}>
              {choices(strategies, 'entry-strategy', form.firstEntry - 1, i => setForm({ ...form, firstEntry: i + 1 }))}
            </div>
            <div className="entry-toggle">
              <LocateFixed size={19} />
              <div><strong>{t('总部入口优先推荐最近门店')}</strong>
                <small>{t('买家通过总部二维码、链接或小程序搜索进入时，优先匹配同城配送范围内最近的门店。关闭后按下一条规则推荐。')}</small>
              </div>
              <Switch aria-label={t('总部入口优先推荐最近门店')} disabled={saving} checked={nearest}
                onChange={v => setForm({ ...form, closestStoreEnabled: v ? 1 : 0 })} />
            </div>
          </section>
        </fieldset>
        <aside className="entry-panel entry-preview">
          <h3><Smartphone size={19} />{t('买家端预览')}</h3>
          <div className="entry-scene">
            <div className="entry-phone" key={form.entryMode}>
              <div className="entry-status">9:41 <i /> <b>••• ▰</b></div>
              <div className="entry-location"><DisplayIcon size={18} />{address ? t('星河路 88 号') : t('星河广场店')}{switchable && <ChevronDown size={16} />}</div>
              <svg viewBox="0 0 280 148" aria-hidden="true">
                <rect width="280" height="148" fill="#e8eff7"/>
                <path d="M0 100L74 72L98 148H0M186 0H280V46L206 64Z" fill="#ccebdc"/>
                <path d="M-10 20Q85 30 104 63T290 134" fill="none" stroke="#bbdefa" strokeWidth="23"/>
                <path d="M-10 97L287 5M10 155L294 59M46 -5L101 158M174 -10L230 158M119 -5L173 158M0 52L290 107" stroke="white" fill="none" strokeWidth="8"/>
                <path d="M62 114L143 88L136 62" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 6" fill="none"/>
                <circle cx="62" cy="114" r="13" fill="currentColor" opacity=".18"/>
                <circle cx="62" cy="114" r="6" fill="currentColor" stroke="white" strokeWidth="3"/>
                <path d="M136 77Q110 53 110 41A26 26 0 1 1 162 41Q162 53 136 77" fill="currentColor" stroke="white" strokeWidth="3"/>
                <Store x="124" y="29" color="white" size={24} />
              </svg>
            </div>
            <small>{t('示例门店与地址仅供预览')}</small>
          </div>
          <dl aria-live="polite">
            <div><dt>{t('顶部显示')}</dt><dd>{displays[Number(address)].title}</dd></div>
            <div><dt>{t('切换门店')}</dt><dd>{switchable ? t('允许') : t('不允许')}</dd></div>
            <div><dt>{t('首次访问')}</dt><dd>{strategies[form.firstEntry - 1]?.title}</dd></div>
            <div><dt>{t('总部推荐')}</dt><dd>{nearest ? t('最近可配送门店') : t('跳过最近门店')}</dd></div>
          </dl>
        </aside>
      </div>
      <footer className="entry-panel">
        <span role="status">{dirty ? <Navigation size={15} /> : <CircleCheck size={16} />}{saving ? t('正在保存') : dirty ? t('有未保存的更改') : t('已保存')}</span>
        <Button icon={<RotateCcw size={15} />} disabled={!dirty || saving} onClick={() => setForm(saved)}>{t('撤销更改')}</Button>
        <Button theme="solid" disabled={!dirty} loading={saving} onClick={save}>{t('保存设置')}</Button>
      </footer>
    </div>
  );
}
