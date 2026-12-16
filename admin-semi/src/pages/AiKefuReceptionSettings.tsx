import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, Input, InputNumber, Radio, RadioGroup, Spin, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './NewMenuPages.css';

type Config = Record<string, any>;

const READONLY_KEYS = [
  'platformAvailable', 'platformUnavailableReason', 'tigChart', 'inherited', 'shopName',
  'knowledgeCount', 'shopDataEnabledCount', 'faqs', 'serviceTimeHours',
];
const CHANNELS: Array<{ value: string; label: string }> = [
  { value: 'h5', label: 'H5' },
  { value: 'miniProgram', label: '微信小程序' },
  { value: 'app', label: 'App' },
  { value: 'pc', label: '电脑端' },
];
const DEFAULTS: Config = {
  platformAvailable: true, platformUnavailableReason: '', enabled: 0, receptionMode: 'humanFirst',
  fallbackNoAgent: 1, fallbackQueue: 0, fallbackQueueMinutes: 10,
  channels: ['h5', 'miniProgram', 'app', 'pc'], knowledgeCount: 0, shopDataEnabledCount: 0,
  queryOrder: 1, queryAftersale: 1, queryAssets: 1, queryRank: 1,
  agentCancelOrder: 0, agentRefund: 0, missHandoffTimes: 2, emotionEnabled: 1,
  handoffKeywords: [], aiName: '小T', aiAvatar: '', greeting: '', welcomeText: '',
  faqMode: 'auto', faqIds: [], faqs: [], quickEntries: [], serviceTimeEnabled: 0, serviceTimeHours: '',
  assistSuggestEnabled: 1, assistSaveKnowledgeEnabled: 1, buyerDailyLimit: 100, conversationLimit: 50,
};

