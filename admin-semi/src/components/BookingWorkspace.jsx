import { useState, useRef, useEffect } from 'react';
import { Check, Smartphone, Search } from 'lucide-react';
import {
  CalendarDays,
  Clock3,
  Plus,
  Trash2,
  ArrowRight,
  Maximize2,
  X,
  CalendarCheck2,
  Sun,
  Sunset,
  Sunrise,
  MapPin,
  Camera,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  LockKeyhole,
} from 'lucide-react';
const mins = (s) => (s ? +s.slice(0, 2) * 60 + +s.slice(3) : NaN),
  fmt = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
function issue(v) {
  if (!v.slots.length) return '请添加预约时段';
  if (v.slots.length > 10) return '最多 10 个时段';
  for (const [i, [a, b]] of v.slots.entries()) {
    if (!a || !b || a >= b) return '第 ' + (i + 1) + ' 段结束时间应晚于开始时间';
    if (i && a < v.slots[i - 1][1]) return '第 ' + (i + 1) + ' 段时间重叠或未按先后排列';
  }
  return '';
}
const iconsB = [Clock3, CalendarDays, CalendarCheck2];
export function Agenda({ v, patch, choose, picked, presets, reload, notice }) {
  const list = v.slots,
    [history, undo] = useState(null),
    [auto, make] = useState(false),
    [params, config] = useState(['09:00', '18:00', 60, 15, true]),
    [search, query] = useState(''),
    [looking, look] = useState(false);
  const err = issue(v),
    set = (slots) => {
      undo(list);
      patch({ slots });
      choose('');
    };
  const [draft, show] = useState(null),
    openTime = (idx, side = 0) => {
      const start = mins(list.at(-1)?.[1] || '09:00'),
        pair =
          idx < 0
            ? params.slice(0, 2)
            : list[idx] || [fmt(Math.min(start, 1379)), fmt(Math.min(start + 60, 1439))];
      show({ idx, side, start: mins(pair[0]), end: mins(pair[1]) });
    };
  const apply = (pair) => {
    if (draft.idx < 0) config([...pair, ...params.slice(2)]);
    else {
      set(
        [...list.filter((_, i) => i !== draft.idx), pair].sort((a, b) => a[0].localeCompare(b[0])),
      );
      choose(pair[0]);
    }
    show(null);
  };
  const earliest = Math.min(480, ...list.map((x) => mins(x[0])).filter(Number.isFinite)),
    latest = Math.max(1200, ...list.map((x) => mins(x[1])).filter(Number.isFinite)),
    span = latest - earliest;
  const label = (i) => ['开始时间', '结束时间', '每段时长', '间隔时间'][i];
  const [a, b, len, gap, rest] = params,
    generated = [];
  for (let t = mins(a); t + len <= mins(b); ) {
    if (rest && t < 840 && t + len > 720) {
      t = 840;
      continue;
    }
    generated.push([fmt(t), fmt(t + len)]);
    t += len + gap;
  }
  return (
    <div className="pcx book">
      <div className="pline intro">
        <span>选择预约规则，再设置每天开放预约的时段。</span>
        <button
          onClick={() => {
            look(!looking);
            query('');
          }}
        >
          <Search size={14} />
          {looking ? '收起搜索' : '搜索模板'}
        </button>
      </div>
      {looking && (
        <input
          autoFocus
          placeholder="搜索模板名称或规则"
          value={search}
          onChange={(e) => query(e.target.value)}
        />
      )}
      {notice && (
        <div className="berr">
          {notice} <button onClick={reload}>刷新</button>
        </div>
      )}
      <div className="btemps">
        {presets.map(([n, d, h, days], i) => {
          const I = iconsB[presets[i][4]] || CalendarDays;
          return (n + d).includes(search.trim()) ? (
            <button
              key={i}
              aria-pressed={i === v.tpl}
              onClick={() => {
                patch({ tpl: i });
                choose('');
              }}
            >
              <div>
                <I size={19} />
                <b>{n}</b>
                <i>{v.tpl === i && <Check size={12} />}</i>
              </div>
              <small>{d}</small>
              <span>可约未来 {days} 天</span>
            </button>
          ) : null;
        })}
        {presets.length > 0 && !presets.some((x) => x.join('').includes(search.trim())) && (
          <span>没有找到模板</span>
        )}
      </div>
      <div className="pline pttl">
        <b>
          每日预约时段 <em>{list.length} / 10</em>
        </b>
        <button onClick={() => make(!auto)}>
          <Clock3 size={15} />
          {auto ? '收起生成器' : '批量生成时段'}
        </button>
      </div>
      {auto && (
        <div className="gen">
          {params.slice(0, 4).map((x, i) => (
            <label key={i}>
              {label(i)}
              {i < 2 ? (
                <button className="ntBatch" onClick={() => openTime(-1, i)}>
                  {x} <Clock3 size={15} />
                </button>
              ) : (
                <select
                  value={x}
                  onChange={(e) => config(params.map((v, j) => (j === i ? +e.target.value : v)))}
                >
                  {(i === 2 ? [15, 30, 45, 60, 90, 120] : [0, 10, 15, 20, 30, 60]).map((n) => (
                    <option key={n} value={n}>
                      {n} 分钟
                    </option>
                  ))}
                </select>
              )}
            </label>
          ))}
          <div className="pline">
            <label>
              <input
                type="checkbox"
                checked={rest}
                onChange={() => config([...params.slice(0, 4), !rest])}
              />{' '}
              跳过 12:00 – 14:00
            </label>
            <button
              disabled={!generated.length || generated.length > 10}
              onClick={() => {
                set(generated);
                make(false);
              }}
            >
              {!generated.length
                ? '请检查时间'
                : generated.length > 10
                  ? '超过 10 段，请延长时长'
                  : '替换为 ' + generated.length + ' 个时段'}
            </button>
          </div>
        </div>
      )}
      <div className="bscale">
        <div>
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{fmt(Math.round(earliest + (span * i) / 6))}</span>
          ))}
        </div>
        <div className="btrack">
          {list.map(([a, b], i) =>
            a && b && b > a ? (
              <button
                key={i}
                title={a + ' – ' + b}
                data-on={picked === a}
                style={{
                  left: ((mins(a) - earliest) / span) * 100 + '%',
                  width: ((mins(b) - mins(a)) / span) * 100 + '%',
                }}
                onClick={() => {
                  choose(a);
                  openTime(i);
                }}
              >
                {mins(b) - mins(a) >= 35 ? i + 1 : ''}
              </button>
            ) : null,
          )}
        </div>
      </div>
      {err && (
        <div className="berr" role="alert">
          {err}
        </div>
      )}
      {draft && <TimePanel {...{ draft, list, apply }} close={() => show(null)} />}
      <div className="brows">
        {list.map(([a, b], i) => {
          const I = a < '12:00' ? Sunrise : a < '17:00' ? Sun : Sunset;
          return (
            <div className="brow" key={i} data-on={!!a && picked === a} onClick={() => choose(a)}>
              <b>
                <I size={17} />
                {a < '12:00' ? '上午' : a < '17:00' ? '下午' : '傍晚'} {('0' + (i + 1)).slice(-2)}
              </b>
              <div className="ntRange">
                {[a, b].map((x, j) => (
                  <button
                    key={j}
                    aria-label={(j ? '结束时间 ' : '开始时间 ') + (i + 1)}
                    onClick={() => openTime(i, j)}
                  >
                    {x}
                    <ChevronRight size={13} />
                  </button>
                ))}
                <ArrowRight size={14} />
              </div>
              <small>{b > a && a ? mins(b) - mins(a) + ' 分钟' : '待调整'}</small>
              <button
                aria-label={'删除时段 ' + (i + 1)}
                onClick={(e) => {
                  e.stopPropagation();
                  set(list.filter((_, k) => k !== i));
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="pline bbottom">
        <button disabled={list.length === 10} onClick={() => openTime(list.length)}>
          <Plus size={16} />
          添加时段
        </button>
        {history ? (
          <button
            onClick={() => {
              patch({ slots: history });
              undo(null);
              choose('');
            }}
          >
            <RotateCcw size={14} />
            撤销上次修改
          </button>
        ) : (
          <span>点击时间轴或时间数字即可编辑</span>
        )}
      </div>
    </div>
  );
}
export function BookingBuyer({ v, picked, choose, expanded, setExpanded, presets }) {
  const [date, day] = useState(0),
    [offset, page] = useState(0),
    [confirm, done] = useState(false),
    [now] = useState(() => new Date()),
    tpl = presets[v.tpl] || ['未选择模板', '请先选择预约模板', 0, 1],
    count = tpl[3],
    cur = date < count ? date : 0;
  const dt = (i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i),
    stamp = (i) => dt(i).getMonth() + 1 + '月' + dt(i).getDate() + '日';
  const ok = (a) =>
    v.tpl >= 0 && dt(cur).getTime() + mins(a) * 60000 >= now.getTime() + tpl[2] * 3600000;
  const slot = v.slots.find((x) => x[0] === picked && ok(picked));
  useEffect(() => {
    done(false);
  }, [JSON.stringify(v.slots), cur, picked]);
  useEffect(() => {
    page(0);
    day(0);
  }, [v.tpl]);
  return (
    <aside className={'pbuy' + (expanded ? ' big' : '')}>
      <div className="pbar">
        <b>
          <Smartphone size={16} />
          买家预览
        </b>
        <span>{v.productType === 5 ? '到店预约' : '上门预约'}</span>
        <button aria-label="切换预览" onClick={() => setExpanded(!expanded)}>
          {expanded ? <X size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
      <div className="pdevice">
        <div className="pview bv">
          <div className="bhero">
            <span>
              <Camera size={37} />
            </span>
            <div>
              <small>{v.productType === 5 ? '到店服务' : '上门服务'}</small>
              <h3>{v.productName}</h3>
              <b>¥{v.productPrice}</b>
            </div>
          </div>
          <div className="bstore">
            <MapPin size={16} />
            {tpl[0]}
          </div>
          <div className="bdates">
            <div className="pline">
              <b>选择预约日期</b>
              <span>{tpl[1]}</span>
            </div>
            <div className="bweek">
              <button
                disabled={!offset}
                aria-label="上一组日期"
                onClick={() => page(Math.max(0, offset - 5))}
              >
                <ChevronLeft size={15} />
              </button>
              {Array.from({ length: Math.min(count - offset, 5) }, (_, k) => {
                const i = offset + k;
                return (
                  <button
                    key={i}
                    aria-pressed={cur === i}
                    onClick={() => {
                      day(i);
                      choose('');
                    }}
                  >
                    <small>
                      {i < 2 ? ['今天', '明天'][i] : '周' + '日一二三四五六'[dt(i).getDay()]}
                    </small>
                    {dt(i).getDate()}
                  </button>
                );
              })}
              <button
                disabled={offset + 5 >= count}
                aria-label="下一组日期"
                onClick={() => page(offset + 5)}
              >
                <ChevronRight size={15} />
              </button>
            </div>
            <div className="pline">
              <b>选择预约时段</b>
              <span>{stamp(cur)}</span>
            </div>
            {issue(v) ? (
              <p>商家正在调整预约时段</p>
            ) : (
              <div className="bslots">
                {v.slots.map(([a, b], i) => (
                  <button
                    key={i}
                    disabled={!ok(a)}
                    aria-pressed={!!slot && picked === a}
                    onClick={() => choose(a)}
                  >
                    {a} – {b}
                    <small>{!ok(a) ? '不可预约' : picked === a ? '已选择' : '可预约'}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="bconfirm">
            <small>
              {slot && !issue(v) ? stamp(cur) + '　' + slot.join(' – ') : '请先选择到店时段'}
            </small>
            <button
              className="primary"
              disabled={!slot || !!issue(v)}
              onClick={() => done(!confirm)}
            >
              {confirm ? '已模拟预约 · 点击取消' : '确认预约'}
            </button>
          </div>
        </div>
      </div>
      <div className="pfoot">预约预览 · 不会产生实际订单</div>
    </aside>
  );
}

function TimePanel({ draft, list, close, apply }) {
  const { idx, start, end, side } = draft,
    box = useRef(null),
    [pair, pairTo] = useState([start, end]),
    [part, pick] = useState(side),
    [raw, type] = useState(''),
    [typing, focus] = useState(false);
  const [s, e] = pair,
    d = e - s,
    other = idx < 0 ? [] : list.filter((_, i) => i !== idx),
    hit = other.find(([a, b]) => mins(a) < e && mins(b) > s);
  const err =
    typing && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(raw)
      ? '请输入 00:00 至 23:59 的时间'
      : s >= e
        ? '结束时间应晚于开始时间'
        : e > 1439
          ? '结束时间不能跨天'
          : hit
            ? '与 ' + hit.join(' – ') + ' 重叠'
            : '';
  useEffect(() => {
    const el = box.current;
    el.showModal();
    return () => el.close();
  }, []);
  const change = (x, n = part) => {
    if (n) pairTo([s, x]);
    else pairTo([x, idx < 0 ? e : Math.min(1439, x + (d > 0 ? d : 60))]);
  };
  const t = pair[part],
    finish = () => {
      if (!err) apply(pair.map(fmt));
    };
  return (
    <dialog
      ref={box}
      aria-label="设置预约时间"
      className="ntDlg timeDlg"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={close}
      onClick={(ev) => {
        if (ev.target === box.current) close();
      }}
    >
      <div className="ntInside">
        <div className="ntHead">
          <strong>
            {idx < 0
              ? '批量生成范围'
              : idx === list.length
                ? '添加时段'
                : '编辑时段 ' + String(idx + 1).padStart(2, '0')}
          </strong>
          <button aria-label="关闭" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <div className="ntPair">
          {pair.map((x, i) => (
            <div key={i} data-active={part === i} onClick={() => pick(i)}>
              <label htmlFor={'nt' + i}>{i ? '结束时间' : '开始时间'}</label>
              <input
                id={'nt' + i}
                aria-label={i ? '结束时间' : '开始时间'}
                inputMode="numeric"
                value={typing && part === i ? raw : fmt(x)}
                onFocus={(ev) => {
                  pick(i);
                  type(fmt(x));
                  focus(true);
                  ev.target.select();
                }}
                onBlur={() => focus(false)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') {
                    ev.preventDefault();
                    if (!err) ev.target.blur();
                  }
                  if (['ArrowUp', 'ArrowDown'].includes(ev.key)) {
                    ev.preventDefault();
                    const m = Math.max(0, Math.min(1439, x + (ev.key === 'ArrowUp' ? 5 : -5)));
                    type(fmt(m));
                    change(m, i);
                  }
                }}
                onChange={(ev) => {
                  let r = ev.target.value.replace(/[^\d:]/g, '').slice(0, 5);
                  if (!r.includes(':') && r.length >= 3) r = r.slice(0, 2) + ':' + r.slice(2, 4);
                  type(r);
                  if (/^([01]?\d|2[0-3]):[0-5]\d$/.test(r)) change(mins(r.padStart(5, '0')), i);
                }}
              />
              <Clock3 size={17} />
            </div>
          ))}
          <ArrowRight size={17} />
        </div>
        <div className="ntLabel">
          <strong>小时</strong>
          <span>
            {part ? '选择结束时间' : idx < 0 ? '选择营业开始时间' : '调整开始时间会保留时长'}
          </span>
        </div>
        {[24, 12].map((count, j) => (
          <div key={j}>
            {!!j && (
              <div className="ntLabel">
                <strong>分钟</strong>
                <span>可直接输入精确时间</span>
              </div>
            )}
            <div className="ntGrid">
              {Array.from({ length: count }, (_, i) => {
                const n = j ? i * 5 : i,
                  val = j ? t - (t % 60) + n : n * 60 + (t % 60);
                return (
                  <button
                    key={i}
                    aria-label={n + (j ? '分' : '时')}
                    aria-pressed={t === val}
                    onClick={() => change(val)}
                  >
                    {String(n).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {idx >= 0 && (
          <div className="ntDur">
            {[15, 30, 45, 60, 90, 120].map((n) => (
              <button
                key={n}
                disabled={s + n >= 1440}
                aria-pressed={d === n}
                onClick={() => {
                  pick(1);
                  change(s + n, 1);
                }}
              >
                {n} 分钟
              </button>
            ))}
          </div>
        )}
        <div className="ntFoot">
          <span role="status" data-error={!!err}>
            {err || '共 ' + d + ' 分钟'}
          </span>
          <button onClick={close}>取消</button>
          <button className="ntOk" disabled={!!err} onClick={finish}>
            确定
          </button>
        </div>
      </div>
    </dialog>
  );
}
