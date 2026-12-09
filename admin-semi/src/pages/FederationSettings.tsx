// 我方新增（万象互联 P1）：万象互联设置页（设置 → 商城设置 → 万象互联）。
import { useEffect, useState } from 'react';
import { Button, Card, Checkbox, Input, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import {
  cacheFederationSettings,
  normalizeFederationSettings,
  type FederationSettings as FederationSettingsValue,
} from '../federation';

/**
 * 万象互联设置（我方新增，原版无；原名「平台联邦」）：配置存后端 config `federationSettings`，
 * 后台读 GET /setting/config/federationSettings、写 POST /setting/config/saveFederationSettings
 * （整块保存）。本页不受总开关门控常驻——总开关关时正是从这里重新打开。
 * 保存 payload 必须带回 instanceUuid（从加载值原样回传，避免后端重生成）。
 *
 * 样式收敛（B 批）：本页未整页转 AutoConfigPage 引擎 def，而是 A1 式标记换壳
 * （保留全部状态/归一化/缓存逻辑逐字不动）。阻断点：load 与 save 都必须过
 * normalizeFederationSettings 白名单归一化（只留 6 个键、嵌套 capabilities/modules
 * 逐键布尔强转、未知键丢弃），且保存成功要用后端响应再归一化后回填并写本地缓存；
 * 引擎无 load/save 变换钩子（load 仅 {...defaults, ...result} 浅合并、save 提交
 * values 全量），复刻不了，硬转会改变 payload 键集与嵌套值类型。详见 notes。
 */
export default function FederationSettings() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<FederationSettingsValue>(() => normalizeFederationSettings(null));

  useEffect(() => {
    (async () => {
      try {
        const data = await apiGet<Record<string, any>>('/setting/config/federationSettings');
        setSettings(normalizeFederationSettings(data));
      } catch {
        Toast.error(t('加载万象互联设置失败'));
      } finally {
        setLoading(false);
      }
    })();
  }, [t]);

  const save = async () => {
    setSaving(true);
    try {
      const saved = await apiPost<Record<string, any>>('/setting/config/saveFederationSettings', settings);
      const next = normalizeFederationSettings(saved);
      setSettings(next);
      // 同步本地缓存，后台菜单门控刷新后即按新设置渲染
      cacheFederationSettings(next);
      Toast.success(t('保存成功，刷新页面后菜单按新设置显示'));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  const setCapability = (key: keyof FederationSettingsValue['capabilities'], value: boolean) =>
    setSettings((current) => ({ ...current, capabilities: { ...current.capabilities, [key]: value } }));
  const setModule = (key: keyof FederationSettingsValue['modules'], value: boolean) =>
    setSettings((current) => ({ ...current, modules: { ...current.modules, [key]: value } }));

  return (
    <Card className="auto-config-card" shadows="hover">
      <div className="auto-config-section">
        <h4>{t('总开关')}</h4>
        <div className="auto-config-field">
          <label>{settings.enabled ? t('已开启') : t('已关闭（默认）')}</label>
          <div className="auto-config-control">
            <Switch
              checked={settings.enabled}
              onChange={(checked) => setSettings((current) => ({ ...current, enabled: checked }))}
            />
            <p className="auto-config-field-help">
              {t('关闭时「组织」菜单下「万象互联」栏不出现，「商品流通」栏一并隐藏，/hub/* 接口后端返回 404；本设置页常驻不受影响。')}
            </p>
          </div>
        </div>
      </div>

      <div className="auto-config-section">
        <h4>{t('能力')}</h4>
        <div className="auto-config-field">
          <label>{t('对外供货（supplyOut）')}</label>
          <div className="auto-config-control">
            <Checkbox checked={settings.capabilities.supplyOut} onChange={(e) => setCapability('supplyOut', Boolean(e.target.checked))} />
            <p className="auto-config-field-help">{t('本实例向外提供商品/数据')}</p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('接入供货（supplyIn）')}</label>
          <div className="auto-config-control">
            <Checkbox checked={settings.capabilities.supplyIn} onChange={(e) => setCapability('supplyIn', Boolean(e.target.checked))} />
            <p className="auto-config-field-help">{t('本实例接入外部供货')}</p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('全联邦（federation）')}</label>
          <div className="auto-config-control">
            <Checkbox checked={settings.capabilities.federation} onChange={(e) => setCapability('federation', Boolean(e.target.checked))} />
            <p className="auto-config-field-help">{t('实例间配对连接与互通')}</p>
          </div>
        </div>
      </div>

      <div className="auto-config-section">
        <h4>{t('模块')}</h4>
        <div className="auto-config-field">
          <label>{t('商品模块')}</label>
          <div className="auto-config-control">
            <Checkbox checked={settings.modules.product} onChange={(e) => setModule('product', Boolean(e.target.checked))} />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('会员模块')}</label>
          <div className="auto-config-control">
            <Checkbox checked={settings.modules.member} onChange={(e) => setModule('member', Boolean(e.target.checked))} />
            <p className="auto-config-field-help">{t('P2 实现，本期仅开关')}</p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('订单模块')}</label>
          <div className="auto-config-control">
            <Checkbox checked={settings.modules.order} onChange={(e) => setModule('order', Boolean(e.target.checked))} />
          </div>
        </div>
      </div>

      <div className="auto-config-section">
        <h4>{t('本实例信息')}</h4>
        <div className="auto-config-field">
          <label>{t('实例 UUID（只读）')}</label>
          <div className="auto-config-control">
            <Input value={settings.instanceUuid} disabled placeholder={t('保存后由后端生成')} />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('实例名称')}</label>
          <div className="auto-config-control">
            <Input
              value={settings.instanceName}
              onChange={(value) => setSettings((current) => ({ ...current, instanceName: value }))}
              placeholder={t('如：华东中枢')}
            />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('对外地址')}</label>
          <div className="auto-config-control">
            <Input
              value={settings.instanceBaseUrl}
              onChange={(value) => setSettings((current) => ({ ...current, instanceBaseUrl: value }))}
              placeholder="https://example.com"
            />
          </div>
        </div>
      </div>

      <div className="auto-config-actions">
        <Button type="primary" theme="solid" loading={saving} onClick={save}>
          {t('保存')}
        </Button>
      </div>
    </Card>
  );
}
