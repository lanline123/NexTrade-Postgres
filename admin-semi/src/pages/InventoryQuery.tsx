import { useEffect, useState } from 'react';
import { Button, Input, Modal, Select, Spin, Table, Tooltip } from '@douyinfe/semi-ui';
import { CircleHelp, History, Package, LayoutGrid, List, RefreshCw, Search, SearchX } from 'lucide-react';
import { apiGet } from '../api';
import { ListPager, StatusFilter, useListWidth } from '../framework/ListControls';
import { formatListAmount } from '../framework/valueFormat';
import { useI18n } from '../i18n';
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
    {value <= 0 && <em>{t('缺货')}</em>}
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
        scroll={{ y: 340 }} empty={result ? t('暂无出入库记录') : t('加载中')}
        dataSource={result?.rows.map((entry, index) => ({ ...entry, id: index })) ?? []}
        columns={[
          { title: t('时间'), dataIndex: 'createTime', width: '36%', render: value => value || '—' },
          { title: t('出入库类型'), dataIndex: 'desc', render: (value, log) => value || (log.inOrOut === 1 ? t('入库') : log.inOrOut === 2 ? t('出库') : '—') },
          { title: t('出入库数量'), dataIndex: 'quantity', width: '30%', align: 'right',
            render: (value, log) => {
              if (value == null) return '—';
              const amount = log.inOrOut === 2 ? -Math.abs(value) : Number(value);
              return <b className="iq-delta" data-out={amount < 0}>{amount > 0 ? '+' : ''}{amount.toLocaleString()}</b>;
            } },
        ]} />}
    <ListPager page={page} pageSize={logSize} total={result?.total ?? 0} onChange={setPage} />
  </Modal>;
}

const types = ['全部商品类型', '实物商品', '虚拟商品', '卡密商品', '付费内容', '预约上门', '预约到店'];
const initialFilters = { keyword: '', hasUpstream: '', productType: 0 };
type StockPage = { records: InventoryRow[]; total: number };

export default function InventoryQuery() {
  const { t } = useI18n();
  const { ref, width } = useListWidth();
  const [selected, setSelected] = useState<InventoryRow>();
  const [grid, setGrid] = useState(false);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState({ ...initialFilters, page: 1, size: 10 });
  const [result, setResult] = useState<StockPage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const cards = grid || width < 900;
  const filtered = Boolean(draft || query.productType || query.hasUpstream);

  useEffect(() => {
    if (draft.trim() === query.keyword) return;
    const timer = window.setTimeout(() => {
      setQuery(prev => ({ ...prev, keyword: draft.trim(), page: 1 }));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft, query.keyword]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    apiGet<StockPage>('/product/stock/page', { ...query, productType: query.productType || undefined })
      .then(data => {
        if (!active) return;
        const last = Math.max(1, Math.ceil(data.total / query.size));
        if (query.page > last) {
          setQuery({ ...query, page: last });
          return;
        }
        setResult(data);
      })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query]);

  function filter(values: Partial<typeof initialFilters>) {
    setQuery({ ...query, keyword: draft.trim(), ...values, page: 1 });
  }
  function reset() {
    setDraft('');
    filter(initialFilters);
  }
  const refresh = () => setQuery({ ...query });
  const stockLabel = <span className="iq-heading">{t('可用库存')}
    <Tooltip content={t('上游库存取最近同步值。多个货源不能合并发货，显示单一货源最大可售量。')}>
      <button type="button" aria-label={t('库存说明')}><CircleHelp size={14} /></button>
    </Tooltip>
  </span>;

  return <div ref={ref} className="inventory-query-page">
    <section className="iq-panel">
      <StatusFilter label={t('库存来源')} value={query.hasUpstream}
        options={[{ label: t('全部货源'), value: '' }, { label: t('仅本地货源'), value: 'false' }, { label: t('含上游货源'), value: 'true' }]}
        onChange={hasUpstream => filter({ hasUpstream })} />
      <div className="iq-tools">
        <Input prefix={<Search className="iq-search-icon" size={16} />} showClear aria-label={t('关键词')} value={draft}
          placeholder={t('商品名称、规格、编码或条形码')} onChange={setDraft} onEnterPress={() => filter({})} />
        <Select aria-label={t('商品类型')} value={query.productType}
          optionList={types.map((label, value) => ({ label: t(label), value }))}
          onChange={value => filter({ productType: Number(value) })} />
        <Button theme="borderless" type="tertiary" disabled={!filtered} onClick={reset}>{t('重置')}</Button>
        <div className="iq-actions">
          <Button type="tertiary" theme="borderless" aria-label={t('刷新')} title={t('刷新')}
            icon={<RefreshCw size={16} />} onClick={refresh} disabled={loading} />
          {width >= 900 && <div className="iq-switch">
            {[List, LayoutGrid].map((Icon, index) => {
              const label = t(index ? '卡片视图' : '列表视图');
              return <button key={label} type="button" aria-label={label} title={label}
                aria-pressed={grid === Boolean(index)} onClick={() => setGrid(Boolean(index))}><Icon size={17} /></button>;
            })}
          </div>}
        </div>
      </div>
    </section>
    <div aria-busy={loading}>
      {error ? <div className="iq-state" role="alert">{t('加载失败')}<Button onClick={refresh}>{t('重试')}</Button></div>
        : !result ? <div className="iq-state"><Spin />{t('加载中')}</div>
        : !result.records.length ? <div className="iq-state" role="status"><SearchX size={32} />
          {loading ? t('加载中') : filtered ? t('没有符合条件的商品') : t('暂无库存数据')}
          {filtered && <Button onClick={reset}>{t('清空筛选')}</Button>}</div>
        : <Spin spinning={loading}>
          <table className={cards ? 'iq-table iq-cards' : 'iq-table'} aria-label={t('库存查询')}>
            <thead><tr>
              <th>{t('商品信息')}</th><th>{t('商品规格')}</th><th>{t('库存来源')}</th>
              <th>{stockLabel}</th><th>{t('成本')}</th><th>{t('操作')}</th>
            </tr></thead>
            <tbody>{result.records.map(row => <tr key={row.productId + '-' + (row.productSkuId ?? 0)}>
              <td><ProductCell row={row} /></td>
              <td><div className="iq-spec">{row.productSkuName || t('默认规格')}
                {row.productSkuId != null && <small>SKU {row.productSkuId}</small>}</div></td>
              <td>{row.stockSource && sources[row.stockSource]
                ? <span className="iq-source" data-source={row.stockSource}>{t(sources[row.stockSource])}</span> : '—'}</td>
              <td>{cards && stockLabel}<Quantity row={row} /></td>
              <td>{cards && <small>{t('成本')}</small>}{formatListAmount(row.productCost)}</td>
              <td><Button theme={cards ? 'light' : 'borderless'} icon={<History size={15} />}
                onClick={() => setSelected(row)}>{t('出入库明细')}</Button></td>
            </tr>)}</tbody>
          </table>
          <ListPager page={query.page} pageSize={query.size} total={result.total}
            onChange={page => setQuery({ ...query, page })}
            onSizeChange={size => setQuery({ ...query, size, page: 1 })} />
        </Spin>}
    </div>
    {selected && <StockLogs row={selected} close={() => setSelected(undefined)} />}
  </div>;
}
