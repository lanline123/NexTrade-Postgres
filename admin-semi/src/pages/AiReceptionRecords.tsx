import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Modal, Spin, Table, Toast } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import './NewMenuPages.css';

type RangeKey = 'today' | '7' | '30' | 'custom';
type ResultKey = 'all' | 'ongoing' | 'resolved' | 'handoff' | 'takeover';

interface AiRecord {
  id: number;
  conversationId?: number;
  cycleStart?: string;
  endTime?: string | null;
  user?: { userId?: number; nickname?: string; username?: string } | null;
  userFrom?: string;
  replyCount?: number;
  result?: number;
  resultText?: string;
  handoffReasonText?: string;
  unhelpfulCount?: number;
}
interface Overview {
  receptions?: number | null;
  resolvedRate?: number | null;
  handoffRate?: number | null;
  unhelpfulCount?: number | null;
  pendingQuestions?: number | null;
  startDate?: string;
  endDate?: string;
  aiName?: string;
}
interface RecordDetail {
  record?: AiRecord;
  messages?: Array<{
    id?: number;
    senderType?: number | null;
    type?: number;
    sendTime?: string;
    aiName?: string | null;
    servant?: { username?: string } | null;
    content?: { content?: string; messageType?: string } | string | null;
  }>;
}

const RESULT_OPTIONS: Array<{ value: ResultKey; label: string }> = [
  { value: 'all', label: '全部接待结果' },
  { value: 'resolved', label: '独立解决' },
  { value: 'handoff', label: '转人工' },
  { value: 'takeover', label: '客服接入' },
  { value: 'ongoing', label: '接待中' },
];
const USER_FROM: Record<string, string> = { h5: 'H5', wechat: '微信', miniProgram: '微信小程序', app: 'App', pc: '电脑端' };
const pad = (n: number) => String(n).padStart(2, '0');
const dateText = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return dateText(date);
};

