import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Button, Spin, Table, Tooltip } from '@douyinfe/semi-ui';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight, CircleHelp, ClipboardList,
  FileText, Package, RefreshCw, Settings2, ShoppingBag, Users, Wallet,
} from 'lucide-react';
import { apiGet, isDemo } from '../api';
import { mockDashboard, mockOrders } from '../mock';
import type { DashboardData, OrderRow } from '../types';
import type { PageKey } from '../layout/AdminLayout';
import ClientUpdateAlert from '../components/ClientUpdateAlert';
import AdminGlyph from '../components/AdminGlyph';
import { DepositWarningBanner, SettingsGuide } from '../components/OverviewExtras';
import AdminPage from '../framework/AdminPage';
import { useI18n } from '../i18n';
import EmptyState from '../framework/EmptyState';
import { StatusBadge } from '../framework/ListControls';
import { formatListAmount } from '../framework/valueFormat';
import { orderStatusTone } from './orderListModel';
import './dashboard.css';

// 图表库（echarts / vendor-charts）真懒加载：不在 Dashboard 模块图内静态引入，
// Dashboard 本体先挂载、先发数据请求，图表 chunk 就绪后再画图。
const TrendChart = lazy(() => import('../components/TrendChart'));

type Navigate = (page: PageKey, params?: Record<string, string>) => void;
type Trend = {
  horizontalAxis: string[];
  longitudinalAxisOrderAmount: number[];
  longitudinalAxisOrderNum: number[];
  longitudinalAxisAccess: number[];
};
type Series = Exclude<keyof Trend, 'horizontalAxis'>;

function formatNumber(value: number | undefined, currency = false) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return (currency ? '¥' : '') + Number(value).toLocaleString('zh-CN', {
    minimumFractionDigits: currency ? 2 : 0,
    maximumFractionDigits: currency ? 2 : 0,
  });
}

