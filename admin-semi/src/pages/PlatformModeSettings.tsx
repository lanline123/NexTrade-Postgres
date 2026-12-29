import { useEffect, useState } from 'react';
import { Button, Modal, Spin, Toast } from '@douyinfe/semi-ui';
import {
  ArrowRight, Check, CircleCheck, Info, Landmark, RotateCcw, ShieldCheck, Store, Wallet,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import EmptyState from '../framework/EmptyState';
import { useI18n } from '../i18n';
import {
  cachePlatformMode, normalizePlatformMode, type PlatformModeSettings as Settings,
} from '../platformMode';
import './PlatformModeSettings.css';

const groups = [
  {
    key: 'mode', title: '平台经营模式',
    hint: '切换不会删除业务数据，切回经营模式即可恢复经营入口。',
    options: [
      { value: 'operate', title: '经营模式', icon: Store,
        description: '平台可直接经营店铺，管理商品、处理订单并开展营销活动。' },
      { value: 'govern', title: '治理模式', icon: ShieldCheck,
        description: '商品、订单和营销仅可查看，隐藏批发、询价、代客下单、周期购和客服设置等入口。' },
    ],
  },
  {
    key: 'fundMode', title: '门店资金模式',
    hint: '以订单支付时的模式结算。已支付订单和已提交的提现单保持原规则，非门店商户、供应商和平台自营不受影响。',
    options: [
      { value: 'store_balance', title: '门店入账', icon: Wallet,
        description: '门店订单结算后，款项计入店铺余额，门店可自行申请提现。' },
      { value: 'headquarters', title: '总部统收', icon: Landmark,
        description: '新支付的门店订单由平台代收，款项不计入门店余额。门店可查看经营账单，不能新建提现申请。' },
    ],
  },
] as const;

export default function PlatformModeSettings() {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Settings>();
  const [draft, setDraft] = useState<Settings>();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setError('');
    apiGet<Settings>('/setting/config/platformModeSettings').then(data => {
      if (!active) return;
      const settings = normalizePlatformMode(data);
      setSaved(settings);
      setDraft(settings);
    }).catch(reason => {
      if (active) setError(reason.message || t('加载失败'));
    });
    return () => { active = false; };
  }, [attempt, t]);

  if (error) return <EmptyState variant="error" description={error} onAction={() => setAttempt(attempt + 1)} />;
  if (!saved || !draft) return <div className="settings-loading"><Spin /></div>;

  const changes = groups.filter(({ key }) => saved[key] !== draft[key]);
  const dirty = changes.length > 0;
  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await apiPost('/setting/config/savePlatformMode', draft);
      const next = { ...draft, version: draft.version + 1 };
      setSaved(next);
      setDraft(next);
      cachePlatformMode(next);
      window.dispatchEvent(new CustomEvent('admin-platform-mode-saved', { detail: next }));
      setConfirming(false);
      Toast.success(t('平台模式已保存'));
    } catch (reason) {
      Toast.error(reason instanceof Error ? reason.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="platform-mode">
      {groups.map(({ key, title, options, hint }) => (
        <section key={key} data-search-target={'config:' + key}>
          <h2>{t(title)}</h2>
          <div className="pm-choices" role="radiogroup" aria-label={t(title)}>
            {options.map(({ value, title: label, description, icon: Icon }) => (
              <label key={value} data-selected={draft[key] === value} className={'pm-' + value}>
                <input type="radio" name={key} value={value} checked={draft[key] === value}
                  disabled={saving} onChange={() => setDraft({ ...draft, [key]: value })} />
                <span className="pm-check" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>
                <span className="pm-icon" aria-hidden="true"><Icon size={30} strokeWidth={1.75} /></span>
                <strong>{t(label)}{saved[key] === value && <small>{t('当前生效')}</small>}</strong>
                <span className="pm-description">{t(description)}</span>
              </label>
            ))}
          </div>
          <p><Info size={16} />{t(hint)}</p>
        </section>
      ))}
      <footer>
        <span role="status">{dirty
          ? <>{t('待保存')} · {changes.map(group => t(group.options.find(o => o.value === draft[group.key])!.title)).join(' / ')}</>
          : <><CircleCheck size={17} />{t('当前配置已生效')}</>}</span>
        {dirty && <Button icon={<RotateCcw size={15} />} disabled={saving} onClick={() => setDraft(saved)}>{t('撤销修改')}</Button>}
        <Button theme="solid" disabled={!dirty} loading={saving} onClick={() => setConfirming(true)}>{t('保存设置')}</Button>
      </footer>
      <Modal visible={confirming} title={t('确认切换平台模式？')} width="min(460px, 94vw)"
        okText={t('确认切换')} cancelText={t('取消')} confirmLoading={saving}
        onCancel={() => { if (!saving) setConfirming(false); }} onOk={save}>
        {changes.map(({ key, options, title, hint }) => (
          <div key={key} className="pm-review">
            <strong>{t(title)}</strong>
            <div>{t(options.find(o => o.value === saved[key])!.title)} <ArrowRight size={16} />
              <b>{t(options.find(o => o.value === draft[key])!.title)}</b></div>
            {t(options.find(o => o.value === draft[key])!.description)} {t(hint)}
          </div>
        ))}
      </Modal>
    </div>
  );
}
