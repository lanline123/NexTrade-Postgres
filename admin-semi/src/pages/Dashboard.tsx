import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Row,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, isDemo } from '../api';
import { mockDashboard, mockOrders } from '../mock';
import type { DashboardData, OrderRow } from '../types';
import type { PageKey } from '../layout/AdminLayout';
import ClientUpdateAlert from '../components/ClientUpdateAlert';
import AdminGlyph from '../components/AdminGlyph';
import { DepositWarningBanner, SettingsGuide } from '../components/OverviewExtras';
import AdminPage from '../framework/AdminPage';

// 图表库（echarts / vendor-charts）真懒加载：不在 Dashboard 模块图内静态引入，
// Dashboard 本体先挂载、先发数据请求，图表 chunk 就绪后再画图。
const TrendChart = lazy(() => import('../components/TrendChart'));
import { useI18n } from '../i18n';

const { Text } = Typography;

const orderTagColor: Record<string, string> = {
  待付款: 'orange',
  待发货: 'blue',
  待收货: 'cyan',
  已完成: 'green',
  已取消: 'grey',
};

function money(value: number, t: (key: string) => string) {
  if (!Number.isFinite(value)) return '¥ 0';
  if (value >= 10000) return `¥ ${(value / 10000).toFixed(1)} ${t('万')}`;
  return `¥ ${value.toFixed(2)}`;
}

