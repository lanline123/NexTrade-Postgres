'use client';

/**
 * 履约链接页（我方新增，buff link 模式）：匿名凭 token 打开，只展示
 * 商品名 / 额度账 / 填单表单 / 工作台时间线——不显示价格与任何其他订单信息。
 * 每 10 秒轮询拉最新状态；剩余额度为 0 时表单关闭、只看进度。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Toast } from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';
import UpstreamForm from '@/components/UpstreamForm';
import {
  emptyFormValues,
  fetchFulfillLink,
  normalizeFormValues,
  parseFormSchema,
  submitFulfillLink,
  upstreamStatusKind,
  validateUpstreamForm,
  type FulfillLinkData,
  type UpstreamFormValues,
} from '@/lib/upstream';
import { formatDateTime } from '@/lib/datetime';

function fmtTime(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const num = Number(value);
  if (Number.isFinite(num) && num > 0) {
    return formatDateTime(num > 1e12 ? Math.floor(num / 1000) : num);
  }
  return String(value);
}

const KIND_COLOR: Record<string, string> = {
  processing: '#b7791f',
  done: '#1e7d32',
  failed: '#c0392b',
};

export default function FulfillLinkClient({ token }: { token: string }) {
  const { t } = useTranslation();
  const [data, setData] = useState<FulfillLinkData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [values, setValues] = useState<UpstreamFormValues>({});
  const [submitting, setSubmitting] = useState(false);
  const schemaRef = useRef<string>('');

  const load = useCallback(async () => {
    try {
      const result = await fetchFulfillLink(token);
      setData(result);
      setLoadError('');
      // 表单初值：schema 首次到达（或变化）时才重置，避免轮询冲掉正在填的内容
      const schema = parseFormSchema(result.formSchema);
      const schemaKey = schema ? JSON.stringify(schema) : '';
      if (schema && schemaKey !== schemaRef.current) {
        schemaRef.current = schemaKey;
        setValues(emptyFormValues(schema));
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : t('链接加载失败'));
    }
  }, [token, t]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (loadError && !data) {
    return (
      <div style={{ maxWidth: 640, margin: '60px auto', padding: '0 16px', textAlign: 'center' }}>
        <p>{loadError}</p>
        <Button onClick={() => void load()}>{t('重试')}</Button>
      </div>
    );
  }
  if (!data) {
    return <div style={{ maxWidth: 640, margin: '60px auto', padding: '0 16px', textAlign: 'center' }}>{t('加载中...')}</div>;
  }

  const schema = parseFormSchema(data.formSchema);
  const quota = data.quota || { total: 0, used: 0, remaining: 0, progressPct: 0 };
  const formClosed = Boolean(data.closed) || Number(quota.remaining) <= 0;
  const progressPct = Math.max(0, Math.min(100, Number(quota.progressPct) || (Number(quota.total) > 0 ? Math.round((Number(quota.used) / Number(quota.total)) * 100) : 0)));

  const submit = async () => {
    if (!schema) return;
    const error = validateUpstreamForm(values, schema);
    if (error) {
      Toast.warning({ content: error });
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitFulfillLink(token, normalizeFormValues(values, schema));
      Toast.success({ content: t('提交成功，剩余 {n} 次额度', { n: result.remaining }) });
      setValues(emptyFormValues(schema));
      await load();
    } catch (err) {
      Toast.error({ content: err instanceof Error ? err.message : t('提交失败') });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 640, margin: '32px auto', padding: '0 16px 48px' }}>
      <h1 style={{ fontSize: 20, marginBottom: 6 }}>{data.productName}</h1>
      <p style={{ fontSize: 13, color: '#999', marginBottom: 20 }}>
        {t('凭链接填单消耗额度，每提交一单消耗相应额度，处理进度会在下方实时更新。')}
        {data.expiresAt ? ` ${t('链接有效期至')} ${fmtTime(data.expiresAt)}` : ''}
      </p>

      {/* 额度账 */}
      <div style={{ border: '1px solid #e8e8e8', borderRadius: 8, padding: '14px 16px', marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 8 }}>
          <span>{t('额度总数')}：{quota.total}</span>
          <span>{t('已用')}：{quota.used}</span>
          <span>{t('剩余')}：{quota.remaining}</span>
        </div>
        <div style={{ height: 10, borderRadius: 5, background: '#f0f0f0', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${progressPct}%`, background: '#0064fa', transition: 'width .3s' }} />
        </div>
        <div style={{ fontSize: 12, color: '#999', marginTop: 6 }}>{progressPct}%</div>
      </div>

      {/* 填单表单 */}
      {schema ? (
        formClosed ? (
          <div style={{ border: '1px solid #e8e8e8', borderRadius: 8, padding: '14px 16px', marginBottom: 20, color: '#999', fontSize: 13 }}>
            {data.closed ? t('该链接已关闭，不能再提交。') : t('额度已用完，表单已关闭，以下为处理进度。')}
          </div>
        ) : (
          <div style={{ border: '1px solid #e8e8e8', borderRadius: 8, padding: '14px 16px', marginBottom: 20 }}>
            <UpstreamForm schema={schema} values={values} onChange={setValues} />
            <div style={{ marginTop: 12 }}>
              <Button theme="solid" type="primary" loading={submitting} onClick={() => void submit()}>
                {t('提交')}
              </Button>
            </div>
          </div>
        )
      ) : null}

      {/* 工作台时间线 */}
      <h2 style={{ fontSize: 16, marginBottom: 12 }}>{t('处理进度')}</h2>
      {(data.submissions || []).length ? (
        <div>
          {(data.submissions || []).map((sub) => {
            const kind = upstreamStatusKind(sub.status, sub);
            const color = KIND_COLOR[kind];
            const statusText = kind === 'done' ? t('已完成') : kind === 'failed' ? t('处理失败') : t('处理中');
            return (
              <div
                key={sub.id}
                style={{
                  borderLeft: `3px solid ${color}`,
                  padding: '8px 12px',
                  marginBottom: 12,
                  background: '#fafafa',
                  borderRadius: '0 6px 6px 0',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ color, fontWeight: 600 }}>{statusText}</span>
                  {sub.quotaUsed ? <span style={{ color: '#999' }}>{t('消耗额度')} {sub.quotaUsed}</span> : null}
                </div>
                {sub.values ? (
                  <div style={{ color: '#555', marginBottom: 4, wordBreak: 'break-all' }}>
                    {Object.entries(sub.values)
                      .filter(([key]) => key !== 'rows')
                      .map(([key, value]) => `${key}：${String(value ?? '')}`)
                      .join(' · ')}
                    {Array.isArray((sub.values as any).rows)
                      ? ((sub.values as any).rows as Array<Record<string, unknown>>)
                          .map((row) => Object.entries(row).map(([key, value]) => `${key}：${String(value ?? '')}`).join('，'))
                          .join('；')
                      : ''}
                  </div>
                ) : null}
                <div style={{ color: '#999', lineHeight: 1.7 }}>
                  <div>{t('提交时间')}：{fmtTime(sub.submittedAt) || '-'}</div>
                  <div>{t('开始处理')}：{fmtTime(sub.startedAt) || '-'}</div>
                  <div>{t('完成时间')}：{fmtTime(sub.finishedAt) || '-'}</div>
                </div>
                {kind === 'done' && sub.resultText ? <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{sub.resultText}</div> : null}
                {kind === 'failed' && sub.errorZh ? <div style={{ marginTop: 4, color: '#c0392b' }}>{sub.errorZh}</div> : null}
              </div>
            );
          })}
        </div>
      ) : (
        <p style={{ fontSize: 13, color: '#999' }}>{t('暂无提交记录')}</p>
      )}
    </div>
  );
}
