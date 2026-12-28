import { KnowledgeEditor, type GroupRow, type KnowledgeDraft } from './AiKnowledgeTools';
import { StatusFilter } from '../framework/ListControls';
import EmptyState from '../framework/EmptyState';
import { useEffect, useState } from 'react';
import {
  Button,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

const { Text } = Typography;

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

interface SimilarCandidate {
  id: number;
  question: string;
  askCount: number;
  score: number;
}

export default function AiUnmatchedPanel({ onSupplemented, groups, onPending }: {
  onSupplemented: () => void; groups: GroupRow[]; onPending: (count: number) => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState(0);
  const [rows, setRows] = useState<UnmatchedRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const load = () => setRevision(v => v + 1);
  const [draft, setDraft] = useState<KnowledgeDraft | null>(null);
  const [similarFor, setSimilarFor] = useState<UnmatchedRow | null>(null);
  const [candidates, setCandidates] = useState<SimilarCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [similarError, setSimilarError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiGet<{ records: UnmatchedRow[]; total: number }>('/im/aiKefu/unmatched/list', { page, size: 20, status })
      .then(data => {
        if (!active) return;
        if (!data.records.length && page > 1) { setPage(page - 1); return; }
        setRows(data.records);
        setTotal(data.total);
        if (status === 0) onPending(data.total);
      })
      .catch(e => { if (active) { setRows([]); setTotal(0); setError(e.message); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, status, revision, onPending]);

  const act = async (path: string, body: Record<string, unknown>, okText: string) => {
    try {
      await apiPost(path, body);
      Toast.success({ content: okText });
      load();
      if (status !== 0) void apiGet<{ pending: number }>('/im/aiKefu/unmatched/count').then(d => onPending(d.pending)).catch(() => undefined);
      return true;
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('操作失败') });
    }
  };

  const openDraft = async (row: UnmatchedRow) => {
    try {
      setDraft(await apiGet<KnowledgeDraft>('/im/aiKefu/unmatched/draft', { id: row.id }));
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('操作失败') });
    }
  };

  useEffect(() => {
    if (!similarFor) return;
    let active = true;
    setSearching(true);
    setSimilarError('');
    setCandidates([]);
    apiGet<SimilarCandidate[]>('/im/aiKefu/unmatched/similar', { id: similarFor.id })
      .then(data => { if (active) setCandidates(data); })
      .catch(e => { if (active) setSimilarError(e.message || t('加载失败')); })
      .finally(() => { if (active) setSearching(false); });
    return () => { active = false; };
  }, [similarFor, t]);

  const columns = [
    {
      title: t('问题'),
      dataIndex: 'question',
      render: (_v: string, row: UnmatchedRow) => (
        <div className="ak-question">
          <strong>{row.question}</strong>
          <div>
            <Tag color={row.handled === 'unhelpful' ? 'orange' : 'grey'}>
              {t(row.handled === 'unhelpful' ? '买家反馈无帮助' : 'AI 未能回答')}
            </Tag>
            {row.variantCount > 0 && <Tag color="blue">{t('另有 {count} 种问法', { count: row.variantCount })}</Tag>}
          </div>
          {row.servantReply && <p>{t('人工回复')} · {row.servantReply}</p>}
        </div>
      ),
    },
    { title: t('被问次数'), dataIndex: 'askCount', width: 100,
      render: (count: number) => <span><span className="ak-narrow">{t('被问次数')} · </span>{count}</span> },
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
              <Button theme="borderless" size="small" onClick={() => setSimilarFor(row)}>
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
    <section className="ak-panel">
      <p>{t('这里收集了 AI 未能回答或买家认为没有帮助的问题。补充答案后，问题将转入知识库。')}</p>
      <StatusFilter label={t('处理状态')} value={String(status)} options={[
        { value: '0', label: t('待补充') }, { value: '1', label: t('已解决') }, { value: '2', label: t('已忽略') },
      ]} onChange={key => { if (Number(key) !== status) { setStatus(Number(key)); setPage(1); setRows([]); } }} />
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
        loading={loading}
        scroll={{ x: 'max(880px, 100%)' }}
        empty={error ? <EmptyState variant="error" description={error} onAction={load} /> : <EmptyState title={t('暂无问题')} />}
      />

      {draft && <KnowledgeEditor draft={draft} groups={groups} onClose={() => setDraft(null)}
        onSaved={() => { load(); onSupplemented(); }} />}

      <Modal
        title={t('合并同类问题')}
        visible={similarFor !== null}
        onCancel={() => setSimilarFor(null)}
        footer={null}
        width="min(640px, 96vw)"
      >
        <Space vertical align="start" style={{ width: '100%' }}>
          <Text type="tertiary">
            {`${t('把相似问题合并到')}「${similarFor?.question ?? ''}」${t('，次数相加、说法保留。')}`}
          </Text>
          {searching ? <Text type="tertiary">{t('正在查找相似问题…')}</Text>
            : similarError ? <div role="alert" className="ak-error">{similarError}</div>
            : !candidates.length && <Text type="tertiary">{t('没有找到相似问题')}</Text>}
          {candidates.map((c) => (
            <Space key={c.id}>
              <Text>{c.question}</Text>
              <Tag>{`${t('被问')} ${c.askCount} ${t('次')}`}</Tag>
              <Tag color="blue">{`${t('相似度')} ${Math.round(c.score * 100)}%`}</Tag>
              <Popconfirm
                title={t('确定合并？被合并的问题将消失')}
                onConfirm={async () => {
                  if (!similarFor) return;
                  const merged = await act(
                    '/im/aiKefu/unmatched/merge',
                    { targetId: similarFor.id, sourceId: c.id },
                    t('已合并'),
                  );
                  if (merged) setSimilarFor(null);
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
    </section>
  );
}
