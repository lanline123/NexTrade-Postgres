/**
 * 店铺 AI 数据 + 试聊体验卡（AI-11，原版有·v6 KnowledgeShopData/TrialCard）。
 *
 * 后端契约（root/im/ai_shop_trial）：
 * - GET /im/aiKefu/shopData/detail；POST /im/aiKefu/shopData/updateStatus
 * - POST /im/aiKefu/trial；GET /im/aiKefu/trial/buyers|suggestions
 *
 * ShopDataCard 挂知识库页（四类开关，关掉的类 AI 回答时不读）；
 * TrialCard 挂接待设置页，用页面未保存设置试聊（不写会话/不计命中）。
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, Select, Space, Switch, Tag, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

const { Text } = Typography;

interface ShopDataCategory {
  code: string;
  name: string;
  reads: string;
  example: string;
  enabled: number;
  linkText: string;
  linkRoute: string;
}

interface TrialBuyer {
  userId: number;
  nickname: string;
  avatar: string;
  mobileMasked: string;
}

interface TrialResult {
  reply: string;
  basis: Array<{ type: string; title?: string; code?: string }>;
  handoff?: { reasonCode: string; reasonText: string } | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export function ShopDataCard() {
  const { t } = useI18n();
  const [categories, setCategories] = useState<ShopDataCategory[]>([]);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ categories: ShopDataCategory[] }>('/im/aiKefu/shopData/detail');
      setCategories(data.categories || []);
    } catch {
      setCategories([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (row: ShopDataCategory, next: boolean) => {
    setCategories((cur) =>
      cur.map((c) => (c.code === row.code ? { ...c, enabled: next ? 1 : 0 } : c)),
    );
    try {
      await apiPost('/im/aiKefu/shopData/updateStatus', {
        code: row.code,
        enabled: next ? 1 : 0,
      });
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('操作失败') });
      void load();
    }
  };

  if (!categories.length) return null;
  return (
    <Card title={t('店铺资料（AI 回答时自动读取）')} style={{ marginBottom: 16 }}>
      <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>
        {t('四类本店公开信息，关掉的类买家问到时 AI 按答不上处理，不会编造。')}
      </Text>
      <Space vertical align="start" style={{ width: '100%' }}>
        {categories.map((row) => (
          <div
            key={row.code}
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}
          >
            <Switch
              checked={row.enabled === 1}
              onChange={(next) => void toggle(row, next)}
            />
            <div style={{ flex: 1 }}>
              <Text strong>{t(row.name)}</Text>
              <Text type="tertiary" size="small" style={{ display: 'block' }}>
                {t(row.reads)} · {t(row.example)}
              </Text>
            </div>
            <Text type="tertiary" size="small">
              {t(row.linkText)}
            </Text>
          </div>
        ))}
      </Space>
    </Card>
  );
}

export function TrialCard({ settings }: { settings: Record<string, unknown> }) {
  const { t } = useI18n();
  const [question, setQuestion] = useState('');
  const [buyerId, setBuyerId] = useState<number | undefined>(undefined);
  const [buyers, setBuyers] = useState<TrialBuyer[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ role: string; text: string }>>([]);
  const [result, setResult] = useState<TrialResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiGet<TrialBuyer[]>('/im/aiKefu/trial/buyers')
      .then((rows) => setBuyers(rows || []))
      .catch(() => setBuyers([]));
    apiGet<string[]>('/im/aiKefu/trial/suggestions')
      .then((rows) => setSuggestions(rows || []))
      .catch(() => setSuggestions([]));
  }, []);

  const run = async (text: string) => {
    const q = text.trim();
    if (!q || loading) return;
    setLoading(true);
    try {
      const data = await apiPost<TrialResult>('/im/aiKefu/trial', {
        settings,
        buyerUserId: buyerId,
        history,
        question: q,
      });
      setResult(data);
      setHistory((cur) => [
        ...cur.slice(-18),
        { role: 'buyer', text: q },
        { role: 'ai', text: data.reply || data.handoff?.reasonText || '' },
      ]);
      setQuestion('');
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('试聊失败') });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title={t('试聊（用当前未保存设置预览）')} style={{ marginTop: 16 }}>
      <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>
        {t('试聊不写会话、不计知识命中；选模拟买家后才能查订单。')}
      </Text>
      <Space vertical align="start" style={{ width: '100%' }}>
        {!!suggestions.length && (
          <Space wrap>
            <Text type="tertiary" size="small">
              {t('试试这样问')}
            </Text>
            {suggestions.map((s) => (
              <Tag key={s} color="blue" onClick={() => void run(s)} style={{ cursor: 'pointer' }}>
                {s}
              </Tag>
            ))}
          </Space>
        )}
        <Space style={{ width: '100%' }}>
          <Select
            placeholder={t('模拟买家（可选）')}
            value={buyerId}
            onChange={(v) => setBuyerId(v === undefined ? undefined : Number(v))}
            optionList={buyers.map((b) => ({
              label: b.mobileMasked ? `${b.nickname} ${b.mobileMasked}` : b.nickname,
              value: b.userId,
            }))}
            showClear
            style={{ width: 240 }}
          />
          <Input
            value={question}
            onChange={setQuestion}
            placeholder={t('输入买家问题，最多500字')}
            maxLength={500}
            onEnterPress={() => void run(question)}
            style={{ flex: 1, minWidth: 260 }}
          />
          <Button type="primary" loading={loading} onClick={() => void run(question)}>
            {t('试聊')}
          </Button>
          {!!history.length && (
            <Button
              onClick={() => {
                setHistory([]);
                setResult(null);
              }}
            >
              {t('清空')}
            </Button>
          )}
        </Space>
        {result && (
          <div style={{ width: '100%' }}>
            {result.handoff ? (
              <Tag color="orange">
                {t('会转人工')}：{t(result.handoff.reasonText)}
              </Tag>
            ) : (
              <Text style={{ whiteSpace: 'pre-wrap' }}>{result.reply}</Text>
            )}
            {!!result.basis?.length && (
              <div style={{ marginTop: 8 }}>
                <Space wrap>
                  <Text type="tertiary" size="small">
                    {t('回答依据')}
                  </Text>
                  {result.basis.map((b, i) => (
                    <Tag key={i}>{b.title || b.code || b.type}</Tag>
                  ))}
                </Space>
              </div>
            )}
            {!!result.model && (
              <Text type="tertiary" size="small" style={{ display: 'block', marginTop: 4 }}>
                {result.model} · {result.inputTokens}/{result.outputTokens} tokens
              </Text>
            )}
          </div>
        )}
      </Space>
    </Card>
  );
}
