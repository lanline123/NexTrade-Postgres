import { useEffect, useState } from 'react';
import {
  Button, Input, Modal, Pagination, Popover, Select, Spin, Switch, Toast,
} from '@douyinfe/semi-ui';
import {
  CheckCircle2, CircleAlert, CircleHelp, ClipboardCheck, Clock3, Copy, Inbox, MapPin, Navigation,
  Package, RefreshCw, Store, UserRound,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { formatDateTimeMinute, formatListAmount } from '../framework/valueFormat';
import { useI18n } from '../i18n';
import './proxy-hall.css';

function distance(meters?: number | null) {
  if (meters == null) return '—';
  return meters < 1000 ? meters + ' m' : (meters / 1000).toFixed(1) + ' km';
}

/**
 * 代客下单接单大厅（我方新增，二期，论坛帖 547750 余项）：
 * 一期是下单时选定履约门店；大厅模式下代客单先进待接单池，
 * 同体系营业门店在此抢单，或由下单店派单给体系内门店；接单后
 * 可标「已备货」，也可拒单退回大厅（退回后本店不再看到该单）。
 * 超时无人接单由后端定时任务按订单设置兜底（默认改派下单店）。
 * 数据作用域由后端按登录令牌的店铺作用域强制限定。
 */

type HallRow = {
  orderId: number;
  orderSn: string;
  orderStatus: number;
  payStatus: number;
  proxyShopId: number;
  proxyShopTitle?: string;
  fulfillShopId: number;
  fulfillShopTitle?: string;
  consignee: string;
  address: string;
  mobile: string;
  totalAmount: number | string;
  itemCount: number;
  firstProductName?: string;
  /** 与本店的距离（米，后端按本店坐标与收货地址快照计算）；
   * 无快照/无门店坐标时为空，显示「-」 */
  distanceMeters?: number | null;
  hallStatus: number;
  hallDeadline: number;
  acceptTime?: number;
  assignType: number;
  reassignCount: number;
  addTime: number;
};

const PAGE_SIZE = 10;

type HallResult = { records?: HallRow[]; list?: HallRow[]; total: number };
type Candidate = { shopId: number; shopTitle: string; isSelf?: boolean; distanceMeters?: number };

function Deadline({ deadline }: { deadline: number }) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const running = deadline > now;
  useEffect(() => {
    setNow(Math.floor(Date.now() / 1000));
    if (!running) return;
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [running, deadline]);

  if (!deadline) return <span className="hall-secondary">{t('不限时')}</span>;
  const left = deadline - now;
  if (!running) return <span className="hall-badge is-urgent">{t('已超时待处置')}</span>;
  const remaining = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
    .map((unit) => String(unit).padStart(2, '0')).join(':');
  return (
    <span className={left <= 300 ? 'hall-badge is-urgent' : 'hall-badge is-waiting'}
      title={formatDateTimeMinute(deadline)}>
      <Clock3 size={14} aria-hidden />{remaining}
    </span>
  );
}

export default function ProxyHall() {
  const { t } = useI18n();
  const [tab, setTab] = useState<'pool' | 'mine'>('pool');
  const [otherCount, setOtherCount] = useState<number>();
  const [auto, setAuto] = useState(false);
  const [shopError, setShopError] = useState('');
  const [shopRetry, setShopRetry] = useState(0);
  const viewerShop = Number(localStorage.getItem('shopId'));
  const platform = localStorage.getItem('adminType') === 'admin';
  const pool = tab === 'pool';
  const [poolSort, setPoolSort] = useState('deadline');
  const [rows, setRows] = useState<HallRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const [refreshId, setRefreshId] = useState(0);
  const refresh = () => setRefreshId((id) => id + 1);
  const [assignRow, setAssignRow] = useState<HallRow | null>(null);
  const [assignCandidates, setAssignCandidates] = useState<Candidate[]>([]);
  const [assignTarget, setAssignTarget] = useState<number>();
  const [findingShops, setFindingShops] = useState(false);
  const [rejectRow, setRejectRow] = useState<HallRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [pending, setPending] = useState<number>();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    apiGet<HallResult>(`/proxyShopping/hall/${tab}`, {
      page,
      pageSize: PAGE_SIZE,
      ...(pool && poolSort === 'distance' ? { sort: 'distance' } : {}),
    }).then((res) => {
      if (cancelled) return;
      const count = Number(res?.total || 0);
      const lastPage = Math.max(1, Math.ceil(count / PAGE_SIZE));
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setRows(res?.records || res?.list || []);
      setTotal(count);
      setUpdatedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    }).catch((reason) => {
      if (cancelled) return;
      setRows([]);
      setError(reason instanceof Error && reason.message ? reason.message : t('加载失败'));
      setUpdatedAt('');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [tab, pool, page, poolSort, refreshId, t]);

  const act = async (
    action: 'accept' | 'assign' | 'ready' | 'reject',
    orderId: number,
    message: string,
    extra?: { shopId: number } | { reason: string },
  ) => {
    if (pending !== undefined) return;
    setPending(orderId);
    try {
      await apiPost(`/proxyShopping/hall/${action}`, { orderId, ...extra });
      Toast.success({ content: t(message) });
      setAssignRow(null);
      setRejectRow(null);
      refresh();
    } catch (reason) {
      Toast.error({ content: reason instanceof Error ? reason.message : t('操作失败') });
      if (action === 'accept' || action === 'ready') refresh();
    } finally {
      setPending(undefined);
    }
  };

  useEffect(() => {
    if (!assignRow) return;
    let cancelled = false;
    setFindingShops(true);
    setShopError('');
    apiGet<Candidate[]>('/proxyShopping/order/check/fulfillCandidates', {})
      .then((shops) => {
        if (!cancelled) setAssignCandidates(Array.isArray(shops) ? shops : []);
      })
      .catch((reason) => {
        if (cancelled) return;
        setAssignCandidates([]);
        setShopError(reason instanceof Error ? reason.message : t('门店加载失败'));
      })
      .finally(() => {
        if (!cancelled) setFindingShops(false);
      });
    return () => { cancelled = true; };
  }, [assignRow, shopRetry, t]);

  const busy = loading || pending !== undefined;
  const paused = busy || !!assignRow || !!rejectRow;
  const distanceFirst = pool && poolSort === 'distance';
  const other = pool ? 'mine' : 'pool';

  // 另一个列表只需要总数，加载失败不阻塞当前列表。
  useEffect(() => {
    let cancelled = false;
    apiGet<HallResult>('/proxyShopping/hall/' + other, { page: 1, pageSize: 1 })
      .then(result => { if (!cancelled) setOtherCount(Number(result.total)); })
      .catch(() => { if (!cancelled) setOtherCount(undefined); });
    return () => { cancelled = true; };
  }, [other, refreshId]);

  useEffect(() => {
    if (!auto || paused) return;
    const tick = () => {
      if (!document.hidden) setRefreshId(value => value + 1);
    };
    const timer = window.setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [auto, paused]);

  function switchTab(next: 'pool' | 'mine') {
    if (next === tab) return;
    setTab(next);
    setPage(1);
    setOtherCount(updatedAt ? total : undefined);
    setRows([]);
    setUpdatedAt('');
    setLoading(true);
  }

  async function copyNumber(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      Toast.success(t('订单号已复制'));
    } catch {
      Toast.error(t('复制失败，请手动选择订单号复制'));
    }
  }

  const tabs = [
    { key: 'pool', title: t('待接单'), desc: t('同体系门店可接订单'), icon: Inbox },
    { key: 'mine', title: t('我的接单'), desc: t('本店已接单及已备货订单'), icon: ClipboardCheck },
  ] as const;

  return (
    <section className="proxy-hall">
      <div className="hall-header">
        <div className="hall-title">
          <h2>{t('接单大厅')}</h2>
          <Popover trigger="click" position="bottomLeft" content={
            <div className="hall-rules">
              <b>{t('接单规则')}</b>
              <p>{t('同一体系内的营业门店可以接单。下单店可指派体系内的营业门店履约。')}</p>
              <p>{t('超时未接单时，系统按订单设置处理。拒单后订单退回大厅，本店将不再看到该订单。')}</p>
            </div>
          }>
            <Button theme="borderless" type="tertiary" icon={<CircleHelp size={15}/>}>{t('接单规则')}</Button>
          </Popover>
        </div>
        <div className="hall-refresh">
          {updatedAt && <span className="hall-secondary">{t('更新于 {time}', { time: updatedAt })}</span>}
          <span className="hall-auto">
            <Switch size="small" checked={auto} onChange={setAuto} aria-label={t('自动刷新')}/>
            {t('每 30 秒刷新')}
          </span>
          <Button theme="light" icon={<RefreshCw size={15}/>} disabled={busy} loading={loading}
            onClick={refresh}>{t('刷新')}</Button>
        </div>
      </div>
      <div className="hall-tabs" role="group" aria-label={t('订单列表')}>
        {tabs.map(({ key, title, desc, icon: Icon }) => {
          const active = tab === key;
          const count = active ? (updatedAt ? total : undefined) : otherCount;
          return <button key={key} type="button" className="hall-tab" aria-pressed={active}
            disabled={pending !== undefined} onClick={() => switchTab(key)}>
            <span className="hall-icon"><Icon size={24}/></span>
            <span><span className="hall-label">{title}<strong>{count ?? '—'}</strong></span>
              <span className="hall-secondary">{desc}</span>
            </span>
            <Icon className="hall-watermark" size={106} strokeWidth={1.2} aria-hidden/>
          </button>;
        })}
      </div>

      <div className="hall-tools">
        {pool ? <div className="hall-sort" role="group" aria-label={t('排序')}>
          {(['deadline', 'distance'] as const).map(sort => (
            <button type="button" key={sort} aria-pressed={poolSort === sort} disabled={pending !== undefined}
              onClick={() => { if (poolSort !== sort) { setPoolSort(sort); setPage(1); } }}>
              {sort === 'deadline' ? <Clock3 size={15}/> : <Navigation size={15}/>}
              {sort === 'deadline' ? t('截止优先') : t('距离优先')}
            </button>
          ))}
        </div> : <b>{t('本店履约订单')}</b>}
        <span className="hall-secondary">
          {!pool ? t('按接单时间从新到旧排列') : distanceFirst ? t('按本店到收货地址的距离排序，距离未知的订单排在最后')
            : t('剩余 5 分钟内的订单将标红提醒')}
        </span>
      </div>
      <div className="hall-results" aria-busy={loading}>
        {error ? (
          <div className="hall-empty" role="alert">
            <CircleAlert size={36}/>
            <strong>{t('订单加载失败')}</strong><span>{error}</span>
            <Button onClick={refresh}>{t('重新加载')}</Button>
          </div>
        ) : !rows.length ? (
          <div className="hall-empty" role="status">
            {loading ? <Spin/> : <>
              <div className="hall-illustration" aria-hidden/>
              <strong>{pool ? t('暂无待接订单') : t('暂无接单记录')}</strong>
              <span>{platform ? t('请切换到营业门店账号查看订单。') : pool
                ? t('同一体系内的新订单会显示在这里。') : t('本店已接单和已备货的订单会显示在这里。')}</span>
              {!platform && (!pool || !auto) && <Button theme="light" onClick={() => pool ? setAuto(true) : switchTab('pool')}>
                {pool ? t('开启自动刷新') : t('查看待接单')}
              </Button>}
            </>}
          </div>
        ) : rows.map(row => {
          const ready = row.hallStatus === 3;
          const canAssign = platform || !viewerShop || viewerShop === row.proxyShopId;
          const acting = pending === row.orderId;
          return <article key={row.orderId} className="hall-card">
            <div className="hall-card-head">
              <span className="hall-shop"><Store size={16}/>{row.proxyShopTitle || '#' + row.proxyShopId}</span>
              {pool ? <Deadline deadline={row.hallDeadline}/> :
                <span className={'hall-badge' + (ready ? ' is-ready' : '')}>
                  {ready ? <CheckCircle2 size={14}/> : <Package size={14}/>}
                  {ready ? t('已备货') : t('待备货')}
                </span>}
            </div>
            <div className="hall-meta">
              <span>{row.orderSn}</span>
              <button type="button" aria-label={t('复制订单号')} title={t('复制订单号')} onClick={() => copyNumber(row.orderSn)}><Copy size={13}/></button>
              <span>{formatDateTimeMinute(row.addTime)}</span>
            </div>
            <div className="hall-product">
              <span className="hall-box"><Package size={21}/></span>
              <div><b>{row.firstProductName || t('商品信息暂无')}</b>
                <span className="hall-secondary">{t('共 {count} 件', { count: row.itemCount })}</span>
              </div>
              <strong>{formatListAmount(row.totalAmount)}</strong>
            </div>
            <div className="hall-recipient"><UserRound size={15}/>{row.consignee || '—'} <span>{row.mobile}</span></div>
            <div className="hall-address"><MapPin size={15}/><span>{row.address || t('暂无收货地址')}</span>
              {row.distanceMeters != null && <span className="hall-distance"><Navigation size={12}/>{distance(row.distanceMeters)}</span>}
            </div>
            <div className="hall-actions">
              <span className="hall-secondary">{pool
                ? (row.reassignCount > 0 ? t('已退回 {count} 次', { count: row.reassignCount }) :
                  row.hallDeadline ? t('截止') + ' ' + formatDateTimeMinute(row.hallDeadline) : '')
                : (row.assignType === 3 ? t('超时改派') : row.assignType === 2 ? t('门店派单') : t('自主接单')) +
                  (row.acceptTime ? ' · ' + formatDateTimeMinute(row.acceptTime) : '')}</span>
              <div>
                {pool ? <>
                  {canAssign && <Button disabled={busy} theme="outline" onClick={() => {
                    setAssignTarget(undefined);
                    setAssignCandidates([]);
                    setFindingShops(true);
                    setShopError('');
                    setAssignRow(row);
                  }}>{t('派单')}</Button>}
                  <Button theme="solid" disabled={busy} loading={acting && !assignRow}
                    onClick={() => act('accept', row.orderId, '接单成功')}>{t('接单')}</Button>
                </> : row.hallStatus === 2 && <>
                  <Button theme="borderless" type="danger" disabled={busy} onClick={() => {
                    setRejectReason('');
                    setRejectRow(row);
                  }}>{t('拒单')}</Button>
                  <Button theme="solid" disabled={busy} loading={acting && !rejectRow}
                    onClick={() => act('ready', row.orderId, '已标记备货完成')}>{t('备货完成')}</Button>
                </>}
              </div>
            </div>
          </article>;
        })}
      </div>
      {!error && total > PAGE_SIZE && updatedAt && <div className="hall-pages">
        <Pagination currentPage={page} pageSize={PAGE_SIZE} total={total} disabled={busy}
          showTotal onPageChange={setPage}/>
      </div>}
      <Modal title={t('指派履约门店')} visible={!!assignRow} confirmLoading={pending !== undefined}
        width="min(460px, 94vw)" okText={t('确认派单')} cancelText={t('取消')}
        onCancel={() => { if (pending === undefined) setAssignRow(null); }}
        onOk={() => {
          if (assignRow && assignTarget && !busy) void act('assign', assignRow.orderId, '派单成功', { shopId: assignTarget });
        }}
        okButtonProps={{ disabled: !assignTarget || findingShops || busy }}>
        <div className="hall-dialog">
          <b>{assignRow?.orderSn} · {formatListAmount(assignRow?.totalAmount)}</b>
          <span>{assignRow?.address}</span>
          {shopError ? <div role="alert">{shopError} <Button onClick={() => setShopRetry(v => v + 1)}>{t('重新加载')}</Button></div> :
            findingShops ? <Spin/> : !assignCandidates.length ? <span>{t('暂无可选门店，请检查门店营业状态及跨店履约设置。')}</span> :
            <Select filter style={{ width: '100%' }} placeholder={t('搜索或选择履约门店')} value={assignTarget}
              disabled={busy} optionList={assignCandidates.map(c => ({
                label: (c.shopTitle || '#' + c.shopId) + (c.isSelf ? ' · ' + t('本店') : '') +
                  (c.distanceMeters != null ? ' · ' + distance(c.distanceMeters) : ''),
                value: Number(c.shopId),
              }))} onChange={next => setAssignTarget(Number(next) || undefined)}/>}
        </div>
      </Modal>
      <Modal title={t('拒单退回大厅')} visible={!!rejectRow} confirmLoading={pending !== undefined}
        width="min(460px, 94vw)" okType="danger" okText={t('确认退回')} cancelText={t('取消')}
        onCancel={() => { if (pending === undefined) setRejectRow(null); }}
        onOk={() => {
          if (rejectRow && !busy) void act('reject', rejectRow.orderId, '已退回大厅', { reason: rejectReason.trim() });
        }}>
        <div className="hall-dialog">
          <b>{rejectRow?.orderSn} · {formatListAmount(rejectRow?.totalAmount)}</b>
          <span>{t('拒单后订单退回大厅由其他门店接单，本店将不再看到该订单。')}</span>
          <Input value={rejectReason} disabled={busy} onChange={setRejectReason} placeholder={t('拒单原因（可选）')} maxLength={255}/>
        </div>
      </Modal>
    </section>
  );
}