/** 客服 › 智能客服 › 接待设置（原版 views/im/aiKefu/reception/Index.vue）。 */
export default function AiKefuReceptionSettings() {
  const { t } = useI18n();
  const [form, setForm] = useState<Config>(DEFAULTS);
  const [keywordsText, setKeywordsText] = useState('');
  const [faqText, setFaqText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const patch = (next: Config) => setForm((current) => ({ ...current, ...next }));
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await apiGet<Config>('/im/aiKefu/config/detail');
      const next = { ...DEFAULTS, ...(data || {}) };
      if (!Array.isArray(next.channels)) next.channels = [];
      if (!Array.isArray(next.handoffKeywords)) next.handoffKeywords = [];
      if (!Array.isArray(next.faqIds)) next.faqIds = [];
      if (!Array.isArray(next.quickEntries)) next.quickEntries = [];
      setForm(next);
      setKeywordsText(next.handoffKeywords.join('，'));
      setFaqText(next.faqIds.join(','));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : t('接待设置加载失败'));
    } finally {
      setLoading(false);
    }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const toggleChannel = (value: string, checked: boolean) => {
    const current: string[] = Array.isArray(form.channels) ? form.channels : [];
    patch({ channels: checked ? Array.from(new Set([...current, value])) : current.filter((item) => item !== value) });
  };
  const boolField = (key: string, label: string, help?: string) => (
    <div className="new-page-field">
      <label>{t(label)}</label>
      <div className="new-page-field-body">
        <Switch checked={Number(form[key]) === 1} onChange={(checked) => patch({ [key]: checked ? 1 : 0 })} />
        {help ? <div className="new-page-muted" style={{ marginTop: 4 }}>{t(help)}</div> : null}
      </div>
    </div>
  );
  const checkField = (key: string, options: Array<{ value: string; label: string }>, help?: string) => (
    <div className="new-page-field">
      <label>{t(options.length > 1 && key === 'channels' ? '生效渠道' : key.startsWith('query') ? '查询范围' : '代办事项')}</label>
      <div className="new-page-field-body">
        <div className="new-page-check-group">
          {options.map((option) => (
            <Checkbox
              key={option.value}
              checked={key === 'channels' ? (form.channels || []).includes(option.value) : Number(form[key]) === 1}
              onChange={(event) =>
                key === 'channels'
                  ? toggleChannel(option.value, Boolean(event.target.checked))
                  : patch({ [key]: event.target.checked ? 1 : 0 })
              }
            >
              {t(option.label)}
            </Checkbox>
          ))}
        </div>
        {help ? <div className="new-page-muted" style={{ marginTop: 4 }}>{t(help)}</div> : null}
      </div>
    </div>
  );

  const save = async () => {
    if (saving) return;
    if (Number(form.enabled) === 1 && !String(form.aiName || '').trim()) {
      Toast.warning({ content: t('请输入昵称') });
      return;
    }
    const keywords = Array.from(new Set(keywordsText.split(/[,，、\n\r]+/).map((item) => item.trim()).filter(Boolean)));
    if (keywords.length > 20) {
      Toast.warning({ content: t('转人工关键词最多 20 个') });
      return;
    }
    if (Number(form.buyerDailyLimit) <= 0 || Number(form.conversationLimit) <= 0) {
      Toast.warning({ content: t('接待上限必须大于 0') });
      return;
    }
    const faqIds = Array.from(new Set(faqText.split(/[,，\s]+/).map((item) => Number(item)).filter((item) => Number.isInteger(item) && item > 0)));
    if (faqIds.length > 5) {
      Toast.warning({ content: t('指定的问答最多 5 个') });
      return;
    }
    const payload: Config = { ...form, handoffKeywords: keywords, faqIds };
    READONLY_KEYS.forEach((key) => delete payload[key]);
    setSaving(true);
    try {
      const result = await apiPost<Config>('/im/aiKefu/config/save', payload);
      if (result && typeof result === 'object') {
        setForm({ ...DEFAULTS, ...result });
        setKeywordsText(Array.isArray(result.handoffKeywords) ? result.handoffKeywords.join('，') : keywords.join('，'));
        setFaqText(Array.isArray(result.faqIds) ? result.faqIds.join(',') : faqIds.join(','));
      }
      Toast.success({ content: t('操作成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="new-page-card"><Spin spinning /></div>;
  if (loadError) {
    return (
      <div className="new-page-card">
        <div style={{ marginBottom: 12 }}>{t('接待设置加载失败')}：{loadError}</div>
        <Button onClick={() => void load()}>{t('重新加载')}</Button>
      </div>
    );
  }

  const platformReason = form.platformUnavailableReason === 'notConfigured'
    ? '平台还没有接入 AI 模型，暂时不能开启。请联系平台在“设置 › AI 设置 › 模型与功能”完成接入。'
    : form.platformUnavailableReason === 'testFailed'
      ? '平台 AI 模型测试失败，暂时不能开启，请联系平台处理。'
      : form.platformUnavailableReason === 'featureOff'
        ? '平台已关闭客服回复功能，暂时不能开启。'
        : '';

  return (
    <div className="new-page">
      <div className="new-page-card">
        <h3>{t('AI 接待')}</h3>
        {!form.platformAvailable ? <div className="new-page-muted" style={{ color: '#d46b08', marginBottom: 12 }}>{t(platformReason)}</div> : null}
        {boolField('enabled', '开启 AI 接待', '开启后，买家咨询按下面的接待方式由智能客服接待')}
        <div className="new-page-field">
          <label>{t('接待方式')}</label>
          <div className="new-page-field-body">
            <RadioGroup value={String(form.receptionMode || 'humanFirst')} onChange={(event) => patch({ receptionMode: String(event.target.value) })}>
              <Radio value="humanFirst">{t('人工优先，AI 兜底（推荐）')}</Radio>
              <Radio value="aiFirst">{t('AI 先接待')}</Radio>
            </RadioGroup>
            <div className="new-page-muted" style={{ marginTop: 4 }}>
              {form.receptionMode === 'aiFirst' ? t('新咨询先由智能客服接待，答不上或买家要求时转人工') : t('有客服在线照常分配；没人在线或排队太久时由智能客服接待')}
            </div>
          </div>
        </div>
        {form.receptionMode === 'humanFirst' ? (
          <>
            <div className="new-page-field">
              <label>{t('兜底时机')}</label>
              <div className="new-page-field-body">
                <div className="new-page-check-group">
                  <Checkbox checked={Number(form.fallbackNoAgent) === 1} onChange={(e) => patch({ fallbackNoAgent: e.target.checked ? 1 : 0 })}>{t('没有客服在线时')}</Checkbox>
                  <Checkbox checked={Number(form.fallbackQueue) === 1} onChange={(e) => patch({ fallbackQueue: e.target.checked ? 1 : 0 })}>{t('排队超过')}</Checkbox>
                  <InputNumber value={Number(form.fallbackQueueMinutes || 10)} min={1} max={30} disabled={Number(form.fallbackQueue) !== 1} onChange={(v) => patch({ fallbackQueueMinutes: Number(v || 1) })} />
                  <span>{t('分钟')}</span>
                </div>
                <div className="new-page-muted" style={{ marginTop: 4 }}>{t('排队时长 1～30 分钟')}</div>
              </div>
            </div>
            <div className="new-page-field">
              <label>{t('转人工后')}</label>
              <div className="new-page-field-body new-page-muted">{t('按接入规则排队，分给在线客服；没人在线时买家可以留言')}</div>
            </div>
          </>
        ) : null}
        <div className="new-page-field">
          <label>{t('人工接入')}</label>
          <div className="new-page-field-body new-page-muted">{t('客服在工作台和商家 App 的“AI 接待中”随时接入，接入后智能客服停止回复')}</div>
        </div>
        {checkField('channels', CHANNELS)}
      </div>

      <div className="new-page-card">
        <h3>{t('回答与查询')}</h3>
        <div className="new-page-field">
          <label>{t('回答依据')}</label>
          <div className="new-page-field-body">
            <div>{t('问答 {n} 条', { n: Number(form.knowledgeCount || 0) })}　<Button theme="borderless" size="small" style={{ padding: 0 }} onClick={() => window.dispatchEvent(new CustomEvent('admin-navigate', { detail: { page: 'aiKnowledgeList' } }))}>{t('去维护')}</Button></div>
            <div>{t('店铺资料 自动读取 {n} 类', { n: Number(form.shopDataEnabledCount || 0) })}</div>
            <div className="new-page-muted">{t('先找问答，没有再读店铺资料；都没有就告诉买家答不上，不编')}</div>
          </div>
        </div>
        {checkField('query', [
          { value: 'queryOrder', label: '订单与物流' },
          { value: 'queryAftersale', label: '售后进度' },
          { value: 'queryAssets', label: '优惠券、积分与余额' },
          { value: 'queryRank', label: '会员等级' },
        ], '只查当前买家本人在本店近 90 天的数据；没勾的问到时转人工')}
        {checkField('agent', [
          { value: 'agentCancelOrder', label: '取消待付款订单' },
          { value: 'agentRefund', label: '申请退款（未发货）' },
        ], '勾了：买家在聊天里确认后提交，照常走售后审核；不勾：只给入口，买家自己办')}
      </div>

      <div className="new-page-card">
        <h3>{t('转人工')}</h3>
        <div className="new-page-field">
          <label>{t('固定转接')}</label>
          <div className="new-page-field-body new-page-muted">{t('买家要求转人工；退款、补偿、改价、改地址等要人工确认的事；回答没通过内容安全检查')}</div>
        </div>
        <div className="new-page-field">
          <label>{t('答不上时')}</label>
          <div className="new-page-field-body">连续答不上 <InputNumber value={Number(form.missHandoffTimes || 1)} min={1} max={20} onChange={(v) => patch({ missHandoffTimes: Number(v || 1) })} /> 次转人工</div>
        </div>
        {boolField('emotionEnabled', '情绪识别', '买家明显不满时先安抚，并给“转人工”按钮；情绪激烈时直接转')}
        <div className="new-page-field">
          <label>{t('关键词')}</label>
          <div className="new-page-field-body">
            <Input value={keywordsText} onChange={setKeywordsText} placeholder={t('多个关键词用逗号分隔')} />
            <div className="new-page-muted" style={{ marginTop: 4 }}>{t('买家消息含这些词时直接转人工，最多 20 个')}</div>
          </div>
        </div>
        <div className="new-page-field">
          <label>{t('没人在线时')}</label>
          <div className="new-page-field-body new-page-muted">{t('告诉买家客服上线后回复；买家可以留言，也可以继续问智能客服')}</div>
        </div>
      </div>

      <div className="new-page-card">
        <h3>{t('形象与开场')}</h3>
        <div className="new-page-field">
          <label>{t('昵称')}</label>
          <div className="new-page-field-body"><Input value={String(form.aiName || '')} maxLength={8} onChange={(value) => patch({ aiName: value })} /></div>
        </div>
        <div className="new-page-field">
          <label>{t('头像')}</label>
          <div className="new-page-field-body"><Input value={String(form.aiAvatar || '')} onChange={(value) => patch({ aiAvatar: value })} placeholder={t('头像图片 URL，留空使用默认头像')} /></div>
        </div>
        <div className="new-page-field">
          <label>{t('开场问候')}</label>
          <div className="new-page-field-body"><Input value={String(form.greeting || '')} maxLength={30} onChange={(value) => patch({ greeting: value })} placeholder={t('支持 {店铺名称} 等变量')} /></div>
        </div>
        <div className="new-page-field">
          <label>{t('欢迎语')}</label>
          <div className="new-page-field-body"><TextArea value={String(form.welcomeText || '')} maxLength={200} rows={2} onChange={(value) => patch({ welcomeText: value })} /></div>
        </div>
        <div className="new-page-field">
          <label>{t('常见问题')}</label>
          <div className="new-page-field-body">
            <RadioGroup value={String(form.faqMode || 'auto')} onChange={(event) => patch({ faqMode: String(event.target.value) })}>
              <Radio value="auto">{t('自动')}</Radio><Radio value="manual">{t('指定')}</Radio>
            </RadioGroup>
            {form.faqMode === 'manual' ? (
              <>
                <Input value={faqText} onChange={setFaqText} placeholder={t('从问答中选择，最多 5 个；填写问答 ID，用逗号分隔')} style={{ marginTop: 8 }} />
                {Array.isArray(form.faqs) && form.faqs.length ? <div className="new-page-muted" style={{ marginTop: 4 }}>{form.faqs.map((f: any) => `${f.id}: ${f.question}`).join('；')}</div> : null}
              </>
            ) : <div className="new-page-muted" style={{ marginTop: 4 }}>{t('自动：取近 30 天被问最多的 5 个，欢迎卡片先显示 3 个')}</div>}
          </div>
        </div>
        {Array.isArray(form.quickEntries) && form.quickEntries.length ? (
          <div className="new-page-field"><label>{t('快捷入口')}</label><div className="new-page-field-body new-page-muted">{form.quickEntries.map((item: any) => item.text).join('、')}</div></div>
        ) : null}
        {boolField('serviceTimeEnabled', '人工客服时间', '开启后在聊天页顶部显示人工客服服务时间，时间取客服设置里的接待时间')}
      </div>

      <div className="new-page-card">
        <h3>{t('坐席助手与接待上限')}</h3>
        {boolField('assistSuggestEnabled', 'AI 帮回', '客服在工作台、商家 App 点了才起草一条，填入输入框，客服改完再发')}
        {boolField('assistSaveKnowledgeEnabled', '存为知识', '人工客服的回复可以存进问答，保存前可改')}
        <div className="new-page-field">
          <label>{t('每位买家')}</label>
          <div className="new-page-field-body"><InputNumber value={Number(form.buyerDailyLimit || 100)} min={1} max={10000} onChange={(v) => patch({ buyerDailyLimit: Number(v || 1) })} /> <span>{t('条/天')}</span></div>
        </div>
        <div className="new-page-field">
          <label>{t('每个会话')}</label>
          <div className="new-page-field-body"><InputNumber value={Number(form.conversationLimit || 50)} min={1} max={10000} onChange={(v) => patch({ conversationLimit: Number(v || 1) })} /> <span>{t('条')}</span><div className="new-page-muted">{t('智能客服的回复达到上限后转人工')}</div></div>
        </div>
      </div>
      <div className="new-page-actions">
        <Button theme="solid" type="primary" size="large" loading={saving} onClick={() => void save()}>{t('提 交')}</Button>
      </div>
    </div>
  );
}
