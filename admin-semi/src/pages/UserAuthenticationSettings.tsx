import { useEffect, useState } from 'react';
import { Button, Card, Input, Radio, RadioGroup, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

const { Text } = Typography;

/** 认证设置：对应旧版 setting/config/base/src/AuthenticationSettings.vue，接口 /setting/config/authSettings + saveAuth。
 * 旧版已注释下线的字段（state 仍透传）：isEnquiry 是否开启询价功能、bulkPurchase 商品规格显示批量采购。 */
export default function UserAuthenticationSettings() {
  const { t } = useI18n();
  const [formState, setFormState] = useState<Record<string, any>>({
    closeAuth: 0,
    type: 0,
    isIdentity: 0,
    isLogin: 0,
    smsNote: 0,
    tips: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiGet<Record<string, any>>('/setting/config/authSettings')
      .then((result) => setFormState((current) => ({ ...current, ...(result || {}) })))
      .catch((error) => Toast.error({ content: error.message }))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await apiPost('/setting/config/saveAuth', formState);
      Toast.success({ content: t('修改成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const authClosed = Number(formState.closeAuth) === 0;

  return (
    <Card className="auto-config-card" shadows="hover">
      <div className="auto-config-section">
        <h4>
          {t('会员认证设置')}
          <span className="auto-config-section-count">{t('{count} 项', { count: 6 })}</span>
        </h4>
        <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>
          {t('会员实名认证、认证类型与审核规则。')}
        </Text>
        <div className="auto-config-field">
          <label>{t('会员认证')}</label>
          <div className="auto-config-control">
            <RadioGroup
              value={formState.closeAuth}
              onChange={(event) => setFormState((c) => ({ ...c, closeAuth: Number(event.target.value) }))}
            >
              <Radio value={0}>{t('关闭')}</Radio>
              <Radio value={1}>{t('开启')}</Radio>
            </RadioGroup>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('认证类型')}</label>
          <div className="auto-config-control">
            <RadioGroup
              value={formState.type}
              disabled={authClosed}
              onChange={(event) => setFormState((c) => ({ ...c, type: Number(event.target.value) }))}
            >
              <Radio value={1}>{t('企业认证')}</Radio>
              <Radio value={0}>{t('个人认证 + 企业认证')}</Radio>
            </RadioGroup>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('是否实名后才能查看价格')}</label>
          <div className="auto-config-control">
            <RadioGroup
              value={formState.isIdentity}
              disabled={authClosed}
              onChange={(event) => setFormState((c) => ({ ...c, isIdentity: Number(event.target.value) }))}
            >
              <Radio value={1}>{t('开启')}</Radio>
              <Radio value={0}>{t('关闭')}</Radio>
            </RadioGroup>
            <p className="auto-config-field-help">
              {t('开启后，前台商城的商品价格需要用户实名认证之后才能查看。')}
            </p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('是否登录后才能查看价格')}</label>
          <div className="auto-config-control">
            <RadioGroup
              value={formState.isLogin}
              onChange={(event) => setFormState((c) => ({ ...c, isLogin: Number(event.target.value) }))}
            >
              <Radio value={1}>{t('开启')}</Radio>
              <Radio value={0}>{t('关闭')}</Radio>
            </RadioGroup>
            <p className="auto-config-field-help">
              {t('开启后，前台商城的商品价格需要用户登录之后才能查看，无需实名认证。此开关只影响查看，购买拦截只跟随实名开关。')}
            </p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('是否短信通知')}</label>
          <div className="auto-config-control">
            <RadioGroup
              value={formState.smsNote}
              onChange={(event) => setFormState((c) => ({ ...c, smsNote: Number(event.target.value) }))}
            >
              <Radio value={1}>{t('开启')}</Radio>
              <Radio value={0}>{t('关闭')}</Radio>
            </RadioGroup>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('审核周期')}</label>
          <div className="auto-config-control">
            <Input
              style={{ maxWidth: 260 }}
              value={formState.tips ?? ''}
              onChange={(next) => setFormState((c) => ({ ...c, tips: next }))}
            />
          </div>
        </div>
      </div>

      <div className="auto-config-actions">
        <Button theme="solid" type="primary" loading={saving} onClick={save}>
          {t('提交')}
        </Button>
      </div>
    </Card>
  );
}
