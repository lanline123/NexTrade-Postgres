import { useEffect, useState } from 'react';
import { Button, Card, Input, Space, Spin, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import './NewMenuPages.css';

const switches = [
  ['reply', '客服自动回复', '关闭后停用平台及店铺的自动接待和试聊，开启后仍遵循各店接待设置。'],
  ['suggest', '客服帮回', '根据买家问题和知识库生成回复草稿。'],
  ['summary', '转人工摘要', '转人工时把会话摘要提供给接待客服。'],
  ['similar', '相似问法', '检索知识库时同时匹配条目中的相似问法。'],
] as const;
type Features = Record<(typeof switches)[number][0], boolean>;
type Safety = { sensitiveWordCheck: boolean; boilerplatePhrases: string[]; fallbackReply: string };
type SafetyResponse = { settings: Safety; defaults: Safety };

export default function AiServiceSettings({ section }: { section: 'features' | 'safety' }) {
  const url = '/ai/settings/' + section;
  const [features, setFeatures] = useState<Features>();
  const [safety, setSafety] = useState<Safety>();
  const [defaults, setDefaults] = useState<Safety>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (section === 'features') {
          const data = await apiGet<Features>(url);
          if (active) setFeatures(data);
        } else {
          const data = await apiGet<SafetyResponse>(url);
          if (active) {
            setDefaults(data.defaults);
            setSafety(data.settings);
          }
        }
      } catch (e) {
        if (active) setError((e as Error).message || '配置加载失败');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [section, url]);

  const save = async () => {
    setSaving(true);
    try {
      if (features) setFeatures(await apiPost<Features>(url, features));
      if (safety) setSafety(await apiPost<Safety>(url, {
        ...safety, boilerplatePhrases: safety.boilerplatePhrases.map((p) => p.trim()).filter(Boolean),
      }));
      Toast.success('已保存');
    } catch (e) {
      Toast.error((e as Error).message || '保存失败');
    } finally { setSaving(false); }
  };

  if (loading) return <Spin spinning />;
  if (error) return <Card>{error}</Card>;
  return (
    <Card title={features ? '功能开关' : '内容安全'}>
      {features && switches.map(([code, name, hint]) => (
        <div className="new-page-field" key={code}>
          <label>{name}</label>
          <Space>
            <Switch aria-label={name} disabled={saving} checked={features[code]}
              onChange={(v) => setFeatures({ ...features, [code]: v })} />
            <span className="new-page-muted">{hint}</span>
          </Space>
        </div>
      ))}
      {safety && <>
        <div className="new-page-field">
          <label>敏感词检查</label>
          <Space>
            <Switch aria-label="敏感词检查" disabled={saving} checked={safety.sensitiveWordCheck}
              onChange={(v) => setSafety({ ...safety, sensitiveWordCheck: v })} />
            <span className="new-page-muted">使用平台敏感词库检查客服问答，接待转人工关键词独立生效。</span>
          </Space>
        </div>
        <div className="new-page-field">
          <label>拦截套话</label>
          <div className="new-page-field-body">
            <TextArea rows={5} disabled={saving} value={safety.boilerplatePhrases.join('\n')}
              onChange={(v) => setSafety({ ...safety, boilerplatePhrases: v.split(/\r?\n/) })} />
            <div className="new-page-muted">每行一条，最多 100 条，每条最多 30 个字。命中的回复不会直接发送给买家。</div>
          </div>
        </div>
        <div className="new-page-field">
          <label>转人工兜底回复</label>
          <div className="new-page-field-body">
            <Input maxLength={100} disabled={saving} value={safety.fallbackReply}
              onChange={(v) => setSafety({ ...safety, fallbackReply: v })} />
          </div>
        </div>
      </>}
      <div className="new-page-actions">
        <Button theme="solid" loading={saving} onClick={() => void save()}>保存</Button>
        {defaults && <Button disabled={saving} onClick={() => setSafety(defaults)}>恢复默认值（保存后生效）</Button>}
      </div>
    </Card>
  );
}
