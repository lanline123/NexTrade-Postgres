import { useEffect, useState } from 'react';
import {
  Button,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Switch,
  Table,
  Select,
  Popover,
  TextArea,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import {
  IconServer,
  IconBox,
  IconHistory,
  IconSearch,
  IconMore,
  IconRefresh,
  IconPlus,
  IconCloud,
  IconAlertTriangle,
  IconChevronRight,
} from '@douyinfe/semi-icons';
import './UpstreamSources.css';
import { dateTimeValue } from '../utils/format';

const { Text } = Typography;

/* ---------------- 类型 ---------------- */

export interface UpstreamSource {
  id: number;
  name?: string;
  baseUrl?: string;
  apiKeyMasked?: string;
  enabled?: boolean;
  syncIntervalMins?: number;
  balanceAlertThreshold?: number | string;
  balanceVnd?: number | string;
  balanceUsdt?: number | string;
  rateVnd?: number | string;
  lastSyncTime?: number | string;
  productCount?: number;
}

interface UpstreamProduct {
  id: number;
  sourceId?: number;
  upstreamProductId?: string | number;
  name?: string;
  nameZh?: string;
  priceVnd?: number | string;
  priceUsdt?: number | string;
  stock?: number;
  status?: number;
  enabled?: boolean;
  description?: string;
  descriptionZh?: string;
  boundCount?: number;
  lastSyncedAt?: number | string;
}

interface UpstreamOrder {
  sourceId?: number;
  id: number;
  localOrderId?: number;
  localOrderSn?: string;
  upstreamProductId?: string | number;
  quantity?: number;
  costAmount?: number | string;
  currency?: string;
  status?: string;
  batchId?: string;
  errorZh?: string;
  errorEn?: string;
  addTime?: number | string;
}

interface SourceForm {
  name: string;
  baseUrl: string;
  apiKey: string;
  enabled: boolean;
  syncIntervalMins: number;
  balanceAlertThreshold: string;
}

const EMPTY_SOURCE_FORM: SourceForm = {
  name: '',
  baseUrl: '',
  apiKey: '',
  enabled: true,
  syncIntervalMins: 30,
  balanceAlertThreshold: '0',
};

/** 采购日志状态中文映射（契约枚举）。 */
const ORDER_STATUS_LABEL: Record<string, string> = {
  awaiting_payment: '待付款',
  wait_admin: '等待确认发卡',
  wait_stock: '等待补货',
  wait_date: '待定时发卡',
  pending_purchase: '待采购',
  purchasing: '采购中',
  processing: '服务处理中',
  completed: '已完成',
  failed: '采购失败',
  manual: '人工核对',
};

type Tab = 'sources' | 'products' | 'orders';
type Filters = { q: string; status: string; sourceId: number; page: number };
const initial: Filters = { q: '', status: '', sourceId: 0, page: 1 };
const pageSize = 10;
const tabs = [
  ['sources', '货源管理', IconServer],
  ['products', '上游商品', IconBox],
  ['orders', '采购记录', IconHistory],
] as const;
const labels = {
  sources: { on: '已启用', off: '已停用', low: '余额预警' },
  products: { in_stock: '有货', out_of_stock: '缺货', invalid: '已失效' },
  orders: ORDER_STATUS_LABEL,
};
const low = (r: UpstreamSource) => r.enabled && Number(r.balanceUsdt) < Number(r.balanceAlertThreshold);
const stock = (r: UpstreamProduct) =>
  r.status === 3 ? 'invalid' : r.status === 2 || !r.stock ? 'out_of_stock' : 'in_stock';
const state = (text: string, kind: string) => <span className={'us-state ' + kind}>{text}</span>;
function useRemotePage<T>(kind: 'orders' | 'products', active: boolean, filters: Filters, revision: number) {
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { page, q, sourceId, status } = filters;
  useEffect(() => {
    if (!active) return;
    let live = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(
      () => {
        apiGet<{ records: T[]; total: number }>('/product/upstream/' + kind, {
          page,
          pageSize,
          keyword: q.trim(),
          sourceId: sourceId || undefined,
          status,
        })
          .then((data) => {
            if (live) {
              setRows(data.records);
              setTotal(Number(data.total));
            }
          })
          .catch((e) => {
            if (live) {
              setRows([]);
              setTotal(0);
              setError(e.message || '加载失败');
            }
          })
          .finally(() => {
            if (live) setLoading(false);
          });
      },
      q ? 240 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [kind, active, page, q, sourceId, status, revision]);
  return { rows, total, loading, error };
}
function fmtMoney(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return num.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

const labelStyle = { marginBottom: 6 } as const;

/* ---------------- 页面 ---------------- */

export default function UpstreamSources() {
  const { t } = useI18n();

  /* 货源设置 */
  const [listKey, setListKey] = useState(0);
  const refreshSources = () => setListKey((k) => k + 1);
  const [sources, setSources] = useState<UpstreamSource[]>([]);
  const [sourceFormVisible, setSourceFormVisible] = useState(false);
  const [editingSource, setEditingSource] = useState<UpstreamSource | null>(null);
  const [sourceForm, setSourceForm] = useState<SourceForm>(EMPTY_SOURCE_FORM);
  const [savingSource, setSavingSource] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{
    sourceName: string;
    username?: string;
    balanceVnd?: number | string;
    balanceUsdt?: number | string;
    rateVnd?: number | string;
  } | null>(null);
  const [syncResult, setSyncResult] = useState<{
    sourceName: string;
    total?: number;
    added?: number;
    updated?: number;
    outOfStock?: number;
    invalidated?: number;
  } | null>(null);

  const [tab, setTab] = useState<Tab>('sources');
  const [filters, setFilters] = useState<Record<Tab, Filters>>({ sources: initial, products: initial, orders: initial });
  const [detail, setDetail] = useState<UpstreamSource | UpstreamOrder | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [orderCount, setOrderCount] = useState<number>();
  const [manualCount, setManualCount] = useState<number>();
  const [revision, redraw] = useState(0);
  const refresh = () => redraw((n) => n + 1);
  const { q, status, sourceId, page } = filters[tab];
  const products = useRemotePage<UpstreamProduct>('products', tab === 'products', filters.products, revision);
  const orders = useRemotePage<UpstreamOrder>('orders', tab === 'orders', filters.orders, revision);
  useEffect(() => {
    let live = true;
    setSourceLoading(true);
    setSourceError('');
    apiGet<UpstreamSource[]>('/product/upstream/sources')
      .then((data) => {
        if (live) setSources(data);
      })
      .catch((e) => {
        if (live) setSourceError(e.message || '加载货源失败');
      })
      .finally(() => {
        if (live) setSourceLoading(false);
      });
    return () => {
      live = false;
    };
  }, [listKey, revision]);
  useEffect(() => {
    let live = true;
    for (const [status, save] of [
      ['', setOrderCount],
      ['manual', setManualCount],
    ] as const) {
      apiGet<{ total: number }>('/product/upstream/orders', { page: 1, pageSize: 1, status })
        .then((data) => {
          if (live) save(Number(data.total));
        })
        .catch(() => {
          if (live) save(undefined);
        });
    }
    return () => {
      live = false;
    };
  }, [revision]);
  function update(p: Partial<Filters>) {
    setFilters((old) => ({ ...old, [tab]: { ...old[tab], page: 1, ...p } }));
  }
  function showProducts(id: number) {
    setFilters((old) => ({ ...old, products: { ...initial, sourceId: id } }));
    setTab('products');
  }
  const sourceName = (id?: number) => sources.find((s) => s.id === id)?.name || (id ? '#' + id : '—');
  const warning = sources.filter(low).length;
  const filtered = sources.filter(
    (r) =>
      (!status || (status === 'low' ? low(r) : r.enabled === (status === 'on'))) &&
      [r.name, r.baseUrl].some((x) => !q || x?.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const counts = {
    sources: sources.length,
    products: sources.reduce((n, r) => n + (r.productCount || 0), 0),
    orders: orderCount,
  };
  const sourcePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const current = tab === 'sources' ? sourcePage : page;
  const remote = tab === 'orders' ? orders : products;
  const total = tab === 'sources' ? filtered.length : remote.total;
  const error = tab === 'sources' ? sourceError : remote.error;
  const loading = tab === 'sources' ? sourceLoading : remote.loading;
  const setSourceField = <K extends keyof SourceForm>(key: K, value: SourceForm[K]) =>
    setSourceForm((cur) => ({ ...cur, [key]: value }));

  const openCreateSource = () => {
    setEditingSource(null);
    setSourceForm(EMPTY_SOURCE_FORM);
    setSourceFormVisible(true);
  };

  const openEditSource = (record: UpstreamSource) => {
    setEditingSource(record);
    setSourceForm({
      name: record.name || '',
      baseUrl: record.baseUrl || '',
      // API Key 只回掩码，编辑时留空 = 不改（契约口径）。
      apiKey: '',
      enabled: Boolean(record.enabled),
      syncIntervalMins: Number(record.syncIntervalMins ?? 30),
      balanceAlertThreshold: record.balanceAlertThreshold !== undefined ? String(record.balanceAlertThreshold) : '0',
    });
    setSourceFormVisible(true);
  };

  const submitSource = async () => {
    if (!sourceForm.name.trim()) {
      Toast.warning(t('请填写货源名称'));
      return;
    }
    if (!sourceForm.baseUrl.trim()) {
      Toast.warning(t('请填写 Base URL'));
      return;
    }
    if (!editingSource && !sourceForm.apiKey.trim()) {
      Toast.warning(t('请填写 API Key'));
      return;
    }
    setSavingSource(true);
    try {
      const payload: Record<string, any> = {
        name: sourceForm.name.trim(),
        baseUrl: sourceForm.baseUrl.trim(),
        enabled: sourceForm.enabled,
        syncIntervalMins: Number(sourceForm.syncIntervalMins) || 0,
        balanceAlertThreshold: Number(sourceForm.balanceAlertThreshold) || 0,
      };
      if (editingSource) payload.id = editingSource.id;
      if (sourceForm.apiKey.trim()) payload.apiKey = sourceForm.apiKey.trim();
      await apiPost('/product/upstream/source/save', payload);
      Toast.success(t('保存成功'));
      setSourceFormVisible(false);
      refreshSources();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSavingSource(false);
    }
  };

  const removeSource = async (record: UpstreamSource) => {
    try {
      await apiPost('/product/upstream/source/del', { id: record.id });
      Toast.success(t('删除成功'));
      refreshSources();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
    }
  };

  const testSource = async (record: UpstreamSource) => {
    setTestingId(record.id);
    try {
      const result = await apiPost<any>('/product/upstream/source/test', { id: record.id });
      setTestResult({ sourceName: record.name || '', ...(result || {}) });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('连通测试失败') });
    } finally {
      setTestingId(null);
    }
  };

  const syncSource = async (record: UpstreamSource) => {
    setSyncingId(record.id);
    try {
      const result = await apiPost<any>('/product/upstream/source/sync', { id: record.id });
      setSyncResult({ sourceName: record.name || '', ...(result || {}) });
      refreshSources();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('同步失败') });
    } finally {
      setSyncingId(null);
    }
  };

  const [translateTarget, setTranslateTarget] = useState<UpstreamProduct | null>(null);
  const [translateForm, setTranslateForm] = useState({ nameZh: '', descriptionZh: '' });
  const [savingTranslate, setSavingTranslate] = useState(false);

  const openTranslate = (record: UpstreamProduct) => {
    setTranslateTarget(record);
    setTranslateForm({ nameZh: record.nameZh || '', descriptionZh: record.descriptionZh || '' });
  };

  const submitTranslate = async () => {
    if (!translateTarget) return;
    setSavingTranslate(true);
    try {
      await apiPost('/product/upstream/product/translate', {
        id: translateTarget.id,
        nameZh: translateForm.nameZh,
        descriptionZh: translateForm.descriptionZh,
      });
      Toast.success(t('译文已保存（人工版）'));
      setTranslateTarget(null);
      refresh();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存译文失败') });
    } finally {
      setSavingTranslate(false);
    }
  };

  const toggleProduct = async (record: UpstreamProduct) => {
    try {
      await apiPost('/product/upstream/product/toggle', { id: record.id, enabled: !record.enabled });
      refresh();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('启停失败') });
    }
  };

  const [retryingId, setRetryingId] = useState<number | null>(null);

  const retryOrder = async (record: UpstreamOrder) => {
    if (record.status === 'manual') {
      Toast.warning(t('人工核对状态不可重试，请先人工处理'));
      return;
    }
    setRetryingId(record.id);
    try {
      await apiPost('/product/upstream/order/retry', { id: record.id });
      Toast.success(t(record.status==='wait_admin'?'已提交发卡，请核对交付结果':'已重新发起采购'));
      refresh();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('重试失败') });
    } finally {
      setRetryingId(null);
    }
  };

  const sourceCols = [
    {
      title: '货源名称',
      width: 230,
      render: (_: unknown, r: UpstreamSource) => (
        <div className="us-source">
          <i className={'us-logo tone' + (r.id % 4)}>
            <IconCloud size="large" />
          </i>
          <div>
            <b>{r.name}</b>
            <small>{r.baseUrl?.replace(/^https?:\/\//, '')}</small>
          </div>
        </div>
      ),
    },
    {
      title: '运行状态',
      width: 98,
      render: (_: unknown, r: UpstreamSource) => state(r.enabled ? '已启用' : '已停用', r.enabled ? 'good' : 'muted'),
    },
    {
      title: '商品数',
      width: 85,
      render: (_: unknown, r: UpstreamSource) => (
        <button className="us-link" onClick={() => showProducts(r.id)}>
          {r.productCount ?? 0} <IconChevronRight size="small" />
        </button>
      ),
    },
    {
      title: '可用余额 (USDT)',
      width: 158,
      render: (_: unknown, r: UpstreamSource) => (
        <div>
          <b className={low(r) ? 'us-red' : ''}>{Number(r.balanceUsdt).toFixed(2)}</b>
          {low(r) && <em>余额偏低</em>}
          <small>预警值 {r.balanceAlertThreshold}</small>
        </div>
      ),
    },
    {
      title: '自动同步',
      width: 116,
      render: (_: unknown, r: UpstreamSource) => (r.syncIntervalMins ? '每 ' + r.syncIntervalMins + ' 分钟' : '手动同步'),
    },
    {
      title: '最近同步',
      width: 156,
      render: (_: unknown, r: UpstreamSource) => <div>{r.lastSyncTime ? dateTimeValue(r.lastSyncTime) : '尚未同步'}</div>,
    },
    {
      title: '操作',
      width: 210,
      fixed: 'right' as const,
      render: (_: unknown, r: UpstreamSource) => (
        <Space spacing={10}>
          <button className="us-link" onClick={() => openEditSource(r)}>
            编辑
          </button>
          <button className="us-link" disabled={syncingId === r.id} onClick={() => syncSource(r)}>
            同步
          </button>
          <button className="us-link" onClick={() => setDetail(r)}>
            详情
          </button>
          <Popover
            trigger="click"
            position="bottomRight"
            content={
              <div className="us-menu">
                <Button theme="borderless" disabled={testingId === r.id} onClick={() => testSource(r)}>
                  连通测试
                </Button>
                <Popconfirm title="确定删除该货源？" onConfirm={() => removeSource(r)}>
                  <Button type="danger" theme="borderless">
                    删除货源
                  </Button>
                </Popconfirm>
              </div>
            }
          >
            <Button aria-label="更多操作" icon={<IconMore />} type="tertiary" theme="borderless" size="small" />
          </Popover>
        </Space>
      ),
    },
  ];
  const productCols = [
    {
      title: '商品名称 / 上游 ID',
      width: 244,
      render: (_: unknown, r: UpstreamProduct) => (
        <div>
          <b>{r.nameZh || r.name}</b>
          <small>
            {r.upstreamProductId} · {r.name}
          </small>
        </div>
      ),
    },
    { title: '所属货源', width: 154, render: (_: unknown, r: UpstreamProduct) => sourceName(r.sourceId) },
    {
      title: '进货价',
      width: 124,
      render: (_: unknown, r: UpstreamProduct) => (
        <div>
          <b>{r.priceUsdt} USDT</b>
          <small>{fmtMoney(r.priceVnd)} VND</small>
        </div>
      ),
    },
    { title: '库存', width: 84, dataIndex: 'stock' },
    {
      title: '状态',
      width: 94,
      render: (_: unknown, r: UpstreamProduct) =>
        state(labels.products[stock(r)], r.status === 3 ? 'muted' : stock(r) === 'in_stock' ? 'good' : 'bad'),
    },
    { title: '已绑定', width: 86, render: (_: unknown, r: UpstreamProduct) => r.boundCount + ' 个' },
    { title: '最近同步', width: 144, render: (_: unknown, r: UpstreamProduct) => dateTimeValue(r.lastSyncedAt) },
    {
      title: '启用',
      width: 72,
      render: (_: unknown, r: UpstreamProduct) => (
        <Switch size="small" checked={r.enabled} onChange={() => toggleProduct(r)} />
      ),
    },
    {
      title: '操作',
      fixed: 'right' as const,
      width: 98,
      render: (_: unknown, r: UpstreamProduct) => (
        <button className="us-link" onClick={() => openTranslate(r)}>
          编辑译文
        </button>
      ),
    },
  ];
  const orderCols = [
    {
      title: '本地订单号 / 批次',
      width: 200,
      render: (_: unknown, r: UpstreamOrder) => (
        <div>
          <b>{r.localOrderSn || '#' + r.localOrderId}</b>
          <small>{r.batchId || '待生成批次'}</small>
        </div>
      ),
    },
    {
      title: '货源 / 上游商品',
      width: 170,
      render: (_: unknown, r: UpstreamOrder) => (
        <div>
          {sourceName(r.sourceId)}
          <small>{r.upstreamProductId}</small>
        </div>
      ),
    },
    { title: '数量', dataIndex: 'quantity', width: 68 },
    {
      title: '采购成本',
      width: 126,
      render: (_: unknown, r: UpstreamOrder) => fmtMoney(r.costAmount) + ' ' + (r.currency || ''),
    },
    {
      title: '履约状态',
      width: 120,
      render: (_: unknown, r: UpstreamOrder) =>
        state(
          ORDER_STATUS_LABEL[r.status || ''] || r.status || '—',
          r.status === 'completed' ? 'good' : ['manual', 'failed'].includes(r.status || '') ? 'bad' : 'blue',
        ),
    },
    { title: '处理说明', width: 174, render: (_: unknown, r: UpstreamOrder) => r.errorZh || r.errorEn || '—' },
    { title: '创建时间', width: 144, render: (_: unknown, r: UpstreamOrder) => dateTimeValue(r.addTime) },
    {
      title: '操作',
      fixed: 'right' as const,
      width: 95,
      render: (_: unknown, r: UpstreamOrder) => (
        <button className="us-link" onClick={() => setDetail(r)}>
          查看详情
        </button>
      ),
    },
  ];

  const tableProps = {
    rowKey: 'id',
    loading,
    scroll: { x: tab === 'sources' ? 1153 : 1160 },
    pagination:
      total > pageSize
        ? { currentPage: current, pageSize, total, onPageChange: (page: number) => update({ page }) }
        : (false as const),
    empty: <div style={{ padding: 36 }}>{t('没有匹配的记录')}</div>,
  };
  const order = detail && 'localOrderId' in detail ? detail : null;
  const source = detail && 'baseUrl' in detail ? detail : null;
  const info = order
    ? [
        ['订单号', order.localOrderSn],
        ['货源', sourceName(order.sourceId)],
        ['上游商品', order.upstreamProductId],
        ['批次号', order.batchId],
        ['数量', order.quantity],
        ['采购成本', fmtMoney(order.costAmount) + ' ' + order.currency],
        ['状态', ORDER_STATUS_LABEL[order.status || ''] || order.status],
        ['处理说明', order.errorZh],
        ['原始信息', order.errorEn],
        ['创建时间', dateTimeValue(order.addTime)],
      ]
    : source
      ? [
          ['货源 ID', source.id],
          ['名称', source.name],
          ['接口地址', source.baseUrl],
          ['API Key', source.apiKeyMasked],
          ['可用余额', fmtMoney(source.balanceUsdt) + ' USDT'],
          ['越南盾余额', fmtMoney(source.balanceVnd) + ' VND'],
          ['参考汇率', fmtMoney(source.rateVnd) + ' VND / USDT'],
          ['最近同步', source.lastSyncTime ? dateTimeValue(source.lastSyncTime) : '尚未同步'],
        ]
      : [];
  return (
    <div className="us-shell">
      <div className="us-card">
        <header className="us-top">
          <div>
            <h1>上游货源</h1>
          </div>
          {tab === 'sources' ? (
            <Button theme="solid" icon={<IconPlus />} onClick={openCreateSource}>
              新建货源
            </Button>
          ) : (
            <Button icon={<IconRefresh />} onClick={refresh}>
              刷新列表
            </Button>
          )}
        </header>
        <nav className="us-tabs">
          {tabs.map(([key, title, Icon]) => (
            <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              <Icon />
              {title}
              {counts[key] != null && <span>{counts[key]}</span>}
            </button>
          ))}
        </nav>
        <div className="us-tools">
          <Input
            prefix={<IconSearch />}
            style={{ width: 252 }}
            placeholder={
              tab === 'sources'
                ? '搜索货源名称或域名'
                : tab === 'products'
                  ? '搜索商品名称或上游 ID'
                  : '搜索本地订单号或批次号'
            }
            value={q}
            showClear
            onChange={(q) => update({ q })}
          />
          {tab !== 'sources' && (
            <Select
              style={{ width: 168 }}
              value={sourceId}
              onChange={(value) => update({ sourceId: Number(value) })}
              optionList={[
                { label: '全部货源', value: 0 },
                ...sources.map((s) => ({ label: s.name || String(s.id), value: s.id })),
              ]}
            />
          )}
          <Select
            style={{ width: 138 }}
            value={status}
            onChange={(value) => update({ status: String(value) })}
            optionList={[
              { label: '全部状态', value: '' },
              ...Object.entries(labels[tab]).map(([value, label]) => ({ value, label })),
            ]}
          />
          {q || status || sourceId > 0 ? (
            <Button theme="borderless" onClick={() => update({ q: '', status: '', sourceId: 0 })}>
              重置
            </Button>
          ) : null}
          {tab === 'sources' && warning > 0 && (
            <button className="us-warning" onClick={() => update({ q: '', status: status === 'low' ? '' : 'low' })}>
              <IconAlertTriangle size="small" />
              {warning} 个货源余额偏低
              <IconChevronRight size="small" />
            </button>
          )}
          {tab === 'orders' && (
            <button
              className="us-warning"
              onClick={() => update({ q: '', sourceId: 0, status: status === 'manual' ? '' : 'manual' })}
            >
              <IconAlertTriangle size="small" />
              人工核对 {manualCount}
              <IconChevronRight size="small" />
            </button>
          )}
        </div>

        {error ? (
          <div role="alert">
            {error} <Button onClick={refresh}>重试</Button>
          </div>
        ) : tab === 'sources' ? (
          <Table<UpstreamSource>
            {...tableProps}
            columns={sourceCols}
            dataSource={filtered.slice((current - 1) * pageSize, current * pageSize)}
          />
        ) : tab === 'products' ? (
          <Table<UpstreamProduct> {...tableProps} columns={productCols} dataSource={products.rows} />
        ) : (
          <Table<UpstreamOrder> {...tableProps} columns={orderCols} dataSource={orders.rows} />
        )}
        {!error && total <= pageSize && <div className="us-total">共 {total} 条</div>}
      </div>
      {detail && (
        <Modal
          visible
          title={order ? '采购详情' : '货源详情'}
          onCancel={() => setDetail(null)}
          footer={null}
          width="min(510px,94vw)"
        >
          <div className="us-info">
            {info.map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <b>{v ?? '—'}</b>
              </div>
            ))}
          </div>
          {order && ['wait_admin', 'pending_purchase', 'failed', 'processing'].includes(order.status || '') && (
            <Button
              theme="solid"
              loading={retryingId === order.id}
              onClick={() => {
                void retryOrder(order);
                setDetail(null);
              }}
            >
              {order.status === 'wait_admin' ? '确认发卡' : order.status === 'processing' ? '查询处理结果' : '重试采购'}
            </Button>
          )}
          {source && (
            <Space>
              <Button
                onClick={() => {
                  void testSource(source);
                  setDetail(null);
                }}
              >
                连通测试
              </Button>
              <Button
                theme="solid"
                onClick={() => {
                  showProducts(source.id);
                  setDetail(null);
                }}
              >
                查看商品
              </Button>
            </Space>
          )}
        </Modal>
      )}
      {/* ===== 货源新建/编辑弹窗 ===== */}
      <Modal
        title={editingSource ? t('编辑货源') : t('新建货源')}
        visible={sourceFormVisible}
        onCancel={() => setSourceFormVisible(false)}
        onOk={() => void submitSource()}
        okText={t('保存')}
        confirmLoading={savingSource}
        width={560}
      >
        <div style={{ display: 'grid', gap: 14 }}>
          <div>
            <div style={labelStyle}>{t('名称')}</div>
            <Input
              value={sourceForm.name}
              onChange={(v) => setSourceField('name', v)}
              placeholder={t('如：Shop Bot 主货源')}
            />
          </div>
          <div>
            <div style={labelStyle}>Base URL</div>
            <Input value={sourceForm.baseUrl} onChange={(v) => setSourceField('baseUrl', v)} placeholder="https://..." />
          </div>
          <div>
            <div style={labelStyle}>API Key</div>
            <Input
              mode="password"
              value={sourceForm.apiKey}
              onChange={(v) => setSourceField('apiKey', v)}
              placeholder={editingSource ? `${editingSource.apiKeyMasked || ''}（${t('留空不修改')}）` : t('请输入 API Key')}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={labelStyle}>{t('同步间隔（分钟）')}</div>
              <InputNumber
                value={sourceForm.syncIntervalMins}
                min={0}
                precision={0}
                style={{ width: '100%' }}
                onChange={(v) => setSourceField('syncIntervalMins', Number(v) || 0)}
              />
            </div>
            <div>
              <div style={labelStyle}>{t('余额预警阈值（USDT）')}</div>
              <Input
                value={sourceForm.balanceAlertThreshold}
                onChange={(v) => setSourceField('balanceAlertThreshold', v)}
                placeholder="0"
              />
            </div>
          </div>
          <Space align="center">
            <Switch checked={sourceForm.enabled} onChange={(v) => setSourceField('enabled', v)} />
            <span>{t('启用')}</span>
          </Space>
        </div>
      </Modal>

      {/* ===== 连通测试结果 ===== */}
      <Modal
        title={t('连通测试结果')}
        visible={Boolean(testResult)}
        onCancel={() => setTestResult(null)}
        footer={<Button onClick={() => setTestResult(null)}>{t('关闭')}</Button>}
        width={480}
      >
        {testResult && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div>
              {t('货源')}：{testResult.sourceName || '-'}
            </div>
            <div>
              {t('账户名')}：{testResult.username || '-'}
            </div>
            <div>
              {t('余额')}：{fmtMoney(testResult.balanceVnd)} VND / {fmtMoney(testResult.balanceUsdt)} USDT
            </div>
            <div>
              {t('汇率')}：{fmtMoney(testResult.rateVnd)} VND/USDT
            </div>
          </div>
        )}
      </Modal>

      {/* ===== 同步结果 ===== */}
      <Modal
        title={t('同步结果')}
        visible={Boolean(syncResult)}
        onCancel={() => setSyncResult(null)}
        footer={<Button onClick={() => setSyncResult(null)}>{t('关闭')}</Button>}
        width={480}
      >
        {syncResult && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div>
              {t('总计')}：{syncResult.total ?? 0} · {t('新增')}：{syncResult.added ?? 0} · {t('更新')}：
              {syncResult.updated ?? 0} · {t('无货')}：{syncResult.outOfStock ?? 0} · {t('失效')}：
              {syncResult.invalidated ?? 0}
            </div>
          </div>
        )}
      </Modal>

      {/* ===== 改中文译文 ===== */}
      <Modal
        title={t('改中文译文')}
        visible={Boolean(translateTarget)}
        onCancel={() => setTranslateTarget(null)}
        onOk={() => void submitTranslate()}
        okText={t('保存')}
        confirmLoading={savingTranslate}
        width={620}
      >
        {translateTarget && (
          <div style={{ display: 'grid', gap: 14 }}>
            <Text type="tertiary" size="small">
              {t('英文原名')}：{translateTarget.name || '-'}
              {translateTarget.description ? ` · ${translateTarget.description}` : ''}
            </Text>
            <div>
              <div style={labelStyle}>{t('中文名称')}</div>
              <Input
                value={translateForm.nameZh}
                onChange={(v) => setTranslateForm((cur) => ({ ...cur, nameZh: v }))}
                placeholder={t('保存即人工版译文')}
              />
            </div>
            <div>
              <div style={labelStyle}>{t('中文说明')}</div>
              <TextArea
                value={translateForm.descriptionZh}
                onChange={(v) => setTranslateForm((cur) => ({ ...cur, descriptionZh: v }))}
                rows={4}
                placeholder={t('保存即人工版译文')}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
