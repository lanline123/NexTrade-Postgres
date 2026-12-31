import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Dropdown, Input, Modal, Radio, RadioGroup, Select, TextArea, Toast } from '@douyinfe/semi-ui';
import { CalendarRange, ChevronDown, CircleCheck, Clock3, Download, History, Ellipsis, FileSpreadsheet, Flag, PackageOpen, Printer, RefreshCw, Search, SlidersHorizontal, Truck, Upload } from 'lucide-react';
import { apiGet, apiPost, apiUpload, getToken } from '../api';
import { useI18n } from '../i18n';
import OrderDetailModal from '../components/OrderDetailModal';
import { confirmAction } from '../framework/confirm';
import DateRangeFilter from '../framework/DateRangeFilter';
import EmptyState from '../framework/EmptyState';
import LoadingSkeleton from '../framework/LoadingSkeleton';
import { FilterChip, ListPager, StatusBadge } from '../framework/ListControls';
import { formatListAmount as money } from '../framework/valueFormat';
import { printDeliverySlips } from './printDeliverySlips';
import { CopyValue, Goods } from './OrderListCard';
import { isPickup, marks, orderStatusTone, type ListOrder } from './orderListModel';
import DeliverySheet, { readyToShip, recipient } from './DeliverySheet';
import './orders.css';
import './deliver-orders.css';
import { ExchangeAmount, ExchangeHeader, type ExchangeAmounts } from './ExchangeOrderControls';
import './cycle-orders.css';

type DeliverOrderRow = ListOrder & ExchangeAmounts & { payTime?: string; shippingTime?: string; receivedTime?: string; isExchangeOrder?: number };
export type DeliverOrdersVariant = 'deliver' | 'exchange' | 'cycle';

const TABS = [
  { value: 1, label: '待发货', countField: 'confirmedCount', icon: PackageOpen },
  { value: 2, label: '已发货', countField: 'processingCount', icon: Truck },
  { value: 5, label: '已完成', countField: 'completedCount', icon: CircleCheck },
];
const FULL_TABS = [
  { value: -1, label: '全部', countField: 'allCount' },
  { value: 0, label: '待支付', countField: 'pendingCount' },
  ...TABS.slice(0, 2),
  { value: 3, label: '已取消', countField: 'cancelledCount' },
  { value: 4, label: '无效', countField: 'invalidCount' },
  TABS[2],
  { value: -2, label: '已删除', countField: 'deletedCount' },
];
const cycleStages = [
  { value: -1, label: '全部订单', countField: 'allCount', icon: CalendarRange },
  { value: 0, label: '待支付', countField: 'pendingCount', icon: Clock3 },
  ...TABS,
];
const otherStages = FULL_TABS.filter(tab => !cycleStages.some(stage => stage.value === tab.value));

function OrderHistory({ row }: { row: DeliverOrderRow }) {
  const { t } = useI18n();
  const events = [
    ['下单', row.addTime], ['支付', row.payTime], ['发货', row.shippingTime], ['收货', row.receivedTime],
  ] as const;
  return <ol id={'cycle-history-' + row.orderId} className="cycle-history" aria-label={t('订单进度')}>
    {events.map(([label, time]) => time && <li key={label}>
      <strong>{t(label)}</strong><time>{time}</time>
    </li>)}
  </ol>;
}

const emptyFilters = { keyword: '', outTradeNo: '', address: '', email: '', mobile: '', mark: -1, addTime: [] as string[] };
const advanced = { outTradeNo: '交易单号', mobile: '手机号', address: '详细地址', email: 'Email' };
interface ImportResult {
  successCount: number;
  failCount: number;
  failDetails?: Array<{ rowNum: number; orderSn: string; reason: string }>;
}

type FilterKey = keyof typeof emptyFilters;
type AdvancedKey = keyof typeof advanced;

export default function DeliverOrders({ variant = 'deliver' }: { variant?: DeliverOrdersVariant }) {
  return <DeliveryList key={variant} variant={variant} />;
}

