import { useCallback, useEffect, useState } from 'react';
import { Button, Input, InputNumber, Radio, RadioGroup, Spin, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './NewMenuPages.css';

interface ModelOption { code: string; name: string; feature?: string; recommended?: boolean }
interface Provider { code: string; name: string; chatModels: ModelOption[]; visionModels: ModelOption[]; embeddingModels: ModelOption[] }
interface Catalog { providers: Provider[]; speech?: { models?: ModelOption[] } }
interface Detail {
  model?: Record<string, any>;
  status?: { configured?: boolean; available?: boolean; lastTest?: { success?: boolean; resultText?: string; testTime?: string; durationMs?: number } | null };
  contentSafety?: { sensitiveWordCheck?: number; boilerplatePhrases?: string[]; fallbackReply?: string; modified?: boolean };
  features?: Array<{ code: string; name: string; usedIn?: string; enabled: number; modified?: boolean }>;
}

const EMPTY_MODEL = { provider: 'bailian', apiKey: '', chatModel: '', visionModel: '', embeddingModel: '', speechModel: '', bailianApiKey: '' };

/** AI › AI 设置 › 模型与功能（新版 Java views/setting/aiService/Index.vue）。 */
export default function AiServiceSettings() {
  const { t } = useI18n();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [model, setModel] = useState<Record<string, any>>(EMPTY_MODEL);
  const [phrases, setPhrases] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingSafety, setSavingSafety] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cat, info] = await Promise.all([
        apiGet<Catalog>('/setting/aiService/catalog'),
        apiGet<Detail>('/setting/aiService/detail'),
      ]);
      setCatalog(cat || { providers: [] });
      setDetail(info || {});
      const saved = info?.model || {};
      setModel({
        ...EMPTY_MODEL, ...saved,
        // 密钥只返回掩码，输入框初始留空表示不修改。
        apiKey: '', bailianApiKey: '',
      });
      setPhrases((info?.contentSafety?.boilerplatePhrases || []).join('\n'));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('模型设置加载失败') });
    } finally {
      setLoading(false);
    }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const patch = (next: Record<string, any>) => setModel((current) => ({ ...current, ...next }));
  const provider = catalog?.providers?.find((item) => item.code === model.provider) || catalog?.providers?.[0];
  const payloadModel = () => {
    const out: Record<string, any> = {
      provider: model.provider, chatModel: model.chatModel || '', visionModel: model.visionModel || '',
      embeddingModel: model.embeddingModel || '', speechModel: model.speechModel || '',
    };
    if (String(model.apiKey || '').trim()) out.apiKey = String(model.apiKey).trim();
    if (String(model.bailianApiKey || '').trim()) out.bailianApiKey = String(model.bailianApiKey).trim();
    return out;
  };
  const validate = () => {
    const saved = detail?.model || {};
    if (!model.provider) return t('请选择服务商');
    if (!String(model.apiKey || '').trim() && !saved.apiKeyMasked) return t('请填写 API Key');
    if (model.provider !== 'bailian' && !String(model.bailianApiKey || '').trim() && !saved.bailianApiKeyMasked) return t('请填写百炼 API Key');
    if (!model.chatModel) return t('请选择对话模型');
    return '';
  };
  const save = async () => {
    const problem = validate();
    if (problem) { Toast.warning({ content: problem }); return; }
    setSaving(true);
    try {
      const info = await apiPost<Detail>('/setting/aiService/save', {
        model: payloadModel(),
        contentSafety: {
          sensitiveWordCheck: Number(detail?.contentSafety?.sensitiveWordCheck ?? 1),
          boilerplatePhrases: phrases.split(/\r?\n/).map((x) => x.trim()).filter(Boolean),
          fallbackReply: String(detail?.contentSafety?.fallbackReply || ''),
        },
      });
      if (info) setDetail(info);
      patch({ apiKey: '', bailianApiKey: '' });
      Toast.success({ content: t('操作成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally { setSaving(false); }
  };
  const test = async () => {
    const problem = validate();
    if (problem) { Toast.warning({ content: problem }); return; }
    setTesting(true);
    try {
      const result = await apiPost<{ success?: boolean; resultText?: string }>('/setting/aiService/test', { model: payloadModel() });
      if (result?.success) Toast.success({ content: result.resultText || t('连接成功') });
      else Toast.error({ content: result?.resultText || t('连接失败') });
      const info = await apiGet<Detail>('/setting/aiService/detail');
      if (info) setDetail(info);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('测试失败') });
    } finally { setTesting(false); }
  };
  const saveSafety = async () => {
    setSavingSafety(true);
    try {
      const info = await apiPost<Detail>('/setting/aiService/save', {
        model: payloadModel(),
        contentSafety: {
          sensitiveWordCheck: Number(detail?.contentSafety?.sensitiveWordCheck ?? 1),
          boilerplatePhrases: phrases.split(/\r?\n/).map((x) => x.trim()).filter(Boolean),
          fallbackReply: String(detail?.contentSafety?.fallbackReply || ''),
        },
      });
      if (info) setDetail(info);
      patch({ apiKey: '', bailianApiKey: '' });
      Toast.success({ content: t('操作成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally { setSavingSafety(false); }
  };
  const resetSafety = async () => {
    try {
      const info = await apiPost<Detail>('/setting/aiService/contentSafety/reset');
      if (info?.contentSafety) {
        setDetail((current) => ({ ...(current || {}), contentSafety: info.contentSafety }));
        setPhrases((info.contentSafety.boilerplatePhrases || []).join('\n'));
      }
    } catch (error) { Toast.error({ content: error instanceof Error ? error.message : t('恢复默认失败') }); }
  };
  const toggleFeature = async (code: string, enabled: boolean) => {
    try {
      await apiPost('/setting/aiService/feature/updateStatus', { code, enabled: enabled ? 1 : 0 });
      setDetail((current) => ({
        ...(current || {}),
        features: (current?.features || []).map((f) => f.code === code ? { ...f, enabled: enabled ? 1 : 0 } : f),
      }));
      Toast.success({ content: t('操作成功') });
    } catch (error) { Toast.error({ content: error instanceof Error ? error.message : t('操作失败') }); }
  };

  const modelSelect = (label: string, key: string, options: ModelOption[] = []) => (
    <div className="new-page-field">
      <label>{t(label)}</label>
      <div className="new-page-field-body">
        <select aria-label={t(label)} value={String(model[key] || '')} onChange={(event) => patch({ [key]: event.target.value })} style={{ minWidth: 360, maxWidth: '100%', height: 32 }}>
          <option value="">{t('请选择')}</option>
          {options.map((option) => <option key={option.code} value={option.code}>{option.name}{option.recommended ? `（${t('推荐')}）` : ''}{option.feature ? ` - ${option.feature}` : ''}</option>)}
        </select>
      </div>
    </div>
  );

  if (loading) return <div className="new-page-card"><Spin spinning /></div>;
  const status = detail?.status || {};
  const mask = detail?.model || {};
  return (
    <div className="new-page">
      <div className="new-page-card">
        <h3>{t('模型接入')}</h3>
        <div className="new-page-field">
          <label>{t('服务商')}</label>
          <div className="new-page-field-body">
            <select aria-label={t('服务商')} value={String(model.provider || '')} onChange={(event) => patch({ provider: event.target.value })} style={{ minWidth: 260, height: 32 }}>
              {(catalog?.providers || []).map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
            <span className="new-page-muted" style={{ marginLeft: 12 }}>{status.available ? t('已接入 · 可用') : status.configured ? t('已接入 · 待测试') : t('未接入')}</span>
          </div>
        </div>
        <div className="new-page-field">
          <label>{t('API Key')}</label>
          <div className="new-page-field-body">
            <Input mode="password" value={String(model.apiKey || '')} onChange={(value) => patch({ apiKey: value })} placeholder={mask.apiKeyMasked ? t('已保存 {key}，留空表示不修改', { key: mask.apiKeyMasked }) : t('填写 API Key')} />
          </div>
        </div>
        {model.provider !== 'bailian' ? (
          <div className="new-page-field">
            <label>{t('百炼 API Key')}</label>
            <div className="new-page-field-body"><Input mode="password" value={String(model.bailianApiKey || '')} onChange={(value) => patch({ bailianApiKey: value })} placeholder={mask.bailianApiKeyMasked ? t('已保存 {key}，留空表示不修改', { key: mask.bailianApiKeyMasked }) : t('填写 API Key')} /></div>
          </div>
        ) : null}
        {modelSelect('对话模型', 'chatModel', provider?.chatModels)}
        {modelSelect('视觉模型', 'visionModel', provider?.visionModels)}
        {modelSelect('向量模型', 'embeddingModel', provider?.embeddingModels)}
        <div className="new-page-field">
          <label>{t('语音识别模型')}</label>
          <div className="new-page-field-body">
            <select aria-label={t('语音识别模型')} value={String(model.speechModel || '')} onChange={(event) => patch({ speechModel: event.target.value })} style={{ minWidth: 360, maxWidth: '100%', height: 32 }}>
              <option value="">{t('不开启')}</option>
              {(catalog?.speech?.models || []).map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
            </select>
          </div>
        </div>
        {status.lastTest ? (
          <div className="new-page-muted" style={{ marginBottom: 12 }}>
            {t('最近测试')}：{status.lastTest.success ? t('成功') : t('失败')} · {status.lastTest.resultText} · {status.lastTest.testTime}
          </div>
        ) : null}
        <div className="new-page-actions">
          <Button loading={testing} onClick={() => void test()}>{t('测试连接')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={() => void save()}>{t('保存')}</Button>
        </div>
      </div>
      <div className="new-page-card">
        <h3>{t('功能开关')}</h3>
        {(detail?.features || []).map((feature) => (
          <div className="new-page-field" key={feature.code}>
            <label>{t(feature.name)}</label>
            <div className="new-page-field-body">
              <Switch checked={Number(feature.enabled) === 1} onChange={(checked) => void toggleFeature(feature.code, checked)} />
              <span className="new-page-muted" style={{ marginLeft: 12 }}>{feature.usedIn ? t(feature.usedIn) : feature.code}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="new-page-card">
        <h3>{t('内容安全')}</h3>
        <div className="new-page-field">
          <label>{t('敏感词检查')}</label>
          <div className="new-page-field-body">
            <RadioGroup value={Number(detail?.contentSafety?.sensitiveWordCheck ?? 1)} onChange={(event) => setDetail((c) => ({ ...(c || {}), contentSafety: { ...(c?.contentSafety || {}), sensitiveWordCheck: Number(event.target.value) } }))}>
              <Radio value={1}>{t('开启')}</Radio><Radio value={0}>{t('关闭')}</Radio>
            </RadioGroup>
            <span className="new-page-muted" style={{ marginLeft: 12 }}>{t('使用平台现有敏感词屏蔽词库')}</span>
          </div>
        </div>
        <div className="new-page-field">
          <label>{t('套话说法')}</label>
          <div className="new-page-field-body"><TextArea rows={4} value={phrases} onChange={setPhrases} placeholder={t('每行一个')} /></div>
        </div>
        <div className="new-page-field">
          <label>{t('固定话术')}</label>
          <div className="new-page-field-body"><TextArea rows={3} value={String(detail?.contentSafety?.fallbackReply || '')} maxLength={100} onChange={(value) => setDetail((c) => ({ ...(c || {}), contentSafety: { ...(c?.contentSafety || {}), fallbackReply: value } }))} /></div>
        </div>
        <div className="new-page-actions">
          <Button loading={savingSafety} onClick={() => void resetSafety()}>{t('恢复默认')}</Button>
          <Button theme="solid" type="primary" loading={savingSafety} onClick={() => void saveSafety()}>{t('保存')}</Button>
        </div>
      </div>
    </div>
  );
}
