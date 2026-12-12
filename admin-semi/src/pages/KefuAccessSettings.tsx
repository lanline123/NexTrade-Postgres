import { useEffect, useState } from 'react';
import { Button, Card, Input, InputNumber, Radio, RadioGroup, Switch, TextArea, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { TrialCard } from './AiShopDataTrial';

const { Text } = Typography;

/** 客服接入规则：对应旧版 im/accessSetting/Index.vue，接口 /im/shopKefuConfig/accessConfig/*。 */
export default function KefuAccessSettings() {
  const { t } = useI18n();
  const [formState, setFormState] = useState<Record<string, number>>({
    autoAccessMode: 0,
    returnCustomerAccess: 0,
  });
  const [aiForm, setAiForm] = useState<Record<string, unknown>>({
    enabled: false,
    mode: 'aiFirst',
    fallbackNoAgent: true,
    cooldownMinutes: 30,
    scope: 'shop',
    effectiveEnabled: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiGet<Record<string, number>>('/im/shopKefuConfig/accessConfig/detail')
      .then((result) => setFormState((current) => ({ ...current, ...(result || {}) })))
      .catch((error) => Toast.error({ content: error.message }))
      .finally(() => setLoading(false));
    apiGet<Record<string, unknown>>('/im/aiKefu/receptionConfig')
      .then((result) => setAiForm((current) => ({ ...current, ...(result || {}) })))
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await apiPost('/im/shopKefuConfig/accessConfig/save', formState);
      Toast.success({ content: t('操作成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const saveAi = async () => {
    try {
      await apiPost('/im/aiKefu/receptionConfig', aiForm);
      Toast.success({ content: t('操作成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    }
  };

  return (
    <Card className="auto-config-card" shadows="hover">
      <div className="auto-config-section">
        <h4>
          {t('接入规则')}
          <span className="auto-config-section-count">{t('{count} 项', { count: 2 })}</span>
        </h4>
        <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>
          {t('客服会话自动分配与回头客接入规则。')}
        </Text>
        <div className="auto-config-field">
          <label>{t('选择接入方式')}</label>
          <div className="auto-config-control">
            <RadioGroup
              value={formState.autoAccessMode}
              onChange={(event) => setFormState((c) => ({ ...c, autoAccessMode: Number(event.target.value) }))}
            >
              <Radio value={0}>{t('全部自动接入')}</Radio>
              <Radio value={1}>{t('全部手动接入')}</Radio>
            </RadioGroup>
            <p className="auto-config-field-help">
              {Number(formState.autoAccessMode) === 0
                ? t('客户发起会话时，自动分配给在线客服中接待数最少的客服')
                : t('客户发起会话进入待接入列表，由客服在工作台手动接入')}
            </p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('回头客接入')}</label>
          <div className="auto-config-control">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Switch
                checked={Number(formState.returnCustomerAccess) === 1}
                onChange={(next) => setFormState((c) => ({ ...c, returnCustomerAccess: next ? 1 : 0 }))}
              />
              <span>
                {Number(formState.returnCustomerAccess) === 1
                  ? t('已开启，上次接待客服在线时优先接入给上次接待客服')
                  : t('已关闭')}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="auto-config-actions">
        <Button theme="solid" type="primary" loading={saving} onClick={save}>
          {t('提交')}
        </Button>
      </div>

      <div className="auto-config-section">
        <h4>
          {t('AI 自动接待')}
          <span className="auto-config-section-count">
            {aiForm.scope === 'platform' ? t('平台级') : t('店铺级')}
          </span>
        </h4>
        <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>
          {t('买家进客服后由 AI 先接待还是人工先接；平台总开关关闭时店铺开启也不生效。存量人工会话在冷却时长内仍由人工接待，冷却到期后下一条消息转 AI。')}
        </Text>
        <div className="auto-config-field">
          <label>{t('开启 AI 接待')}</label>
          <div className="auto-config-control">
            <Switch
              checked={Boolean(aiForm.enabled)}
              onChange={(next) => setAiForm((c) => ({ ...c, enabled: next }))}
            />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('接待方式')}</label>
          <div className="auto-config-control">
            <RadioGroup
              value={String(aiForm.mode || 'aiFirst')}
              onChange={(event) => setAiForm((c) => ({ ...c, mode: String(event.target.value) }))}
            >
              <Radio value="aiFirst">{t('AI 优先')}</Radio>
              <Radio value="humanFirst">{t('人工优先')}</Radio>
              <Radio value="humanOnly">{t('仅人工')}</Radio>
            </RadioGroup>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('无人在线时 AI 兜底')}</label>
          <div className="auto-config-control">
            <Switch
              checked={Boolean(aiForm.fallbackNoAgent)}
              onChange={(next) => setAiForm((c) => ({ ...c, fallbackNoAgent: next }))}
            />
            <p className="auto-config-field-help">{t('仅人工优先时生效')}</p>
          </div>
        </div>
        <div className="auto-config-field" data-search-target="config:botName">
          <label>{t('AI 客服名称')}</label>
          <div className="auto-config-control">
            <Input
              value={String(aiForm.botName ?? '')}
              onChange={(v) => setAiForm((c) => ({ ...c, botName: v }))}
              placeholder={t('如：智能客服小幕')}
            />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('AI 客服头像')}</label>
          <div className="auto-config-control">
            <Input
              value={String(aiForm.botAvatar ?? '')}
              onChange={(v) => setAiForm((c) => ({ ...c, botAvatar: v }))}
              placeholder={t('头像图片 URL，留空用默认头像')}
            />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('欢迎语')}</label>
          <div className="auto-config-control">
            <TextArea
              value={String(aiForm.welcomeText ?? '')}
              onChange={(v) => setAiForm((c) => ({ ...c, welcomeText: v }))}
              rows={2}
              placeholder={t('买家进入客服时 AI 的第一句问候')}
            />
            <p className="auto-config-field-help">{t('常见问题取自 AI 知识库启用条目，在知识库页维护')}</p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('人工服务时间')}</label>
          <div className="auto-config-control">
            <Input
              value={String(aiForm.humanHours ?? '')}
              onChange={(v) => setAiForm((c) => ({ ...c, humanHours: v }))}
              placeholder={t('如：09:00-21:00')}
            />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('展示服务时间')}</label>
          <div className="auto-config-control">
            <Switch
              checked={aiForm.serviceTimeShow !== false}
              onChange={(next) => setAiForm((c) => ({ ...c, serviceTimeShow: next }))}
            />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('人工会话冷却（分钟）')}</label>
          <div className="auto-config-control">
            <InputNumber
              value={Number(aiForm.cooldownMinutes ?? 30)}
              min={0}
              max={1440}
              onChange={(value) => setAiForm((c) => ({ ...c, cooldownMinutes: Number(value || 0) }))}
            />
            <p className="auto-config-field-help">
              {t('存量人工会话无活动超过该时长后，买家下一条消息转 AI 接待；0 为立即接管')}
            </p>
          </div>
        </div>
      </div>
      <div className="auto-config-actions">
        <Button theme="solid" type="primary" onClick={saveAi}>
          {t('保存 AI 接待设置')}
        </Button>
      </div>
      <TrialCard settings={aiForm} />
    </Card>
  );
}
