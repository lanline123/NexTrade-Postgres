import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Maximize,
  Minimize,
  Columns3,
  PanelLeft,
  CookingPot,
  History,
  Settings2,
  Search,
  Check,
  Minus,
  Plus,
  BellRing,
  Clock3,
  PackageCheck,
  Boxes,
  X,
  ChevronRight,
  CheckCheck,
  Undo2,
  RefreshCcw,
  Scale,
} from 'lucide-react';
import { Toast, Spin, Button } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import {
  KitchenContext,
  defaults,
  weight,
  description,
  strategies as stages,
  rules,
  policies as overflowLabels,
  auto,
  demand,
  dishes,
  allocations,
  sum,
  type Data,
  type Settings,
  type Line,
  type Plan,
  type Row,
} from './kitchenModel';
import KitchenTickets from './KitchenTickets';
import './kitchen-workspace.css';

const views = [
  ['看板', Columns3],
  ['订单详情', PanelLeft],
  ['菜品模式', CookingPot],
] as const;
type Command = Record<string, unknown>;
type Send = (command: Command) => Promise<void>;
type Close = () => void;
function Food({ line }: { line: Line }) {
  const [broken, set] = useState(false);
  return (
    <div className="food">
      {line.picture && !broken ? (
        <img loading="lazy" src={line.picture} alt="" onError={() => set(true)} />
      ) : (
        <CookingPot />
      )}
    </div>
  );
}
function Step({
  value,
  min = 0,
  max = 999,
  onChange,
  label,
  locked = false,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  label: string;
  locked?: boolean;
}) {
  return (
    <div className="step">
      <button
        aria-label={label + '减少'}
        disabled={locked || value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus />
      </button>
      <input
        disabled={locked}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        aria-label={label}
        value={value || ''}
        placeholder="0"
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(Math.max(0, Math.min(max, Math.floor(+e.target.value || 0))))}
        onBlur={() => {
          if (value < min) onChange(min);
        }}
      />
      <button
        aria-label={label + '增加'}
        disabled={locked || value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus />
      </button>
    </div>
  );
}

function OrderAction({
  data,
  orderId,
  cancel,
  send,
  close,
  settings,
}: {
  data: Data;
  orderId: number;
  cancel: boolean;
  send: Send;
  close: Close;
  settings: Settings;
}) {
  const rows = data.lines.filter((l) => l.active && l.orderId === orderId);
  const [keep, setKeep] = useState(false),
    [reason, setReason] = useState('');
  const [chosen, setChosen] = useState(rows.map((i) => i.itemId));
  if (!rows.length) return <p>订单已更新，请刷新。</p>;
  const redo = !cancel && rows[0].status === 2;
  const qty = sum(rows.filter((i) => i.batch !== false && (!redo || chosen.includes(i.itemId))).map((i) => i.completed));
  return (
    <div className="rollback">
      <div className="line">
        <strong>订单 {rows[0].orderSn}</strong>
        <small>
          {rows[0].status === 2
            ? '已出单'
            : rows.every((i) => i.quantity === i.completed)
              ? '待出单'
              : '制作中'}
        </small>
      </div>
      <p>
        {cancel
          ? rows[0].paidOrder
            ? '将发起整单退款申请，可能自动通过。审核中暂停制作，确认取消后才转存成品。后厨不能撤销退款。'
            : '将取消商城订单，后厨不能撤销。'
          : redo
            ? '勾选需重新制作的菜品，保留制作人及其他菜品的完成状态。'
            : '整单回到待制作，清除制作人和完成进度。'}
      </p>
      {rows.map((i) => (
        <label className="line verify" key={i.itemId}>
          <div>
            {redo && (
              <input
                type="checkbox"
                checked={chosen.includes(i.itemId)}
                onChange={(e) =>
                  setChosen(
                    e.target.checked ? [...chosen, i.itemId] : chosen.filter((id) => id !== i.itemId),
                  )
                }
              />
            )}{' '}
            <b>{i.name}</b>
            <small>{description(i)}</small>
          </div>
          <small>
            {i.worker} · {i.completed}/{i.quantity} 份
          </small>
        </label>
      ))}
      {!!qty && (
        <label className="keep">
          <input
            type="checkbox"
            checked={keep}
            disabled={!settings.stock}
            onChange={(e) => setKeep(e.target.checked)}
          />
          将已做好的 {qty} 份转入成品暂存
        </label>
      )}
      <input
        className="reason"
        placeholder="操作原因（选填）"
        maxLength={70}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="dialogbuttons">
        <button className="outline" onClick={close}>
          返回
        </button>
        <button
          className={'solid ' + (cancel ? 'danger' : '')}
          disabled={redo && !qty}
          onClick={() =>
            send({ kind: cancel ? 'cancelled' : 'back', orderId, keep, reason, selected: chosen })
          }
        >
          {cancel ? '确认取消订单' : '确认退回'}
        </button>
      </div>
    </div>
  );
}

function Report({
  data,
  keyId,
  settings,
  close,
  send,
}: {
  data: Data;
  keyId: number;
  settings: Settings;
  close: Close;
  send: Send;
}) {
  const item = data.lines.find((l) => l.itemId === keyId);
  const list = demand(data, item?.dish || '', settings, item?.batch === false ? keyId : undefined),
    mine = list.find((r) => r.key === keyId),
    others = list.filter((r) => r.key !== keyId);
  const [qty, setQty] = useState(mine?.need || 1),
    [choice, choose] = useState(settings.policy),
    [manual, setManual] = useState<Plan | null>(null);
  if (!mine) return <p>订单进度已变化，请刷新后重试。</p>;
  const first = Math.min(mine.need, qty),
    extra = qty - first,
    ask = extra > 0 && choice === 2;
  const split = manual || auto(others, choice === 0 ? extra : 0),
    shared = sum(Object.values(split)),
    stored = extra - shared;
  const change = (n: number) => {
    setQty(n);
    setManual(null);
  };
  const commit = () =>
    send({
      kind: 'batch',
      itemId: keyId,
      amount: qty,
      lines: allocations(list, { ...split, [keyId]: first }),
    });
  return (
    <div className="report">
      <div className="dishname">
        <Food line={mine} />
        <div>
          <b>{mine.name}</b>
          <small>{description(mine)}</small>
        </div>
      </div>
      <div className="line rptqty">
        <div>
          <b>本次做好</b>
          <small>本单还需 {mine.need} 份</small>
        </div>
        <Step label="本次做好" value={qty} min={1} max={item?.batch === false ? mine.need : undefined} onChange={change} />
      </div>
      {!!mine.grams && (
        <div className="weightnote">
          <Scale />
          {mine.grams} g/份 × {qty} 份 = {weight(mine.grams, qty)}
        </div>
      )}
      <div className="line verify">
        <b>当前订单 #{mine.orderSn.slice(-4)}</b>
        <strong>优先分配 {first} 份</strong>
      </div>
      {extra > 0 && (
        <>
          <div className="line more">
            <b>多出 {extra} 份</b>
            <select
              aria-label="本次超额处理"
              value={choice}
              onChange={(e) => {
                choose(+e.target.value);
                setManual(null);
              }}
            >
              {ask && (
                <option value={2} disabled>
                  请选择处理方式
                </option>
              )}
              <option value={0}>自动分配，剩余暂存</option>
              <option value={1} disabled={!settings.stock}>
                全部暂存
              </option>
            </select>
          </div>
          {ask ? (
            <p>请选择分给其他同规格订单，或全部放入成品暂存。</p>
          ) : (
            <>
              {choice === 0 && (
                <>
                  <div className="line">
                    <small>同规格订单 · {manual ? '手动调整' : stages[settings.strategy]}</small>
                    {manual && (
                      <button className="link" onClick={() => setManual(null)}>
                        恢复自动
                      </button>
                    )}
                  </div>
                  {others.map((r) => (
                    <div className="line verify" key={r.key}>
                      <div title={r.orderSn}>
                        <b>#{r.orderSn.slice(-4)}</b>{' '}
                        <small>
                          还需 {r.need} 份{r.urgent ? ' · 催菜' : r.ready ? ' · 配齐可出单' : ''}
                        </small>
                      </div>
                      <Step
                        label={'分给' + r.orderSn}
                        locked={!settings.edit}
                        value={split[r.key] || 0}
                        max={Math.min(r.need, stored + (split[r.key] || 0))}
                        onChange={(v) => setManual({ ...split, [r.key]: v })}
                      />
                    </div>
                  ))}
                </>
              )}
              <div className="line rptstock">新增暂存 {stored} 份</div>
              {stored > 0 && !settings.stock && <p>暂存已关闭，请减少报数或分配给其他订单。</p>}
            </>
          )}
        </>
      )}
      <div className="dialogbuttons">
        <button className="outline" onClick={close}>
          取消
        </button>
        <button
          className="solid"
          disabled={!qty || ask || (stored > 0 && !settings.stock)}
          onClick={commit}
        >
          确认报数
        </button>
      </div>
    </div>
  );
}

export default function KitchenBoard() {
  const [fullscreen, setFullscreen] = useState(false);
  const ownsFullscreen = useRef(false);
  useEffect(() => {
    const changed = () => {
      if (ownsFullscreen.current && !document.fullscreenElement) {
        ownsFullscreen.current = false;
        setFullscreen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open], .semi-modal') && !ownsFullscreen.current)
        setFullscreen(false);
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      document.removeEventListener('keydown', escape);
      if (ownsFullscreen.current && document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);
  const toggleFullscreen = async () => {
    setFullscreen(!fullscreen);
    if (fullscreen) {
      if (ownsFullscreen.current && document.fullscreenElement) await document.exitFullscreen();
      return;
    }
    // Keep body-mounted dialogs and notifications visible in native fullscreen.
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen();
        ownsFullscreen.current = true;
      } catch {
        // Embedded browsers may only support filling the current viewport.
      }
    }
  };
  const [data, setData] = useState<Data>(),
    [shop, setShop] = useState<number>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [version, refreshTickets] = useState(0),
    [view, setView] = useState(() => {
      try {
        return Math.max(
          0,
          ['board', 'detail', 'dish'].indexOf(localStorage.getItem('kitchen-view') || 'board'),
        );
      } catch {
        return 0;
      }
    });
  const [modal, setModal] = useState(''),
    [target, setTargetId] = useState(0),
    [chosen, setDish] = useState(''),
    [source, setSource] = useState(0),
    [count, setCount] = useState(10),
    [manual, setManual] = useState<Plan | null>(null),
    [query, setQuery] = useState(''),
    [amt, setAmount] = useState(1),
    [station, setStation] = useState('全部档口');
  const [draft, setDraft] = useState<Settings>(defaults),
    [mode, setStrategy] = useState<number>(),
    [grams, setGrams] = useState<number | string>('');
  const serial = useRef(0),
    locked = useRef(false),
    dial = useRef<HTMLDialogElement>(null);
  const load = useCallback(async (shopId?: number) => {
    const id = ++serial.current;
    try {
      const next = await apiGet<Data>('/order/kitchen/workspace', { shopId });
      if (id !== serial.current) return;
      setData(next);
      if (next.settings.auto === false) setManual((current) => current ?? {});
      setError('');
      setShop(next.shopId);
    } catch (e) {
      if (id === serial.current) setError(e instanceof Error ? e.message : '加载后厨数据失败');
    }
  }, []);
  useEffect(() => {
    void load();
    return () => {
      serial.current++;
    };
  }, [load]);
  useEffect(() => {
    if (modal) {
      serial.current++;
      dial.current?.showModal();
    }
  }, [modal]);
  useEffect(() => {
    if (view !== 2 || modal || manual || busy) return;
    const t = window.setInterval(() => void load(shop), 30000);
    return () => window.clearInterval(t);
  }, [view, shop, modal, manual, busy, load]);
  function switchMode(next: number) {
    setView(next);
    resetPlan();
    try {
      localStorage.setItem('kitchen-view', ['board', 'detail', 'dish'][next]);
    } catch {}
  }
  function close() {
    if (!locked.current) setModal('');
  }
  const settings = { ...defaults, ...data?.settings },
    strategy = mode ?? settings.strategy;
  const menu = data ? dishes(data) : [],
    id = menu.find((x) => x.dish === chosen) ?? menu[0];
  const stockOf = (line: Line) => data?.inventory[line.dish]?.amount || 0;
  const rows = data && id ? demand(data, id.dish, { ...settings, strategy }) : [];
  const total = sum(rows.map((r) => r.need)),
    stock = id ? stockOf(id) : 0,
    amount = source ? stock : count;
  const plan = manual ?? auto(rows, amount),
    used = sum(rows.map((r) => plan[r.key] || 0)),
    left = amount - used,
    ready = rows.filter((r) => r.ready && plan[r.key] === r.need).length;
  const blocked =
    busy || !amount || left < 0 || (source && !used) || (!source && !settings.stock && left > 0);
  const open = (s: string) => {
    setAmount(1);
    setDraft(settings);
    setModal(s);
  };
  function allocate(key: number, n: number) {
    setManual({ ...plan, [key]: n });
  }
  function resetPlan() {
    setManual(settings.auto ? null : {});
  }
  function select(line: Line, src = 0) {
    setDish(line.dish);
    setSource(src);
    setCount(10);
    resetPlan();
    setModal('');
  }
  function resize(n: number) {
    setCount(n);
    if (manual && n < used) {
      let a = n,
        cut: Plan = {};
      for (const r of rows) {
        cut[r.key] = Math.min(a, plan[r.key] || 0);
        a -= cut[r.key];
      }
      setManual(cut);
    }
  }
  async function send(command: Command) {
    if (locked.current || !data) return;
    locked.current = true;
    setBusy(true);
    serial.current++;
    let cancelled = false;
    try {
      if (command.kind === 'cancelled') {
        if (typeof command.orderId !== 'number' || !active.canCancel(command.orderId)) throw new Error('混合订单请在订单管理中处理');
        if (data.lines.some((l) => l.orderId === command.orderId && l.paidOrder)) {
          const result = await apiPost<{ aftersaleId: number }>('/order/order/cancelOrderByAdmin', {
            orderId: command.orderId,
            description: command.reason,
          });
          command.aftersaleId = result.aftersaleId;
        } else
          await apiPost('/order/order/cancelOrder', { id: command.orderId, description: command.reason });
        cancelled = true;
      }
      if (command.kind === 'recipe') {
        await apiPost('/order/kitchen/saveRecipes', {
          productId: id.productId,
          rows: [{ skuId: id.skuId, grams: Number(grams) || null, station: id.skuId ? '' : id.station }],
        });
      } else
        await apiPost('/order/kitchen/operate', {
          ...command,
          shopId: data.shopId,
          revision: data.revision,
        });
      Toast.success(command.aftersaleId ? '取消申请已提交，请在售后管理查看审核结果' : '操作成功');
      if (command.kind === 'settings') {
        setStrategy(undefined);
        setManual(draft.auto ? null : {});
      } else resetPlan();
      setSource(0);
    } catch (e) {
      Toast.error({
        content:
          (cancelled ? '订单取消请求已提交，成品暂存未确认，请核对记录。' : '') +
          (e instanceof Error ? e.message : '操作失败'),
      });
      setManual(null);
    } finally {
      setModal('');
      await load(data.shopId);
      refreshTickets((v) => v + 1);
      locked.current = false;
      setBusy(false);
    }
  }
  const commit = () =>
    !blocked &&
    send({ kind: source ? 'reserve' : 'batch', itemId: id.itemId, amount, lines: allocations(rows, plan) });
  const adjust = () =>
    send({
      kind: 'adjust',
      itemId: id.itemId,
      amount: modal === '增加暂存' ? amt : modal === '清空暂存' ? -stock : -amt,
    });
  const options = [
    ['auto', '出品时自动分配'],
    ['confirm', '提交前再次确认'],
    ['stock', '多余成品自动暂存'],
    ['match', '新订单自动匹配暂存'],
    ['edit', '允许手动调整'],
    ['undo', '允许撤销上次操作'],
    ['ship', '配齐后自动出单'],
  ] as const;
  if (error)
    return (
      <div role="alert">
        {error} <Button onClick={() => load(shop)}>重试</Button>
      </div>
    );
  if (!data) return <Spin />;
  const needs = new Map<string, number>();
  for (const l of data.lines) {
    if (l.batch !== false && l.active && l.status !== 2) needs.set(l.dish, (needs.get(l.dish) || 0) + l.quantity - l.completed);
  }
  const filtered = menu.filter(
    (l) =>
      (station === '全部档口' || l.station === station) &&
      [l.name, description(l), l.station].join('').includes(query.trim()),
  );
  const active = {
    canCancel: (orderId: number) => data.lines.some((l) => l.orderId === orderId && l.active && !l.mixed),
    shopId: data.shopId,
    detail: view === 1,
    switchView: (v: boolean) => switchMode(v ? 1 : 0),
    version,
    sync: () => {
      if (!locked.current && !modal) void load(data.shopId);
    },
    report: (item: number) => {
      setTargetId(item);
      setModal('完成报数');
    },
    command: (order: number, cancel: boolean) => {
      setTargetId(order);
      setModal(
        cancel
          ? '取消订单'
          : data.lines.some((l) => l.orderId === order && l.status === 2)
            ? '退回制作中'
            : '退回待制作',
      );
    },
  };
  const viewTabs = (
    <div className="views">
      {views.map(([label, Icon], i) => (
        <button key={i} aria-pressed={i === view} onClick={() => switchMode(i)}>
          <Icon />
          {label}
        </button>
      ))}
    </div>
  );
  const actions = (
    <div className="tools">
      {data.shops.length > 1 && (
        <select
          value={data.shopId}
          aria-label="店铺"
          onChange={(e) => {
            setData(undefined);
            setDish('');
            setManual(null);
            setSource(0);
            setStrategy(undefined);
            setStation('全部档口');
            setShop(+e.target.value);
            void load(+e.target.value);
          }}
        >
          {data.shops.map((n) => (
            <option key={n} value={n}>
              {n ? '店铺 ' + n : '平台自营'}
            </option>
          ))}
        </select>
      )}
      <button onClick={() => open('出品记录')} title="出品记录">
        <History />
        <span>出品记录</span>
      </button>
      <button onClick={() => open('分配设置')} title="分配设置">
        <Settings2 />
        <span>分配设置</span>
      </button>
      {view === 2 && (
        <button
          aria-label="刷新"
          onClick={() => {
            setManual(null);
            void load(data.shopId);
          }}
        >
          <RefreshCcw />
        </button>
      )}
      <button
        onClick={toggleFullscreen}
        title={fullscreen ? '退出全屏' : '全屏'}
        aria-label={fullscreen ? '退出全屏' : '全屏'}
        aria-pressed={fullscreen}
      >
        {fullscreen ? <Minimize /> : <Maximize />}
      </button>
    </div>
  );
  return (
    <div className={fullscreen ? 'kitchen-live is-fullscreen' : 'kitchen-live'} aria-busy={busy}>
      {view === 2 && <div className="mast">{viewTabs}{actions}</div>}
      {view !== 2 ? (
        <KitchenContext.Provider value={active}>
          <KitchenTickets key={data.shopId} viewTabs={viewTabs} actions={actions} />
        </KitchenContext.Provider>
      ) : !id ? (
        <div className="nothing">暂无可批量制作的菜品或暂存成品</div>
      ) : (
        <div className="split">
          <aside className="library">
            <div className="libhead">
              <div className="line">
                <h2>
                  菜品库 <em>{menu.length}</em>
                </h2>
                <select aria-label="档口" value={station} onChange={(e) => setStation(e.target.value)}>
                  {Array.from(new Set(['全部档口', ...menu.map((l) => l.station).filter(Boolean)])).map(
                    (x) => (
                      <option key={x}>{x}</option>
                    ),
                  )}
                </select>
              </div>
              <label className="finder">
                <Search />
                <input
                  placeholder="搜索菜品或规格"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button onClick={() => setQuery('')}>
                    <X />
                  </button>
                )}
              </label>
            </div>
            <div className="librarylist">
              {filtered.map((i) => (
                <button
                  key={i.dish}
                  className="entry"
                  aria-pressed={i.dish === id.dish}
                  onClick={() => select(i)}
                >
                  <Food line={i} />
                  <div>
                    <b>{i.name}</b>
                    <small>{description(i)}</small>
                    <div className="metrics">
                      <span>
                        待分配 <strong>{needs.get(i.dish) || 0}</strong>
                      </span>
                      <span>
                        暂存 <strong>{stockOf(i)}</strong>
                      </span>
                    </div>
                  </div>
                  <ChevronRight />
                </button>
              ))}
              {!filtered.length && <p>未找到匹配菜品</p>}
            </div>
            <button className="stocklink" onClick={() => open('成品暂存')}>
              <Boxes />
              成品暂存 <em>{sum(menu.map(stockOf))} 份</em>
              <ChevronRight />
            </button>
          </aside>
          <div className="workspace">
            <div className="dishhead line">
              <div className="dishname">
                <Food line={id} />
                <div>
                  <h1>{id.name}</h1>
                  <small>
                    {[description(id), id.station, id.grams ? id.grams + ' g/份' : '未设净重']
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
              </div>
              <button
                className="outline"
                onClick={() => {
                  setGrams(id.grams || '');
                  setModal('菜品净重');
                }}
              >
                <Scale />
                菜品净重
              </button>
            </div>
            <div className="batchbox">
              <div className="qty">
                <div className="source">
                  <button
                    aria-pressed={!source}
                    onClick={() => {
                      setSource(0);
                      resetPlan();
                    }}
                  >
                    本次出品
                  </button>
                  <button
                    aria-pressed={!!source}
                    disabled={!stock}
                    onClick={() => {
                      setSource(1);
                      resetPlan();
                    }}
                  >
                    使用暂存 ({stock})
                  </button>
                </div>
                {!source ? (
                  <div className="flex">
                    <Step label="出品数量" value={count} min={1} onChange={resize} />份
                  </div>
                ) : (
                  <div className="flex">
                    <strong>{stock} 份可分配</strong>
                    <button className="link" onClick={() => setModal('成品暂存')}>
                      管理暂存
                    </button>
                  </div>
                )}
              </div>
              <div className="figures">
                {[
                  ['订单需求', total],
                  ['已分配', used],
                  [source ? '剩余暂存' : '将暂存', left],
                ].map(([l, n]) => (
                  <div key={String(l)}>
                    <small>{l}</small>
                    <div>
                      <strong>{n}</strong> 份
                    </div>
                    <small>{weight(id.grams, Number(n))}</small>
                  </div>
                ))}
              </div>
            </div>
            <div className="line distribution">
              <h2>
                订单分配 <em>{rows.length}</em>
              </h2>
              <div className="actions">
                <div className="seg">
                  <button aria-pressed={!manual} onClick={() => setManual(null)}>
                    自动分配
                  </button>
                  <button
                    disabled={!settings.edit}
                    aria-pressed={!!manual}
                    onClick={() => {
                      if (!manual) setManual({});
                    }}
                  >
                    手动分配
                  </button>
                </div>
                {manual ? (
                  <button className="link" onClick={() => setManual(null)}>
                    <RefreshCcw />
                    重新自动分配
                  </button>
                ) : (
                  <select
                    aria-label="分配策略"
                    value={strategy}
                    onChange={(e) => setStrategy(+e.target.value)}
                  >
                    {stages.map((s, i) => (
                      <option value={i} key={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <div className="orders">
              <div className="tr th">
                <span>订单号</span>
                <span>等待时长</span>
                <span>订单情况</span>
                <span>需求</span>
                <span>本次分配</span>
              </div>
              {rows.map(({ key, need, mins, urgent, ready, orderSn }) => {
                let n = plan[key] || 0;
                return (
                  <div className="tr" key={key}>
                    <b title={orderSn}>#{orderSn.slice(-4)}</b>
                    <span className={'minutes ' + (mins >= 20 ? 'hot' : '')}>
                      <Clock3 />
                      {mins} 分钟
                    </span>
                    <span>
                      {urgent ? (
                        <mark className="urge">
                          <BellRing />
                          已催菜
                        </mark>
                      ) : ready ? (
                        <mark>
                          <PackageCheck />
                          配齐可出单
                        </mark>
                      ) : (
                        <small>常规订单</small>
                      )}
                    </span>
                    <span>{need} 份</span>
                    <div className="allocate">
                      {settings.edit && (
                        <button
                          onClick={() => allocate(key, n === need ? 0 : Math.min(need, left + n))}
                          disabled={n !== need && !left}
                          className="link"
                        >
                          {n === need ? '清零' : '填满'}
                        </button>
                      )}
                      <Step
                        locked={!settings.edit}
                        label={'订单' + key}
                        value={n}
                        max={Math.min(need, left + n)}
                        onChange={(v) => settings.edit && allocate(key, v)}
                      />
                    </div>
                  </div>
                );
              })}
              {!rows.length && (
                <div className="nothing">
                  <CheckCheck />
                  当前菜品已全部配齐，可将新出品暂存。
                </div>
              )}
            </div>
            <div className="summary">
              <div>
                <div className="flex">
                  <b>
                    已分配 {used} / {amount} 份
                  </b>
                  <span>·</span>
                  <span>{ready} 单可出单</span>
                </div>
                <small>
                  {blocked && !settings.stock && left
                    ? '暂存已关闭，请减少本次出品数量'
                    : source
                      ? '未分配的份数将保留在暂存区'
                      : left
                        ? '剩余 ' + left + ' 份将自动放入成品暂存'
                        : manual
                          ? '可调整各订单份数，或重新自动分配'
                          : '直接调整任一订单的份数，即可转为手动分配'}
                </small>
              </div>
              <div className="flex">
                {manual && (
                  <button className="outline" onClick={() => setManual({})}>
                    全部清零
                  </button>
                )}
                <button
                  className="solid"
                  disabled={blocked}
                  onClick={() => (settings.confirm ? setModal('确认分配') : commit())}
                >
                  <Check />
                  {source ? '确认分配' : used ? '确认出品' : '全部暂存'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {modal && (
        <dialog
          ref={dial}
          onCancel={close}
          onClick={(e) => {
            if (e.target === dial.current) close();
          }}
        >
          <div className="dialogbody">
            <div className="line">
              <h2>{modal}</h2>
              <button aria-label="关闭" onClick={close}>
                <X />
              </button>
            </div>
            {modal === '取消订单' || modal === '退回待制作' || modal === '退回制作中' ? (
              <OrderAction
                data={data}
                orderId={target}
                cancel={modal === '取消订单'}
                send={send}
                settings={settings}
                close={close}
              />
            ) : modal === '完成报数' ? (
              <Report data={data} keyId={target} settings={settings} close={close} send={send} />
            ) : modal === '分配设置' ? (
              <>
                <p>订单超额报数</p>
                <select
                  aria-label="订单超额报数"
                  value={draft.policy}
                  onChange={(e) => setDraft({ ...draft, policy: +e.target.value })}
                >
                  {overflowLabels.map((s, i) => (
                    <option key={s} disabled={i === 1 && !draft.stock} value={i}>
                      {s}
                    </option>
                  ))}
                </select>
                <p>分配策略</p>
                <select
                  value={draft.strategy}
                  onChange={(e) => setDraft({ ...draft, strategy: +e.target.value })}
                >
                  {stages.map((s, i) => (
                    <option value={i} key={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <p>
                  {
                    [
                      '优先已催菜，其次配齐整单，再按等待时间分配。',
                      '按付款时间先后分配。',
                      '已催菜优先，同组按等待时间分配。',
                      '优先满足只差本菜品的订单。',
                      '使用上下箭头调整规则先后。',
                    ][draft.strategy]
                  }
                </p>
                {draft.strategy === 4 &&
                  draft.priority.map((k, i) => (
                    <div key={k} className="line setting">
                      {i + 1}. {rules[k]}
                      <div>
                        {[-1, 1].map((n) => (
                          <button
                            key={n}
                            disabled={draft.priority[i + n] === undefined}
                            onClick={() => {
                              const a = [...draft.priority];
                              [a[i], a[i + n]] = [a[i + n], a[i]];
                              setDraft({ ...draft, priority: a });
                            }}
                          >
                            {n < 0 ? '↑' : '↓'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                {options.map(([k, label]) => (
                  <button
                    key={k}
                    className="line setting"
                    role="switch"
                    aria-checked={draft[k]}
                    onClick={() => {
                      const next = { ...draft, [k]: !draft[k] };
                      if (k === 'edit' && !next.edit) next.auto = true;
                      if (k === 'auto' && !next.auto) next.edit = true;
                      if (!next.stock && next.policy === 1) next.policy = 0;
                      setDraft(next);
                    }}
                  >
                    {label}
                    <i />
                  </button>
                ))}
                <button className="solid full" onClick={() => send({ kind: 'settings', settings: draft })}>
                  保存设置
                </button>
              </>
            ) : modal === '成品暂存' ? (
              <>
                <p>合计 {sum(menu.map(stockOf))} 份 · 按规格及备注分别存放</p>
                {menu.map((i) => (
                  <div className="stockrow" key={i.dish}>
                    <div className="line">
                      <div>
                        <b>{i.name}</b>
                        <small>{description(i)}</small>
                      </div>
                      <b>
                        {stockOf(i)} 份 · {weight(i.grams, stockOf(i))}
                      </b>
                    </div>
                    <div className="flex">
                      {['增加暂存', '减少暂存', '清空暂存', '分配'].map((l, j) => (
                        <button
                          className={j === 3 ? 'link' : 'outline'}
                          key={j}
                          disabled={j > 0 ? !stockOf(i) : !settings.stock}
                          onClick={() => {
                            select(i, j === 3 ? 1 : 0);
                            if (j === 3) switchMode(2);
                            else open(l);
                          }}
                        >
                          {l.slice(0, 2)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            ) : modal === '出品记录' ? (
              <>
                {!data.logs.length && <p>暂无记录</p>}
                {data.logs[0]?.undoable && settings.undo && (
                  <button className="outline" onClick={() => send({ kind: 'undo' })}>
                    <Undo2 />
                    撤销上次操作
                  </button>
                )}
                {data.logs.map((log, idx) => (
                  <div key={idx} className="stockrow">
                    <small>
                      {new Date(log.time).toLocaleString()} · {log.worker}
                    </small>
                    {log.text}
                  </div>
                ))}
              </>
            ) : (
              id && (
                <>
                  <div className="stockrow">
                    <b>{id.name}</b>
                    <small>{description(id)}</small>
                    {modal === '菜品净重' ? (
                      <>
                        <p>当前规格的每份净重，不含包装，不影响物流重量。</p>
                        <label className="weightinput">
                          <input
                            type="number"
                            value={grams}
                            min={1}
                            max={99999}
                            onChange={(e) => setGrams(e.target.value)}
                          />
                          克 / 份
                        </label>
                      </>
                    ) : modal === '确认分配' ? (
                      <>
                        <p>
                          {source ? '使用暂存' : '本次出品'} {amount} 份 · 分配 {used} 份 ·{' '}
                          {source ? '剩余' : '新增'}暂存 {left} 份
                        </p>
                        {rows
                          .filter((r) => plan[r.key])
                          .map((r) => (
                            <div key={r.key} className="line verify">
                              {r.orderSn}
                              <strong>{plan[r.key]} 份</strong>
                            </div>
                          ))}
                      </>
                    ) : modal === '清空暂存' ? (
                      <p>确定清空此规格的 {stock} 份暂存成品？</p>
                    ) : (
                      <>
                        <p>当前暂存 {stock} 份</p>
                        <Step
                          value={amt}
                          label="数量"
                          min={1}
                          max={modal === '减少暂存' ? stock : 999}
                          onChange={setAmount}
                        />
                      </>
                    )}
                  </div>
                  <div className="dialogbuttons">
                    <button className="outline" onClick={close}>
                      取消
                    </button>
                    <button
                      className="solid"
                      disabled={
                        busy ||
                        !amt ||
                        (modal === '菜品净重' &&
                          grams !== '' &&
                          (!Number.isInteger(+grams) || +grams < 1 || +grams > 99999))
                      }
                      onClick={() =>
                        modal === '菜品净重'
                          ? send({ kind: 'recipe' })
                          : modal === '确认分配'
                            ? commit()
                            : adjust()
                      }
                    >
                      {modal === '确认分配' ? '确认提交' : '确定'}
                    </button>
                  </div>
                </>
              )
            )}
          </div>
        </dialog>
      )}
    </div>
  );
}
