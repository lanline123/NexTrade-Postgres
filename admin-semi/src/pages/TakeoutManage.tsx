// 我方新增（外卖聚合一期）：设置 → 商城设置 → 外卖聚合。
// 五段：渠道配置（凭据走配置位，密钥只进不出、空表示不修改）、门店绑定
// （ISV + 逐店授权，app_poi_code 为绑定键）、抖音券码核销（二期后续小批：
// 选抖音绑定 + 输明文券码，走后端既有核销链，成功后回显抖音订单号与
// 匹配到的本地订单，失败如实展示渠道返回原因）、SKU 映射（渠道 SKU →
// 我方商品，长期运维项）、外部订单（汇入落库的履约单与兜底状态，含手动
// 确认接单 / 物流同步 / 退款应答 / 重新处理）。未配置凭据时后端诚实
// 返回未启用，页面如实展示，不假成功。
import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import {
  Button,
  SideSheet,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { unixToDateTime } from '../utils/format';
import AdminPage from '../framework/AdminPage';

import {
  Store,
  Boxes,
  ReceiptText,
  TicketCheck,
  Settings2,
  RefreshCw,
  Plus,
  Copy,
  BookOpen,
  Zap,
  Music2,
  ShoppingBag,
  Search,
} from 'lucide-react';
import './takeout-manage.css';

const { Text } = Typography;

interface ChannelView {
  channel: string;
  channelName: string;
  adapterReady: boolean;
  enabled: boolean;
  appId: string;
  appSecretConfigured: boolean;
  gatewayBase: string;
  configured: boolean;
  active: boolean;
}

interface Overview {
  channels: ChannelView[];
  bindingCount: number;
  pendingBindingCount: number;
  callbackBase: string;
}

interface BindingRow {
  id: number;
  channel: string;
  shopId: number;
  appPoiCode: string;
  externalPoiId: string;
  externalPoiName: string;
  authStatus: number;
  accessTokenConfigured: boolean;
  autoAccept: boolean;
  enabled: boolean;
}

interface MappingRow {
  id: number;
  channel: string;
  shopId: number;
  externalSpuId: string;
  externalSkuId: string;
  externalName: string;
  productId: number;
  skuId: number;
}

interface ExternalOrderRow {
  id: number;
  channel: string;
  channelName: string;
  externalOrderId: string;
  shopId: number;
  internalOrderId: number;
  status: string;
  totalAmount: number | string;
  consignee: string;
  mobile: string;
  lastError: string;
  addTime: number;
}

interface PageResult<T> {
  list?: T[];
  records?: T[];
  total?: number;
}

interface DouyinVerifyResult {
  verified: boolean;
  orderId: string;
  localOrder: {
    id: number;
    internalOrderId: number;
    shopId: number;
    statusUpdated: boolean;
  } | null;
  channelResult?: unknown;
}

type VerifyOutcome = { ok: true; res: DouyinVerifyResult } | { ok: false; message: string };

const STATUS_TAG: Record<string, { color: ComponentProps<typeof Tag>['color']; label: string }> = {
  paid: { color: 'blue', label: '待确认' },
  confirmed: { color: 'cyan', label: '已确认' },
  completed: { color: 'green', label: '已完成' },
  cancelled: { color: 'grey', label: '已取消' },
  refunding: { color: 'orange', label: '退款中' },
  refunded: { color: 'red', label: '已退款' },
  pending_binding: { color: 'amber', label: '待绑定门店' },
};

const CHANNEL_OPTIONS = [
  { value: 'meituan', label: '美团闪购' },
  { value: 'eleme', label: '淘宝闪购' },
  { value: 'douyin', label: '抖音生活服务' },
];

const sections = [
  { name: '门店绑定', icon: Store, hint: '按门店名称、编码或 ID 搜索' },
  { name: 'SKU 映射', icon: Boxes, hint: '按商品名、SKU 或商品 ID 搜索' },
  { name: '外部订单', icon: ReceiptText, hint: '搜索最近 50 笔订单号或收货人' },
  { name: '抖音券码核销', icon: TicketCheck, hint: '' },
];

function ChannelIcon({ channel }: { channel: string }) {
  const Icon = channel === 'douyin' ? Music2 : channel === 'eleme' ? Zap : ShoppingBag;
  return (
    <span className={`to-icon to-${channel}`}>
      <Icon size={25} strokeWidth={2.3} />
    </span>
  );
}

function callbacks(channel: string, base: string) {
  const prefix = new URL(base || '/api/takeout/callback', window.location.origin).href.replace(/\/$/, '');
  return channel === 'meituan'
    ? ['order', 'cancel', 'refund', 'status'].map((key, i) => ({
        label: ['订单', '取消', '退款', '状态'][i],
        url: prefix + '/meituan/' + key,
      }))
    : [{ label: '推送', url: prefix + '/' + channel }];
}

export default function TakeoutManage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [draft, setDraft] = useState<ChannelView | null>(null);
  const [secret, setSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [guide, setGuide] = useState(false);
  const [tab, setTab] = useState(0);
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const matches = (...fields: unknown[]) =>
    fields.some((v) =>
      String(v ?? '')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    );
  const [bindings, setBindings] = useState<BindingRow[]>([]);
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  const [orders, setOrders] = useState<ExternalOrderRow[]>([]);
  const [bindingModal, setBindingModal] = useState<Partial<BindingRow> | null>(null);
  const [mappingModal, setMappingModal] = useState<Partial<MappingRow> | null>(null);
  const [detail, setDetail] = useState<(ExternalOrderRow & { rawPayload?: string }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifyBindingId, setVerifyBindingId] = useState<number | undefined>(undefined);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyOutcome, setVerifyOutcome] = useState<VerifyOutcome | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, b, m, o] = await Promise.all([
        apiGet<Overview>('/setting/takeout/overview'),
        apiGet<PageResult<BindingRow>>('/setting/takeout/bindings'),
        apiGet<PageResult<MappingRow>>('/setting/takeout/mappings'),
        apiGet<PageResult<ExternalOrderRow>>('/setting/takeout/orders', { page: 1, pageSize: 50 }),
      ]);
      setFailed(false);
      setOverview(ov);
      setBindings(b.list ?? b.records ?? []);
      setMappings(m.list ?? m.records ?? []);
      setOrders(o.list ?? o.records ?? []);
    } catch (e) {
      setFailed(true);
      Toast.error(`加载失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const saveChannel = async (ch: ChannelView) => {
    setSaving(true);
    try {
      const res = await apiPost<Overview>('/setting/takeout/config/save', {
        channel: ch.channel,
        enabled: ch.enabled,
        appId: ch.appId,
        appSecret: secret,
        gatewayBase: ch.gatewayBase,
      });
      setOverview(res);
      setSecret('');
      setDraft(null);
      Toast.success('渠道配置已保存');
    } catch (e) {
      Toast.error(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const saveBinding = async () => {
    if (!bindingModal) return;
    try {
      await apiPost('/setting/takeout/bindings/save', {
        id: bindingModal.id ?? 0,
        channel: bindingModal.channel ?? 'meituan',
        shopId: bindingModal.shopId ?? 0,
        appPoiCode: bindingModal.appPoiCode ?? '',
        externalPoiId: bindingModal.externalPoiId ?? '',
        externalPoiName: bindingModal.externalPoiName ?? '',
        authStatus: bindingModal.authStatus ?? 0,
        accessToken: (bindingModal as { accessToken?: string }).accessToken ?? '',
        autoAccept: bindingModal.autoAccept ?? true,
        enabled: bindingModal.enabled ?? true,
      });
      setBindingModal(null);
      Toast.success('绑定已保存');
      void reload();
    } catch (e) {
      Toast.error(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const saveMapping = async () => {
    if (!mappingModal) return;
    try {
      await apiPost('/setting/takeout/mappings/save', {
        id: mappingModal.id ?? 0,
        channel: mappingModal.channel ?? 'meituan',
        shopId: mappingModal.shopId ?? 0,
        externalSpuId: mappingModal.externalSpuId ?? '',
        externalSkuId: mappingModal.externalSkuId ?? '',
        externalName: mappingModal.externalName ?? '',
        productId: mappingModal.productId ?? 0,
        skuId: mappingModal.skuId ?? 0,
      });
      setMappingModal(null);
      Toast.success('映射已保存');
      void reload();
    } catch (e) {
      Toast.error(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const doVerifyDouyin = async () => {
    if (verifyBusy) return;
    if (!verifyBindingId) {
      Toast.warning('请先选择抖音门店绑定');
      return;
    }
    if (!verifyCode.trim()) {
      Toast.warning('请输入顾客出示的券码');
      return;
    }
    setVerifyBusy(true);
    setVerifyOutcome(null);
    try {
      const res = await apiPost<DouyinVerifyResult>('/setting/takeout/douyin/verify', {
        bindingId: verifyBindingId,
        code: verifyCode.trim(),
      });
      if (!res.verified) throw new Error('渠道未确认核销，请核对券码及订单状态');
      setVerifyOutcome({ ok: true, res });
      setVerifyCode('');
      Toast.success('核销成功');
      void reload();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setVerifyOutcome({ ok: false, message });
      Toast.error(`核销失败：${message}`);
    } finally {
      setVerifyBusy(false);
    }
  };

  const orderAction = async (path: string, body: Record<string, unknown>, okMsg: string) => {
    try {
      await apiPost(path, body);
      Toast.success(okMsg);
      void reload();
    } catch (e) {
      Toast.error(`操作失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const openDetail = async (row: ExternalOrderRow) => {
    try {
      const d = await apiGet<ExternalOrderRow & { rawPayload?: string }>('/setting/takeout/orders/detail', {
        id: row.id,
      });
      setDetail(d);
    } catch (e) {
      Toast.error(`加载详情失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const channels = overview?.channels ?? [];
  const addBinding = (channel = 'meituan') =>
    setBindingModal({ channel, authStatus: 0, autoAccept: true, enabled: true });
  const EmptyIcon = sections[tab].icon;
  const empty = (
    <div className="to-empty">
      <span>
        <EmptyIcon size={32} strokeWidth={1.6} />
      </span>
      <strong>
        {query.trim() ? '没有匹配的记录' : ['尚未绑定门店', '暂无 SKU 映射', '暂无外部订单'][tab]}
      </strong>
      {query.trim() ? (
        <Button theme="borderless" onClick={() => setQuery('')}>
          清空搜索
        </Button>
      ) : (
        [
          '绑定渠道门店后，即可在这里管理授权和自动接单。',
          '添加映射，将渠道商品关联到本地商品。',
          '渠道推送订单后，可在这里查看履约状态。',
        ][tab]
      )}
    </div>
  );

  return (
    <AdminPage
      variant="workspace"
      state={overview ? 'ready' : failed ? 'error' : 'loading'}
      onRetry={() => void reload()}
    >
      <div className="takeout">
        <div className="to-heading">
          <h2>
            渠道接入{' '}
            <small>
              已启用 {channels.filter((c) => c.active).length} / {channels.length}
            </small>
          </h2>
          <Space>
            <Button theme="borderless" icon={<BookOpen size={16} />} onClick={() => setGuide(true)}>
              接入指南
            </Button>
            <Button
              aria-label="刷新数据"
              title="刷新数据"
              loading={loading}
              icon={<RefreshCw size={15} />}
              onClick={() => void reload()}
            />
          </Space>
        </div>
        <div className="to-grid">
          {channels.map((ch) => (
            <article key={ch.channel}>
              <div className="to-row">
                <ChannelIcon channel={ch.channel} />
                <strong>{ch.channelName}</strong>
                <span className={ch.active ? 'to-status active' : 'to-status'}>
                  {!ch.adapterReady ? '未接入' : ch.active ? '已启用' : '未启用'}
                </span>
              </div>
              <div className="to-facts">
                <div>
                  应用凭据<b>{ch.configured ? '已配置' : '未配置'}</b>
                </div>
                <div>
                  绑定门店<b>{bindings.filter((b) => b.channel === ch.channel).length} 家</b>
                </div>
              </div>
              <div className="to-foot">
                <Button
                  theme="borderless"
                  disabled={!ch.adapterReady || loading}
                  icon={<Settings2 size={16} />}
                  onClick={() => {
                    setSecret('');
                    setDraft(ch);
                  }}
                >
                  配置渠道
                </Button>
                <Button
                  theme="borderless"
                  type="tertiary"
                  disabled={!ch.adapterReady}
                  icon={<Plus size={15} />}
                  onClick={() => addBinding(ch.channel)}
                >
                  绑定门店
                </Button>
              </div>
            </article>
          ))}
        </div>
        <section className="to-panel">
          <nav aria-label="外卖管理">
            {sections.map(({ name, icon: Icon }, index) => (
              <button
                key={name}
                aria-pressed={index === tab}
                onClick={() => {
                  setTab(index);
                  setQuery('');
                }}
              >
                <Icon size={17} />
                {name}
                {index < 2 && <small>{index ? mappings.length : bindings.length}</small>}
                {index === 2 && !!overview?.pendingBindingCount && (
                  <Tag color="orange">{overview.pendingBindingCount} 待绑定</Tag>
                )}
              </button>
            ))}
          </nav>
          <div className="to-content">
            {tab < 3 && (
              <div className="to-tools">
                <Input
                  prefix={<Search size={16} />}
                  showClear
                  placeholder={sections[tab].hint}
                  value={query}
                  onChange={setQuery}
                />
                {tab < 2 && (
                  <Button
                    theme="solid"
                    icon={<Plus size={16} />}
                    onClick={() => (tab ? setMappingModal({ channel: 'meituan' }) : addBinding())}
                  >
                    {tab ? '新增映射' : '新增绑定'}
                  </Button>
                )}
              </div>
            )}
            {tab === 0 && (
              <Table
                pagination={false}
                empty={empty}
                scroll={{ x: 860 }}
                dataSource={bindings.filter((r) =>
                  matches(r.externalPoiName, r.appPoiCode, r.shopId, r.externalPoiId),
                )}
                rowKey="id"
                columns={[
                  {
                    title: '渠道',
                    dataIndex: 'channel',
                    render: (v: string) => CHANNEL_OPTIONS.find((o) => o.value === v)?.label ?? v,
                  },
                  { title: '门店ID', dataIndex: 'shopId' },
                  { title: '门店编码 app_poi_code', dataIndex: 'appPoiCode' },
                  { title: '渠道门店', dataIndex: 'externalPoiName' },
                  {
                    title: '授权',
                    dataIndex: 'authStatus',
                    render: (v: number) =>
                      v === 1 ? (
                        <Tag color="green">已授权</Tag>
                      ) : v === 2 ? (
                        <Tag color="red">已失效</Tag>
                      ) : (
                        <Tag color="grey">未授权</Tag>
                      ),
                  },
                  {
                    title: '令牌',
                    dataIndex: 'accessTokenConfigured',
                    render: (v: boolean) => (v ? '已配置' : '未配置'),
                  },
                  { title: '自动接单', dataIndex: 'autoAccept', render: (v: boolean) => (v ? '开' : '关') },
                  {
                    title: '操作',
                    render: (_: unknown, row: BindingRow) => (
                      <Space>
                        <Button size="small" onClick={() => setBindingModal({ ...row })}>
                          编辑
                        </Button>
                        <Popconfirm
                          title="删除该绑定？删除后该门店的渠道订单将落入待绑定兜底。"
                          onConfirm={() =>
                            void orderAction('/setting/takeout/bindings/delete', { id: row.id }, '已删除')
                          }
                        >
                          <Button size="small" type="danger">
                            删除
                          </Button>
                        </Popconfirm>
                      </Space>
                    ),
                  },
                ]}
              />
            )}
            {tab === 3 && (
              <div className="to-verify">
                <strong>选择门店并输入顾客出示的抖音券码</strong>
                <div className="to-code">
                  <Select
                    placeholder="选择抖音门店绑定"
                    disabled={verifyBusy}
                    value={verifyBindingId}
                    optionList={bindings
                      .filter((b) => b.channel === 'douyin')
                      .map((b) => ({
                        value: b.id,
                        label: `门店 ${b.shopId} · ${b.externalPoiName || b.appPoiCode}${b.enabled ? '' : '（已停用）'}`,
                      }))}
                    onChange={(v) => {
                      setVerifyOutcome(null);
                      setVerifyBindingId(Number(v));
                    }}
                  />
                  <Input
                    placeholder="顾客出示的券码（明文）"
                    disabled={verifyBusy}
                    value={verifyCode}
                    onChange={(v) => {
                      setVerifyOutcome(null);
                      setVerifyCode(v);
                    }}
                    onEnterPress={() => void doVerifyDouyin()}
                  />
                  <Button type="primary" loading={verifyBusy} onClick={() => void doVerifyDouyin()}>
                    核销
                  </Button>
                </div>
                {verifyOutcome && verifyOutcome.ok && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <Text type="success">
                      核销成功{verifyOutcome.res.orderId ? `，抖音订单号：${verifyOutcome.res.orderId}` : ''}
                    </Text>
                    {verifyOutcome.res.localOrder ? (
                      <Text type="tertiary">
                        对应本地订单：外部单 #{verifyOutcome.res.localOrder.id}
                        {verifyOutcome.res.localOrder.internalOrderId > 0
                          ? `，内部订单 ${verifyOutcome.res.localOrder.internalOrderId}`
                          : ''}
                        {verifyOutcome.res.localOrder.statusUpdated
                          ? '，状态已同步为「已核销」'
                          : '，本地状态此前已是「已核销」'}
                      </Text>
                    ) : (
                      <Text type="tertiary">
                        未匹配到本地订单（券可能来自尚未同步到本系统的订单）；渠道侧核销已成立，订单通知回流后状态会再对齐。
                      </Text>
                    )}
                  </div>
                )}
                {verifyOutcome && !verifyOutcome.ok && (
                  <Text type="danger">核销失败：{verifyOutcome.message}（未做任何状态变更）</Text>
                )}
                <Text type="tertiary">
                  核销前，请先启用门店绑定，并填写商家授权令牌和抖音门店 ID（POI）。
                </Text>
              </div>
            )}
            {tab === 1 && (
              <>
                <Table
                  pagination={false}
                  empty={empty}
                  scroll={{ x: 780 }}
                  dataSource={mappings.filter((r) =>
                    matches(r.externalName, r.externalSkuId, r.productId, r.skuId),
                  )}
                  rowKey="id"
                  columns={[
                    {
                      title: '渠道',
                      dataIndex: 'channel',
                      render: (v: string) => CHANNEL_OPTIONS.find((o) => o.value === v)?.label ?? v,
                    },
                    { title: '门店ID', dataIndex: 'shopId' },
                    { title: '渠道SKU', dataIndex: 'externalSkuId' },
                    { title: '渠道商品名', dataIndex: 'externalName' },
                    { title: '我方商品ID', dataIndex: 'productId' },
                    { title: '我方SKU ID', dataIndex: 'skuId' },
                    {
                      title: '操作',
                      render: (_: unknown, row: MappingRow) => (
                        <Space>
                          <Button size="small" onClick={() => setMappingModal({ ...row })}>
                            编辑
                          </Button>
                          <Popconfirm
                            title="删除该映射？"
                            onConfirm={() =>
                              void orderAction('/setting/takeout/mappings/delete', { id: row.id }, '已删除')
                            }
                          >
                            <Button size="small" type="danger">
                              删除
                            </Button>
                          </Popconfirm>
                        </Space>
                      ),
                    },
                  ]}
                />
                <Text type="tertiary">
                  未映射的渠道商品会按渠道原始商品名落单（商品ID 为 0），不影响接单，补映射只对后续新单生效。
                </Text>
              </>
            )}
            {tab === 2 && (
              <Table
                pagination={{ pageSize: 20 }}
                empty={empty}
                scroll={{ x: 1100 }}
                dataSource={orders.filter((r) => matches(r.externalOrderId, r.internalOrderId, r.consignee))}
                rowKey="id"
                columns={[
                  { title: '渠道', dataIndex: 'channelName' },
                  { title: '渠道订单号', dataIndex: 'externalOrderId' },
                  { title: '门店ID', dataIndex: 'shopId' },
                  {
                    title: '内部订单ID',
                    dataIndex: 'internalOrderId',
                    render: (v: number) => (v > 0 ? v : '—'),
                  },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    render: (v: string) => {
                      const t = STATUS_TAG[v];
                      return t ? <Tag color={t.color}>{t.label}</Tag> : <Tag>{v}</Tag>;
                    },
                  },
                  { title: '金额', dataIndex: 'totalAmount' },
                  { title: '收货人', dataIndex: 'consignee' },
                  {
                    title: '异常',
                    dataIndex: 'lastError',
                    render: (v: string) => (v ? <Text type="danger">{v}</Text> : '—'),
                  },
                  { title: '时间', dataIndex: 'addTime', render: (v: number) => unixToDateTime(v) },
                  {
                    title: '操作',
                    render: (_: unknown, row: ExternalOrderRow) => (
                      <Space>
                        <Button size="small" onClick={() => void openDetail(row)}>
                          详情
                        </Button>
                        {row.channel !== 'douyin' &&
                          (row.status === 'paid' || row.lastError?.includes('确认')) && (
                            <Button
                              size="small"
                              onClick={() =>
                                void orderAction(
                                  '/setting/takeout/orders/confirm',
                                  { id: row.id },
                                  '已确认接单',
                                )
                              }
                            >
                              确认接单
                            </Button>
                          )}
                        {row.status === 'pending_binding' && (
                          <Button
                            size="small"
                            onClick={() =>
                              void orderAction(
                                '/setting/takeout/orders/reprocess',
                                { id: row.id },
                                '已重新处理',
                              )
                            }
                          >
                            重新处理
                          </Button>
                        )}
                      </Space>
                    ),
                  },
                ]}
              />
            )}
          </div>
        </section>
        <SideSheet
          title={draft ? draft.channelName + ' · 渠道配置' : '接入指南'}
          visible={!!draft || guide}
          width="min(480px, 100vw)"
          onCancel={() => {
            if (!saving) {
              setDraft(null);
              setGuide(false);
              setSecret('');
            }
          }}
          footer={
            draft && (
              <Space>
                <Button
                  disabled={saving}
                  onClick={() => {
                    setDraft(null);
                    setSecret('');
                  }}
                >
                  取消
                </Button>
                <Button theme="solid" loading={saving} onClick={() => void saveChannel(draft)}>
                  保存配置
                </Button>
              </Space>
            )
          }
        >
          <div className="to-sheet">
            {draft ? (
              <>
                <div className="to-heading">
                  <strong>启用渠道</strong>
                  <Switch
                    disabled={saving}
                    checked={draft.enabled}
                    onChange={(enabled) => setDraft({ ...draft, enabled })}
                  />
                </div>
                <label>
                  应用标识 ·{' '}
                  {draft.channel === 'douyin'
                    ? 'client_key'
                    : draft.channel === 'eleme'
                      ? 'app_key'
                      : 'app_id'}
                  <Input
                    disabled={saving}
                    value={draft.appId}
                    placeholder="请输入应用标识"
                    onChange={(appId) => setDraft({ ...draft, appId })}
                  />
                </label>
                <label>
                  应用密钥 · app_secret
                  <Input
                    disabled={saving}
                    mode="password"
                    value={secret}
                    placeholder={draft.appSecretConfigured ? '已配置，留空保留原密钥' : '请输入应用密钥'}
                    onChange={setSecret}
                  />
                </label>
                <label>
                  网关地址
                  <Input
                    disabled={saving}
                    value={draft.gatewayBase}
                    placeholder="留空使用默认网关"
                    onChange={(gatewayBase) => setDraft({ ...draft, gatewayBase })}
                  />
                </label>
                <Text type="tertiary">凭据配置完整后才能接收渠道回调。保存后请检查启用状态。</Text>
              </>
            ) : (
              <p>
                先配置渠道凭据和回调地址，再绑定门店并授权。订单由本系统统一履约，资金在渠道侧结算，不参与平台结算与分销。
              </p>
            )}
            {(draft ? [draft] : channels).map((ch) => (
              <section key={ch.channel}>
                <strong>{ch.channelName} · 回调地址</strong>
                <p>
                  {ch.channel === 'meituan'
                    ? '在美团开放平台按事件分别填写以下地址。'
                    : ch.channel === 'eleme'
                      ? '在饿了么开放平台配置统一推送地址。应用标识填 app_key，门店编码填 shopId，使用商家 OAuth 令牌回查订单。'
                      : '在抖音开放平台 Webhooks 订阅 life_trade_order_notify。应用标识填 client_key，门店编码填根账户 account_id，并配置商家授权令牌。团购券仅支持核销，无接单、物流同步和退款应答。'}
                </p>
                {callbacks(ch.channel, overview?.callbackBase ?? '').map(({ label, url }) => (
                  <div className="to-url" key={url}>
                    {label}
                    <code>{url}</code>
                    <Button
                      aria-label={'复制' + label + '地址'}
                      icon={<Copy size={15} />}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(url);
                          Toast.success('地址已复制');
                        } catch {
                          Toast.warning('无法访问剪贴板，请选中地址手动复制');
                        }
                      }}
                    />
                  </div>
                ))}
              </section>
            ))}
          </div>
        </SideSheet>

        <Modal
          width="min(500px, 94vw)"
          title={bindingModal?.id ? '编辑绑定' : '新增绑定'}
          visible={!!bindingModal}
          onOk={() => void saveBinding()}
          onCancel={() => setBindingModal(null)}
        >
          <div className="to-form">
            <label>
              渠道
              <Select
                value={bindingModal?.channel ?? 'meituan'}
                optionList={CHANNEL_OPTIONS}
                onChange={(v) => setBindingModal((m) => ({ ...m, channel: String(v) }))}
              />
            </label>
            <label>
              本地门店 ID
              <InputNumber
                placeholder="我方门店ID"
                value={bindingModal?.shopId}
                onChange={(v) => setBindingModal((m) => ({ ...m, shopId: Number(v ?? 0) }))}
              />
            </label>
            <label>
              门店编码
              <Input
                placeholder="门店编码 app_poi_code（与渠道后台一致）"
                value={bindingModal?.appPoiCode ?? ''}
                onChange={(v) => setBindingModal((m) => ({ ...m, appPoiCode: v }))}
              />
            </label>
            <label>
              渠道门店名
              <Input
                placeholder="渠道门店名"
                value={bindingModal?.externalPoiName ?? ''}
                onChange={(v) => setBindingModal((m) => ({ ...m, externalPoiName: v }))}
              />
            </label>
            <label>
              渠道门店 ID
              <Input
                placeholder="渠道门店ID（可空）"
                value={bindingModal?.externalPoiId ?? ''}
                onChange={(v) => setBindingModal((m) => ({ ...m, externalPoiId: v }))}
              />
            </label>
            <label>
              授权状态
              <Select
                value={bindingModal?.authStatus ?? 0}
                optionList={[
                  { value: 0, label: '未授权' },
                  { value: 1, label: '已授权' },
                  { value: 2, label: '已失效' },
                ]}
                onChange={(v) => setBindingModal((m) => ({ ...m, authStatus: Number(v) }))}
              />
            </label>
            <label>
              商家授权令牌
              <Input
                mode="password"
                placeholder={
                  bindingModal?.accessTokenConfigured
                    ? '授权令牌已配置（留空不改）'
                    : '商家授权令牌 access_token'
                }
                onChange={(v) => setBindingModal((m) => ({ ...m, accessToken: v }) as Partial<BindingRow>)}
              />
            </label>
            <Space>
              <Text>自动接单</Text>
              <Switch
                checked={bindingModal?.autoAccept ?? true}
                onChange={(v) => setBindingModal((m) => ({ ...m, autoAccept: v }))}
              />
              <Text>启用</Text>
              <Switch
                checked={bindingModal?.enabled ?? true}
                onChange={(v) => setBindingModal((m) => ({ ...m, enabled: v }))}
              />
            </Space>
          </div>
        </Modal>

        <Modal
          width="min(500px, 94vw)"
          title={mappingModal?.id ? '编辑映射' : '新增映射'}
          visible={!!mappingModal}
          onOk={() => void saveMapping()}
          onCancel={() => setMappingModal(null)}
        >
          <div className="to-form">
            <label>
              渠道
              <Select
                value={mappingModal?.channel ?? 'meituan'}
                optionList={CHANNEL_OPTIONS}
                onChange={(v) => setMappingModal((m) => ({ ...m, channel: String(v) }))}
              />
            </label>
            <label>
              本地门店 ID
              <InputNumber
                placeholder="我方门店ID"
                value={mappingModal?.shopId}
                onChange={(v) => setMappingModal((m) => ({ ...m, shopId: Number(v ?? 0) }))}
              />
            </label>
            <label>
              渠道 SKU 编号
              <Input
                placeholder="渠道 SKU 编号（app_food_code / sku_id）"
                value={mappingModal?.externalSkuId ?? ''}
                onChange={(v) => setMappingModal((m) => ({ ...m, externalSkuId: v }))}
              />
            </label>
            <label>
              渠道商品 ID
              <Input
                placeholder="渠道商品ID（可空）"
                value={mappingModal?.externalSpuId ?? ''}
                onChange={(v) => setMappingModal((m) => ({ ...m, externalSpuId: v }))}
              />
            </label>
            <label>
              渠道商品名
              <Input
                placeholder="渠道商品名（辅助识别）"
                value={mappingModal?.externalName ?? ''}
                onChange={(v) => setMappingModal((m) => ({ ...m, externalName: v }))}
              />
            </label>
            <label>
              本地商品 ID
              <InputNumber
                placeholder="我方商品ID"
                value={mappingModal?.productId}
                onChange={(v) => setMappingModal((m) => ({ ...m, productId: Number(v ?? 0) }))}
              />
            </label>
            <label>
              本地 SKU ID
              <InputNumber
                placeholder="我方 SKU ID（无规格填 0）"
                value={mappingModal?.skuId}
                onChange={(v) => setMappingModal((m) => ({ ...m, skuId: Number(v ?? 0) }))}
              />
            </label>
          </div>
        </Modal>

        <Modal
          width="min(500px, 94vw)"
          title="外部订单详情"
          visible={!!detail}
          footer={null}
          onCancel={() => setDetail(null)}
        >
          {detail && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Text>渠道订单号：{detail.externalOrderId}</Text>
              <Text>
                收货人：{detail.consignee} {detail.mobile}
              </Text>
              <Text>异常：{detail.lastError || '无'}</Text>
              <details>
                <summary>原始订单数据</summary>
                <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{detail.rawPayload}</pre>
              </details>
            </div>
          )}
        </Modal>
      </div>
    </AdminPage>
  );
}
