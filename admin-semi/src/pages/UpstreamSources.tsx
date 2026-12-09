// 我方新增（Shop Bot 上游货源）：后台填 Base URL + Key 拉 Shop Bot 上游全部产品成货源表。
// 三区：货源设置 / 货源表 / 采购日志，走 /product/upstream/* 接口（后端线同步实现）。
// 货源设置区沿用 FeedKeys 的 ListPage 写法（数组响应由 ListPage 兜底解析）；
// 货源表/采购日志的契约响应是 {list,total}，与 ListPage 期望的 {records,total} 不一致，故这两区用自有分页表（兼容 list/records 两种信封）。
import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  TextArea,
  Toast,
  Tooltip,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { dateTimeValue } from '../utils/format';

const { Text, Title } = Typography;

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
  status?: string;
  enabled?: boolean;
  description?: string;
  descriptionZh?: string;
  boundCount?: number;
  lastSyncedAt?: number | string;
}

interface UpstreamOrder {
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
  pending_purchase: '待采购',
  purchasing: '采购中',
  processing: '服务处理中',
  completed: '已完成',
  failed: '采购失败',
  manual: '人工核对',
};

const ORDER_STATUS_COLOR: Record<string, string> = {
  awaiting_payment: 'orange',
  pending_purchase: 'amber',
  purchasing: 'blue',
  processing: 'blue',
  completed: 'green',
  failed: 'red',
  manual: 'violet',
};

/** 货源表状态：契约未枚举 status 取值，按 in_stock/out_of_stock/invalid 假定并兼容库存推导。 */
const PRODUCT_STATUS_LABEL: Record<string, string> = {
  in_stock: '有货',
  active: '有货',
  out_of_stock: '无货',
  sold_out: '无货',
  invalid: '失效',
  inactive: '失效',
};

