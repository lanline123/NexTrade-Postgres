import { Box, Store, Truck, Undo2 } from 'lucide-react';
import EmptyState from '../framework/EmptyState';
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

const shopLinks: Record<string, { page: string; icon: typeof Box }> = {
  productList: { page: 'products', icon: Box },
  shippingSetting: { page: 'shippingTplManage', icon: Truck },
  aftersaleSetting: { page: 'afterSalesTemplateManage', icon: Undo2 },
  shopSetting: { page: 'shopSettingsManage', icon: Store },
};

export function ShopDataCard() {
  const { t } = useI18n();
  const [categories, setCategories] = useState<ShopDataCategory[]>([]);
  const [saving, setSaving] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiGet<{ categories: ShopDataCategory[] }>('/im/aiKefu/shopData/detail');
      setCategories(data.categories || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('加载失败'));
    } finally { setLoading(false); }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  async function toggle(code: string, next: boolean) {
    const enabled = Number(next);
    setSaving(code);
    try {
      await apiPost('/im/aiKefu/shopData/updateStatus', { code, enabled });
      setCategories(prev => prev.map(c => c.code === code ? { ...c, enabled } : c));
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('操作失败'));
    } finally { setSaving(''); }
  }

  return (
    <section className="ak-panel">
      <p>{t('选择 AI 回答时可读取的店铺资料。关闭后，AI 将不再使用该类信息。')}</p>
      {loading ? <p role="status">{t('加载中…')}</p> : error ? (
        <EmptyState variant="error" description={error} onAction={load} />
      ) : !categories.length ? <EmptyState /> : (
        <div className="ak-sources">
          {categories.map(row => {
            const link = shopLinks[row.linkRoute];
            const Icon = link?.icon ?? Store;
            return <article key={row.code}>
              <h3><Icon size={19} />{t(row.name)}
                <Switch aria-label={t(row.name)} checked={row.enabled === 1} disabled={!!saving}
                  loading={saving === row.code} onChange={next => void toggle(row.code, next)} />
              </h3>
              <p>{t(row.reads)}</p>
              <div className="ak-note">{t(row.example)}</div>
              {link && <a href={'?page=' + link.page}>{t(row.linkText)} →</a>}
            </article>;
          })}
        </div>
      )}
    </section>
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