// 各区独立重试。换区间时立即撤下旧曲线，避免把旧数据标成新日期。
function usePanel<T>(api: string, params: Record<string, number>, demo: T | null) {
  const [retry, setRetry] = useState(0);
  const demoMode = isDemo();
  const [result, setResult] = useState<{ params: Record<string, number>; data: T | null; failed: boolean }>();
  const [loading, setLoading] = useState(!demoMode);
  useEffect(() => {
    if (demoMode) return;
    let alive = true;
    setLoading(true);
    apiGet<T>(api, params)
      .then((data) => {
        if (alive) setResult({ params, data, failed: data == null });
      })
      .catch(() => {
        if (alive) setResult({ params, data: null, failed: true });
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [api, params, retry, demoMode]);
  return {
    data: demoMode ? demo : result?.params === params ? result.data : null,
    failed: !demoMode && result?.params === params && result.failed && !loading,
    loading: !demoMode && (loading || result?.params !== params),
    refresh: () => setRetry((count) => count + 1),
  };
}

const panelParams = {};
const orderParams = { page: 1, size: 5 };

export default function Dashboard({ onNavigate }: { onNavigate: Navigate }) {
  const { t } = useI18n();
  const [days, setDays] = useState(7);
  const [series, setSeries] = useState<Series>('longitudinalAxisOrderAmount');
  const [guideOpen, setGuideOpen] = useState(false);
  const panel = usePanel<DashboardData>('/panel/panel/index', panelParams, mockDashboard);
  const orders = usePanel<{ records: OrderRow[] }>('/order/order/list', orderParams, { records: mockOrders });
  const trendParams = useMemo(() => ({ days }), [days]);
  const trend = usePanel<Trend>('/panel/panel/statisticalData', trendParams, null);
  const [updatedAt, setUpdatedAt] = useState('');
  const { data } = panel;
  useEffect(() => {
    if (data) setUpdatedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
  }, [data]);
  const isPlatformAdmin = isDemo() || (localStorage.getItem('adminType') || 'admin') === 'admin';
  const realtime = data?.realTimeData || data?.panelStatisticalData;
  const summary = data?.consoleData;
  const metrics = [
    { label: t('支付金额'), value: realtime?.todayOrderAmount ?? summary?.todayOrderAmount,
      previous: realtime?.yesterdayOrderAmount, rate: realtime?.orderAmountGrowthRate ?? data?.orderAmountGrowthRate, icon: Wallet, currency: true },
    { label: t('订单数'), value: realtime?.todayOrderNum ?? summary?.todayOrderNum,
      previous: realtime?.yesterdayOrderNum, rate: realtime?.orderGrowthRate ?? data?.orderGrowthRate, icon: ClipboardList },
    { label: t('新增会员数'), value: realtime?.todayBuyerNum ?? summary?.todayBuyerNum,
      previous: realtime?.yesterdayBuyerNum, rate: realtime?.buyerGrowthRate ?? data?.buyerGrowthRate, icon: Users },
    { label: t('在售商品'), value: summary?.productOnSaleNum, previous: summary?.productTotalNum, icon: Package, stock: true },
  ];
  const shortcuts = [
    { label: t('商品管理'), page: 'products', icon: ShoppingBag },
    { label: t('订单处理'), page: 'orders', icon: ClipboardList },
    { label: t('会员管理'), page: 'members', icon: Users },
    { label: t('内容管理'), page: 'content', icon: FileText },
  ];
  const todos: { label: string; value: number; page: PageKey; status?: string; icon: React.ReactNode }[] = [
    { label: t('待发货订单'), value: data?.awaitShip ?? 0, page: 'orders', status: '1', icon: <AdminGlyph name="truck" /> },
    { label: t('待付款订单'), value: data?.awaitPay ?? 0, page: 'orders', status: '0', icon: <AdminGlyph name="wallet" /> },
    { label: t('待审核售后'), value: data?.awaitAfterSale ?? 0, page: 'aftersalesManage', icon: <AdminGlyph name="shield-check" /> },
    { label: t('待回复评价'), value: data?.awaitComment ?? 0, page: 'commentManage', icon: <AdminGlyph name="message" /> },
    // 治理待办聚合（v6 governTodos）：后端仅治理平台按权限
    // 逐项下发，缺席即不渲染；点卡直达对应审核面。
    ...(data?.governTodos?.pendingProductAudit !== undefined
      ? [{ label: t('待审核商品'), value: data.governTodos.pendingProductAudit, page: 'productAuditManage', icon: <AdminGlyph name="package" /> }]
      : []),
    ...(data?.governTodos?.pendingBrandAudit !== undefined
      ? [{ label: t('待审核品牌'), value: data.governTodos.pendingBrandAudit, page: 'brandManage', icon: <AdminGlyph name="badge-check" /> }]
      : []),
    ...(data?.governTodos?.pendingRefundAudit !== undefined
      ? [{ label: t('待审核退款'), value: data.governTodos.pendingRefundAudit, page: 'refundApplyManage', icon: <AdminGlyph name="refund" /> }]
      : []),
    ...(data?.governTodos?.pendingMerchantApply !== undefined
      ? [{ label: t('待审核入驻'), value: data.governTodos.pendingMerchantApply, page: 'applyManage', icon: <AdminGlyph name="store" /> }]
      : []),
  ];
  const names: Record<Series, string> = {
    longitudinalAxisOrderAmount: t('支付金额'),
    longitudinalAxisOrderNum: t('订单数'),
    longitudinalAxisAccess: t('访问量'),
  };
  const points = trend.data?.[series];
  const labels = trend.data?.horizontalAxis;
  const currency = series === 'longitudinalAxisOrderAmount';
  const busy = panel.loading || orders.loading || trend.loading;

  return (
    <AdminPage variant="list" width="fluid">
      <div className="dashboard-page workbench">
        <ClientUpdateAlert onNavigate={onNavigate} />
        <DepositWarningBanner onNavigate={onNavigate} />
        <section className="wb-panel wb-overview">
          <header className="wb-head">
            <h2>{t('实时数据')}
              <Tooltip content={t('支付金额按订单创建时间汇总实付金额，订单数包含未付款订单，新增会员按注册时间统计。')}>
                <button type="button" aria-label={t('实时数据说明')}><CircleHelp size={15} /></button>
              </Tooltip>
            </h2>
            <div className="wb-actions">
              {updatedAt && !panel.failed && <span>{t('更新时间：{newTime}', { newTime: updatedAt })}</span>}
              {!isDemo() && <Button theme="borderless" type="tertiary" aria-label={t('刷新')} title={t('刷新')}
                icon={<RefreshCw size={16} />} disabled={busy}
                onClick={() => { panel.refresh(); orders.refresh(); trend.refresh(); }} />}
              <button type="button" className="wb-link" onClick={() => onNavigate('statisticsSale')}>
                {t('查看更多销售统计')}<ArrowRight size={15} />
              </button>
            </div>
          </header>
          {panel.failed ? <EmptyState variant="error" onAction={panel.refresh} /> : (
            <Spin spinning={panel.loading}>
              <div className="wb-metrics">
                {metrics.map(({ label, value, previous, rate, currency, icon: Icon, stock }) => (
                  <div className="wb-metric" key={label}>
                    <div className="wb-label"><Icon size={17} />{label}</div>
                    <strong>{formatNumber(value, currency)}</strong>
                    <div className="wb-baseline">
                      <span>{stock ? t('商品总数：') : t('昨日全天')} {formatNumber(previous, currency)}</span>
                      {rate != null && Number.isFinite(Number(rate)) && (
                        <span className={rate > 0 ? 'wb-up' : rate < 0 ? 'wb-down' : ''} title={t('日环比')}>
                          {rate > 0 ? <ArrowUpRight size={14} /> : rate < 0 ? <ArrowDownRight size={14} /> : null}
                          {Math.abs(rate)}%
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Spin>
          )}
          <nav className="wb-shortcuts" aria-label={t('快捷入口')}>
            {shortcuts.map(({ page, label, icon: Icon }) => (
              <button key={page} type="button" onClick={() => onNavigate(page)}><Icon size={17} />{label}</button>
            ))}
            {isPlatformAdmin && <button type="button" aria-expanded={guideOpen} onClick={() => setGuideOpen(!guideOpen)}>
              <Settings2 size={17} />{t('商城设置')}<ChevronRight size={14} />
            </button>}
          </nav>
        </section>
        {isPlatformAdmin && guideOpen && (
          <div className="panel-card panel-card--guide overview-guide-card">
            <SettingsGuide onNavigate={onNavigate} />
          </div>
        )}
        <div className="wb-columns">
          <section className="wb-panel wb-trend">
            <header className="wb-head">
              <h2>{t('核心指标趋势')}</h2>
              <div className="wb-range">
                {[7, 15, 30].map((d) => (
                  <button type="button" key={d} aria-pressed={days === d} onClick={() => setDays(d)}>
                    {t('{days}天', { days: d })}
                  </button>
                ))}
              </div>
            </header>
            <div className="wb-series">
              {(Object.keys(names) as Series[]).map((key) => (
                <button type="button" key={key} aria-pressed={series === key} onClick={() => setSeries(key)}>{names[key]}</button>
              ))}
            </div>
            {series === 'longitudinalAxisAccess' && data && (
              <div className="wb-traffic">
                <span>{t('今日数据')}</span>
                <span>{t('访客数')} {formatNumber(realtime?.todayVisitNum ?? summary?.todayVisitNum)}</span>
                <span>{t('浏览量')} {formatNumber(realtime?.todayViewNum ?? summary?.todayViewNum)}</span>
              </div>
            )}
            <div className="wb-plot" aria-label={names[series]} aria-busy={trend.loading}>
              {trend.loading ? <Spin /> : trend.failed ? <EmptyState variant="error" onAction={trend.refresh} />
                : !points?.length || !labels?.length ? <EmptyState /> : (
                  <Suspense fallback={<Spin />}>
                    <TrendChart height={238} labels={labels} data={points} name={names[series]}
                      yAxisPrefix={currency ? '¥' : ''} unit="" />
                  </Suspense>
                )}
            </div>
          </section>
          <section className="wb-panel wb-tasks">
            <header className="wb-head"><h2>{t('待处理事项')}</h2></header>
            {panel.failed ? <EmptyState variant="error" onAction={panel.refresh} /> : (
              <Spin spinning={panel.loading}>
                {data && todos.map((item) => (
                  <button className="wb-task" key={item.page + item.label} type="button"
                    onClick={() => onNavigate(item.page, item.status ? { dashboardStatus: item.status } : undefined)}>
                    <span className="wb-task-icon">{item.icon}</span>
                    <span>{item.label}</span>
                    <b className={item.value > 0 ? 'has-tasks' : ''}>{item.value}</b>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </Spin>
            )}
          </section>
        </div>
        <section className="wb-panel wb-orders">
          <header className="wb-head">
            <h2>{t('最新订单')}</h2>
            <button className="wb-link" type="button" onClick={() => onNavigate('orders')}>
              {t('查看全部')}<ArrowRight size={15} />
            </button>
          </header>
          {orders.failed ? <EmptyState variant="error" onAction={orders.refresh} /> : (
            <div className="wb-order-scroll">
              <Table dataSource={orders.data?.records || []} loading={orders.loading} empty={<EmptyState />}
                pagination={false} rowKey="orderId" columns={[
                  { title: t('订单号'), dataIndex: 'orderSn', render: (value: string) => <span className="mono">{value}</span> },
                  { title: t('收货人'), dataIndex: 'consignee' },
                  { title: t('金额'), dataIndex: 'totalAmount', render: (value: string) => formatListAmount(value) },
                  {
                    title: t('状态'),
                    dataIndex: 'orderStatusName',
                    render: (value: string, row: OrderRow) => <StatusBadge tone={orderStatusTone(row.orderStatus, value)}>{t(value || '未知')}</StatusBadge>,
                  },
                  { title: t('下单时间'), dataIndex: 'addTime' },
                ]}
              />
            </div>
          )}
        </section>
      </div>
    </AdminPage>
  );
}
