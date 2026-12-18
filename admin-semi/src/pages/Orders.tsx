import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, DatePicker, Empty, Input, Modal, Pagination, Radio, RadioGroup,
  Select, Space, Spin, TextArea, Toast } from '@douyinfe/semi-ui';
import { IconChevronDown, IconClose, IconDownloadStroked, IconFilterStroked, IconFlagStroked,
  IconList, IconRefresh, IconScan, IconSearch, IconUpload } from '@douyinfe/semi-icons';
import OrderListCard, { type OrderAction } from './OrderListCard';
import { canShip, dateParam, marks, orderNumbers, orderTabs, payTypes, type ListOrder } from './orderListModel';
import { printDeliverySlips } from './printDeliverySlips';
import { apiGet, apiPost, isDemo } from '../api';
import { getRefData } from '../refData';
import { useI18n } from '../i18n';
import { mockOrderPage } from '../mock';
import type { PageResult } from '../types';
import AdminPage from '../framework/AdminPage';
import OrderDetailModal, { DeliverModal, OrderNoteModal } from '../components/OrderDetailModal';
import ProactiveRefundModal from '../components/ProactiveRefundModal';
import { WriteOffModal } from '../components/OrderExtraDialogs';
import {
  BatchDeliverImportModal,
  BatchShipModal,
  BatchSignModal,
  ChangeStatusModal,
} from '../components/OrderBatchDialogs';
import './orders.css';
import { confirmAction } from '../framework/confirm';

type OrderFilters = {
  keyword: string;
  outTradeNo: string;
  address: string;
  email: string;
  mobile: string;
  payTypeId?: number;
  logisticsId?: number;
  payStatus: number | undefined;
  shippingStatus: number | undefined;
  addTime: string[];
  mark: number; // -1 不限（旧版「订单标记」筛选）
  isGift: number | undefined; // 送礼物筛选（我方新增）：1 只看礼物订单
  deliveryDate: string; // 送达日期筛选（我方新增，论坛帖 467744）：yyyy-MM-dd，空 = 不筛
};

const emptyFilters: OrderFilters = {
  keyword: '',
  outTradeNo: '',
  address: '',
  email: '',
  mobile: '',
  payStatus: undefined,
  shippingStatus: undefined,
  addTime: [],
  mark: -1,
  isGift: undefined,
  deliveryDate: '',
};

/** 会员标签筛选状态（对齐旧版「按会员标签筛选订单」弹窗）。 */
type MemberTagFilter = {
  memberTagIds: number[];
  memberTagMatchMode: number; // 0 任一 / 1 全部
};

const emptyMemberTagFilter: MemberTagFilter = { memberTagIds: [], memberTagMatchMode: 0 };

/** 组合搜索字段定义（搜索栏改版）：label/placeholder 为 i18n key，渲染时经 t() 翻译。 */
type ComboField = 'keyword' | 'outTradeNo' | 'mobile' | 'email' | 'address';
const comboFieldDefs: Array<{ field: ComboField; label: string; placeholder: string }> = [
  { field: 'keyword', label: '综合', placeholder: '搜索订单号 / 收货人 / 商品名称' },
  { field: 'outTradeNo', label: '交易单号', placeholder: '请输入交易单号' },
  { field: 'mobile', label: '手机号', placeholder: '手机号' },
  { field: 'email', label: '邮箱', placeholder: 'Email' },
  { field: 'address', label: '地址', placeholder: '详细地址' },
];

const sortOptions = [
  { label: '下单时间从新到旧', value: 'addTime-desc' },
  { label: '下单时间从旧到新', value: 'addTime-asc' },
  { label: '订单金额从高到低', value: 'totalAmount-desc' },
  { label: '订单金额从低到高', value: 'totalAmount-asc' },
];

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