function productStatusTag(record: UpstreamProduct) {
  const raw = String(record.status || '');
  const label = PRODUCT_STATUS_LABEL[raw];
  if (label === '失效') return <Tag color="grey">失效</Tag>;
  if (label === '无货' || Number(record.stock || 0) <= 0) return <Tag color="red">无货</Tag>;
  if (label === '有货') return <Tag color="green">有货</Tag>;
  return <Tag color="blue">{raw || '未知'}</Tag>;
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
  const [testResult, setTestResult] = useState<{ sourceName: string; username?: string; balanceVnd?: number | string; balanceUsdt?: number | string; rateVnd?: number | string } | null>(null);
  const [syncResult, setSyncResult] = useState<{ sourceName: string; total?: number; added?: number; updated?: number; outOfStock?: number; invalidated?: number } | null>(null);

  const loadSources = useCallback(async () => {
    try {
      const data = await apiGet<UpstreamSource[]>('/product/upstream/sources');
      setSources(Array.isArray(data) ? data : []);
    } catch {
      setSources([]);
    }
  }, []);

  useEffect(() => {
    void loadSources();
  }, [loadSources, listKey]);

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
      syncIntervalMins: Number(record.syncIntervalMins || 30),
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
      reloadProducts();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('同步失败') });
    } finally {
      setSyncingId(null);
    }
  };

  /* 货源表 */
  const [prodSourceId, setProdSourceId] = useState<number | undefined>(undefined);
  const [prodKeyword, setProdKeyword] = useState('');
  const [prodStatus, setProdStatus] = useState<string | undefined>(undefined);
  const [prodPage, setProdPage] = useState(1);
  const [prodPageSize] = useState(10);
  const [prodRows, setProdRows] = useState<UpstreamProduct[]>([]);
  const [prodTotal, setProdTotal] = useState(0);
  const [prodLoading, setProdLoading] = useState(false);
  const [translateTarget, setTranslateTarget] = useState<UpstreamProduct | null>(null);
  const [translateForm, setTranslateForm] = useState({ nameZh: '', descriptionZh: '' });
  const [savingTranslate, setSavingTranslate] = useState(false);

  const reloadProducts = useCallback(async () => {
    setProdLoading(true);
    try {
      const data = await apiGet<any>('/product/upstream/products', {
        sourceId: prodSourceId,
        keyword: prodKeyword || undefined,
        status: prodStatus,
        page: prodPage,
        pageSize: prodPageSize,
      });
      const list = data?.list || data?.records || (Array.isArray(data) ? data : []);
      setProdRows(list);
      setProdTotal(Number(data?.total ?? list.length));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载货源表失败') });
      setProdRows([]);
      setProdTotal(0);
    } finally {
      setProdLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prodSourceId, prodStatus, prodPage, prodPageSize]);

  useEffect(() => {
    void reloadProducts();
  }, [reloadProducts]);

  const searchProducts = () => {
    setProdPage(1);
    void reloadProducts();
  };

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
      void reloadProducts();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存译文失败') });
    } finally {
      setSavingTranslate(false);
    }
  };

  const toggleProduct = async (record: UpstreamProduct) => {
    try {
      await apiPost('/product/upstream/product/toggle', { id: record.id, enabled: !record.enabled });
      void reloadProducts();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('启停失败') });
    }
  };

  /* 采购日志 */
  const [orderStatus, setOrderStatus] = useState<string | undefined>(undefined);
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize] = useState(10);
  const [orderRows, setOrderRows] = useState<UpstreamOrder[]>([]);
  const [orderTotal, setOrderTotal] = useState(0);
  const [orderLoading, setOrderLoading] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);

  const reloadOrders = useCallback(async () => {
    setOrderLoading(true);
    try {
      const data = await apiGet<any>('/product/upstream/orders', {
        status: orderStatus,
        page: orderPage,
        pageSize: orderPageSize,
      });
      const list = data?.list || data?.records || (Array.isArray(data) ? data : []);
      setOrderRows(list);
      setOrderTotal(Number(data?.total ?? list.length));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载采购日志失败') });
      setOrderRows([]);
      setOrderTotal(0);
    } finally {
      setOrderLoading(false);
    }
  }, [orderStatus, orderPage, orderPageSize, t]);

  useEffect(() => {
    void reloadOrders();
  }, [reloadOrders]);

  const retryOrder = async (record: UpstreamOrder) => {
    if (record.status === 'manual') {
      Toast.warning(t('人工核对状态不可重试，请先人工处理'));
      return;
    }
    setRetryingId(record.id);
    try {
      await apiPost('/product/upstream/order/retry', { id: record.id });
      Toast.success(t('已重新发起采购'));
      void reloadOrders();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('重试失败') });
    } finally {
      setRetryingId(null);
    }
  };

  const sourceColumns: ColumnConfig<UpstreamSource>[] = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '名称', dataIndex: 'name', width: 140, render: (v: string) => v || '-' },
    { title: 'Base URL', dataIndex: 'baseUrl', width: 220, render: (v: string) => <span style={{ wordBreak: 'break-all' }}>{v || '-'}</span> },
    { title: 'API Key', dataIndex: 'apiKeyMasked', width: 130, render: (v: string) => v || '-' },
    {
      title: '启用',
      dataIndex: 'enabled',
      width: 70,
      render: (v: boolean) => (v ? <Tag color="green">{t('启用')}</Tag> : <Tag color="grey">{t('停用')}</Tag>),
    },
    { title: '同步间隔(分钟)', dataIndex: 'syncIntervalMins', width: 110, render: (v: number) => v ?? '-' },
    { title: '余额预警(USDT)', dataIndex: 'balanceAlertThreshold', width: 120, render: (v: any) => fmtMoney(v) },
    {
      title: '余额',
      width: 170,
      render: (_: any, r: UpstreamSource) => (
        <span>
          {fmtMoney(r.balanceVnd)} VND / {fmtMoney(r.balanceUsdt)} USDT
        </span>
      ),
    },
    { title: '汇率(VND/USDT)', dataIndex: 'rateVnd', width: 120, render: (v: any) => fmtMoney(v) },
    { title: '商品数', dataIndex: 'productCount', width: 80, render: (v: number) => v ?? 0 },
    { title: '最近同步', dataIndex: 'lastSyncTime', width: 160, render: (v: any) => dateTimeValue(v) },
  ];

  return (
    <div style={{ display: 'grid', gap: 28, minWidth: 0 }}>
      {/* ===== 货源设置 ===== */}
      <section style={{ minWidth: 0 }}>
        <Title heading={5} style={{ marginBottom: 12 }}>
          {t('货源设置')}
        </Title>
        <ListPage<UpstreamSource>
          key={listKey}
          api="/product/upstream/sources"
          listMethod="get"
          rowKey="id"
          pageSize={10}
          showEdit={false}
          actionWidth={340}
          columns={sourceColumns}
          toolbarExtra={
            <Button type="primary" theme="solid" onClick={openCreateSource}>
              {t('新建货源')}
            </Button>
          }
          rowActions={(record) => (
            <Space spacing={2}>
              <Button theme="borderless" size="small" onClick={() => openEditSource(record)}>
                {t('编辑')}
              </Button>
              <Button theme="borderless" size="small" loading={testingId === record.id} onClick={() => void testSource(record)}>
                {t('连通测试')}
              </Button>
              <Button theme="borderless" size="small" loading={syncingId === record.id} onClick={() => void syncSource(record)}>
                {t('立即同步')}
              </Button>
              <Popconfirm title={t('确定删除该货源？')} onConfirm={() => void removeSource(record)}>
                <Button theme="borderless" type="danger" size="small">
                  {t('删除')}
                </Button>
              </Popconfirm>
            </Space>
          )}
        />
      </section>

      {/* ===== 货源表 ===== */}
      <section style={{ minWidth: 0 }}>
        <Title heading={5} style={{ marginBottom: 12 }}>
          {t('货源表')}
        </Title>
        <Space wrap style={{ marginBottom: 12 }}>
          <Select
            placeholder={t('全部货源')}
            value={prodSourceId}
            showClear
            onChange={(v) => {
              setProdSourceId(v === undefined || v === '' ? undefined : Number(v));
              setProdPage(1);
            }}
            style={{ width: 180 }}
            optionList={sources.map((s) => ({ label: s.name || `#${s.id}`, value: s.id }))}
          />
          <Input
            value={prodKeyword}
            onChange={setProdKeyword}
            placeholder={t('搜索名称/上游ID')}
            style={{ width: 240 }}
            onEnterPress={searchProducts}
          />
          <Select
            placeholder={t('全部状态')}
            value={prodStatus}
            showClear
            onChange={(v) => {
              setProdStatus(v === undefined || v === '' ? undefined : String(v));
              setProdPage(1);
            }}
            style={{ width: 140 }}
            optionList={[
              { label: t('有货'), value: 'in_stock' },
              { label: t('无货'), value: 'out_of_stock' },
              { label: t('失效'), value: 'invalid' },
            ]}
          />
          <Button type="primary" onClick={searchProducts}>
            {t('搜索')}
          </Button>
        </Space>
        <Table
          scroll={{ x: 1120 }}
          dataSource={prodRows}
          rowKey="id"
          loading={prodLoading}
          pagination={{ currentPage: prodPage, pageSize: prodPageSize, total: prodTotal, onPageChange: (p: number) => setProdPage(p) }}
          columns={[
            { title: t('上游ID'), dataIndex: 'upstreamProductId', width: 110, render: (v: any) => v ?? '-' },
            {
              title: t('名称'),
              width: 260,
              render: (_: any, r: UpstreamProduct) => (
                <div style={{ wordBreak: 'break-word' }}>
                  <div>{r.nameZh || r.name || '-'}</div>
                  {r.nameZh && r.name ? (
                    <Text type="tertiary" size="small">
                      {r.name}
                    </Text>
                  ) : null}
                </div>
              ),
            },
            {
              title: t('进货价'),
              width: 160,
              render: (_: any, r: UpstreamProduct) => (
                <span>
                  {fmtMoney(r.priceVnd)} VND / {fmtMoney(r.priceUsdt)} USDT
                </span>
              ),
            },
            {
              title: t('库存'),
              dataIndex: 'stock',
              width: 80,
              render: (v: number) =>
                Number(v || 0) <= 0 ? (
                  <Text type="danger" strong>
                    0
                  </Text>
                ) : (
                  <span>{v}</span>
                ),
            },
            { title: t('状态'), width: 90, render: (_: any, r: UpstreamProduct) => productStatusTag(r) },
            { title: t('绑定数'), dataIndex: 'boundCount', width: 80, render: (v: number) => v ?? 0 },
            { title: t('最近同步'), dataIndex: 'lastSyncedAt', width: 160, render: (v: any) => dateTimeValue(v) },
            {
              title: t('启用'),
              width: 70,
              render: (_: any, r: UpstreamProduct) => <Switch checked={Boolean(r.enabled)} onChange={() => void toggleProduct(r)} />,
            },
            {
              title: t('操作'),
              width: 110,
              render: (_: any, r: UpstreamProduct) => (
                <Button theme="borderless" size="small" onClick={() => openTranslate(r)}>
                  {t('改中文译文')}
                </Button>
              ),
            },
          ] as any}
        />
      </section>

      {/* ===== 采购日志 ===== */}
      <section style={{ minWidth: 0 }}>
        <Title heading={5} style={{ marginBottom: 12 }}>
          {t('采购日志')}
        </Title>
        <Space wrap style={{ marginBottom: 12 }}>
          <Select
            placeholder={t('全部状态')}
            value={orderStatus}
            showClear
            onChange={(v) => {
              setOrderStatus(v === undefined || v === '' ? undefined : String(v));
              setOrderPage(1);
            }}
            style={{ width: 160 }}
            optionList={Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => ({ label: t(label), value }))}
          />
        </Space>
        <Table
          scroll={{ x: 1210 }}
          dataSource={orderRows}
          rowKey="id"
          loading={orderLoading}
          pagination={{ currentPage: orderPage, pageSize: orderPageSize, total: orderTotal, onPageChange: (p: number) => setOrderPage(p) }}
          columns={[
            {
              title: t('本地订单号'),
              width: 170,
              render: (_: any, r: UpstreamOrder) => r.localOrderSn || (r.localOrderId !== undefined ? `#${r.localOrderId}` : '-'),
            },
            { title: t('上游商品'), dataIndex: 'upstreamProductId', width: 120, render: (v: any) => v ?? '-' },
            { title: t('数量'), dataIndex: 'quantity', width: 70, render: (v: number) => v ?? '-' },
            {
              title: t('成本'),
              width: 130,
              render: (_: any, r: UpstreamOrder) => `${fmtMoney(r.costAmount)} ${r.currency || 'USDT'}`,
            },
            {
              title: t('状态'),
              width: 110,
              render: (_: any, r: UpstreamOrder) => {
                const s = String(r.status || '');
                return <Tag color={(ORDER_STATUS_COLOR[s] || 'grey') as any}>{t(ORDER_STATUS_LABEL[s] || s || '-')}</Tag>;
              },
            },
            { title: t('批次号'), dataIndex: 'batchId', width: 140, render: (v: string) => v || '-' },
            {
              title: t('错误'),
              width: 220,
              render: (_: any, r: UpstreamOrder) => (
                <div style={{ wordBreak: 'break-word' }}>
                  {r.errorZh ? <div>{r.errorZh}</div> : null}
                  {r.errorEn ? (
                    <Text type="tertiary" size="small">
                      {r.errorEn}
                    </Text>
                  ) : null}
                  {!r.errorZh && !r.errorEn ? '-' : null}
                </div>
              ),
            },
            { title: t('时间'), dataIndex: 'addTime', width: 160, render: (v: any) => dateTimeValue(v) },
            {
              title: t('操作'),
              width: 90,
              render: (_: any, r: UpstreamOrder) =>
                r.status === 'manual' ? (
                  <Tooltip content={t('人工核对状态不可重试，请先人工处理')}>
                    <span>
                      <Button theme="borderless" size="small" disabled>
                        {t('重试')}
                      </Button>
                    </span>
                  </Tooltip>
                ) : (
                  <Button theme="borderless" size="small" loading={retryingId === r.id} onClick={() => void retryOrder(r)}>
                    {t('重试')}
                  </Button>
                ),
            },
          ] as any}
        />
      </section>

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
            <Input value={sourceForm.name} onChange={(v) => setSourceField('name', v)} placeholder={t('如：Shop Bot 主货源')} />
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
              <Input value={sourceForm.balanceAlertThreshold} onChange={(v) => setSourceField('balanceAlertThreshold', v)} placeholder="0" />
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
              {t('货源')}：{syncResult.sourceName || '-'}
            </div>
            <div>
              {t('总计')}：{syncResult.total ?? 0} · {t('新增')}：{syncResult.added ?? 0} · {t('更新')}：{syncResult.updated ?? 0} ·{' '}
              {t('无货')}：{syncResult.outOfStock ?? 0} · {t('失效')}：{syncResult.invalidated ?? 0}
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
