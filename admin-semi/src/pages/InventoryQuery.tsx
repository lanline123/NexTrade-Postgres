import { useEffect, useState } from 'react';
import { Button, Modal, Table, Tooltip } from '@douyinfe/semi-ui';
import { CircleHelp, History, Package } from 'lucide-react';
import { apiGet } from '../api';
import ListPage from '../framework/ListPage';
import { ListPager } from '../framework/ListControls';
import { formatListAmount } from '../framework/valueFormat';
import { useI18n } from '../i18n';
import type { ColumnConfig } from '../framework/types';
import './inventory-query.css';

const sources = {
  local: '本地库存', upstream: '上游同步', mixed: '混合货源', card: '本地卡券', reservation: '预约商品',
};

interface InventoryRow {
  productId: number;
  productSkuId?: number | null;
  productName: string;
  productSn?: string;
  productTsn?: string;
  productPicThumb?: string;
  productSkuName?: string;
  productUnit?: string;
  currentProductStock?: number | null;
  productCost?: number | string;
  stockSource?: keyof typeof sources;
}

interface StockLogRow {
  desc?: string;
  quantity?: number | null;
  inOrOut?: number;
  createTime?: string;
}

function ProductCell({ row }: { row: InventoryRow }) {
  const [failed, setFailed] = useState('');
  const src = row.productPicThumb;
  return <div className="iq-product">
    <span className="iq-thumb">
      {src && failed !== src ? <img src={src} alt="" onError={() => setFailed(src)} /> : <Package size={20} />}
    </span>
    <div>
      <strong title={row.productName}>{row.productName || '—'}</strong>
      <small>{row.productSn || ('ID ' + row.productId)}{row.productTsn && row.productTsn !== row.productSn ? ' · ' + row.productTsn : ''}</small>
    </div>
  </div>;
}

function Quantity({ row }: { row: InventoryRow }) {
  const { t } = useI18n();
  const value = row.currentProductStock;
  if (value == null) return <span className="iq-muted">{t(row.stockSource === 'reservation' ? '不适用' : '暂无数据')}</span>;
  return <span className="iq-stock" data-empty={value <= 0}>
    <b>{value.toLocaleString()}</b>
    {row.productUnit && <small>{row.productUnit}</small>}
    {value === 0 && <em>{t('缺货')}</em>}
  </span>;
}

const logSize = 10;
function StockLogs({ row, close }: { row: InventoryRow; close: () => void }) {
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ rows: StockLogRow[]; total: number }>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setError(false);
    setResult(undefined);
    apiGet<{ records?: StockLogRow[]; list?: StockLogRow[]; total?: number }>('/product/stock/stockDetail', {
      productId: row.productId, skuId: row.productSkuId ?? undefined, page, size: logSize,
    }).then(data => {
      if (!active) return;
      const rows = data?.records ?? data?.list ?? [];
      setResult({ rows, total: data?.total ?? rows.length });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [row, page, retry]);

  return <Modal className="iq-logs" title={t('出入库明细')} visible footer={null} onCancel={close} width="min(740px, 94vw)" centered>
    <div className="iq-summary">
      <ProductCell row={row} />
      <span>{row.productSkuName || t('默认规格')}</span>
      <div><small>{t('可用库存')}</small><Quantity row={row} /></div>
    </div>
    {(row.stockSource === 'upstream' || row.stockSource === 'mixed') &&
      <p className="iq-muted">{t('这里只显示本地出入库记录，上游库存同步不计入明细。')}</p>}
    {error ? <div role="alert">{t('加载失败')} <Button onClick={() => setRetry(n => n + 1)}>{t('重试')}</Button></div> :
      <Table size="small" pagination={false} loading={!result} rowKey="id"
        scroll={{ y: 380 }} empty={result ? t('暂无出入库记录') : t('加载中')}
        dataSource={result?.rows.map((entry, index) => ({ ...entry, id: index })) ?? []}
        columns={[
          { title: t('时间'), dataIndex: 'createTime', width: 180, render: value => value || '—' },
          { title: t('出入库类型'), dataIndex: 'desc', render: (value, log) => value || (log.inOrOut === 1 ? t('入库') : log.inOrOut === 2 ? t('出库') : '—') },
          { title: t('出入库数量'), dataIndex: 'quantity', width: 120, align: 'right',
            render: (value, log) => {
              if (value == null) return '—';
              const amount = log.inOrOut === 2 ? -Math.abs(value) : Number(value);
              return <b className="iq-delta" data-out={amount < 0}>{amount > 0 ? '+' : ''}{amount.toLocaleString()}</b>;
            } },
        ]} />}
    <ListPager page={page} pageSize={logSize} total={result?.total ?? 0} onChange={setPage} />
  </Modal>;
}

export default function InventoryQuery() {
  const { t } = useI18n();
  const [selected, setSelected] = useState<InventoryRow>();
  const columns: ColumnConfig<InventoryRow>[] = [
    { title: '商品信息', dataIndex: 'productName', width: 300, render: (_, row) => <ProductCell row={row} /> },
    { title: '商品规格', dataIndex: 'productSkuName', width: 155,
      render: (value, row) => <div className="iq-spec">{value || t('默认规格')}
        {row.productSkuId != null && <small>SKU {row.productSkuId}</small>}</div> },
    { title: '库存来源', dataIndex: 'stockSource', width: 115, render: (_, row) => row.stockSource && sources[row.stockSource]
      ? <span className="iq-source" data-source={row.stockSource}>{t(sources[row.stockSource])}</span> : '—' },
    { title: <span className="iq-heading">{t('可用库存')}
        <Tooltip content={t('上游库存取最近同步值。多个货源不能合并发货，显示单一货源最大可售量。')}>
          <button type="button" aria-label={t('库存说明')}><CircleHelp size={14} /></button>
        </Tooltip></span>,
      dataIndex: 'currentProductStock', width: 145, render: (_, row) => <Quantity row={row} /> },
    { title: '成本', dataIndex: 'productCost', width: 112, render: value => formatListAmount(value) },
  ];

  return <div className="inventory-query-page">
    <ListPage<InventoryRow> api="/product/stock/page"
      rowKey={row => row.productId + '-' + (row.productSkuId ?? 0)} actionWidth={130}
      filters={[
        { field: 'keyword', label: '关键词', type: 'input', placeholder: '商品名称、规格、编码或条形码', width: 270 },
        { field: 'hasUpstream', label: '库存来源', type: 'select', width: 145, placeholder: '全部货源',
          options: [{ label: '含上游货源', value: 'true' }, { label: '仅本地货源', value: 'false' }] },
        { field: 'productType', label: '商品类型', type: 'select', width: 140, placeholder: '全部商品类型',
          options: ['实物商品', '虚拟商品', '卡密商品', '付费内容', '预约上门', '预约到店'].map((label, index) => ({ label, value: index + 1 })) },
      ]}
      columns={columns}
      rowActions={row => <Button theme="borderless" size="small" icon={<History size={15} />}
        onClick={() => setSelected(row)}>{t('出入库明细')}</Button>} />
    {selected && <StockLogs row={selected} close={() => setSelected(undefined)} />}
  </div>;
}