export default function Dashboard({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const { t } = useI18n();
  const [data, setData] = useState<DashboardData | null>(isDemo() ? mockDashboard : null);
  const [orders, setOrders] = useState<OrderRow[]>(isDemo() ? mockOrders : []);
  const [accessDays, setAccessDays] = useState(7);
  const [trendDays, setTrendDays] = useState(7);
  const [salesTrend, setSalesTrend] = useState<{ labels: string[]; orderAmount: number[] } | null>(null);
  const [accessTrend, setAccessTrend] = useState<{ labels: string[]; access: number[] } | null>(null);
  // 分区块 loading：统计卡/待办、最新订单、两张趋势图各自等待，不再整页一个全局 Spin
  const [panelLoading, setPanelLoading] = useState(!isDemo());
  const [ordersLoading, setOrdersLoading] = useState(!isDemo());
  const [salesLoading, setSalesLoading] = useState(!isDemo());
  const [accessLoading, setAccessLoading] = useState(!isDemo());
  const [refreshTick, setRefreshTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(() => new Date().toLocaleString('zh-CN', { hour12: false }));
  const isPlatformAdmin = isDemo() || (localStorage.getItem('adminType') || 'admin') === 'admin';

  // 统计卡/待办：只等 panel/index
  useEffect(() => {
    if (isDemo()) return;
    let alive = true;
    setPanelLoading(true);
    apiGet<DashboardData>('/panel/panel/index')
      .then((dashboard) => {
        if (!alive) return;
        setData(dashboard);
      })
      .catch(() => {
        if (!alive) return;
        setData(mockDashboard);
      })
      .finally(() => {
        if (!alive) return;
        setPanelLoading(false);
        setUpdatedAt(new Date().toLocaleString('zh-CN', { hour12: false }));
      });
    return () => {
      alive = false;
    };
  }, [refreshTick]);

  // 最新订单：只等 order/list
  useEffect(() => {
    if (isDemo()) return;
    let alive = true;
    setOrdersLoading(true);
    apiGet<{ records: OrderRow[] }>('/order/order/list', { page: 1, size: 5 })
      .then((orderPage) => {
        if (!alive) return;
        setOrders(orderPage.records || []);
      })
      .catch(() => {
        if (!alive) return;
        setOrders(mockOrders);
      })
      .finally(() => alive && setOrdersLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  // 趋势数据按天数共享：statisticalData 一次返回成交额+访问量两组序列，
  // 同一 days 全页只发一次请求（缓存+在途去重），两图各自订阅、各自 loading/错误互不影响。
  const trendCacheRef = useRef(new Map<number, { labels: string[]; orderAmount: number[]; access: number[] }>());
  const trendInflightRef = useRef(new Map<number, Promise<{ labels: string[]; orderAmount: number[]; access: number[] }>>());
  const loadTrend = (days: number) => {
    const cached = trendCacheRef.current.get(days);
    if (cached) return Promise.resolve(cached);
    const inflight = trendInflightRef.current.get(days);
    if (inflight) return inflight;
    const request = apiGet<{
      horizontalAxis: string[];
      longitudinalAxisOrderAmount: number[];
      longitudinalAxisAccess: number[];
    }>('/panel/panel/statisticalData', { days })
      .then((result) => {
        const shaped = {
          labels: result?.horizontalAxis || [],
          orderAmount: result?.longitudinalAxisOrderAmount || [],
          access: result?.longitudinalAxisAccess || [],
        };
        trendCacheRef.current.set(days, shaped);
        trendInflightRef.current.delete(days);
        return shaped;
      })
      .catch((error) => {
        trendInflightRef.current.delete(days);
        throw error;
      });
    trendInflightRef.current.set(days, request);
    return request;
  };

  // 成交趋势(按天数加载，与访问趋势共享请求)
  useEffect(() => {
    if (isDemo()) return;
    let alive = true;
    setSalesLoading(true);
    loadTrend(trendDays)
      .then((shaped) => {
        if (!alive) return;
        setSalesTrend({ labels: shaped.labels, orderAmount: shaped.orderAmount });
      })
      .catch(() => undefined)
      .finally(() => alive && setSalesLoading(false));
    return () => { alive = false; };
  }, [trendDays]);

  // 访问趋势(按天数加载，与成交趋势共享请求)
  useEffect(() => {
    if (isDemo()) return;
    let alive = true;
    setAccessLoading(true);
    loadTrend(accessDays)
      .then((shaped) => {
        if (!alive) return;
        setAccessTrend({ labels: shaped.labels, access: shaped.access });
      })
      .catch(() => undefined)
      .finally(() => alive && setAccessLoading(false));
    return () => { alive = false; };
  }, [accessDays]);


  // Java 商城概览：支付金额/访客数/支付买家数/浏览量/支付订单数，
  // 每项同时展示今日、昨日全天与日环比。优先 realTimeData，旧响应回退 panelStatisticalData。
  const realtimeSource: any = data?.realTimeData || data?.panelStatisticalData || {};
  const realtimeMetrics = [
    { key: 'orderAmount', label: t('支付金额'), today: realtimeSource.todayOrderAmount ?? data?.consoleData?.todayOrderAmount ?? 0, yesterday: realtimeSource.yesterdayOrderAmount ?? 0, rate: realtimeSource.orderAmountGrowthRate ?? data?.orderAmountGrowthRate ?? 0, money: true },
    { key: 'visit', label: t('访客数'), today: realtimeSource.todayVisitNum ?? data?.consoleData?.todayVisitNum ?? 0, yesterday: realtimeSource.yesterdayVisitNum ?? 0, rate: realtimeSource.visitGrowthRate ?? 0, money: false },
    { key: 'buyer', label: t('支付买家数'), today: realtimeSource.todayBuyerNum ?? data?.consoleData?.todayBuyerNum ?? 0, yesterday: realtimeSource.yesterdayBuyerNum ?? 0, rate: realtimeSource.buyerGrowthRate ?? data?.buyerGrowthRate ?? 0, money: false },
    { key: 'view', label: t('浏览量'), today: realtimeSource.todayViewNum ?? data?.consoleData?.todayViewNum ?? 0, yesterday: realtimeSource.yesterdayViewNum ?? 0, rate: realtimeSource.viewGrowthRate ?? 0, money: false },
    { key: 'orderNum', label: t('支付订单数'), today: realtimeSource.todayOrderNum ?? data?.consoleData?.todayOrderNum ?? 0, yesterday: realtimeSource.yesterdayOrderNum ?? 0, rate: realtimeSource.orderGrowthRate ?? data?.orderGrowthRate ?? 0, money: false },
  ];

  return (
    <AdminPage variant="list" width="fluid">
    <Space vertical align="start" spacing={16} style={{ width: '100%' }} className="dashboard-page">
        <ClientUpdateAlert onNavigate={onNavigate} />
        <DepositWarningBanner onNavigate={onNavigate} />
        {isPlatformAdmin && (
          <div className="panel-card panel-card--guide overview-guide-card">
            <SettingsGuide onNavigate={onNavigate} />
          </div>
        )}
        {/* 宽度必须走内联 style：Semi 的 .semi-spin-block.semi-spin{width:auto}（双类
            选择器）会盖掉 .full-width 的 width:100%，且该 Spin 是纵向 Space 的 flex 子项，
            width:auto 会让统计行收缩到内容固有宽度、四卡不再等分整行（2026-12-10 修复）。 */}
        <Spin spinning={panelLoading} style={{ width: '100%' }}>
          <Card
            shadows="hover"
            className="realtime-card"
            title={t('实时数据')}
            headerExtraContent={
              <div className="realtime-head-extra">
                <Tooltip
                  trigger="click"
                  content={
                    <div className="realtime-help-tip">
                      <p>1、支付金额：今日凌晨至更新时间，在商城中支付的订单金额数，按支付成功时间（不含充值订单）</p>
                      <p>2、访客数：今日凌晨至更新时间，在商城中访问客户数量</p>
                      <p>3、支付买家数：今日凌晨至更新时间，在商城中支付的订单的人数（不含充值订单）</p>
                      <p>4、浏览量：今日凌晨至更新时间，商城页面被浏览的次数。</p>
                      <p>5、支付订单数：今日凌晨至更新时间，在店铺中支付的订单单数，按支付成功时间（不含充值订单）</p>
                    </div>
                  }
                >
                  <button type="button" className="realtime-help-icon" aria-label="实时数据说明">?</button>
                </Tooltip>
                <button type="button" className="realtime-refresh" disabled={panelLoading} onClick={() => setRefreshTick((v) => v + 1)}>
                  {t('更新时间：{newTime}', { newTime: updatedAt })}
                  <span className={panelLoading ? 'realtime-refresh-icon is-spinning' : 'realtime-refresh-icon'}>↻</span>
                </button>
              </div>
            }
          >
            <div className="realtime-grid">
              {realtimeMetrics.map((metric) => {
                const rate = Number(metric.rate) || 0;
                return (
                  <div className="realtime-cell" key={metric.key}>
                    <div className="realtime-name">{metric.label}</div>
                    <div className="realtime-value">{metric.money ? money(Number(metric.today), t) : metric.today}</div>
                    <div className="realtime-compare">
                      <span>{t('昨日全天')} <b>{metric.money ? money(Number(metric.yesterday), t) : metric.yesterday}</b></span>
                      <span>{t('日环比')} <b className={rate > 0 ? 'trend-up' : rate < 0 ? 'trend-down' : 'trend-flat'}>{rate}%</b></span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="realtime-more" onClick={() => onNavigate('statisticsSale' as any)}>{t('查看更多销售统计')} →</div>
          </Card>
        </Spin>

        <Row gutter={16} style={{ width: '100%' }}>
          <Col span={12}>
            <Card
              title={t('成交趋势')}
              headerExtraContent={
                <Space>
                  {[7, 15, 30].map((d) => (
                    <Button
                      key={d}
                      size="small"
                      theme={trendDays === d ? 'solid' : 'borderless'}
                      type={trendDays === d ? 'primary' : 'tertiary'}
                      onClick={() => setTrendDays(d)}
                    >
                      {t('{days}天', { days: d })}
                    </Button>
                  ))}
                </Space>
              }
              shadows="hover"
              className="chart-card"
            >
              <Spin spinning={salesLoading}>
                <Suspense fallback={<div style={{ width: '100%', height: 276 }} />}>
                  <TrendChart height={276} labels={salesTrend?.labels || []} data={salesTrend?.orderAmount || []} />
                </Suspense>
              </Spin>
            </Card>
          </Col>
          <Col span={12}>
            <Card
              title={t('访问趋势')}
              headerExtraContent={
                <Space>
                  {[7, 15, 30].map((d) => (
                    <Button
                      key={d}
                      size="small"
                      theme={accessDays === d ? 'solid' : 'borderless'}
                      type={accessDays === d ? 'primary' : 'tertiary'}
                      onClick={() => setAccessDays(d)}
                    >
                      {t('{days}天', { days: d })}
                    </Button>
                  ))}
                </Space>
              }
              shadows="hover"
              className="chart-card"
            >
              <Spin spinning={accessLoading}>
                <Suspense fallback={<div style={{ width: '100%', height: 276 }} />}>
                  <TrendChart
                    height={276}
                    labels={accessTrend?.labels || []}
                    data={accessTrend?.access || []}
                    name={t('访问量')}
                    yAxisPrefix=""
                  />
                </Suspense>
              </Spin>
            </Card>
          </Col>
        </Row>

        <Row gutter={16} style={{ width: '100%' }}>
          <Col span={16}>
            <Card
              title={t('最新订单')}
              headerExtraContent={
                <Button theme="borderless" size="small" onClick={() => onNavigate('orders')}>
                  {t('查看全部')}
                </Button>
              }
              shadows="hover"
              className="table-card"
            >
              <Table
                dataSource={orders}
                loading={ordersLoading}
                pagination={false}
                rowKey="orderId"
                columns={[
                  { title: t('订单号'), dataIndex: 'orderSn', render: (value: string) => <span className="mono">{value}</span> },
                  { title: t('收货人'), dataIndex: 'consignee' },
                  { title: t('金额'), dataIndex: 'totalAmount', render: (value: string) => `¥ ${value}` },
                  {
                    title: t('状态'),
                    dataIndex: 'orderStatusName',
                    render: (value: string) => <Tag color={(orderTagColor[value] || 'blue') as any}>{t(value)}</Tag>,
                  },
                  { title: t('下单时间'), dataIndex: 'addTime' },
                ]}
              />
            </Card>
          </Col>
          <Col span={8}>
            <Card
              title={t('待处理事项')}
              headerExtraContent={
                <Button theme="borderless" size="small" onClick={() => onNavigate('orders')}>
                  {t('全部')}
                </Button>
              }
              shadows="hover"
              className="todo-card"
            >
              <Spin spinning={panelLoading}>
              {[
                { label: t('待发货订单'), value: data?.awaitShip ?? 0, page: 'orders' as PageKey, icon: <AdminGlyph name="truck" /> },
                { label: t('待付款订单'), value: data?.awaitPay ?? 0, page: 'orders' as PageKey, icon: <AdminGlyph name="wallet" /> },
                { label: t('待审核售后'), value: data?.awaitAfterSale ?? 0, page: 'aftersales' as PageKey, icon: <AdminGlyph name="shield-check" /> },
                { label: t('待回复评价'), value: data?.awaitComment ?? 0, page: 'marketing' as PageKey, icon: <AdminGlyph name="message" /> },
                // 治理待办聚合（v6 governTodos）：后端仅治理平台按权限
                // 逐项下发，缺席即不渲染；点卡直达对应审核面。
                ...(data?.governTodos?.pendingProductAudit !== undefined
                  ? [{ label: t('待审核商品'), value: data.governTodos.pendingProductAudit, page: 'productAuditManage' as PageKey, icon: <AdminGlyph name="package" /> }]
                  : []),
                ...(data?.governTodos?.pendingBrandAudit !== undefined
                  ? [{ label: t('待审核品牌'), value: data.governTodos.pendingBrandAudit, page: 'brandManage' as PageKey, icon: <AdminGlyph name="badge-check" /> }]
                  : []),
                ...(data?.governTodos?.pendingRefundAudit !== undefined
                  ? [{ label: t('待审核退款'), value: data.governTodos.pendingRefundAudit, page: 'refundApplyManage' as PageKey, icon: <AdminGlyph name="refund" /> }]
                  : []),
                ...(data?.governTodos?.pendingMerchantApply !== undefined
                  ? [{ label: t('待审核入驻'), value: data.governTodos.pendingMerchantApply, page: 'applyManage' as PageKey, icon: <AdminGlyph name="store" /> }]
                  : []),
              ].map((item) => (
                <button
                  className="todo-row"
                  key={item.label}
                  onClick={() => onNavigate(item.page)}
                  type="button"
                >
                  <Space>
                    <span className="todo-icon">{item.icon}</span>
                    <span>{item.label}</span>
                  </Space>
                  <Tag color={(item.value > 0 ? 'orange' : 'grey') as any}>{item.value}</Tag>
                </button>
              ))}
              </Spin>
            </Card>
          </Col>
        </Row>

        <Row gutter={16} style={{ width: '100%' }}>
          <Col span={24}>
            <Card title={t('快捷入口')} shadows="hover" className="quick-card">
              <div className="quick-grid">
                {[
                  { label: t('商品管理'), page: 'products' as PageKey, icon: <AdminGlyph name="package" /> },
                  { label: t('订单处理'), page: 'orders' as PageKey, icon: <AdminGlyph name="clipboard" /> },
                  { label: t('内容管理'), page: 'content' as PageKey, icon: <AdminGlyph name="file-text" /> },
                  { label: t('会员管理'), page: 'members' as PageKey, icon: <AdminGlyph name="users" /> },
                ].map((item) => (
                  <button className="quick-item" key={item.label} onClick={() => onNavigate(item.page)} type="button">
                    <span className="quick-icon">{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </Card>
          </Col>
        </Row>
    </Space>
    </AdminPage>
  );
}