/** 客服 › 智能客服 › 接待记录（原版 views/im/aiKefu/Record.vue）。 */
export default function AiReceptionRecords() {
  const { t } = useI18n();
  const [range, setRange] = useState<RangeKey>('7');
  const [dates, setDates] = useState<[string, string]>([daysAgo(6), daysAgo(0)]);
  const [accepted, setAccepted] = useState<[string, string]>([daysAgo(6), daysAgo(0)]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [records, setRecords] = useState<AiRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [result, setResult] = useState<ResultKey>('all');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<RecordDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadOverview = useCallback(async (startDate: string, endDate: string) => {
    try {
      const data = await apiGet<Overview>('/im/aiKefu/record/overview', { startDate, endDate });
      setOverview(data || {});
    } catch (error) {
      setOverview(null);
      Toast.error({ content: error instanceof Error ? error.message : t('接待概况加载失败') });
    }
  }, [t]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{ records?: AiRecord[]; total?: number }>('/im/aiKefu/record/list', {
        startDate: accepted[0],
        endDate: accepted[1],
        page,
        size,
        keyword: appliedKeyword.trim() || undefined,
        result: result === 'all' ? undefined : result,
      });
      setRecords(Array.isArray(data?.records) ? data.records : []);
      setTotal(Number(data?.total || 0));
    } catch (error) {
      setRecords([]);
      setTotal(0);
      Toast.error({ content: error instanceof Error ? error.message : t('接待记录加载失败') });
    } finally {
      setLoading(false);
    }
  }, [accepted, page, size, appliedKeyword, result, t]);

  useEffect(() => {
    let alive = true;
    setRangeLoading(true);
    Promise.all([loadRecords(), loadOverview(accepted[0], accepted[1])]).finally(() => {
      if (alive) setRangeLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [accepted, loadOverview, loadRecords]);

  const applyDates = (next: [string, string]) => {
    if (!next[0] || !next[1]) return;
    const span = (new Date(`${next[1]}T00:00:00`).getTime() - new Date(`${next[0]}T00:00:00`).getTime()) / 86400000 + 1;
    if (span < 1 || span > 90) {
      Toast.warning({ content: t('日期范围最多 90 天') });
      setDates(accepted);
      return;
    }
    setPage(1);
    setAccepted(next);
  };

  const chooseRange = (next: RangeKey) => {
    setRange(next);
    if (next === 'custom') return;
    const end = daysAgo(0);
    const start = next === 'today' ? end : daysAgo(Number(next) - 1);
    setDates([start, end]);
    setPage(1);
    setAccepted([start, end]);
  };

  const openDetail = async (id: number) => {
    setDetailId(id);
    setDetail(null);
    setDetailLoading(true);
    try {
      setDetail(await apiGet<RecordDetail>('/im/aiKefu/record/detail', { id }));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('接待详情加载失败') });
    } finally {
      setDetailLoading(false);
    }
  };

  const countText = (value?: number | null) => (value == null ? '--' : Number(value).toLocaleString('en-US'));
  const rateText = (value?: number | null) => (value == null ? '--' : Number(value).toFixed(1));
  const pages = Math.max(1, Math.ceil(total / size));
  const columns = [
    { title: t('开始时间'), dataIndex: 'cycleStart', width: 170, render: (v?: string) => (v ? String(v).slice(0, 16) : '--') },
    {
      title: t('客户'),
      key: 'customer',
      width: 130,
      render: (_: unknown, row: AiRecord) => row.user?.nickname || row.user?.username || '--',
    },
    { title: t('会话发起端'), dataIndex: 'userFrom', width: 120, render: (v?: string) => (v ? t(USER_FROM[v] || v) : '--') },
    { title: t('小T回复'), dataIndex: 'replyCount', width: 90, render: (v?: number) => v ?? 0 },
    { title: t('接待结果'), dataIndex: 'resultText', width: 110, render: (v?: string) => (v ? t(v) : '--') },
    { title: t('转人工原因'), dataIndex: 'handoffReasonText', width: 200, render: (v?: string) => v || '--' },
    { title: t('没帮助'), dataIndex: 'unhelpfulCount', width: 90, render: (v?: number) => v ?? 0 },
    {
      title: t('操作'),
      key: 'action',
      width: 80,
      render: (_: unknown, row: AiRecord) => (
        <Button theme="borderless" size="small" style={{ padding: 0 }} onClick={() => void openDetail(row.id)}>
          {t('详情')}
        </Button>
      ),
    },
  ];

  return (
    <div className="new-page">
      <div className="new-page-card">
        <div className="new-page-toolbar">
          {(['today', '7', '30', 'custom'] as RangeKey[]).map((key) => (
            <Button key={key} size="small" type={range === key ? 'primary' : 'tertiary'} theme={range === key ? 'solid' : 'light'} onClick={() => chooseRange(key)}>
              {key === 'today' ? t('今天') : key === '7' ? t('近 7 天') : key === '30' ? t('近 30 天') : t('自定义')}
            </Button>
          ))}
          {range === 'custom' ? (
            <>
              <input type="date" aria-label={t('开始日期')} value={dates[0]} max={daysAgo(0)} onChange={(e) => setDates([e.target.value, dates[1]])} />
              <span>{t('至')}</span>
              <input type="date" aria-label={t('结束日期')} value={dates[1]} max={daysAgo(0)} onChange={(e) => setDates([dates[0], e.target.value])} />
              <Button size="small" onClick={() => applyDates(dates)}>{t('应用')}</Button>
            </>
          ) : (
            <span className="new-page-muted">{overview?.startDate || accepted[0]} {t('至')} {overview?.endDate || accepted[1]}</span>
          )}
        </div>
        <Spin spinning={rangeLoading}>
          <div className="new-metric-grid">
            <div className="new-metric">
              <span className="new-metric-label">{t('{aiName}接待会话', { aiName: overview?.aiName || '小T' })}</span>
              <strong className="new-metric-value">{countText(overview?.receptions)}</strong>
            </div>
            <div className="new-metric" title={t('本次接待没有转人工、买家没点没帮助')}>
              <span className="new-metric-label">{t('独立解决率')}</span>
              <strong className="new-metric-value">{rateText(overview?.resolvedRate)}{overview?.resolvedRate != null ? <small>%</small> : null}</strong>
            </div>
            <div className="new-metric">
              <span className="new-metric-label">{t('转人工率')}</span>
              <strong className="new-metric-value">{rateText(overview?.handoffRate)}{overview?.handoffRate != null ? <small>%</small> : null}</strong>
            </div>
            <div className="new-metric">
              <span className="new-metric-label">{t('没帮助')}</span>
              <strong className="new-metric-value">{countText(overview?.unhelpfulCount)}{overview ? <small>{t('次')}</small> : null}</strong>
            </div>
            <div className="new-metric">
              <span className="new-metric-label">{t('待补充问题')}</span>
              <strong className="new-metric-value">{countText(overview?.pendingQuestions)}{overview ? <small>{t('条')}</small> : null}</strong>
            </div>
          </div>
        </Spin>
      </div>
      <div className="new-page-card">
        <h3 style={{ marginBottom: 0 }}>{t('接待明细')}</h3>
        <div className="new-record-filter">
          <Input
            value={keyword}
            showClear
            placeholder={t('客户昵称')}
            onChange={(value) => {
              setKeyword(value);
              if (!value) {
                setAppliedKeyword('');
                setPage(1);
              }
            }}
            onEnterPress={() => {
              setAppliedKeyword(keyword);
              setPage(1);
            }}
          />
          <select
            aria-label={t('接待结果')}
            value={result}
            onChange={(event) => {
              setResult(event.target.value as ResultKey);
              setPage(1);
            }}
          >
            {RESULT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
          </select>
        </div>
        <Spin spinning={loading || rangeLoading}>
          <Table
            rowKey="id"
            columns={columns}
            dataSource={records}
            pagination={false}
            size="middle"
            empty={<div className="new-page-muted" style={{ padding: '28px 0', textAlign: 'center' }}>{t('暂无数据')}</div>}
          />
        </Spin>
        {total > 0 ? (
          <div className="new-page-pager">
            <span>{t('共 {total} 条', { total })}</span>
            <select aria-label={t('每页条数')} value={size} onChange={(event) => { setSize(Number(event.target.value)); setPage(1); }}>
              {[10, 20, 50].map((n) => <option key={n} value={n}>{t('{n} 条/页', { n })}</option>)}
            </select>
            <Button size="small" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>{t('上一页')}</Button>
            <span>{page} / {pages}</span>
            <Button size="small" disabled={page >= pages || loading} onClick={() => setPage((p) => Math.min(pages, p + 1))}>{t('下一页')}</Button>
          </div>
        ) : null}
      </div>
      <Modal
        title={t('接待详情')}
        visible={detailId !== null}
        onCancel={() => setDetailId(null)}
        footer={null}
        width={720}
      >
        <Spin spinning={detailLoading}>
          {detail?.record ? (
            <div className="new-page-muted" style={{ marginBottom: 12 }}>
              {detail.record.user?.nickname || detail.record.user?.username || '--'} · {detail.record.cycleStart || '--'} · {detail.record.resultText ? t(detail.record.resultText) : '--'}
            </div>
          ) : null}
          {(detail?.messages || []).length ? (detail?.messages || []).map((message) => {
            const raw = message.content;
            const text = typeof raw === 'string' ? raw : raw?.content || (raw ? JSON.stringify(raw) : '');
            const role = message.senderType === 1 ? t('买家') : message.senderType === 2 ? message.servant?.username || message.aiName || t('智能客服') : t('系统');
            return (
              <div className="new-record-message" key={`${message.id}-${message.sendTime}`}>
                <b>{role}</b>
                <div style={{ flex: 1 }}>
                  <div>{text || '--'}</div>
                  <div className="new-page-muted">{message.sendTime || ''}</div>
                </div>
              </div>
            );
          }) : !detailLoading ? <div className="new-page-muted" style={{ padding: '24px 0', textAlign: 'center' }}>{t('暂无消息')}</div> : null}
        </Spin>
      </Modal>
    </div>
  );
}
