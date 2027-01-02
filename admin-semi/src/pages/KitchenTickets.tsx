import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Input, Pagination, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import {
  BellRing,
  Check,
  ChefHat,
  ChevronDown,
  CircleCheck,
  ClipboardList,
  Clock3,
  CookingPot,
  MessageSquareText,
  RefreshCw,
  Search,
  Store,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import AdminPage from '../framework/AdminPage';
import { confirmAction } from '../framework/confirm';
import { useI18n } from '../i18n';
import './kitchen-board.css';
import { KitchenContext, weight } from './kitchenModel';
import { Ellipsis, Undo2, CircleX } from 'lucide-react';

interface KitchenItemVO {
  itemId: number;
  productName: string;
  picThumb: string;
  skuData: string;
  quantity: number;
  grams: number;
  workerName: string;
  revision: number;
  completed: number;
}

interface KitchenOrderVO {
  orderId: number;
  orderSn: string;
  shopId: number;
  consignee: string;
  mobile: string;
  buyerNote: string;
  shippingTypeName: string;
  payTime: string;
  waitMinutes: number;
  kitchenStatus: number;
  kitchenStatusName: string;
  urgeCount: number;
  lastUrgeTime: string;
  urgeUnread: boolean;
  items: KitchenItemVO[];
}

interface KitchenBoardVO {
  pendingCount: number;
  cookingCount: number;
  doneCount: number;
  urgeUnreadCount: number;
  total: number;
  orders: KitchenOrderVO[];
}

const stages = [
  { title: '待制作', Icon: ClipboardList },
  { title: '制作中', Icon: CookingPot },
  { title: '已出单', Icon: CircleCheck },
];
const pageSize = 200;
const time = (value: string) => value?.split(/[ T]/).pop()?.slice(0, 5);
type ItemAction = {
  itemId: number;
  revision: number;
  action: 'claim' | 'complete' | 'undo';
  amount?: number;
};
type Action = 'ack' | 1 | 2 | ItemAction;

function progress(order: KitchenOrderVO) {
  const total = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const completed =
    order.kitchenStatus === 2 ? total : order.items.reduce((sum, item) => sum + (item.completed || 0), 0);
  return {
    total,
    completed,
    team: order.items.some((item) => item.revision > 0),
    ready: order.kitchenStatus === 1 && total > 0 && completed === total,
  };
}

function Progress({ order }: { order: KitchenOrderVO }) {
  const { completed, total } = progress(order);
  return (
    <div className="kb-progress">
      <progress value={completed} max={total || 1} />
      {completed} / {total}
    </div>
  );
}

function Dish({
  item,
  done,
  busy,
  onAction,
}: {
  item: KitchenItemVO;
  done: boolean;
  busy: boolean;
  onAction: (action: Action) => Promise<void>;
}) {
  const { t } = useI18n();
  const { itemId, revision, completed, quantity, workerName } = item;
  const sku = formatSku(item.skuData);
  const { report } = useContext(KitchenContext);
  const [broken, setBroken] = useState(false);
  const finished = done || completed === quantity;
  const send = (action: ItemAction['action'], amount?: number) =>
    onAction({ itemId, revision, action, amount });
  return (
    <li>
      <div className="kb-food">
        <span className="kb-thumb">
          {item.picThumb && !broken ? (
            <img src={item.picThumb} alt="" loading="lazy" onError={() => setBroken(true)} />
          ) : (
            <CookingPot size={23} />
          )}
        </span>
        <div>
          {item.productName} <b>× {quantity}</b>
          {(sku || item.grams > 0) && (
            <small>
              {[sku, item.grams ? item.grams + ' g/份 · ' + weight(item.grams, quantity) : '']
                .filter(Boolean)
                .join(' · ')}
            </small>
          )}
        </div>
      </div>
      {revision !== undefined && (
        <>
          <div className="kb-person">
            {workerName && <span>{workerName.slice(0, 1)}</span>}
            {workerName || (done ? '—' : t('待认领'))}
          </div>
          <div className={'kb-dish-status' + (finished ? ' is-finished' : '')}>
            {finished ? t('已完成') : revision ? t('制作中') : t('待制作')}
            {quantity > 1 && !done && (
              <small>
                {completed} / {quantity}
              </small>
            )}
          </div>
          {!done && (
            <div className="kb-dish-actions">
              {!revision && (
                <button className="kb-undo" disabled={busy} onClick={() => void send('claim')}>
                  {t('认领')}
                </button>
              )}
              {!finished && (
                <button disabled={busy} onClick={() => report(itemId)}>
                  {t('报数')}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </li>
  );
}

function formatSku(raw: string) {
  if (!raw?.trim().startsWith('[')) return raw;
  try {
    const values = JSON.parse(raw);
    if (!Array.isArray(values)) return raw;
    const labels = values.map((entry) =>
      typeof entry === 'string' ? entry : entry?.value || entry?.attrValue,
    );
    return labels.every((value) => typeof value === 'string') ? labels.join(' · ') : raw;
  } catch {
    return raw;
  }
}

function OrderMenu({ order, busy }: { order: KitchenOrderVO; busy: boolean }) {
  const { command, canCancel } = useContext(KitchenContext);
  const allowCancel = canCancel(order.orderId);
  const [shown, show] = useState(false),
    wrap = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!shown) return;
    function outside(e: PointerEvent) {
      if (!wrap.current?.contains(e.target as Node)) show(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        show(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [shown]);
  function pick(cancel: boolean) {
    show(false);
    command(order.orderId, cancel);
  }
  return (
    <div
      className="rare"
      ref={wrap}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) show(false);
      }}
    >
      <button
        ref={trigger}
        title="更多操作"
        aria-label={'订单' + order.orderId + '更多操作'}
        disabled={busy}
        aria-expanded={shown}
        onClick={() => show(!shown)}
      >
        <Ellipsis size={20} />
      </button>
      {shown && (
        <div className="rarelist">
          <button onClick={() => pick(false)}>
            <Undo2 size={16} />
            {order.kitchenStatus === 2 ? '退回制作中' : '退回待制作'}
          </button>
          <button disabled={!allowCancel} title={allowCancel ? undefined : '混合订单请在订单管理中处理'} onClick={() => pick(true)}>
            <CircleX size={16} />
            取消订单
          </button>
        </div>
      )}
    </div>
  );
}

function Ticket({
  order,
  busy,
  onAction,
  open,
}: {
  open?: () => void;
  order: KitchenOrderVO;
  busy: boolean;
  onAction: (action: Action) => Promise<void>;
}) {
  const { t } = useI18n();
  const { orderSn, kitchenStatus: status, waitMinutes, urgeUnread } = order;
  const done = status === 2;
  const { ready, team } = progress(order);
  const direct = () =>
    confirmAction({
      title: t('直接出单？'),
      content: (
        <>
          <strong>{orderSn}</strong>
          <p>{t('将跳过制作中，出单后仍需发货或核销。')}</p>
        </>
      ),
      okText: t('确认出单'),
      cancelText: t('取消'),
      onOk: () => onAction(2),
    });

  return (
    <article className={'kb-ticket' + (urgeUnread ? ' kb-urgent' : '')} aria-busy={busy}>
      <header>
        <div className="kb-number">
          {open ? (
            <button onClick={open} title={t('订单详情')}>
              {orderSn.slice(0, -4)}
              <strong>{orderSn.slice(-4)}</strong>
            </button>
          ) : (
            <>
              {orderSn.slice(0, -4)}
              <strong>{orderSn.slice(-4)}</strong>
            </>
          )}
        </div>
        {!done && (
          <span
            className="kb-clock"
            data-level={waitMinutes >= 20 ? 'red' : waitMinutes >= 10 ? 'amber' : ''}
          >
            <Clock3 size={14} />
            {t('{count} 分钟', { count: waitMinutes })}
          </span>
        )}
        {status > 0 && <OrderMenu order={order} busy={busy} />}
      </header>
      <div className="kb-tags">
        {order.shippingTypeName && <span>{order.shippingTypeName}</span>}
        {order.shopId > 0 && (
          <span>
            <Store size={13} />
            {t('店铺 {id}', { id: order.shopId })}
          </span>
        )}
        {order.payTime && (
          <span title={order.payTime}>
            {time(order.payTime)} {t('付款')}
          </span>
        )}
      </div>
      {order.urgeCount > 0 && (
        <div className="kb-urge">
          <BellRing size={15} />
          <span>
            {t('催菜 ×{count}', { count: order.urgeCount })}
            {order.lastUrgeTime && ' · ' + time(order.lastUrgeTime)}
          </span>
          {urgeUnread && (
            <button disabled={busy} onClick={() => void onAction('ack')}>
              {t('已知晓')}
            </button>
          )}
        </div>
      )}
      {(team || !open) && <Progress order={order} />}
      {!open && (
        <div className="kb-labels">
          <span>{t('菜品 / 规格')}</span>
          <span>{t('制作人')}</span>
          <span>{t('制作状态')}</span>
          <span>{!done && t('操作')}</span>
        </div>
      )}
      <ul>
        {order.items.map((item) => (
          <Dish key={item.itemId} item={item} done={done} busy={busy} onAction={onAction} />
        ))}
      </ul>
      {order.buyerNote && (
        <div className="kb-note">
          <MessageSquareText size={15} />
          {order.buyerNote}
        </div>
      )}
      <details>
        <summary>
          {t('订单信息')}
          <ChevronDown size={14} />
        </summary>
        <div>
          {order.consignee} {order.mobile}
        </div>
        <div>
          {t('付款时间')} {order.payTime || '—'}
        </div>
      </details>
      <footer>
        {done ? (
          <span>
            <CircleCheck size={16} />
            {t('已出单，待发货或核销')}
          </span>
        ) : team && !ready ? (
          <span className="kb-wait">{t('等待其余菜品完成')}</span>
        ) : (
          <>
            {status === 0 && (
              <button disabled={busy} onClick={direct}>
                {t('直接出单')}
              </button>
            )}
            <button
              className="kb-primary"
              disabled={busy}
              onClick={() => void onAction(status === 0 ? 1 : 2)}
            >
              {status === 0 ? <ChefHat size={17} /> : <Check size={17} />}
              {status === 0 ? t('开始制作') : ready ? t('确认出单') : t('出单完成')}
            </button>
          </>
        )}
      </footer>
    </article>
  );
}

export default function KitchenTickets({ viewTabs, actions }: { viewTabs: ReactNode; actions: ReactNode }) {
  const { t } = useI18n();
  const { detail, switchView, shopId, version, sync } = useContext(KitchenContext);
  const [focusId, setFocusId] = useState<number>();
  const [stage, setStage] = useState(-1);
  const [board, setBoard] = useState<KitchenBoardVO>();
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [urgent, setUrgent] = useState(false);
  const [tab, setTab] = useState<number>();
  const [automatic, setAutomatic] = useState(true);
  const [updated, setUpdated] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<number[]>([]);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((n) => n + 1);
  const lastQuery = useRef('');

  useEffect(() => {
    if (keyword.trim() === query) return;
    const timer = window.setTimeout(
      () => {
        setQuery(keyword.trim());
        setPage(1);
        setTab(undefined);
      },
      keyword.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [keyword, query]);

  useEffect(() => {
    let active = true;
    const key = JSON.stringify([query, page]);
    if (lastQuery.current !== key) {
      setBoard(undefined);
      setFailed(false);
      lastQuery.current = key;
    }
    setLoading(true);
    apiGet<KitchenBoardVO>('/order/kitchen/board', {
      shopId,
      page,
      size: pageSize,
      keyword: query || undefined,
    })
      .then((data) => {
        if (!active) return;
        const last = Math.max(1, Math.ceil(data.total / pageSize));
        if (page > last) {
          setPage(last);
          return;
        }
        setBoard(data);
        setUpdated(new Date().toTimeString().slice(0, 8));
        setFailed(false);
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
  }, [query, page, revision, shopId, version]);

  useEffect(() => {
    if (!automatic || loading) return;
    const timer = window.setTimeout(() => {
      refresh();
      sync();
    }, 30000);
    return () => window.clearTimeout(timer);
  }, [automatic, loading, revision]);

  async function act(orderId: number, action: Action) {
    setPending((ids) => [...ids, orderId]);
    try {
      setFocusId(orderId);
      if (typeof action === 'object') {
        await apiPost('/order/kitchen/item', { orderId, ...action });
      } else if (action === 'ack') {
        await apiPost('/order/kitchen/ackUrge', { orderId });
      } else {
        await apiPost('/order/kitchen/transition', { orderId, targetStatus: action });
      }
      Toast.success({
        content:
          typeof action === 'object'
            ? action.action === 'claim'
              ? t('已认领')
              : action.action === 'undo'
                ? t('已撤销')
                : t('进度已更新')
            : action === 'ack'
              ? t('已知晓催菜')
              : action === 1
                ? t('已开始制作')
                : t('已出单'),
        duration: 1.5,
      });
    } catch (reason) {
      Toast.error({ content: reason instanceof Error ? reason.message : t('操作失败，请刷新后重试') });
    } finally {
      setPending((ids) => ids.filter((id) => id !== orderId));
      refresh();
      sync();
    }
  }

  // 服务端状态汇总不受关键词影响，列标和催菜筛选以当前页的订单为准。
  const orders = board?.orders ?? [];
  const unread = orders.filter((order) => order.urgeUnread);
  const columns = stages.map((_, index) =>
    (urgent ? unread : orders).filter((order) => order.kitchenStatus === index),
  );
  const selected =
    tab ??
    Math.max(
      0,
      columns.findIndex((column) => column.length),
    );
  const visible = urgent ? unread : orders;
  const detailStages = ['待制作', '制作中', '待出单', '已出单'];
  const groups = detailStages.map((_, i) =>
    visible.filter(
      (order) => (order.kitchenStatus === 2 ? 3 : progress(order).ready ? 2 : order.kitchenStatus) === i,
    ),
  );
  const queue = stage < 0 ? visible : groups[stage];
  const focus = queue.find((order) => order.orderId === focusId) ?? queue[0];
  const ticket = (order: KitchenOrderVO) => (
    <Ticket
      key={order.orderId}
      order={order}
      busy={failed || loading || pending.includes(order.orderId)}
      open={
        detail
          ? undefined
          : () => {
              setFocusId(order.orderId);
              setStage(-1);
              switchView(true);
            }
      }
      onAction={(action) => act(order.orderId, action)}
    />
  );
  const filtered = !!query || urgent;
  const clear = () => {
    setStage(-1);
    setKeyword('');
    setQuery('');
    setPage(1);
    setUrgent(false);
    setTab(undefined);
  };

  return (
    <AdminPage variant="workspace">
      <section className="kb">
        <div className="mast kb-tools">
          {viewTabs}
          <div className="kb-search">
            <Input
              prefix={<Search size={16} />}
              placeholder={t('按订单号搜索')}
              showClear
              value={keyword}
              onChange={setKeyword}
              onEnterPress={() => {
                setPage(1);
                setQuery(keyword.trim());
                setTab(undefined);
              }}
            />
            <button
              className="kb-filter"
              aria-pressed={urgent}
              onClick={() => {
                setUrgent(!urgent);
                setTab(undefined);
              }}
            >
              <BellRing size={16} />
              {t('只看催菜')}
              <b>{unread.length}</b>
            </button>
          </div>
          <div className="kb-sync">
            {updated && (
              <span>
                {t('更新于')} {updated}
              </span>
            )}
            <label title={t('自动刷新') + ' · 30s'}>
              <Switch size="small" aria-label={t('自动刷新')} checked={automatic} onChange={setAutomatic} />
              <span>{t('自动刷新')} · 30s</span>
            </label>
            <button
              disabled={loading}
              onClick={() => {
                refresh();
                sync();
              }}
              aria-label={t('刷新')}
            >
              <RefreshCw size={16} />
              <span>{t('刷新')}</span>
            </button>
          </div>
          {actions}
        </div>
        {failed && (
          <div className="kb-error" role="alert">
            {t('看板更新失败，请重试')}
            <button onClick={refresh}>{t('重试')}</button>
          </div>
        )}
        {board && board.total > pageSize && (
          <div className="kb-pages">
            {t('共 {count} 单，以下为本页订单', { count: board.total })}
            <Pagination
              size="small"
              currentPage={page}
              pageSize={pageSize}
              total={board.total}
              onPageChange={(value) => {
                setPage(value);
                setTab(undefined);
              }}
            />
          </div>
        )}
        {!board ? (
          loading && (
            <div className="kb-empty">
              <Spin />
            </div>
          )
        ) : detail ? (
          <div className="kb-detail">
            <div className="kb-stages">
              <button aria-pressed={stage === -1} onClick={() => setStage(-1)}>
                {t('全部订单')} {visible.length}
              </button>
              {detailStages.map((title, i) => (
                <button key={title} aria-pressed={stage === i} onClick={() => setStage(i)}>
                  {t(title)} {groups[i].length}
                </button>
              ))}
            </div>
            {focus ? (
              <div className="kb-split">
                <div className="kb-queue">
                  {queue.map((order) => (
                    <button
                      key={order.orderId}
                      data-stage={order.kitchenStatus}
                      aria-pressed={order.orderId === focus.orderId}
                      onClick={() => setFocusId(order.orderId)}
                    >
                      <div>
                        <strong>#{order.orderSn.slice(-4)}</strong>
                        {order.urgeUnread && <BellRing size={15} color="var(--kb-red)" />}
                        <b>{progress(order).ready ? t('待出单') : t(stages[order.kitchenStatus].title)}</b>
                      </div>
                      <small>
                        {order.shippingTypeName} · {t('{count} 分钟', { count: order.waitMinutes })}
                      </small>
                      <Progress order={order} />
                    </button>
                  ))}
                </div>
                <div data-stage={focus.kitchenStatus}>{ticket(focus)}</div>
              </div>
            ) : (
              <div className="kb-empty">
                {t('没有匹配的订单')}
                <button onClick={clear}>{t('清空筛选')}</button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="kb-tabs">
              {stages.map(({ title }, i) => (
                <button key={title} data-stage={i} aria-pressed={selected === i} onClick={() => setTab(i)}>
                  {t(title)} <b>{columns[i].length}</b>
                </button>
              ))}
            </div>
            <div className="kb-board">
              {stages.map(({ title, Icon }, i) => (
                <section key={title} data-stage={i} data-active={selected === i} className="kb-lane">
                  <h3>
                    <Icon size={20} />
                    {t(title)}
                    <b>{columns[i].length}</b>
                  </h3>
                  {columns[i].length ? (
                    columns[i].map(ticket)
                  ) : (
                    <div className="kb-empty">
                      <Icon size={34} strokeWidth={1.4} />
                      {filtered ? t('没有匹配的订单') : t('暂无订单')}
                      {filtered && <button onClick={clear}>{t('清空筛选')}</button>}
                    </div>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </section>
    </AdminPage>
  );
}
