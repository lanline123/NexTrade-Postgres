import { useEffect, useState } from 'react';
import {
  Button, Input, Modal, Pagination, Popover, Select, Spin, TabPane, Tabs, Toast, Typography,
} from '@douyinfe/semi-ui';
import {
  CircleAlert, CircleHelp, ClipboardCheck, Clock3, Inbox, MapPin, Navigation, RefreshCw, Store,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { formatDateTimeMinute, formatListAmount } from '../framework/valueFormat';
import { useI18n } from '../i18n';
import './proxy-hall.css';

const { Text } = Typography;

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
    if (!running) return;
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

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
  const [tab, setTab] = useState('pool');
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
    setPending(orderId);
    try {
      await apiPost(`/proxyShopping/hall/${action}`, { orderId, ...extra });
      Toast.success({ content: t(message) });
      setAssignRow(null);
      setRejectRow(null);
      refresh();
    } catch (reason) {
      Toast.error({ content: reason instanceof Error ? reason.message : t('操作失败') });
    } finally {
      setPending(undefined);
    }
  };

  useEffect(() => {
    if (!assignRow) return;
    let cancelled = false;
    setFindingShops(true);
    apiGet<Candidate[]>('/proxyShopping/order/check/fulfillCandidates', {})
      .then((shops) => {
        if (!cancelled) setAssignCandidates(Array.isArray(shops) ? shops : []);
      })
      .catch(() => {
        if (!cancelled) setAssignCandidates([]);
      })
      .finally(() => {
        if (!cancelled) setFindingShops(false);
      });
    return () => { cancelled = true; };
  }, [assignRow]);

  const busy = loading || pending !== undefined;
  const distanceFirst = pool && poolSort === 'distance';
  const count = updatedAt && <span className="hall-count">{total}</span>;

  return (
    <section className="proxy-hall">
      <div className="hall-header">
        <Tabs
          activeKey={tab}
          onChange={(key) => {
            setTab(key);
            setPage(1);
            setRows([]);
            setUpdatedAt('');
            setLoading(true);
          }}
        >
          <TabPane itemKey="pool" tab={
            <span className="hall-tab"><Inbox size={18} /><span>{t('待接单')}</span>{pool && count}</span>
          } />
          <TabPane itemKey="mine" tab={
            <span className="hall-tab"><ClipboardCheck size={18} /><span>{t('我的接单')}</span>{!pool && count}</span>
          } />
        </Tabs>
        <div className="hall-refresh">
          {updatedAt && <span className="hall-secondary">{t('更新于 {time}', { time: updatedAt })}</span>}
          <Button icon={<RefreshCw size={15} />} loading={loading} onClick={refresh}
            aria-label={t('刷新')} theme="outline">
            <span>{t('刷新')}</span>
          </Button>
        </div>
      </div>

      <div className="hall-tools">
        {pool ? (
          <div className="hall-sort" role="group" aria-label={t('排序')}>
            <button type="button" aria-pressed={!distanceFirst}
              onClick={() => { setPoolSort('deadline'); setPage(1); }}>
              <Clock3 size={15} />{t('截止优先')}
            </button>
            <button type="button" aria-pressed={distanceFirst}
              onClick={() => { setPoolSort('distance'); setPage(1); }}>
              <Navigation size={15} />{t('距离优先')}
            </button>
          </div>
        ) : <span className="hall-secondary">{t('按接单时间从新到旧排列')}</span>}
        {distanceFirst && <span className="hall-secondary hall-hint">{t('按本店到收货地址的距离排序，缺少坐标的订单排在最后。')}</span>}
        <Popover trigger="click" position="bottomRight" content={
          <div className="hall-rules">
            {t('选择大厅接单的代客订单，仅同一体系内的营业门店可见。门店可直接接单，也可指派其他门店履约。超时无人接单时，系统将按订单设置自动处理。')}
          </div>
        }>
          <Button theme="borderless" type="tertiary" icon={<CircleHelp size={15} />}>{t('接单规则')}</Button>
        </Popover>
      </div>

      <div className="hall-results" aria-busy={loading}>
        {error ? (
          <div className="hall-empty" role="alert">
            <CircleAlert size={36} />
            <strong>{t('订单加载失败')}</strong>
            <span>{error}</span>
            <Button onClick={refresh}>{t('重新加载')}</Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="hall-empty" role="status">
            {loading ? <Spin /> : (
              <>
                <div className="hall-illustration" aria-hidden />
                <strong>{pool ? t('暂无待接订单') : t('暂无接单记录')}</strong>
                <span>{pool ? t('仅同一体系内的营业门店可查看待接订单。') : t('本店已接单和已备货的订单会显示在这里。')}</span>
              </>
            )}
          </div>
        ) : (
          <table className="hall-table">
            <thead>
              <tr>
                <th>{t('下单店 / 订单号')}</th>
                <th>{t('商品 / 金额')}</th>
                <th>{t('收货信息')}</th>
                <th>{pool ? t('接单倒计时') : t('状态')}</th>
                <th>{t('操作')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.orderId}>
                  <td className="hall-order">
                    <div className="hall-shop"><Store size={15} />{row.proxyShopTitle || `#${row.proxyShopId}`}</div>
                    <div className="hall-sn">{row.orderSn}</div>
                    <div className="hall-secondary">{formatDateTimeMinute(row.addTime)}</div>
                  </td>
                  <td className="hall-product">
                    <div>{row.firstProductName || '—'}</div>
                    <div className="hall-price">
                      <strong>{formatListAmount(row.totalAmount)}</strong>
                      <span className="hall-secondary">{t('共 {count} 件', { count: row.itemCount })}</span>
                    </div>
                  </td>
                  <td className="hall-recipient">
                    <div>{row.consignee} <span>{row.mobile}</span></div>
                    <div className="hall-secondary">{row.address}</div>
                    <div className="hall-distance">
                      <MapPin size={13} />
                      {row.distanceMeters == null ? '—' : row.distanceMeters < 1000
                        ? `${row.distanceMeters} m` : `${(row.distanceMeters / 1000).toFixed(1)} km`}
                    </div>
                  </td>
                  <td className="hall-progress">
                    {pool ? <Deadline deadline={row.hallDeadline} /> : (
                      <>
                        <span className={row.hallStatus === 3 ? 'hall-badge is-ready' : 'hall-badge'}>
                          {row.hallStatus === 3 ? t('已备货') : t('已接单')}
                        </span>
                        {row.assignType === 3 && <div className="hall-secondary">{t('超时改派')}</div>}
                      </>
                    )}
                  </td>
                  <td className="hall-actions">
                    {pool ? (
                      <>
                        <Button theme="solid" disabled={busy} onClick={() => act('accept', row.orderId, '接单成功')}>
                          {t('接单')}
                        </Button>
                        <Button disabled={busy} onClick={() => {
                          setAssignTarget(undefined);
                          setAssignCandidates([]);
                          setAssignRow(row);
                        }}>{t('派单')}</Button>
                      </>
                    ) : row.hallStatus === 2 ? (
                      <>
                        <Button theme="solid" disabled={busy} onClick={() => act('ready', row.orderId, '已标记备货完成')}>
                          {t('备货完成')}
                        </Button>
                        <Button type="danger" disabled={busy} onClick={() => {
                          setRejectRow(row);
                          setRejectReason('');
                        }}>{t('拒单')}</Button>
                      </>
                    ) : <span className="hall-secondary">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {!error && total > PAGE_SIZE && updatedAt && (
        <div className="hall-pages">
          <Pagination currentPage={page} pageSize={PAGE_SIZE} total={total} disabled={busy}
            showTotal onPageChange={setPage} />
        </div>
      )}
      <Modal
        title={t('派单')}
        visible={!!assignRow}
        confirmLoading={pending !== undefined}
        onCancel={() => { if (!pending) setAssignRow(null); }}
        onOk={() => {
          if (assignRow && assignTarget) {
            act('assign', assignRow.orderId, '派单成功', { shopId: assignTarget });
          }
        }}
        okButtonProps={{ disabled: !assignTarget }}
      >
        <Text type="tertiary" style={{ display: 'block', marginBottom: 8 }}>
          {t('把订单 {orderSn} 指派给体系内门店履约', { orderSn: assignRow?.orderSn || '' })}
        </Text>
        <Select
          style={{ width: '100%' }}
          placeholder={t('选择履约门店')}
          value={assignTarget}
          loading={findingShops}
          optionList={assignCandidates.map((c) => ({
            label: `${c.shopTitle || ''}${c.isSelf ? `（${t('本店')}）` : ''}${
              c.distanceMeters != null ? `（${(Number(c.distanceMeters) / 1000).toFixed(1)} km）` : ''
            }`,
            value: Number(c.shopId),
          }))}
          onChange={(next) => setAssignTarget(Number(next) || undefined)}
        />
        {!findingShops && assignCandidates.length === 0 && (
          <Text type="warning" style={{ display: 'block', marginTop: 8 }}>
            {t('暂无可选门店（需以店铺账号操作且已开启跨店履约）')}
          </Text>
        )}
      </Modal>
      <Modal
        title={t('拒单退回大厅')}
        visible={!!rejectRow}
        confirmLoading={pending !== undefined}
        onCancel={() => { if (!pending) setRejectRow(null); }}
        onOk={() => {
          if (rejectRow) {
            act('reject', rejectRow.orderId, '已退回大厅', { reason: rejectReason });
          }
        }}
      >
        <Text type="tertiary" style={{ display: 'block', marginBottom: 8 }}>
          {t('拒单后订单退回大厅由其他门店接单，本店将不再看到该订单。')}
        </Text>
        <Input
          value={rejectReason}
          onChange={setRejectReason}
          placeholder={t('拒单原因（可选）')}
          maxLength={255}
        />
      </Modal>
    </section>
  );
}