function DeliveryList({ variant }: { variant: DeliverOrdersVariant }) {
  const { t } = useI18n();
  const cycle = variant === 'cycle';
  const [historyId, setHistoryId] = useState<number>();
  const exchange = variant === 'exchange';
  const tabs = variant === 'deliver' ? TABS : FULL_TABS;
  const [activeTab, setActiveTab] = useState(tabs[0].value);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [rows, setRows] = useState<DeliverOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [expanded, setExpanded] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [detailId, setDetailId] = useState<number>();
  const [markTarget, setMarkTarget] = useState<number[]>([]);
  const [markForm, setMarkForm] = useState({ mark: 0, adminNote: '' });
  const [shipping, setShipping] = useState<{ orders: ListOrder[]; batch: boolean }>();
  const [excelOpen, setExcelOpen] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult>();
  const [file, setFile] = useState<File>();
  const [saving, setSaving] = useState(false);
  const shipTrigger = useRef<HTMLButtonElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const reload = () => setReloadKey(key => key + 1);
  const query = useMemo(() => {
    const { addTime, mark, ...rest } = applied;
    return {
      ...rest, mark: mark === -1 ? undefined : mark,
      addStartTime: addTime[0], addEndTime: addTime[1],
      ...(variant === 'exchange' ? { isExchangeOrder: 1 } : variant === 'cycle' ? { isCycleOrder: 1 } : {}),
    };
  }, [applied, variant]);

  useEffect(() => {
    let alive = true;
    setCounts({});
    apiGet<Record<string, number>>('/order/order/statusCount', query)
      .then(data => { if (alive) setCounts(data || {}); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [query, reloadKey]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setSelectedIds([]);
    setHistoryId(undefined);
    setError('');
    apiGet<{ records: DeliverOrderRow[]; total: number }>('/order/order/list', {
      ...query, page, size, orderStatus: activeTab === -1 ? undefined : activeTab, sortField: 'orderId', sortOrder: 'desc',
    }).then(data => {
      if (!alive) return;
      if (page > 1 && !data.records?.length) { setPage(1); return; }
      setRows(data.records || []);
      setTotal(data.total || 0);
    }).catch(reason => {
      if (!alive) return;
      setRows([]);
      setTotal(0);
      setError(reason.message || t('加载失败'));
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [query, activeTab, page, size, reloadKey, t]);

  const search = () => { setPage(1); setApplied({ ...filters }); };
  const reset = () => { setFilters(emptyFilters); setApplied({ ...emptyFilters }); setPage(1); };
  const chips = (Object.keys(applied) as FilterKey[]).filter(key =>
    key === 'mark' ? applied.mark !== -1 : key === 'addTime' ? applied.addTime.length > 0 : !!applied[key]);
  const removeFilter = (key: FilterKey) => {
    setFilters(prev => ({ ...prev, [key]: emptyFilters[key] }));
    setApplied(prev => ({ ...prev, [key]: emptyFilters[key] }));
    setPage(1);
  };
  const selected = rows.filter(row => selectedIds.includes(row.orderId));
  const eligible = selected.filter(readyToShip);
  const allSelected = !!rows.length && selected.length === rows.length;
  const openMark = (row?: DeliverOrderRow) => {
    const existing = row ?? (selected.length === 1 ? selected[0] : undefined);
    setMarkForm({ mark: existing?.mark || 0, adminNote: existing?.adminNote || '' });
    setMarkTarget(row ? [row.orderId] : selectedIds);
  };
  const submitMark = async () => {
    if (saving || !markTarget.length) return;
    setSaving(true);
    try {
      const target = markTarget.length === 1 ? { id: markTarget[0] } : { ids: markTarget.join(',') };
      await apiPost('/order/order/setAdminNote', { ...markForm, ...target });
      Toast.success(t('操作成功'));
      setMarkTarget([]);
      reload();
    } catch (reason) {
      Toast.error(reason instanceof Error ? reason.message : t('操作失败'));
    } finally { setSaving(false); }
  };

  const importExcel = async () => {
    if (!file || saving) return;
    setSaving(true);
    try {
      const result = await apiUpload<ImportResult>('/order/order/batchDeliverImport', file);
      if (result?.failCount) {
        setImportResult(result);
        setFile(undefined);
      } else {
        Toast.success(t('导入成功'));
        setExcelOpen(false);
      }
      reload();
    } catch (reason) {
      Toast.error(reason instanceof Error ? reason.message : t('导入失败'));
    } finally { setSaving(false); }
  };
  const downloadTemplate = async () => {
    try {
      const res = await fetch('/adminapi/order/order/downloadDeliverTemplate', {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok || res.headers.get('Content-Type')?.includes('json')) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = '批量发货模板.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { Toast.error(t('模板下载失败')); }
  };

  const operate = (row: DeliverOrderRow, action: 'cancelOrder' | 'delOrder' | 'confirmReceipt') => {
    const cancel = action === 'cancelOrder';
    const receive = action === 'confirmReceipt';
    confirmAction({
      title: t(receive ? '确认订单已收货吗？' : cancel ? '取消订单' : '确认删除订单吗？'),
      content: <>{row.orderSn}{!receive && <p>{t(cancel ? '取消后订单将不可恢复，确认取消该订单？' : '被删除的订单可以通过筛选查找并恢复')}</p>}</>,
      danger: !receive,
      onOk: async () => {
        try {
          await apiPost('/order/order/' + action, { id: row.orderId });
          Toast.success(t('操作成功'));
          reload();
        } catch (reason) { Toast.error(reason instanceof Error ? reason.message : t('操作失败')); }
      },
    });
  };

  const switchStatus = (next: number) => {
    if (next === activeTab) return;
    setSelectedIds([]);
    setActiveTab(next);
    setPage(1);
  };
  const utilities = <div className="dl-utilities">
    {activeTab === 1 && <Button type="tertiary" theme="outline" icon={<FileSpreadsheet size={16} />}
      onClick={() => { setFile(undefined); setImportResult(undefined); setExcelOpen(true); }}>{t('Excel批量发货')}</Button>}
    <Button type="tertiary" theme="borderless" aria-label={t('刷新')} title={t('刷新')} loading={loading}
      icon={<RefreshCw size={16} />} onClick={reload} />
  </div>;

  const renderOrderCard = (row: DeliverOrderRow) => {
    const checked = selectedIds.includes(row.orderId);
    const actions = row.availableActions;
    const open = () => setDetailId(row.orderId);
    const pickup = isPickup(row);
    const shortState = exchange && ['已确认，待发货', '处理中，已发货'].includes(row.orderStatusName);
    const state = (shortState ? '' : row.orderStatusName) || FULL_TABS.find(tab => tab.value === row.orderStatus)?.label;
    const flag = row.mark ? marks[row.mark - 1] : undefined;
    const address = cycle || exchange ? row.userAddress || '—' : row.userAddress ? row.userAddress.slice(0, 16) + '…' : '—';
    return <article key={row.orderId} className="deliver-order-card" data-selected={checked} aria-label={t('订单号') + row.orderSn}>
      <header className="deliver-order-head">
        <Checkbox aria-label={t('选择订单') + row.orderSn} checked={checked}
          onChange={() => setSelectedIds(ids => checked ? ids.filter(id => id !== row.orderId) : [...ids, row.orderId])} />
        <div className="dl-number">
          <button type="button" onClick={open}>{row.orderSn}</button>
          <CopyValue value={row.orderSn} label="订单号" />
        </div>
        {cycle && (row.addTime || row.payTime || row.shippingTime || row.receivedTime) ? <button
          type="button" className="cycle-history-trigger" aria-expanded={historyId === row.orderId}
          aria-controls={historyId === row.orderId ? 'cycle-history-' + row.orderId : undefined}
          onClick={() => setHistoryId(historyId === row.orderId ? undefined : row.orderId)}>
          <History size={14}/><time>{row.addTime}</time>{t('进度')}<ChevronDown size={13}/>
        </button> : <time>{row.addTime}</time>}
        {row.orderSource && <span className="dl-source">{row.orderSource}</span>}
        {!exchange && !!row.isExchangeOrder && <span className="dl-source">{t('积分兑换')}</span>}
        <div className="dl-head-actions">
          {exchange && !!row.isDel && <StatusBadge tone="neutral">{t('已删除')}</StatusBadge>}
          {!!row.afterSalesIng && <StatusBadge tone="warning">{t('售后中')}</StatusBadge>}
          <StatusBadge tone={orderStatusTone(row.orderStatus, state)}>{t(state || '未知')}</StatusBadge>
          <button type="button" className="dl-icon" aria-label={t('备注与标记')} title={row.adminNote || t('备注与标记')} onClick={() => openMark(row)}>
            <Flag size={16} color={flag?.color} fill={flag?.color || 'none'} />
          </button>
          <Dropdown trigger="click" position="bottomRight" render={<Dropdown.Menu>
            <Dropdown.Item onClick={() => openMark(row)}>{t('备注与标记')}</Dropdown.Item>
            <Dropdown.Item onClick={() => printDeliverySlips([row], t)}>{t('打印配送单')}</Dropdown.Item>
            {!!actions?.cancelOrder && <Dropdown.Item type="danger" disabled={actions.vendorOrderRestricted}
              onClick={() => operate(row, 'cancelOrder')}>{t('取消订单')}</Dropdown.Item>}
            {!!actions?.delOrder && <Dropdown.Item type="danger" onClick={() => operate(row, 'delOrder')}>{t('删除订单')}</Dropdown.Item>}
          </Dropdown.Menu>}>
            <button type="button" className="dl-icon" aria-label={t('更多操作')}><Ellipsis size={18} /></button>
          </Dropdown>
        </div>
      </header>
      <div className="dl-grid dl-body">
        <div className="orders-view"><Goods row={row} open={open} /></div>
        <div className="dl-cell dl-recipient">
          {pickup ? <span>{t('自提订单')}</span> : <><span>{recipient(row)}</span><small title={cycle || exchange ? address : undefined}>{address}</small></>}
          {row.user?.username && <small>{t('会员')} · {row.user.username}</small>}
        </div>
        <div className="dl-cell dl-shipping">
          <span>{row.logisticsName || row.shippingTypeName || (pickup ? t('自提订单') : '—')}</span>
          {row.trackingNo && <div className="dl-number"><small>{row.trackingNo}</small><CopyValue value={row.trackingNo} label="快递单号" /></div>}
          {!cycle && row.deliveryTimeText && <small>{row.deliveryTimeText}</small>}
          {(!exchange || Number(row.totalAmount) > 0) && <small>{t(row.payTypeId === 1 ? '在线支付' : row.payTypeId === 2 ? '货到付款' : '线下支付')}</small>}
        </div>
        {exchange ? <ExchangeAmount row={row}/> : <div className="dl-cell dl-amount">
          <strong>{money(row.totalAmount)}</strong>
          <small>{t('含运费：')}{money(row.shippingFee ?? 0)}</small>
          {!!Number(row.taxRateAmount) && <small>{t('税费：')}{money(row.taxRateAmount)}</small>}
        </div>}
        <div className="dl-actions">
          {readyToShip(row) && <Button theme="solid" size="small" icon={<Truck size={15} />}
            onClick={e => { shipTrigger.current = e.currentTarget; setShipping({ orders: [row], batch: false }); }}>{t('发货')}</Button>}
          {!pickup && !!actions?.confirmReceipt && <Button size="small" onClick={() => operate(row, 'confirmReceipt')}>{t('确认收货')}</Button>}
          <Button size="small" theme="borderless" type="tertiary" onClick={open}>{t('查看详情')}</Button>
        </div>
      </div>
      {cycle && row.deliveryTimeText && <div className="cycle-slot"><CalendarRange size={15}/>{t('预约送达')}<strong>{row.deliveryTimeText}</strong></div>}
      {cycle && historyId === row.orderId && <OrderHistory row={row}/>}
      {(row.adminNote || row.buyerNote || row.outTradeNo) && <footer className="dl-notes">
        {row.buyerNote && <span>{t('买家留言')} · {row.buyerNote}</span>}
        {row.adminNote && <span>{t('商家备注')} · {row.adminNote}</span>}
        {row.outTradeNo && <div className="dl-number">{t('交易单号')} {row.outTradeNo}<CopyValue value={row.outTradeNo} label="交易单号" /></div>}
      </footer>}
    </article>;
  };

  const statusCount = (tab: typeof FULL_TABS[number]) =>
    counts[tab.countField] ?? (tab.value === activeTab && !loading && !error ? total : undefined);

  return <div className={cycle ? 'deliver-orders cycle-orders' : exchange ? 'deliver-orders ex-orders' : 'deliver-orders'} ref={top}>
    {cycle && <nav className="cycle-stages" aria-label={t('订单状态')}>
      {cycleStages.map(stage => {
        const Icon = stage.icon;
        const count = statusCount(stage);
        return <button type="button" key={stage.value} data-stage={stage.value} aria-pressed={activeTab === stage.value}
          onClick={() => switchStatus(stage.value)}>
          <span><Icon size={20}/></span>
          <div>{t(stage.label)}<strong>{count == null ? '—' : Number(count).toLocaleString()}</strong></div>
        </button>;
      })}
    </nav>}
    <section className="dl-filters">
      {exchange ? <ExchangeHeader active={activeTab} counts={counts} total={loading || error ? undefined : total} onChange={switchStatus}>
        {utilities}
      </ExchangeHeader> : <div className="dl-top">
        <nav className="dl-tabs" aria-label={t(cycle ? '其他订单状态' : '订单状态')}>
          {cycle && <span className="cycle-other">{t('其他状态')}</span>}
          {(cycle ? otherStages : tabs).map(tab => {
            const count = statusCount(tab);
            const Icon = 'icon' in tab ? tab.icon : null;
            return <button key={tab.value} type="button" aria-pressed={activeTab === tab.value}
              onClick={() => switchStatus(cycle && activeTab === tab.value ? -1 : tab.value)}>
              {variant === 'deliver' && Icon && <Icon size={17} />}
              {t(tab.label)}
              {count != null && <b data-counted={Number(count) > 0}>{Number(count).toLocaleString()}</b>}
            </button>;
          })}
        </nav>
        {utilities}
      </div>}
      <div className="dl-query">
        <Input prefix={<Search size={16} />} showClear aria-label={t('订单号/收货人姓名/商品名称')}
          placeholder={t('订单号/收货人姓名/商品名称')} value={filters.keyword}
          onChange={keyword => setFilters(prev => ({ ...prev, keyword }))} onEnterPress={search}
          onClear={() => { if (exchange && applied.keyword) removeFilter('keyword'); }} />
        <DateRangeFilter value={filters.addTime} onChange={addTime => setFilters(prev => ({ ...prev, addTime }))} />
        <div className="dl-buttons">
          <Button type="tertiary" icon={<SlidersHorizontal size={15} />} aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{t((cycle || exchange) && expanded ? '收起筛选' : '更多筛选')}<ChevronDown size={14} /></Button>
          <Button theme="solid" onClick={search}>{t('搜索')}</Button>
          <Button type="tertiary" theme="borderless" onClick={reset}>{t('重置')}</Button>
        </div>
      </div>
      {expanded && <div className="dl-more">
        {(Object.keys(advanced) as AdvancedKey[]).map(key => <Input key={key} showClear
          placeholder={t(advanced[key])} aria-label={t(advanced[key])} value={filters[key]}
          onEnterPress={search} onChange={value => setFilters(prev => ({ ...prev, [key]: value }))} />)}
        <Select aria-label={t('标记')} value={filters.mark} onChange={mark => setFilters(prev => ({ ...prev, mark: Number(mark) }))}
          optionList={[{ label: t('全部标记'), value: -1 }, ...marks.map((_, i) => ({ label: t('标记{mark}', { mark: i + 1 }), value: i + 1 }))]} />
      </div>}
      {!!chips.length && <div className="dl-chips">
        {chips.map(key => <FilterChip key={key} onRemove={() => removeFilter(key)}>
          {key === 'addTime' ? applied.addTime.join(' – ') : key === 'mark' ? t('标记{mark}', { mark: applied.mark })
            : (key === 'keyword' ? '' : t(advanced[key]) + ' · ') + applied[key]}
        </FilterChip>)}
        <Button type="tertiary" size="small" theme="borderless" onClick={reset}>{t('清空筛选')}</Button>
      </div>}
    </section>

    <div className="dl-bar" data-selected={!!selected.length}>
      <Checkbox checked={allSelected} disabled={loading || !rows.length} indeterminate={!!selected.length && !allSelected}
        onChange={e => setSelectedIds(e.target.checked ? rows.map(row => row.orderId) : [])}>{t('全选本页')}</Checkbox>
      {!!selected.length ? <>
        <span role="status">{t('已选 {count} 单', { count: selected.length })}</span>
        <div className="dl-batch">
          <Button theme="borderless" type="tertiary" size="small" onClick={() => setSelectedIds([])}>{t('取消选择')}</Button>
          <Button type="tertiary" size="small" icon={<Flag size={14} />} onClick={() => openMark()}>{t('批量标记')}</Button>
          <Button type="tertiary" size="small" icon={<Printer size={14} />} onClick={() => printDeliverySlips(selected, t)}>{t('批量打印')}</Button>
          {activeTab === 1 && <Button size="small" theme="solid" icon={<Truck size={15} />} disabled={!eligible.length}
            onClick={e => { shipTrigger.current = e.currentTarget; setShipping({ orders: eligible, batch: true }); }}>{t('批量发货')} ({eligible.length})</Button>}
        </div>
        {activeTab === 1 && selected.length > eligible.length && <small>{t('已排除 {count} 单不可发货的订单', { count: selected.length - eligible.length })}</small>}
      </> : !loading && !error && <span>{t('共 {total} 条', { total })}</span>}
    </div>
    <section className="dl-results" aria-busy={loading}>
      {loading ? <LoadingSkeleton layout="orders" rows={3} /> : error ? <EmptyState variant="error" description={error} onAction={reload} />
        : !rows.length ? (chips.length ? <EmptyState variant="filtered" title={t(exchange ? '没有符合条件的积分订单' : cycle ? '未找到符合条件的周期购订单' : '未找到符合条件的发货单')} onAction={reset} /> : (cycle || exchange) && activeTab !== -1
          ? <EmptyState title={t(exchange ? '该状态下暂无积分订单' : '该状态下暂无周期购订单')} actionLabel={t('查看全部')} onAction={() => switchStatus(-1)} />
          : <EmptyState title={t(exchange ? '暂无积分订单' : cycle ? '暂无周期购订单' : '暂无订单')} />)
        : <>
          <div className="dl-grid dl-headings">{[exchange ? '兑换商品' : '商品信息', '收货人 / 会员', '物流 / 配送', exchange ? '积分 / 订单金额' : '订单金额', '操作'].map(key => <span key={key}>{t(key)}</span>)}</div>
          {rows.map(renderOrderCard)}
          <ListPager total={total} page={page} pageSize={size}
            onChange={next => { setPage(next); top.current?.scrollIntoView({ block: 'start' }); }}
            onSizeChange={next => { setSize(next); setPage(1); top.current?.scrollIntoView({ block: 'start' }); }} />
        </>}
    </section>

    {detailId != null && <OrderDetailModal key={detailId} closeOnEsc visible orderId={detailId} onCancel={() => setDetailId(undefined)} onChanged={reload} />}
    {shipping && <DeliverySheet {...shipping} onClose={changed => {
      setShipping(undefined);
      if (changed) reload();
      else shipTrigger.current?.focus({ preventScroll: true });
    }} />}
    <Modal title={t('备注与标记')} visible={!!markTarget.length} confirmLoading={saving} width="min(490px, calc(100vw - 24px))"
      onOk={submitMark} onCancel={() => { if (!saving) setMarkTarget([]); }}>
      <div className="dl-dialog framework-drawer-content">
        <RadioGroup value={markForm.mark} onChange={e => setMarkForm(prev => ({ ...prev, mark: Number(e.target.value) }))}>
          <Radio value={0}>{t('无标记')}</Radio>
          {marks.map(({ color, label }, i) => <Radio key={label} value={i + 1} aria-label={t(label)}>
            <Flag size={16} fill={color} color={color} aria-label={t(label)} />
          </Radio>)}
        </RadioGroup>
        <TextArea value={markForm.adminNote} onChange={adminNote => setMarkForm(prev => ({ ...prev, adminNote }))} placeholder={t('商家备注')} />
      </div>
    </Modal>
    <Modal title={t('Excel批量发货')} visible={excelOpen} width="min(480px, calc(100vw - 24px))"
      okText={t('确认导入')} okButtonProps={{ disabled: !file }} confirmLoading={saving} onOk={importExcel} onCancel={() => { if (!saving) setExcelOpen(false); }}>
      <div className="dl-dialog framework-drawer-content">
        <Button type="tertiary" icon={<Download size={16} />} onClick={downloadTemplate}>{t('下载导入模板')}</Button>
        <input hidden ref={fileInput} type="file" accept=".xlsx,.xls" onChange={e => {
          const next = e.target.files?.[0];
          if (next) { setFile(next); setImportResult(undefined); }
          e.target.value = '';
        }} />
        <button type="button" className="dl-upload" disabled={saving} onClick={() => fileInput.current?.click()}>
          <Upload size={24} />{file?.name || t('选择 Excel 文件')}
        </button>
        {importResult ? <section className="dl-import-result" role="status">
          <strong>{t('已发货 {ok} 单，{fail} 行导入失败', { ok: importResult.successCount, fail: importResult.failCount })}</strong>
          {importResult.failDetails?.map((item, index) => <div key={index}>
            {t('第 {num} 行', { num: item.rowNum })} · {item.orderSn} · {item.reason}
          </div>)}
        </section> : <small>{t('按模板填写订单号与物流信息后导入，导入结果以提示为准。')}</small>}
      </div>
    </Modal>
  </div>;
}