export default function Orders({ onNavigate }: { onNavigate?: (page: string) => void } = {}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<ListOrder[]>(isDemo() ? mockOrderPage.records : []);
  const [total, setTotal] = useState(isDemo() ? mockOrderPage.total : 0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [filters, setFilters] = useState<OrderFilters>(emptyFilters);
  const [applied, setApplied] = useState<OrderFilters>(emptyFilters);
  const [loading, setLoading] = useState(!isDemo());
  const [reloadKey, setReloadKey] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailId, setDetailId] = useState<number | undefined>(undefined);
  // 主动退款【我方新增】：已支付且待发货/已发货/已完成的订单可发起
  const [proactiveOrderId, setProactiveOrderId] = useState<number | null>(null);
  const [writeOffOpen, setWriteOffOpen] = useState(false);
  // 批量操作（对齐旧版：添加标记 / 订单批量发货 / Excel批量发货）
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [noteOrder, setNoteOrder] = useState<ListOrder | null>(null);
  const [shipOrder, setShipOrder] = useState<ListOrder | null>(null);
  const [pageSize, setPageSize] = useState(10);
  const [sort, setSort] = useState(sortOptions[0].value);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [batchSignOpen, setBatchSignOpen] = useState(false);
  const [batchShipOpen, setBatchShipOpen] = useState(false);
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [logistics, setLogistics] = useState<Array<{ id: number; name: string }>>([]);
  // 行级取消订单 / 取消发货（旧版 ChangeStatus，preOrderStatus 3/1）
  const [changeStatus, setChangeStatus] = useState<{ orderId: number; preOrderStatus: number; title: string } | null>(null);
  // 按会员标签筛选
  const [memberTagFilter, setMemberTagFilter] = useState<MemberTagFilter>(emptyMemberTagFilter);
  const [appliedMemberTagFilter, setAppliedMemberTagFilter] = useState<MemberTagFilter>(emptyMemberTagFilter);
  const [memberTagDialogOpen, setMemberTagDialogOpen] = useState(false);
  const [tagGroups, setTagGroups] = useState<Array<{ groupId: number; groupName: string; tags: Array<{ id: number; tagName: string }> }>>([]);
  const [tagLoading, setTagLoading] = useState(false);
  // 搜索栏改版：组合搜索当前字段 / 高级筛选展开 / 批量订单号弹窗
  const [comboField, setComboField] = useState<ComboField>('keyword');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [batchSnOpen, setBatchSnOpen] = useState(false);
  const [batchSnText, setBatchSnText] = useState('');

  useEffect(() => {
    if (isDemo()) return;
    // 物流公司（批量发货弹窗用）：参考数据走共享层（refData），会话内只拉一次、
    // 多页共享，物流公司设置页保存后自动失效（见 refData 的失效规则）
    getRefData(
      'logisticsCompanies',
      () => apiGet<{ records: Array<{ logisticsId: number; logisticsName: string }> }>('/setting/logisticsCompany/list', { page: 1, size: 100 }),
      { persist: true },
    )
      .then((result) => setLogistics((result.records || []).map((item) => ({ id: item.logisticsId, name: item.logisticsName }))))
      .catch(() => undefined);
  }, []);

  const query = useMemo(() => {
    const { addTime, mark, ...rest } = applied;
    const { memberTagIds, memberTagMatchMode } = appliedMemberTagFilter;
    return {
      ...rest, mark: mark > 0 ? mark : undefined,
      addStartTime: addTime[0], addEndTime: addTime[1],
      memberTagIds: memberTagIds.length ? memberTagIds.join(',') : undefined,
      memberTagMatchMode: memberTagIds.length ? memberTagMatchMode : undefined,
    };
  }, [applied, appliedMemberTagFilter]);

  useEffect(() => {
    let alive = true;
    setCounts({});
    // statusCount 未解析会员标签，仅在筛选口径与列表一致时展示各状态数量。
    if (isDemo() || query.memberTagIds) return;
    apiGet<Record<string, number>>('/order/order/statusCount', query)
      .then(result => { if (alive) setCounts(result || {}); })
      .catch(() => { /* 计数失败时仍可查单 */ });
    return () => { alive = false; };
  }, [query, reloadKey]);

  useEffect(() => {
    setSelectedIds([]);
    setError('');
    const [sortField, sortOrder] = sort.split('-');
    if (isDemo()) {
      const records = mockOrderPage.records.filter(row =>
        (!status || row.orderStatus === Number(status)) &&
        (query.payStatus == null || row.payStatus === query.payStatus) &&
        (query.shippingStatus == null || row.shippingStatus === query.shippingStatus) &&
        row.mobile.includes(query.mobile) &&
        (!query.keyword || [row.orderSn, row.consignee, ...row.items?.map(item => item.productName) || []]
          .some(field => field?.includes(query.keyword) || orderNumbers(query.keyword).includes(row.orderSn)))
      );
      records.sort((a, b) => (sortOrder === 'asc' ? 1 : -1) * (sortField === 'totalAmount'
        ? Number(a.totalAmount) - Number(b.totalAmount) : a.addTime.localeCompare(b.addTime)));
      setRows(records.slice((page - 1) * pageSize, page * pageSize));
      setTotal(records.length);
      return;
    }
    let alive = true;
    setLoading(true);
    apiGet<PageResult<ListOrder>>('/order/order/list', {
      ...query, page, size: pageSize, orderStatus: status || undefined, sortField, sortOrder,
    }).then(result => {
      if (!alive) return;
      if (page > 1 && !result.records?.length) { setPage(1); return; }
      setRows(result.records || []);
      setTotal(result.total || 0);
    }).catch(reason => {
      if (!alive) return;
      setRows([]);
      setTotal(0);
      setError(reason.message || t('加载失败'));
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [page, pageSize, status, sort, query, reloadKey, t]);

  const search = () => {
    if (orderNumbers(filters.keyword).length > 200) {
      Toast.warning(t('一次最多查询 200 个订单号'));
      return;
    }
    setPage(1);
    setApplied({ ...filters });
  };

  const reset = () => {
    setFilters(emptyFilters);
    setApplied(emptyFilters);
    setAppliedMemberTagFilter(emptyMemberTagFilter);
    setMemberTagFilter(emptyMemberTagFilter);
    setComboField('keyword');
    setBatchSnText('');
    setPage(1);
  };

  const reload = () => setReloadKey((key) => key + 1);

  const openMemberTagDialog = () => {
    setMemberTagFilter(appliedMemberTagFilter);
    setMemberTagDialogOpen(true);
    if (tagGroups.length > 0) return;
    setTagLoading(true);
    apiGet<any>('/user/memberTagGroup/list', { page: 1, size: 100 })
      .then((result) =>
        setTagGroups(
          (result?.records || []).map((group: any) => ({
            groupId: group.groupId ?? group.id,
            groupName: group.groupName || '',
            tags: (group.tags || []).map((tag: any) => ({ id: tag.id, tagName: tag.tagName })),
          })),
        ),
      )
      .catch((error) => Toast.error({ content: error?.message || t('加载会员标签失败') }))
      .finally(() => setTagLoading(false));
  };

  const toggleMemberTag = (tagId: number) => {
    setMemberTagFilter((current) => ({
      ...current,
      memberTagIds: current.memberTagIds.includes(tagId)
        ? current.memberTagIds.filter((id) => id !== tagId)
        : [...current.memberTagIds, tagId],
    }));
  };

  const remindDeliver = (row: ListOrder) => {
    confirmAction({
      title: t('确认催发货该订单吗？'),
      okText: t('确定'),
      cancelText: t('取消'),
      onOk: async () => {
        try {
          await apiPost(`/order/order/remindDeliver?id=${row.orderId}`);
          Toast.success({ content: t('催发货已通知供应商') });
          reload();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
        }
      },
    });
  };

  const confirmReceipt = (row: ListOrder) => {
    const finished = row.shippingTypeId === 3;
    confirmAction({
      title: finished ? t('确认该订单已完成配送吗？') : t('确认订单已收货吗？'),
      okText: t('确定'),
      cancelText: t('取消'),
      onOk: async () => {
        try {
          await apiPost('/order/order/confirmReceipt', { id: row.orderId });
          Toast.success({ content: t('操作成功') });
          reload();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
        }
      },
    });
  };

  const act = (row: ListOrder, action: OrderAction) => {
    switch (action) {
      case 'detail': setDetailId(row.orderId); setDetailOpen(true); break;
      case 'note': setNoteOrder(row); break;
      case 'ship': setShipOrder(row); break;
      case 'remind': remindDeliver(row); break;
      case 'receive': confirmReceipt(row); break;
      case 'refund': setProactiveOrderId(row.orderId); break;
      case 'cancelOrder':
      case 'cancelShipping': {
        const cancel = action === 'cancelOrder';
        setChangeStatus({
          orderId: row.orderId, preOrderStatus: Number(row.preOrderStatus ?? (cancel ? 3 : 1)),
          title: t(cancel ? '取消订单' : '取消发货'),
        });
        break;
      }
    }
  };

  const optionGroups = {
    payStatus: { label: '支付状态', choices: ['未支付', '支付中', '已支付', '退款中', '已退款'].map((label, value) => ({ value, label: t(label) })) },
    shippingStatus: { label: '发货状态', choices: ['待发货', '已发货', '已收货', '配送失败', '配送中', '已发货，待配送', '部分发货'].map((label, value) => ({ value, label: t(label) })) },
    payTypeId: { label: '支付方式', choices: payTypes.map((label, i) => ({ value: i + 1, label: t(label) })) },
    logisticsId: { label: '物流公司', choices: logistics.map(item => ({ value: item.id, label: item.name })) },
    isGift: { label: '礼物订单', choices: [{ value: 1, label: t('礼物订单') }, { value: 0, label: t('非礼物订单') }] },
    mark: { label: '订单标记', choices: marks.map((mark, i) => ({ value: i + 1, label: t(mark.label) })) },
  };
  type OptionKey = keyof typeof optionGroups;
  const filterSelect = (key: OptionKey) => {
    const { label, choices } = optionGroups[key];
    // 受控 Select 的 onChange 等收起动画结束才触发，快速点搜索会漏掉最后一次选择。
    return <Select key={key} placeholder={key === 'payStatus' ? t(label) : t('不限')} aria-label={t(label)} showClear filter={key === 'logisticsId'}
      value={filters[key] === -1 ? undefined : filters[key]}
      optionList={key === 'mark' ? choices.map(choice => ({ ...choice, label: <span style={{ color: marks[choice.value - 1].color }}>● {choice.label}</span> })) : choices}
      onSelect={next => setFilters(current => ({ ...current, [key]: Number(next) }))}
      onClear={() => setFilters(current => ({ ...current, [key]: emptyFilters[key] }))} />;
  };

  const chips: Array<{ key: keyof OrderFilters; label: string; text: string }> = [];
  for (const { field, label } of comboFieldDefs) {
    const text = applied[field];
    const count = field === 'keyword' ? orderNumbers(text).length : 0;
    if (text) chips.push({ key: field, label, text: count > 1 ? t('{n} 个订单号', { n: count }) : text });
  }
  for (const key of Object.keys(optionGroups) as OptionKey[]) {
    const { label, choices } = optionGroups[key];
    const value = applied[key];
    if (value != null && value !== -1) chips.push({ key, label, text: choices.find(item => item.value === value)?.label || String(value) });
  }
  if (applied.addTime.length) chips.push({ key: 'addTime', label: '下单时间', text: applied.addTime.join(' ~ ') });
  if (applied.deliveryDate) chips.push({ key: 'deliveryDate', label: '送达日期', text: applied.deliveryDate });
  const tagCount = appliedMemberTagFilter.memberTagIds.length;
  const deleted = status === '-2';
  const selected = rows.filter(row => selectedIds.includes(row.orderId));
  const shipIds = useMemo(() => rows.filter(row => selectedIds.includes(row.orderId) && canShip(row)).map(row => row.orderId), [rows, selectedIds]);
  const batchNumbers = orderNumbers(batchSnText);
  const isVendor = localStorage.getItem('adminType') === 'vendor';
  const sortLabels = sortOptions.map(option => ({ ...option, label: t(option.label) }));

  return (
    <AdminPage variant="list" width="fluid">
      <div className="orders-view">
        <section className="ol-filters" aria-label={t('查询订单')}>
          <nav className="ol-tabs" aria-label={t('订单状态')}>
            {orderTabs.filter(tab => !isVendor || tab.key !== '-2').map(tab => {
              const active = status === tab.key;
              const count = active && !loading && !error ? total : counts[tab.count];
              return <button type="button" key={tab.key} aria-pressed={active} onClick={() => {
                setStatus(tab.key); setPage(1);
              }}><span className="ol-tab-label" data-label={t(tab.label)}><span>{t(tab.label)}</span></span>{count != null && <span className="ol-tab-count">{Number(count).toLocaleString()}</span>}</button>;
            })}
          </nav>
          <div className="ol-query">
            <div className="ol-search">
              <Select aria-label={t('搜索字段')} value={comboField}
                optionList={comboFieldDefs.map(def => ({ label: t(def.label), value: def.field }))}
                onChange={next => setComboField(next as ComboField)} />
              <Input aria-label={t('搜索内容')} showClear placeholder={t(comboFieldDefs.find(def => def.field === comboField)?.placeholder || '')}
                value={filters[comboField]} onEnterPress={search}
                onChange={next => setFilters(current => ({ ...current, [comboField]: next }))} />
              <Button icon={<IconList />} theme="borderless" type="tertiary" title={t('批量订单号')} aria-label={t('批量订单号')}
                onClick={() => { setBatchSnText(filters.keyword); setBatchSnOpen(true); }}>{t('批量')}</Button>
            </div>
            <DatePicker className="ol-range" type="dateRange" placeholder={[t('下单开始日期'), t('结束日期')]}
              presets={[
                { text: t('今天'), start: () => daysAgo(0), end: () => daysAgo(0) },
                { text: t('昨天'), start: () => daysAgo(1), end: () => daysAgo(1) },
                { text: t('近 7 天'), start: () => daysAgo(6), end: () => daysAgo(0) },
                { text: t('近 30 天'), start: () => daysAgo(29), end: () => daysAgo(0) },
              ]}
              value={filters.addTime} onChange={value => setFilters(current => ({
                ...current, addTime: Array.isArray(value) ? value.map(dateParam).filter(Boolean) : [],
              }))} />
            {filterSelect('payStatus')}
            <div className="ol-query-buttons">
              <Button theme="solid" icon={<IconSearch />} onClick={search}>{t('搜索')}</Button>
              <Button type="tertiary" onClick={reset}>{t('重置')}</Button>
              <Button theme="borderless" type={advancedOpen ? 'primary' : 'tertiary'} icon={<IconFilterStroked />}
                aria-expanded={advancedOpen} onClick={() => setAdvancedOpen(!advancedOpen)}>
                {t(advancedOpen ? '收起筛选' : '高级筛选')}<IconChevronDown size="small" />
              </Button>
            </div>
          </div>
          {advancedOpen && <div className="ol-advanced">
            {comboFieldDefs.filter(def => def.field !== comboField).map(({ field, label, placeholder }) =>
              <label key={field}><span>{t(label)}</span>
                <Input placeholder={t(placeholder)} value={filters[field]} showClear onEnterPress={search}
                  onChange={next => setFilters(current => ({ ...current, [field]: next }))} />
              </label>)}
            {(['shippingStatus', 'payTypeId', 'logisticsId', 'mark', 'isGift'] as const).map(key =>
              <div key={key}><span>{t(optionGroups[key].label)}</span>{filterSelect(key)}</div>)}
            <div><span>{t('送达日期')}</span>
              <DatePicker type="date" placeholder={t('送达日期')} value={filters.deliveryDate || undefined}
                onChange={value => setFilters(current => ({ ...current, deliveryDate: dateParam(value) }))} />
            </div>
            <div><span>{t('会员标签')}</span>
              <Button onClick={openMemberTagDialog}>{t('按会员标签筛选')}{tagCount > 0 ? ' (' + tagCount + ')' : ''}</Button>
            </div>
          </div>}
          {(chips.length > 0 || tagCount > 0) && <div className="ol-chips">
            {chips.map(({ key, label, text }) => <button key={key} type="button" title={text} onClick={() => {
              const clear = (current: OrderFilters) => ({ ...current, [key]: emptyFilters[key] });
              setFilters(clear); setApplied(clear); setPage(1);
            }}><span>{t(label)} · {text}</span><IconClose size="small" /></button>)}
            {tagCount > 0 && <button type="button" onClick={() => {
              setAppliedMemberTagFilter(emptyMemberTagFilter); setMemberTagFilter(emptyMemberTagFilter); setPage(1);
            }}>{t('会员标签')} · {tagCount}<IconClose size="small" /></button>}
            <Button size="small" theme="borderless" onClick={reset}>{t('清除筛选')}</Button>
          </div>}
        </section>
        <section className="ol-results" aria-label={t('订单列表')} aria-busy={loading}>
          <div className={'ol-tools' + (selected.length ? ' has-selection' : '')}>
            {!deleted && <Checkbox checked={!!rows.length && selected.length === rows.length}
              disabled={!rows.length || loading} indeterminate={!!selected.length && selected.length < rows.length}
              onChange={e => setSelectedIds(e.target.checked ? rows.map(row => row.orderId) : [])}>
              {selected.length ? t('已选 {n} 笔', { n: selected.length }) : t('全选本页')}
            </Checkbox>}
            {selected.length ? <>
              <Button theme="solid" disabled={!shipIds.length} title={t('仅对所选可发货的快递订单生效')} onClick={() => setBatchShipOpen(true)}>
                {t('批量发货')} ({shipIds.length})</Button>
              <Button icon={<IconFlagStroked />} onClick={() => setBatchSignOpen(true)}>{t('添加标记')}</Button>
              <Button onClick={() => printDeliverySlips(selected, t)}>{t('打印配送单')}</Button>
              <Button theme="borderless" onClick={() => setSelectedIds([])}>{t('取消选择')}</Button>
            </> : <>
              <Select aria-label={t('订单排序')} className="ol-sort" value={sort} optionList={sortLabels}
                onChange={next => { setSort(String(next)); setPage(1); }} />
              <div className="ol-utilities">
                {!deleted && <>
                  <Button icon={<IconScan />} onClick={() => setWriteOffOpen(true)}>{t('核销')}</Button>
                  <Button icon={<IconUpload />} onClick={() => setBatchImportOpen(true)}>{t('Excel批量发货')}</Button>
                </>}
                <Button theme="solid" icon={<IconDownloadStroked />} onClick={() => {
                  if (onNavigate) onNavigate('orderExportManage');
                  else window.location.href = '/admin/?page=orderExportManage';
                }}>{t('导出订单')}</Button>
                <Button type="tertiary" icon={<IconRefresh />} loading={loading} aria-label={t('刷新')} title={t('刷新')} onClick={reload} />
              </div>
            </>}
          </div>
          <div className="ol-columns ol-headings">
            {['商品信息', '收货人 / 会员', '订单金额 / 支付', '物流 / 配送', '订单状态', '操作'].map(title => <span key={title}>{t(title)}</span>)}
          </div>
          {loading ? <div className="ol-empty"><Spin tip={t('正在加载订单')} /></div> : error ?
            <div className="ol-empty" role="alert"><Empty title={t('加载失败')} description={error} /><Button onClick={reload}>{t('重试')}</Button></div>
            : !rows.length ? <div className="ol-empty">
              <Empty title={t(chips.length || tagCount ? '没有符合条件的订单' : '暂无订单')} />
              {(chips.length > 0 || tagCount > 0) && <Button onClick={reset}>{t('清除筛选')}</Button>}
            </div> : rows.map(row =>
              <OrderListCard key={row.orderId} row={row} deleted={deleted || row.isDel === 1}
                selected={selectedIds.includes(row.orderId)} act={action => act(row, action)}
                toggle={() => setSelectedIds(ids => ids.includes(row.orderId)
                  ? ids.filter(id => id !== row.orderId) : [...ids, row.orderId])} />
            )}
          {total > 0 && !loading && <div className="ol-pager">
            <span>{t('共 {n} 笔订单', { n: total })}</span>
            <Pagination total={total} currentPage={page} pageSize={pageSize} showSizeChanger pageSizeOpts={[10, 20, 50, 100]}
              onPageChange={setPage} preventPageChangeOnPageSizeChange
              onPageSizeChange={size => { setPage(1); setPageSize(size); }} />
          </div>}
        </section>
      </div>

      <OrderNoteModal key={'note-' + noteOrder?.orderId} visible={!!noteOrder} detail={noteOrder} onCancel={() => setNoteOrder(null)}
        onSuccess={() => { setNoteOrder(null); reload(); }} />
      <DeliverModal visible={!!shipOrder} detail={shipOrder} logistics={logistics} onCancel={() => setShipOrder(null)}
        onSuccess={() => { setShipOrder(null); reload(); }} />
      <OrderDetailModal key={'detail-' + detailId}
        visible={detailOpen}
        orderId={detailId}
        onCancel={() => setDetailOpen(false)}
        onChanged={reload}
      />

      <ProactiveRefundModal
        visible={proactiveOrderId !== null}
        orderId={proactiveOrderId}
        onCancel={() => setProactiveOrderId(null)}
        onSuccess={reload}
      />

      <WriteOffModal
        visible={writeOffOpen}
        onCancel={() => setWriteOffOpen(false)}
        onSuccess={() => {
          setWriteOffOpen(false);
          reload();
        }}
      />

      <BatchSignModal
        visible={batchSignOpen}
        ids={selectedIds}
        onCancel={() => setBatchSignOpen(false)}
        onSuccess={() => {
          setBatchSignOpen(false);
          setSelectedIds([]);
          reload();
        }}
      />

      <BatchShipModal
        visible={batchShipOpen}
        ids={shipIds}
        logistics={logistics}
        onCancel={() => setBatchShipOpen(false)}
        onSuccess={() => {
          setBatchShipOpen(false);
          setSelectedIds([]);
          reload();
        }}
      />

      <BatchDeliverImportModal
        visible={batchImportOpen}
        onCancel={() => setBatchImportOpen(false)}
        onSuccess={reload}
      />

      <ChangeStatusModal
        visible={Boolean(changeStatus)}
        orderId={changeStatus?.orderId ?? 0}
        preOrderStatus={changeStatus?.preOrderStatus ?? 3}
        title={changeStatus?.title ?? ''}
        onCancel={() => setChangeStatus(null)}
        onSuccess={() => {
          setChangeStatus(null);
          reload();
        }}
      />

      <Modal
        title={t('批量订单号')}
        visible={batchSnOpen}
        width={560}
        okText={t('搜索')}
        cancelText={t('取消')}
        onCancel={() => setBatchSnOpen(false)}
        okButtonProps={{ disabled: !batchNumbers.length || batchNumbers.length > 200 }}
        onOk={() => {
          setFilters((current) => ({ ...current, keyword: batchNumbers.join(',') }));
          setApplied({ ...filters, keyword: batchNumbers.join(',') });
          setComboField('keyword');
          setPage(1);
          setBatchSnOpen(false);
        }}
      >
        <p className="ol-batch-summary">{t('已去重，共 {n} 个订单号，最多 200 个', { n: batchNumbers.length })}</p>
        <TextArea
          placeholder={t('粘贴多个订单号，可换行或用逗号分隔')}
          value={batchSnText}
          onChange={(next) => setBatchSnText(next)}
          autosize={{ minRows: 5, maxRows: 10 }}
        />
      </Modal>

      <Modal
        title={t('按会员标签筛选订单')}
        visible={memberTagDialogOpen}
        width={720}
        footer={
          <Space>
            <Button
              onClick={() => {
                setMemberTagFilter(emptyMemberTagFilter);
                setAppliedMemberTagFilter(emptyMemberTagFilter);
                setMemberTagDialogOpen(false);
                setPage(1);
              }}
            >
              {t('清除筛选')}
            </Button>
            <Button
              onClick={() => {
                setMemberTagDialogOpen(false);
              }}
            >
              {t('取消')}
            </Button>
            <Button
              theme="solid"
              type="primary"
              onClick={() => {
                setAppliedMemberTagFilter(memberTagFilter);
                setMemberTagDialogOpen(false);
                setPage(1);
              }}
            >
              {t('确定')}
            </Button>
          </Space>
        }
      >
        <Spin spinning={tagLoading}>
          <RadioGroup
            value={memberTagFilter.memberTagMatchMode}
            onChange={(event) =>
              setMemberTagFilter((current) => ({
                ...current,
                memberTagMatchMode: Number(event.target.value),
              }))
            }
            style={{ marginBottom: 12 }}
          >
            <Radio value={0}>{t('匹配任一标签')}</Radio>
            <Radio value={1}>{t('匹配全部标签')}</Radio>
          </RadioGroup>
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            {tagGroups.map((group) => (
              <div key={group.groupId} style={{ marginBottom: 12 }}>
                <div style={{ fontWeight: 500, marginBottom: 6 }}>{group.groupName}</div>
                <Space wrap>
                  {group.tags.map((tag) => (
                    <Button key={tag.id} size="small" aria-pressed={memberTagFilter.memberTagIds.includes(tag.id)}
                      theme={memberTagFilter.memberTagIds.includes(tag.id) ? 'solid' : 'light'}
                      onClick={() => toggleMemberTag(tag.id)}>{tag.tagName}</Button>
                  ))}
                </Space>
              </div>
            ))}
            {!tagLoading && tagGroups.length === 0 && <Empty description={t('暂无标签')} />}
          </div>
        </Spin>
      </Modal>
    </AdminPage>
  );
}
