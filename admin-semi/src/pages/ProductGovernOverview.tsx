import { useCallback, useEffect, useState } from 'react';
import { Button, Spin, Table, Toast } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import './NewMenuPages.css';

interface Counts {
  onSale: number;
  inWarehouse: number;
  pendingAudit: number;
  auditRejected: number;
  saleBanned: number;
}
interface ShopRow extends Counts {
  shopId: number;
  shopName?: string;
}
interface Overview {
  totals: Counts;
  pendingBrandCount?: number | null;
  shops: { records?: ShopRow[]; total?: number };
}

const EMPTY_COUNTS: Counts = { onSale: 0, inWarehouse: 0, pendingAudit: 0, auditRejected: 0, saleBanned: 0 };
const METRICS: Array<{ key: keyof Counts; label: string }> = [
  { key: 'onSale', label: '出售中' },
  { key: 'inWarehouse', label: '仓库中' },
  { key: 'pendingAudit', label: '待审核' },
  { key: 'auditRejected', label: '审核驳回' },
  { key: 'saleBanned', label: '禁售' },
];

/** 商城 › 商品管理 › 商品概览（原版 views/product/productOverview/Index.vue）。 */
export default function ProductGovernOverview() {
  const { t } = useI18n();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(15);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiGet<Overview>('/product/product/governOverview', { page, size });
      setOverview(result || { totals: EMPTY_COUNTS, shops: { records: [], total: 0 } });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('请求失败') });
    } finally {
      setLoading(false);
    }
  }, [page, size]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = { ...EMPTY_COUNTS, ...(overview?.totals || {}) };
  const rows = overview?.shops?.records || [];
  const total = Number(overview?.shops?.total || 0);
  const pages = Math.max(1, Math.ceil(total / size));
  const numberText = (value: unknown) => Number(value || 0).toLocaleString('en-US');
  const auditLink = (row: ShopRow) => (
    <Button
      theme="borderless"
      size="small"
      style={{ padding: 0, height: 'auto' }}
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent('admin-navigate', {
            detail: { page: 'productAuditManage', params: { shopId: String(row.shopId) } },
          }),
        )
      }
    >
      {numberText(row.pendingAudit)}
    </Button>
  );

  const columns = [
    {
      title: t('店铺'),
      dataIndex: 'shopName',
      width: 200,
      render: (_: unknown, row: ShopRow) => (Number(row.shopId) === 0 ? t('官方自营') : row.shopName || '-'),
    },
    ...METRICS.map((metric) => ({
      title: t(metric.label),
      dataIndex: metric.key,
      width: 120,
      render: (value: unknown, row: ShopRow) =>
        metric.key === 'pendingAudit' ? auditLink(row) : numberText(value),
    })),
    {
      title: t('商品总数'),
      key: 'allCount',
      width: 120,
      render: (_: unknown, row: ShopRow) =>
        numberText(Number(row.onSale || 0) + Number(row.inWarehouse || 0) + Number(row.pendingAudit || 0) + Number(row.auditRejected || 0)),
    },
  ];

  return (
    <div className="new-page">
      <div className="new-page-card">
        <Spin spinning={loading}>
          <div className="new-metric-grid">
            {METRICS.map((metric) => (
              <div className="new-metric" key={metric.key}>
                <span className="new-metric-label">{t(metric.label)}</span>
                <strong className="new-metric-value">{numberText(totals[metric.key])}</strong>
              </div>
            ))}
            {overview?.pendingBrandCount != null ? (
              <div className="new-metric">
                <span className="new-metric-label">{t('待审核品牌')}</span>
                <strong className="new-metric-value">{numberText(overview.pendingBrandCount)}</strong>
              </div>
            ) : null}
          </div>
        </Spin>
      </div>
      <div className="new-page-card">
        <div className="new-page-toolbar">
          <h3 style={{ margin: 0 }}>{t('店铺商品概览')}</h3>
          <span className="new-page-muted">{t('按店铺查看在售、仓库、审核等状态的商品数量；点击待审核数量可进入该店铺的审核队列。')}</span>
        </div>
        <Spin spinning={loading}>
          <Table
            rowKey="shopId"
            columns={columns}
            dataSource={rows}
            pagination={false}
            size="middle"
            empty={<div className="new-page-muted" style={{ padding: '28px 0', textAlign: 'center' }}>{t('暂无数据')}</div>}
          />
        </Spin>
        {total > 0 ? (
          <div className="new-page-pager">
            <span>{t('共 {total} 条', { total })}</span>
            <select
              aria-label={t('每页条数')}
              value={size}
              onChange={(event) => {
                setSize(Number(event.target.value));
                setPage(1);
              }}
            >
              {[15, 30, 50].map((n) => (
                <option key={n} value={n}>{t('{n} 条/页', { n })}</option>
              ))}
            </select>
            <Button size="small" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>{t('上一页')}</Button>
            <span>{page} / {pages}</span>
            <Button size="small" disabled={page >= pages || loading} onClick={() => setPage((p) => Math.min(pages, p + 1))}>{t('下一页')}</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
