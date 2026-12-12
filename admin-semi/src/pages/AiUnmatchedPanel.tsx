/**
 * AI 未匹配问题池（C-MID-B，cap-part3 AI-6）。
 *
 * 后端契约（root/im/ai_unmatched）：
 * - GET /im/aiKefu/unmatched/list?page&size&status；GET .../count
 * - GET .../draft?id；POST .../supplement {id, knowledge}
 * - POST .../ignore | resolve | restore {id}
 * - POST .../merge {targetId, sourceId}；GET .../similar?id
 *
 * 挂在知识库页下方（v6 为独立页签 KnowledgeUnmatched，我方先同页
 * 沉淀闭环，菜单座位另议）。接待答不了/买家点没帮助的问题在此
 * 补充答案转知识、忽略（30天）、恢复、合并同类。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tabs,
  Tag,
  TextArea,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

const { Text, Title } = Typography;

interface Variant {
  text: string;
  count: number;
}

interface UnmatchedRow {
  id: number;
  question: string;
  variantCount: number;
  variants: Variant[];
  askCount: number;
  source: number;
  status: number;
  lastTime: number;
  handled: string;
  servantReply: string;
}

interface Draft {
  id: number;
  knowledge: {
    groupId: number;
    question: string;
    similarQuestions: string[];
    answer: string;
    sendMode: string;
    status: number;
  };
  fromServantReply: boolean;
}

interface SimilarCandidate {
  id: number;
  question: string;
  askCount: number;
  score: number;
}

export default function AiUnmatchedPanel({ onSupplemented }: { onSupplemented?: () => void }) {
  const { t } = useI18n();
  const [status, setStatus] = useState(0);
  const [rows, setRows] = useState<UnmatchedRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [similarFor, setSimilarFor] = useState<UnmatchedRow | null>(null);
  const [candidates, setCandidates] = useState<SimilarCandidate[]>([]);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ records: UnmatchedRow[]; total: number }>(
        '/im/aiKefu/unmatched/list',
        { page, size: 20, status },
      );
      setRows(data.records || []);
      setTotal(data.total || 0);
      const count = await apiGet<{ pending: number }>('/im/aiKefu/unmatched/count');
      setPending(count.pending || 0);
    } catch {
      setRows([]);
      setTotal(0);
    }
  }, [page, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (path: string, body: Record<string, unknown>, okText: string) => {
    try {
      await apiPost(path, body);
      Toast.success({ content: okText });
      void load();
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('操作失败') });
    }
  };

  const openDraft = async (row: UnmatchedRow) => {
    try {
      setDraft(await apiGet<Draft>('/im/aiKefu/unmatched/draft', { id: row.id }));
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('操作失败') });
    }
  };

  const openSimilar = async (row: UnmatchedRow) => {
    setSimilarFor(row);
    try {
      setCandidates(
        await apiGet<SimilarCandidate[]>('/im/aiKefu/unmatched/similar', { id: row.id }),
      );
    } catch {
      setCandidates([]);
    }
  };

  const columns = [
    {
      title: t('问题'),
      dataIndex: 'question',
      render: (_v: string, row: UnmatchedRow) => (
        <Space vertical align="start" spacing={2}>
          <Space>
            <Text>{row.question}</Text>
            {row.variantCount > 0 && (
              <Tag color="blue">{`${t('另有')} ${row.variantCount} ${t('种说法')}`}</Tag>
            )}
            <Tag color={row.handled === 'unhelpful' ? 'orange' : 'red'}>
              {row.handled === 'unhelpful' ? t('买家点没帮助') : t('AI答不上')}
            </Tag>
          </Space>
          {row.servantReply && (
            <Text type="tertiary" ellipsis={{ showTooltip: true }} style={{ maxWidth: 520 }}>
              {`${t('人工回复')}：${row.servantReply}`}
            </Text>
          )}
        </Space>
      ),
    },
    { title: t('被问次数'), dataIndex: 'askCount', width: 100 },
    {
      title: t('最近被问'),
      dataIndex: 'lastTime',
      width: 170,
      render: (v: number) => (v ? new Date(v * 1000).toLocaleString() : '-'),
    },
    {
      title: t('操作'),
      width: 300,
      render: (_v: unknown, row: UnmatchedRow) => (
        <Space spacing={2}>
          {status === 0 && (
            <>
              <Button theme="borderless" size="small" onClick={() => void openDraft(row)}>
                {t('补充答案')}
              </Button>
              <Button theme="borderless" size="small" onClick={() => void openSimilar(row)}>
                {t('合并同类')}
              </Button>
              <Button
                theme="borderless"
                size="small"
                onClick={() => void act('/im/aiKefu/unmatched/ignore', { id: row.id }, t('已忽略，30天内不再出现'))}
              >
                {t('忽略')}
              </Button>
              <Button
                theme="borderless"
                size="small"
                onClick={() => void act('/im/aiKefu/unmatched/resolve', { id: row.id }, t('已标记解决'))}
              >
                {t('标记解决')}
              </Button>
            </>
          )}
          {status === 2 && (
            <Button
              theme="borderless"
              size="small"
              onClick={() => void act('/im/aiKefu/unmatched/restore', { id: row.id }, t('已恢复到待补充'))}
            >
              {t('恢复')}
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div style={{ marginTop: 24 }}>
      <Space>
        <Title heading={5}>{t('待补充问题')}</Title>
        {pending > 0 && <Tag color="red">{`${pending} ${t('条待处理')}`}</Tag>}
        <Text type="tertiary">
          {t('AI答不上或买家点没帮助的问题会收集到这里，补充答案后自动转入知识库。')}
        </Text>
      </Space>
      <Tabs
        activeKey={String(status)}
        onChange={(key) => {
          setStatus(Number(key));
          setPage(1);
        }}
      >
        <Tabs.TabPane tab={t('待补充')} itemKey="0" />
        <Tabs.TabPane tab={t('已解决')} itemKey="1" />
        <Tabs.TabPane tab={t('已忽略')} itemKey="2" />
      </Tabs>
      <Table
        columns={columns}
        dataSource={rows}
        rowKey="id"
        pagination={{
          currentPage: page,
          pageSize: 20,
          total,
          onPageChange: setPage,
        }}
        empty={t('暂无问题')}
      />

      <Modal
        title={t('补充答案转知识库')}
        visible={draft !== null}
        onCancel={() => setDraft(null)}
        width={640}
        footer={
          <Space>
            <Button onClick={() => setDraft(null)}>{t('取消')}</Button>
            <Button
              type="primary"
              disabled={!draft?.knowledge.question.trim() || !draft?.knowledge.answer.trim()}
              onClick={async () => {
                if (!draft) return;
                try {
                  await apiPost('/im/aiKefu/unmatched/supplement', {
                    id: draft.id,
                    knowledge: draft.knowledge,
                  });
                  Toast.success({ content: t('已转入知识库') });
                  setDraft(null);
                  void load();
                  onSupplemented?.();
                } catch (e) {
                  Toast.error({ content: e instanceof Error ? e.message : t('操作失败') });
                }
              }}
            >
              {t('保存并解决')}
            </Button>
          </Space>
        }
      >
        {draft && (
          <Space vertical align="start" style={{ width: '100%' }}>
            {draft.fromServantReply && (
              <Text type="tertiary">{t('答案已按人工客服回复预填（已脱敏），请核对后保存。')}</Text>
            )}
            <Text>{t('问题')}</Text>
            <Input
              value={draft.knowledge.question}
              onChange={(v) =>
                setDraft({ ...draft, knowledge: { ...draft.knowledge, question: v } })
              }
            />
            <Text>{t('相似问法（用｜隔开）')}</Text>
            <Input
              value={draft.knowledge.similarQuestions.join('｜')}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  knowledge: {
                    ...draft.knowledge,
                    similarQuestions: v.split(/[｜|]/).map((s) => s.trim()).filter(Boolean),
                  },
                })
              }
            />
            <Text>{t('答案')}</Text>
            <TextArea
              value={draft.knowledge.answer}
              rows={5}
              onChange={(v) =>
                setDraft({ ...draft, knowledge: { ...draft.knowledge, answer: v } })
              }
            />
          </Space>
        )}
      </Modal>

      <Modal
        title={t('合并同类问题')}
        visible={similarFor !== null}
        onCancel={() => setSimilarFor(null)}
        footer={null}
        width={640}
      >
        <Space vertical align="start" style={{ width: '100%' }}>
          <Text type="tertiary">
            {`${t('把相似问题合并到')}「${similarFor?.question ?? ''}」${t('，次数相加、说法保留。')}`}
          </Text>
          {candidates.length === 0 && <Text type="tertiary">{t('没有找到相似问题')}</Text>}
          {candidates.map((c) => (
            <Space key={c.id}>
              <Text>{c.question}</Text>
              <Tag>{`${t('被问')} ${c.askCount} ${t('次')}`}</Tag>
              <Tag color="blue">{`${t('相似度')} ${Math.round(c.score * 100)}%`}</Tag>
              <Popconfirm
                title={t('确定合并？被合并的问题将消失')}
                onConfirm={async () => {
                  if (!similarFor) return;
                  await act(
                    '/im/aiKefu/unmatched/merge',
                    { targetId: similarFor.id, sourceId: c.id },
                    t('已合并'),
                  );
                  setSimilarFor(null);
                }}
              >
                <Button theme="borderless" size="small">
                  {t('合并到当前')}
                </Button>
              </Popconfirm>
            </Space>
          ))}
        </Space>
      </Modal>
    </div>
  );
}
