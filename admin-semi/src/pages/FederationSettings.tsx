import { useEffect, useState } from 'react';
import { Button, Input, Spin, Toast } from '@douyinfe/semi-ui';
import {
  ArrowDownLeft, ArrowUpRight, Check, CircleAlert, Copy, Globe, Network,
  Package, ReceiptText, RotateCcw, Server, Users, Waypoints,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import {
  cacheFederationSettings,
  normalizeFederationSettings,
  type FederationSettings as Settings,
} from '../federation';
import './FederationSettings.css';

const groups = [
  {
    key: 'capabilities', title: '互联能力',
    rows: [
      ['supplyOut', ArrowUpRight, '对外供货', '向其他实例提供商品和数据'],
      ['supplyIn', ArrowDownLeft, '接入供货', '从其他实例引入商品'],
      ['federation', Waypoints, '全联邦', '与其他实例配对并建立双向连接'],
    ],
  },
  {
    key: 'modules', title: '业务模块',
    rows: [
      ['product', Package, '商品模块', '支持跨实例商品流通'],
      ['member', Users, '会员模块', '目前仅保存设置，会员互通暂未开放'],
      ['order', ReceiptText, '订单模块', '支持跨实例订单协作'],
    ],
  },
] as const;

export default function FederationSettings() {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Settings>();
  const [settings, setSettings] = useState(() => normalizeFederationSettings(null));

  useEffect(() => {
    let active = true;
    apiGet<Settings>('/setting/config/federationSettings').then(data => {
      if (!active) return;
      const next = normalizeFederationSettings(data);
      setSaved(next);
      setSettings(next);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [attempt]);

  if (failed) return (
    <div className="fed-message" role="alert">
      <CircleAlert size={18} /> {t('加载万象互联设置失败')}
      <Button onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>{t('重新加载')}</Button>
    </div>
  );
  if (!saved) return <div className="fed-message"><Spin size="large" /></div>;

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const address = settings.instanceBaseUrl.trim();
  const invalid = address !== saved.instanceBaseUrl && !!address &&
    (!/^https?:\/\//i.test(address) || !URL.canParse(address));

  const save = async () => {
    if (!dirty || saving || invalid) return;
    setSaving(true);
    try {
      // 整块保存时必须原样带回 instanceUuid，并以服务端清洗后的结果为准。
      const response = await apiPost<Settings>('/setting/config/saveFederationSettings', settings);
      const next = normalizeFederationSettings(response);
      setSettings(next);
      setSaved(next);
      cacheFederationSettings(next);
      Toast.success(t('保存成功，刷新页面后菜单按新设置显示'));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(settings.instanceUuid);
      Toast.success(t('已复制实例 UUID'));
    } catch {
      Toast.error(t('复制失败，请选中 UUID 手动复制'));
    }
  };

  return (
    <div className="fed-settings">
      <section className="fed-panel fed-header">
        <div className="fed-brand"><Network size={26} /></div>
        <div>
          <h2>{t('互联总开关')}</h2>
          <p>{settings.enabled
            ? t('保存后，组织菜单将按以下配置显示互联与商品流通功能。')
            : t('关闭后将隐藏万象互联和商品流通菜单，停用 /hub/* 接口。可提前配置下方选项。')}</p>
        </div>
        <button type="button" className="fed-master" role="switch" aria-label={t('万象互联总开关')}
          aria-checked={settings.enabled} disabled={saving}
          onClick={() => setSettings({ ...settings, enabled: !settings.enabled })}>
          {settings.enabled ? t('已开启') : t('已关闭')}<span className="fed-toggle" />
        </button>
      </section>

      <div className="fed-groups">
        {groups.map(group => {
          const values: Record<string, boolean> = { ...settings[group.key] };
          return (
            <section className="fed-panel fed-group" key={group.key}>
              <h3>{t(group.title)}<small>{Object.values(values).filter(Boolean).length} / {group.rows.length}</small></h3>
              {group.rows.map(([key, Icon, label, help]) => (
                <button key={key} type="button" className="fed-row" role="switch"
                  aria-checked={values[key]} aria-label={t(label)} aria-describedby={'fed-' + key}
                  disabled={saving} onClick={() => setSettings({
                    ...settings, [group.key]: { ...values, [key]: !values[key] },
                  })}>
                  <span className="fed-icon"><Icon size={19} /></span>
                  <span>{t(label)}<span className="fed-help" id={'fed-' + key}>{t(help)}</span></span>
                  <span className="fed-toggle" />
                </button>
              ))}
            </section>
          );
        })}
      </div>

      <section className="fed-panel fed-instance">
        <h3><Server size={17} />{t('本实例信息')}</h3>
        <div className="fed-fields">
          <div>
            <label htmlFor="fed-name">{t('实例名称')}</label>
            <Input id="fed-name" value={settings.instanceName} disabled={saving} maxLength={100}
              onChange={instanceName => setSettings({ ...settings, instanceName })}
              placeholder={t('如：华东中枢')} />
          </div>
          <div>
            <label htmlFor="fed-url">{t('对外地址')}</label>
            <Input id="fed-url" value={settings.instanceBaseUrl} disabled={saving} prefix={<Globe className="fed-globe" size={15} />}
              onChange={instanceBaseUrl => setSettings({ ...settings, instanceBaseUrl })}
              validateStatus={invalid ? 'error' : 'default'} placeholder="https://example.com" />
            {invalid && <p role="alert">{t('请输入以 http:// 或 https:// 开头的完整地址')}</p>}
          </div>
          <div>
            <label htmlFor="fed-uuid">{t('实例 UUID（只读）')}</label>
            <Input id="fed-uuid" readOnly value={settings.instanceUuid} placeholder={t('首次开启并保存后自动生成')}
              suffix={settings.instanceUuid && <Button aria-label={t('复制实例 UUID')} theme="borderless"
                icon={<Copy size={15} />} onClick={copyId} />} />
          </div>
        </div>
      </section>

      <div className="fed-panel fed-actions">
        <span role="status">{dirty
          ? <><CircleAlert size={16} />{t('有未保存的修改')}</>
          : <><Check size={16} />{t('已同步')}</>}</span>
        <Button theme="borderless" type="tertiary" disabled={!dirty || saving}
          icon={<RotateCcw size={15} />} onClick={() => setSettings(saved)}>{t('撤销修改')}</Button>
        <Button type="primary" theme="solid" disabled={!dirty || invalid} loading={saving} onClick={save}>
          {t('保存设置')}
        </Button>
      </div>
    </div>
  );
}
