import { useEffect, useState } from 'react';
import { Button, Input, Modal, Spin, Tooltip } from '@douyinfe/semi-ui';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronRight, History, Package, RefreshCw, Search, SearchX, ArrowDownWideNarrow, ArrowUpWideNarrow } from 'lucide-react';
import { apiGet } from '../api';
import { ListPager, StatusFilter } from '../framework/ListControls';
import { useI18n } from '../i18n';
import './product-inventory-logs.css';

interface InventoryLog {
  logId: number;
  productId?: number;
  productName?: string;
  picThumb?: string;
  skuValue?: string;
  sn?: string;
  oldNumber?: number | null;
  number?: number | null;
  changeNumber?: number | null;
  type?: number;
  desc?: string;
  addTime?: string;
}

const quantity = (n?: number | null) => n == null ? '—' : n.toLocaleString();

function Movement({ row }: { row: InventoryLog }) {
  const { t } = useI18n();
  const delta = row.changeNumber ?? (row.number != null && row.oldNumber != null ? row.number - row.oldNumber : null);
  const direction = row.type || Math.sign(delta ?? 0);
  const incoming = direction === 1;
  const outgoing = direction === 2 || direction === -1;
  return <span className="pil-movement" data-flow={incoming ? 'in' : outgoing ? 'out' : ''}>
    {incoming ? <ArrowDownLeft size={15} /> : outgoing ? <ArrowUpRight size={15} /> : null}
    {incoming ? t('入库') : outgoing ? t('出库') : t('变化量')}
    <b>{delta ? (outgoing ? '−' : '+') + quantity(Math.abs(delta)) : quantity(delta)}</b>
  </span>;
}

function Product({ row }: { row: InventoryLog }) {
  const [failed, setFailed] = useState(false);
  return <span className="pil-product">
    <span className="pil-thumb">{row.picThumb && !failed
      ? <img src={row.picThumb} alt="" onError={() => setFailed(true)} /> : <Package size={21} strokeWidth={1.6} />}</span>
    <span><strong>{row.productName || '—'}</strong>
      <small>{[row.skuValue, row.sn || (row.productId && 'ID ' + row.productId)].filter(Boolean).join(' · ')}</small>
    </span>
  </span>;
}

const initial = { page: 1, size: 10, type: '0', keyword: '', sortOrder: 'desc' };

export default function ProductInventoryLogs() {
  const { t } = useI18n();
  const [query, setQuery] = useState(initial);
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState<InventoryLog>();
  const [result, setResult] = useState<{ rows: InventoryLog[]; total: number }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const update = (patch: Partial<typeof initial>) => setQuery(q => ({ ...q, page: 1, ...patch }));
  const refresh = () => setQuery(q => ({ ...q }));
  const filtered = query.type !== '0' || !!query.keyword;
  const ascending = query.sortOrder === 'asc';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    apiGet<{ records?: InventoryLog[]; list?: InventoryLog[]; total?: number }>('/product/productInventoryLog/list', {
      ...query, sortField: 'add_time',
    }).then(data => {
      if (!active) return;
      const rows = data.records ?? data.list ?? [];
      const total = data.total ?? rows.length;
      const last = Math.max(1, Math.ceil(total / query.size));
      if (query.page > last) {
        setQuery({ ...query, page: last });
        return;
      }
      setResult({ rows, total });
    }).catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query]);

  return <section className="pil" aria-label={t('库存日志')}>
    <div className="pil-toolbar">
      <div className="pil-heading">
        <h1>{t('库存日志')}</h1>
        <StatusFilter label={t('出入库类型')} value={query.type} onChange={type => update({ type })}
          options={['全部', '入库', '出库'].map((label, index) => ({ value: String(index), label: t(label) }))} />
      </div>
      <form onSubmit={event => { event.preventDefault(); update({ keyword: draft.trim() }); }}>
        <Input prefix={<Search size={16} />} placeholder={t('搜索商品名称')} aria-label={t('搜索商品名称')}
          value={draft} showClear onChange={value => {
            setDraft(value);
            if (!value && query.keyword) update({ keyword: '' });
          }} />
        <Button theme="solid" htmlType="submit">{t('搜索')}</Button>
        <Button icon={ascending ? <ArrowUpWideNarrow size={16} /> : <ArrowDownWideNarrow size={16} />}
          onClick={() => update({ sortOrder: ascending ? 'desc' : 'asc' })}>
          {t(ascending ? '最早优先' : '最新优先')}
        </Button>
        <Tooltip content={t('刷新')}><Button aria-label={t('刷新')} disabled={loading} icon={<RefreshCw size={16} />} onClick={refresh} /></Tooltip>
      </form>
    </div>
    <div aria-busy={loading}>
      <div className="pil-grid pil-labels" aria-hidden="true">
        {['商品 / 规格', '库存变化', '变化量', '操作说明', '操作时间'].map(label => <span key={label}>{t(label)}</span>)}
      </div>
      {error ? <div className="pil-state" role="alert">{t('加载失败')}<Button onClick={refresh}>{t('重试')}</Button></div>
        : !result?.rows.length ? <div className="pil-state" role="status">
          {loading ? <Spin /> : filtered ? <><SearchX size={32} />{t('没有符合条件的库存日志')}
            <Button onClick={() => { setDraft(''); update({ keyword: '', type: '0' }); }}>{t('清空筛选')}</Button></>
            : <><History size={32} />{t('暂无库存日志')}</>}
        </div> : <>
          {result.rows.map(row => <button key={row.logId} className="pil-grid pil-row" onClick={() => setSelected(row)} disabled={loading} aria-haspopup="dialog">
            <Product row={row} />
            <span className="pil-stock">{quantity(row.oldNumber)}<ArrowRight size={15} aria-label={t('变为')} /><b>{quantity(row.number)}</b></span>
            <Movement row={row} />
            <span className="pil-desc">{row.desc || '—'}</span>
            <time>{row.addTime || '—'}</time><ChevronRight size={16} />
          </button>)}
          <ListPager page={query.page} pageSize={query.size} total={result.total}
            onChange={page => update({ page })} onSizeChange={size => update({ size })} />
        </>}
    </div>
    <Modal title={t('库存变动详情')} visible={!!selected} onCancel={() => setSelected(undefined)} footer={null} centered width="min(460px, 94vw)">
      {selected && <div className="pil-detail">
        <Product key={selected.logId} row={selected} />
        <div className="pil-summary">
          <span><small>{t('变化前库存')}</small><b>{quantity(selected.oldNumber)}</b></span>
          <Movement row={selected} />
          <span><small>{t('变化后库存')}</small><b>{quantity(selected.number)}</b></span>
        </div>
        <dl>{[['日志编号', selected.logId], ['商品编号', selected.sn], ['规格', selected.skuValue], ['操作时间', selected.addTime], ['操作说明', selected.desc]].map(([label, value]) =>
          <div key={label}><dt>{t(String(label))}</dt><dd>{value || '—'}</dd></div>)}</dl>
      </div>}
    </Modal>
  </section>;
}
