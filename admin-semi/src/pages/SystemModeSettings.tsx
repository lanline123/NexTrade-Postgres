import { useEffect, useState } from 'react';
import { Button, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { Check, Gift, Layers3, Minus, ShieldCheck, Store, UserRound } from 'lucide-react';
import { configHelp } from '../config/configHelp';
import { useI18n } from '../i18n';
import { apiGet, apiPost } from '../api';
import { cacheSystemMode, normalizeSystemMode, type SystemMode } from '../systemMode';
import './SystemModeSettings.css';

const modes = [
  { value: 'all', label: '全功能', icon: Layers3, desc: '同时经营商城和礼品卡，开放全部入口。' },
  { value: 'giftcard', label: '礼品卡系统', icon: Gift, desc: '突出购卡与兑换，收起常规营销入口。' },
  { value: 'mall', label: '商城系统', icon: Store, desc: '保留商城营销，收起礼品卡相关入口。' },
] as const;

const features = [
  { title: '秒杀、拼团、优惠券', hidden: 'giftcard' },
  { title: '购卡、兑换、我的礼品卡', hidden: 'mall' },
  { title: '结算页礼品卡抵扣区', hidden: 'mall' },
  { title: '后台礼品卡管理菜单', hidden: 'mall' },
];

function GuestCheckout() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    apiGet<{ isGuestCheckout: number }>('/setting/config/orderSettings').then(data => {
      if (!active) return;
      if (data?.isGuestCheckout == null) setFailed(true);
      else setEnabled(Number(data.isGuestCheckout) === 1);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [retry]);

  const toggle = async (next: boolean) => {
    if (saving || enabled === null) return;
    setSaving(true);
    try {
      await apiPost('/setting/config/saveOrder', { isGuestCheckout: Number(next) });
      setEnabled(next);
      Toast.success(t(next ? '已允许游客下单' : '已关闭游客下单'));
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="sysmode-guest" data-search-target="config:isGuestCheckout">
      <div className="sysmode-guest-title">
        <UserRound size={20} aria-hidden />
        <h2>{t('允许游客下单')}</h2>
        {failed ? <Button size="small" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>{t('加载失败，点击重试')}</Button> :
          <Switch aria-label={t('允许游客下单')} checked={enabled === true} loading={enabled === null || saving}
            disabled={enabled === null || saving} onChange={toggle} />}
      </div>
      <p>{t(configHelp.systemMode.isGuestCheckout)}</p>
    </section>
  );
}

export default function SystemModeSettings() {
  const { t } = useI18n();
  const [saved, setSaved] = useState<SystemMode | null>(null);
  const [mode, setMode] = useState<SystemMode>('all');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    apiGet('/setting/config/systemModeSettings').then(data => {
      if (!active) return;
      const current = normalizeSystemMode(data);
      setMode(current);
      setSaved(current);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [retry]);

  const save = async () => {
    setSaving(true);
    try {
      await apiPost('/setting/config/saveSystemMode', { mode });
      cacheSystemMode(mode);
      setSaved(mode);
      Toast.success(t('保存成功，刷新页面后后台菜单将更新'));
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  if (failed) return <Button onClick={() => { setFailed(false); setRetry(n => n + 1); }}>{t('加载失败，点击重试')}</Button>;
  if (!saved) return <Spin size="large" />;
  const dirty = mode !== saved;
  const label = (value: SystemMode) => t(modes.find(m => m.value === value)!.label);
  return (
    <div className="sysmode">
      <section>
        <header>
          <h2>{t('选择经营模式')}</h2>
          <span aria-live="polite">{t('当前生效')} · {label(saved)}</span>
        </header>
        <div className="sysmode-options" role="radiogroup" aria-label={t('系统模式')} data-search-target="config:mode">
          {modes.map(({ value, label, icon: Icon, desc }) => (
            <label key={value} className={`sysmode-${value}`} data-selected={mode === value}>
              <input type="radio" name="system-mode" checked={mode === value} disabled={saving} onChange={() => setMode(value)} />
              <i><Icon size={28} strokeWidth={1.8} /></i>
              <strong>{t(label)}{value === 'all' && <small>{t('默认')}</small>}</strong>
              <span>{t(desc)}</span>
            </label>
          ))}
        </div>
        <footer>
          <span aria-live="polite">{dirty ? t('待切换至') + '「' + label(mode) + '」' : t('选择模式后，保存即可生效')}</span>
          {dirty && <Button disabled={saving} onClick={() => setMode(saved)}>{t('取消修改')}</Button>}
          <Button theme="solid" disabled={!dirty} loading={saving} onClick={save}>{t('保存模式')}</Button>
        </footer>
      </section>
      <GuestCheckout />
      <section>
        <h2>{t('功能入口对照')}</h2>
        <table>
          <thead><tr><th scope="col">{t('功能入口')}</th>{modes.map(m => (
            <th scope="col" key={m.value} data-active={mode === m.value}>{t(m.label)}</th>
          ))}</tr></thead>
          <tbody>{features.map(row => (
            <tr key={row.title}>
              <th scope="row">{t(row.title)}</th>
              {modes.map(m => (
                <td key={m.value} data-active={mode === m.value}>
                  {m.value === row.hidden ? <span><Minus size={15}/>{t('收起')}</span> :
                    <span className="sysmode-on"><Check size={16}/>{t('显示')}</span>}
                </td>
              ))}
            </tr>
          ))}</tbody>
        </table>
        <p><ShieldCheck size={18}/>{t('切换模式只改变入口和菜单的显示，不会删除订单或已发放的礼品卡。切回全功能即可恢复全部入口。')}</p>
      </section>
    </div>
  );
}
