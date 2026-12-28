import { useEffect, useState } from 'react';
import { Toast, Tooltip } from '@douyinfe/semi-ui';
import {
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  CircleHelp,
  Eye,
  EyeOff,
  LoaderCircle,
  MonitorSmartphone,
  PanelsTopLeft,
  Printer,
  ReceiptText,
  RefreshCw,
  Settings,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { apiGet, getToken } from '../api';
import { useI18n } from '../i18n';
import './pos-workbench.css';

const shortcuts = [
  {
    page: 'posCashierDeviceList',
    title: '设备管理',
    detail: '添加或停用收银设备',
    icon: MonitorSmartphone,
    color: 'blue',
  },
  {
    page: 'posCashierList',
    title: '收银员管理',
    detail: '管理收银员账号',
    icon: UsersRound,
    color: 'violet',
  },
  {
    page: 'posReceiptPrint',
    title: '小票打印',
    detail: '配置打印机与纸张',
    icon: Printer,
    color: 'green',
  },
  {
    page: 'printDesignerManage',
    title: '打印设计器',
    detail: '自定义小票版式',
    icon: PanelsTopLeft,
    color: 'orange',
  },
];

type Snapshot = { count: number; total: number; updated: Date };
type ShopResult = { shop?: { list?: { shopId: number }[] } };

async function getSnapshot(): Promise<Snapshot> {
  const data = await apiGet<{ orderCount: number; totalAmount: number | string }>(
    '/pos/posSwitch/posStatistics',
  );
  const count = data.orderCount;
  const total = Number(data.totalAmount);
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    data.totalAmount == null ||
    !String(data.totalAmount).trim() ||
    !Number.isFinite(total)
  ) {
    throw new Error('Invalid POS statistics');
  }
  return { count, total, updated: new Date() };
}

