/**
 * 管理员双因素认证面板（原版有 · v6.0.1，对应 v6 admin
 * accountEditing/TwoFactor.vue）：绑定/解绑/备用码重新生成，
 * 以及管理员/会员双开关（默认关，关闭时验证操作人）。
 * 密钥与备用码只放内存，关闭弹窗即清空，不落本地存储。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  Banner,
  Button,
  Input,
  Modal,
  Radio,
  Space,
  Switch,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { useI18n } from '../i18n';
import {
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  getTwoFactorSwitches,
  regenerateBackupCodes,
  saveTwoFactorSwitches,
  setupTwoFactor,
  type TwoFactorCodeType,
  type TwoFactorSetup,
  type TwoFactorStatus,
  type TwoFactorSwitches,
} from '../twoFactor';

const { Text } = Typography;

export default function TwoFactorPanel() {
  const { t } = useI18n();
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [switches, setSwitches] = useState<TwoFactorSwitches | null>(null);
  const [loading, setLoading] = useState(true);

  // 绑定流程
  const [bindOpen, setBindOpen] = useState(false);
  const [bindPassword, setBindPassword] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [bindCode, setBindCode] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  // 备用码展示（生成/重新生成后仅此一次）
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  // 解绑 / 重新生成
  const [action, setAction] = useState<'disable' | 'regenerate' | null>(null);
  const [actionCode, setActionCode] = useState('');
  const [actionCodeType, setActionCodeType] = useState<TwoFactorCodeType>('totp');

  // 关闭开关验证
  const [pendingSwitch, setPendingSwitch] = useState<{
    adminTwoFactorEnabled?: number;
    userTwoFactorEnabled?: number;
  } | null>(null);
  const [switchCode, setSwitchCode] = useState('');
  const [switchPassword, setSwitchPassword] = useState('');

  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [nextStatus, nextSwitches] = await Promise.all([
        getTwoFactorStatus(),
        getTwoFactorSwitches(),
      ]);
      setStatus(nextStatus);
      setSwitches(nextSwitches);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载失败') });
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const closeBind = () => {
    setBindOpen(false);
    setBindPassword('');
    setSetup(null);
    setBindCode('');
    setShowSecret(false);
  };

  const startSetup = async () => {
    if (!bindPassword) {
      Toast.warning({ content: t('请输入登录密码') });
      return;
    }
    setSaving(true);
    try {
      setSetup(await setupTwoFactor(bindPassword));
      setBindPassword('');
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('获取二维码失败') });
    } finally {
      setSaving(false);
    }
  };

  const confirmEnable = async () => {
    if (!setup || !bindCode.trim()) {
      Toast.warning({ content: t('请输入 6 位动态码') });
      return;
    }
    setSaving(true);
    try {
      const codes = await enableTwoFactor(setup.setupToken, bindCode.trim());
      closeBind();
      setBackupCodes(codes);
      Toast.success({ content: t('两步验证已绑定') });
      void reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('绑定失败') });
    } finally {
      setSaving(false);
    }
  };

  const confirmAction = async () => {
    if (!action || !actionCode.trim()) {
      Toast.warning({ content: t('请输入验证码') });
      return;
    }
    setSaving(true);
    try {
      if (action === 'disable') {
        await disableTwoFactor(actionCode.trim(), actionCodeType);
        Toast.success({ content: t('两步验证已关闭') });
      } else {
        const codes = await regenerateBackupCodes(actionCode.trim());
        setBackupCodes(codes);
        Toast.success({ content: t('备用码已重新生成，旧备用码失效') });
      }
      setAction(null);
      setActionCode('');
      void reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setSaving(false);
    }
  };

  const applySwitches = async (
    next: { adminTwoFactorEnabled?: number; userTwoFactorEnabled?: number },
    verify?: { code?: string; password?: string },
  ) => {
    setSaving(true);
    try {
      const result = await saveTwoFactorSwitches({
        ...next,
        twoFactorCode: verify?.code,
        twoFactorCodeType: 'totp',
        password: verify?.password,
      });
      setSwitches(result);
      setPendingSwitch(null);
      setSwitchCode('');
      setSwitchPassword('');
      Toast.success({ content: t('设置已保存') });
      void reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const toggleSwitch = (key: 'adminTwoFactorEnabled' | 'userTwoFactorEnabled', checked: boolean) => {
    const next = { [key]: checked ? 1 : 0 };
    if (!checked) {
      // 关闭开关须验证操作人（已绑定验动态码，未绑定验登录密码）。
      setPendingSwitch(next);
      return;
    }
    void applySwitches(next);
  };

  if (loading && !status) {
    return <Text type="tertiary">{t('加载中…')}</Text>;
  }

  return (
    <div style={{ maxWidth: 720 }}>
      <Banner
        type="info"
        closeIcon={null}
        style={{ marginBottom: 16 }}
        description={t(
          '双因素认证为自愿绑定：开关开启且账号已绑定时，登录需再输入验证器动态码或备用码。开关默认关闭。',
        )}
      />

      <div style={{ marginBottom: 24 }}>
        <Text strong>{t('功能开关')}</Text>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
          <Switch
            checked={switches?.adminTwoFactorEnabled === 1}
            onChange={(checked) => toggleSwitch('adminTwoFactorEnabled', checked)}
          />
          <span>{t('管理员双因素验证')}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
          <Switch
            checked={switches?.userTwoFactorEnabled === 1}
            onChange={(checked) => toggleSwitch('userTwoFactorEnabled', checked)}
          />
          <span>{t('会员双因素验证')}</span>
        </div>
      </div>

      <div>
        <Text strong>{t('我的两步验证')}</Text>
        <div style={{ marginTop: 12 }}>
          {status?.bound ? (
            <Space>
              <Tag color="green">{t('已绑定')}</Tag>
              <Text type="tertiary">
                {t('剩余备用码 {count} 个', { count: status.backupCodeRemaining })}
              </Text>
            </Space>
          ) : (
            <Tag color="grey">{t('未绑定')}</Tag>
          )}
        </div>
        {!status?.featureEnabled && (
          <Text type="tertiary" size="small" style={{ display: 'block', marginTop: 8 }}>
            {t('管理员双因素验证开关未开启，开启后可绑定。')}
          </Text>
        )}
        <Space style={{ marginTop: 16 }}>
          {!status?.bound && (
            <Button
              theme="solid"
              type="primary"
              disabled={!status?.featureEnabled}
              onClick={() => setBindOpen(true)}
            >
              {t('绑定验证器')}
            </Button>
          )}
          {status?.bound && (
            <>
              <Button
                onClick={() => {
                  setAction('regenerate');
                  setActionCodeType('totp');
                }}
              >
                {t('重新生成备用码')}
              </Button>
              <Button
                type="danger"
                onClick={() => {
                  setAction('disable');
                  setActionCodeType('totp');
                }}
              >
                {t('关闭两步验证')}
              </Button>
            </>
          )}
        </Space>
      </div>

      <Modal
        title={t('绑定验证器')}
        visible={bindOpen}
        onCancel={closeBind}
        width={480}
        footer={
          setup ? (
            <Space>
              <Button onClick={closeBind}>{t('取消')}</Button>
              <Button theme="solid" type="primary" loading={saving} onClick={() => void confirmEnable()}>
                {t('确认绑定')}
              </Button>
            </Space>
          ) : (
            <Space>
              <Button onClick={closeBind}>{t('取消')}</Button>
              <Button theme="solid" type="primary" loading={saving} onClick={() => void startSetup()}>
                {t('下一步')}
              </Button>
            </Space>
          )
        }
      >
        {!setup ? (
          <div className="account-form">
            <label>{t('登录密码')}</label>
            <Input mode="password" value={bindPassword} onChange={setBindPassword} />
            <Text type="tertiary" size="small">
              {t('绑定前先确认本人身份。')}
            </Text>
          </div>
        ) : (
          <div style={{ textAlign: 'center' }}>
            {setup.qrCode ? (
              <img src={setup.qrCode} alt={t('绑定二维码')} width={220} height={220} />
            ) : null}
            <p>{t('使用验证器 App 扫描二维码，然后输入 6 位动态码。')}</p>
            {showSecret ? (
              <p>
                <code style={{ wordBreak: 'break-all' }}>{setup.secret}</code>
              </p>
            ) : (
              <Button theme="borderless" size="small" onClick={() => setShowSecret(true)}>
                {t('无法扫码？手动输入密钥')}
              </Button>
            )}
            <Input
              value={bindCode}
              onChange={setBindCode}
              placeholder={t('6 位动态码')}
              maxLength={6}
              style={{ marginTop: 12 }}
            />
          </div>
        )}
      </Modal>

      <Modal
        title={t('备用码')}
        visible={Boolean(backupCodes)}
        onCancel={() => setBackupCodes(null)}
        width={480}
        footer={
          <Button theme="solid" type="primary" onClick={() => setBackupCodes(null)}>
            {t('我已保存')}
          </Button>
        }
      >
        <Banner
          type="warning"
          closeIcon={null}
          style={{ marginBottom: 12 }}
          description={t('备用码仅显示这一次，每个只能使用一次，请妥善保存。')}
        />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {(backupCodes || []).map((code) => (
            <code key={code} style={{ padding: 8, background: 'var(--semi-color-fill-0)', borderRadius: 4 }}>
              {code}
            </code>
          ))}
        </div>
      </Modal>

      <Modal
        title={action === 'disable' ? t('关闭两步验证') : t('重新生成备用码')}
        visible={Boolean(action)}
        onCancel={() => setAction(null)}
        width={420}
        footer={
          <Space>
            <Button onClick={() => setAction(null)}>{t('取消')}</Button>
            <Button theme="solid" type="primary" loading={saving} onClick={() => void confirmAction()}>
              {t('确认')}
            </Button>
          </Space>
        }
      >
        {action === 'disable' && (
          <Radio.Group
            value={actionCodeType}
            onChange={(event) => setActionCodeType(event.target.value as TwoFactorCodeType)}
            style={{ marginBottom: 12 }}
          >
            <Radio value="totp">{t('动态码')}</Radio>
            <Radio value="backup">{t('备用码')}</Radio>
          </Radio.Group>
        )}
        <Input
          value={actionCode}
          onChange={setActionCode}
          placeholder={actionCodeType === 'totp' ? t('6 位动态码') : t('备用码（XXXXX-XXXXX）')}
          maxLength={actionCodeType === 'totp' ? 6 : 11}
        />
      </Modal>

      <Modal
        title={t('关闭双因素验证开关')}
        visible={Boolean(pendingSwitch)}
        onCancel={() => setPendingSwitch(null)}
        width={420}
        footer={
          <Space>
            <Button onClick={() => setPendingSwitch(null)}>{t('取消')}</Button>
            <Button
              theme="solid"
              type="primary"
              loading={saving}
              onClick={() =>
                pendingSwitch &&
                void applySwitches(pendingSwitch, {
                  code: switchCode.trim() || undefined,
                  password: switchPassword || undefined,
                })
              }
            >
              {t('确认关闭')}
            </Button>
          </Space>
        }
      >
        {status?.bound ? (
          <div className="account-form">
            <label>{t('动态码')}</label>
            <Input value={switchCode} onChange={setSwitchCode} maxLength={6} placeholder={t('6 位动态码')} />
          </div>
        ) : (
          <div className="account-form">
            <label>{t('登录密码')}</label>
            <Input mode="password" value={switchPassword} onChange={setSwitchPassword} />
          </div>
        )}
        <Text type="tertiary" size="small">
          {t('关闭后已绑定账号登录时不再要求第二步验证。')}
        </Text>
      </Modal>
    </div>
  );
}