function TodayOverview({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  const { t, locale } = useI18n();
  const [snapshot, setSnapshot] = useState<Snapshot>();

  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    getSnapshot()
      .then((result) => {
        if (active) setSnapshot(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request]);

  const money = (amount: number) =>
    hidden
      ? '••••••'
      : amount.toLocaleString(locale, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  const items = [
    {
      label: t('订单金额'),
      value: snapshot && money(snapshot.total),
      icon: Wallet,
      color: 'blue',
      currency: true,
    },
    {
      label: t('订单数'),
      value: snapshot?.count.toLocaleString(locale),
      icon: ReceiptText,
      color: 'green',
    },
    {
      label: t('平均每单'),
      value: snapshot?.count ? money(snapshot.total / snapshot.count) : undefined,
      icon: ChartNoAxesCombined,
      color: 'orange',
      currency: true,
      hint: t('订单金额 ÷ 订单数'),
    },
  ];
  const privacyLabel = hidden ? t('显示金额') : t('隐藏金额');
  const refreshLabel = failed ? t('重试') : t('刷新');

  return (
    <section className="pw-summary" aria-busy={loading}>
      <div className="pw-head">
        <h2>{t('今日概览')}</h2>
        <button
          type="button"
          className="pw-privacy"
          title={privacyLabel}
          aria-label={privacyLabel}
          onClick={onToggle}
        >
          {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
        <span className="pw-scope">{t('当前账号')}</span>
        <div className="pw-spacer" />
        <span className="pw-sync" role="status">
          {failed && <span className="pw-error">{t('加载失败')} </span>}
          {snapshot &&
            t('更新于 {time}', {
              time: snapshot.updated.toLocaleTimeString(locale, { hour12: false }),
            })}
        </span>
        <button
          type="button"
          className="pw-refresh"
          title={refreshLabel}
          aria-label={refreshLabel}
          disabled={loading}
          onClick={() => setRequest((n) => n + 1)}
        >
          <RefreshCw size={15} />
          <span>{refreshLabel}</span>
        </button>
      </div>
      <div className="pw-kpis">
        {items.map(({ label, value, icon: Icon, color, currency, hint }) => (
          <div className={'pw-cell ' + color} key={label}>
            <div className="pw-stat-icon">
              <Icon size={23} />
            </div>
            <div>
              <div className="pw-label">
                {label}
                {hint && (
                  <Tooltip content={hint} trigger="hover" position="top">
                    <button type="button" className="pw-formula" aria-label={hint}>
                      <CircleHelp size={14} />
                    </button>
                  </Tooltip>
                )}
              </div>
              <div className="pw-number" data-long={(value?.length ?? 0) > 10}>
                {currency && value && <small>¥</small>}
                <strong>{value ?? (loading && !snapshot ? '…' : '—')}</strong>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function PosWorkbench({ onNavigate }: { onNavigate: (page: string) => void }) {
  const { t, locale } = useI18n();
  const [opening, setOpening] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [now, setNow] = useState(() => new Date());

  // Refresh the date and discard the previous day's snapshot when a till stays open overnight.
  useEffect(() => {
    const tomorrow = new Date(now);
    tomorrow.setHours(24, 0, 0, 0);
    const timeout = window.setTimeout(() => setNow(new Date()), tomorrow.getTime() - Date.now());
    return () => window.clearTimeout(timeout);
  }, [now]);

  const openPos = async () => {
    const token = getToken();
    if (!token) {
      Toast.warning({ content: t('请先登录后台') });
      return;
    }
    let payload: { typ?: string; shop_id?: number } = {};
    try {
      const raw = token.split('.')[1] || '';
      payload = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/')));
    } catch {
      payload = {};
    }
    const adminType = String(payload.typ || 'admin');
    let shopId = payload.shop_id;

    // Open during the click so the browser does not block the tab after the shop lookup.
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      Toast.warning({ content: t('请允许浏览器打开收银台新窗口') });
      return;
    }
    tab.opener = null;
    setOpening(true);
    try {
      if (!shopId) {
        const result = await apiGet<ShopResult>('/merchant/shop/myShop', {
          sortField: 'lastLoginTime',
        }).catch(() => null);
        shopId = result?.shop?.list?.[0]?.shopId;
      }
      if (tab.closed || getToken() !== token || (adminType !== 'admin' && !shopId)) {
        tab.close();
        if (!shopId && adminType !== 'admin')
          Toast.warning({ content: t('请先选择门店后再进入收银台') });
        return;
      }
      localStorage.setItem('accessToken', token);
      localStorage.setItem('adminType', adminType);
      if (shopId) localStorage.setItem('shopId', String(shopId));
      tab.location.replace('/pos/?fromMenu=1');
    } catch {
      tab.close();
      Toast.error({ content: t('打开收银台失败，请重试') });
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="pw">
      <section className="pw-hero">
        <div className="pw-sky" aria-hidden="true">
          <div className="pw-art">
            <img alt="" src={new URL('./pos-register.webp', import.meta.url).href} />
            <i />
            <i />
            <i />
          </div>
        </div>
        <div className="pw-date">
          <CalendarDays size={16} />
          <time>
            {now.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })} ·{' '}
            {now.toLocaleDateString(locale, { weekday: 'long' })}
          </time>
        </div>
        <h1>{t('收银工作台')}</h1>
        <p className="pw-wide-copy">{t('进入 POS 收银台，处理开单、收款、挂单与交接班。')}</p>
        <p className="pw-short-copy">{t('处理开单、收款、挂单与交接班。')}</p>
        <div className="pw-buttons">
          <button className="pw-primary" type="button" disabled={opening} onClick={openPos}>
            {t('进入收银台')}
            {opening ? <LoaderCircle size={19} /> : <ArrowUpRight size={19} />}
          </button>
          <button
            className="pw-secondary"
            type="button"
            onClick={() => onNavigate('posOrderSetting')}
          >
            <Settings size={17} />
            {t('收银设置')}
          </button>
        </div>
      </section>
      <TodayOverview key={now.toDateString()} hidden={hidden} onToggle={() => setHidden(!hidden)} />
      <section className="pw-quick">
        <h2>{t('快捷管理')}</h2>
        <div className="pw-tiles">
          {shortcuts.map(({ page, title, detail, icon: Icon, color }) => (
            <button
              type="button"
              className={'pw-tile ' + color}
              key={page}
              onClick={() => onNavigate(page)}
            >
              <span className="pw-tile-icon">
                <Icon size={24} />
              </span>
              <span className="pw-tile-label">
                <b>{t(title)}</b>
                <span>{t(detail)}</span>
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
