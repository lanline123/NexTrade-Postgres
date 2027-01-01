import { pinyin } from 'pinyin-pro';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, X, ArrowUp, ArrowDown } from 'lucide-react';
import { useI18n } from '../i18n';

type PointProps = { value: string; onChange: (brief: string) => void };
export function SellingPoints({ value, onChange }: PointProps) {
  const { t } = useI18n(),
    root = useRef<HTMLDivElement>(null);
  const [points, setPoints] = useState(() => {
    const lines = value.split(/\r?\n/);
    return lines.length > 4 ? [...lines.slice(0, 3), lines.slice(3).join('\n')] : lines;
  });
  function update(next: string[], focus?: number) {
    setPoints(next);
    onChange(
      next
        .map((s) => s.trim())
        .filter(Boolean)
        .join('\n'),
    );
    if (focus != null)
      requestAnimationFrame(() => root.current?.querySelectorAll('textarea')[focus]?.focus());
  }
  function add(i: number) {
    if (points.length >= 4) return;
    const next = [...points];
    next.splice(i + 1, 0, '');
    update(next, i + 1);
  }
  function move(i: number, to: number) {
    const next = [...points];
    next.splice(to, 0, ...next.splice(i, 1));
    update(next, to);
  }
  return (
    <div className="pw-points" ref={root}>
      {points.map((text, i) => (
        <div key={i}>
          <span>{i + 1}</span>
          <textarea
            rows={1}
            aria-label={t('商品卖点') + ' ' + (i + 1)}
            placeholder={t(i ? '再写一条卖点' : '一句话概括商品优势，按 Enter 添加下一条')}
            value={text}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                add(i);
              }
            }}
            onChange={(e) => {
              const next = [...points],
                lines = e.target.value.split(/\r?\n/),
                room = 4 - points.length;
              next.splice(
                i,
                1,
                ...lines.slice(0, room),
                ...(lines.length > room ? [lines.slice(room).join(' ')] : []),
              );
              update(next);
            }}
          />
          {points.length > 1 && (
            <>
              <button
                type="button"
                disabled={!i}
                aria-label={t('上移')}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                disabled={i === points.length - 1}
                aria-label={t('下移')}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                aria-label={t('移除')}
                onClick={() => update(points.filter((_, n) => n !== i))}
              >
                <X size={15} />
              </button>
            </>
          )}
        </div>
      ))}
      <footer>
        {points.length < 4 && (
          <button type="button" onClick={() => add(points.length - 1)}>
            <Plus size={14} />
            {t('添加卖点')}
          </button>
        )}
        <small>
          {points.length} / 4{' '}
          {value.length > 220 && (
            <span>
              {' '}
              · {Array.from(value).length} / 255 {t('字')}
            </span>
          )}
        </small>
      </footer>
    </div>
  );
}

type Option = { id: number; name: string };
type QuickProps = {
  options: Option[];
  value?: number;
  onChange: (n?: number) => void;
  kind: 'category' | 'brand';
  name: string;
};
function recent(key: string): number[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}
function normalize(s: string) {
  return s.toLowerCase().replace(/[\s/]+/g, '');
}
function leaf(s: string) {
  const parts = s.split(' / ');
  return parts[parts.length - 1];
}
export function QuickChoice({ options, kind, value, onChange, name }: QuickProps) {
  const { t } = useI18n(),
    id = useId(),
    root = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  const key = 'product-editor.recent.' + kind;
  const [history, setHistory] = useState(() => recent(key));
  const [open, show] = useState(false),
    [query, search] = useState(''),
    [cursor, setCursor] = useState(0);
  const label = t(kind === 'category' ? '商品类目' : '商品品牌');
  const selected = options.find((o) => o.id === value);
  const suggested = useMemo(() => {
    const text = normalize(name);
    const matches = options
      .filter((o) => {
        const word = normalize(leaf(o.name));
        return word.length > 1 && text.includes(word);
      })
      .sort((a, b) => leaf(b.name).length - leaf(a.name).length);
    const previous = history
      .map((n) => options.find((o) => o.id === n))
      .filter((o): o is Option => !!o);
    return [...new Set([...matches, ...previous])].filter((o) => o.id !== value).slice(0, 4);
  }, [history, options, value, name]);
  const [browse, setBrowse] = useState(false),
    [group, setGroup] = useState('');
  const index = useMemo(
    () =>
      options.map((o) => {
        const py = pinyin(o.name, { toneType: 'none', type: 'array' });
        return {
          option: o,
          keys: normalize(o.name + py.join('') + py.map((w) => w[0]).join('')),
          group: kind === 'category' ? o.name.split(' / ')[0] : py[0]?.[0]?.toUpperCase() || '#',
        };
      }),
    [options, kind],
  );
  const groups = useMemo(
    () => [...new Set(index.map((r) => r.group))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [index],
  );
  const hits = useMemo(() => {
    const q = normalize(query);
    if (!q && browse && group) return index.filter((x) => x.group === group).map((x) => x.option);
    if (!q) return [...new Set([...suggested, ...options])];
    return index
      .filter((x) => x.keys.includes(q) || String(x.option.id) === q)
      .map((x) => x.option)
      .sort(
        (a, b) =>
          Number(normalize(leaf(b.name)).startsWith(q)) -
          Number(normalize(leaf(a.name)).startsWith(q)),
      );
  }, [options, suggested, query, index, browse, group]);
  const [limit, setLimit] = useState(60);
  function close() {
    show(false);
    setBrowse(false);
    setGroup('');
    search('');
    setCursor(0);
    setLimit(60);
  }
  function choose(o: Option) {
    const ids = [o.id, ...history.filter((n) => n !== o.id)].slice(0, 6);
    setHistory(ids);
    try {
      localStorage.setItem(key, JSON.stringify(ids));
    } catch {
      /* Storage is optional. */
    }
    onChange(o.id);
    close();
    input.current?.blur();
  }
  useEffect(() => {
    if (open) document.getElementById(id + '-' + cursor)?.scrollIntoView({ block: 'nearest' });
  }, [open, cursor, id]);
  return (
    <div
      className="pw-quick"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <div>
        <Search size={16} />
        <input
          ref={input}
          role="combobox"
          aria-label={label}
          aria-controls={id}
          aria-expanded={open}
          aria-activedescendant={open ? id + '-' + cursor : undefined}
          autoComplete="off"
          placeholder={t(
            kind === 'category' ? '搜索类目名称、拼音或编号' : '搜索品牌中英文名、拼音或编号',
          )}
          value={query}
          onFocus={() => show(true)}
          onClick={() => show(true)}
          onChange={(e) => {
            search(e.target.value);
            show(true);
            setCursor(0);
            setLimit(60);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape' && open) {
              e.stopPropagation();
              close();
              input.current?.blur();
            }
            if (e.key === 'Enter' && open && hits[cursor]) {
              e.preventDefault();
              choose(hits[cursor]);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              show(true);
              const n = Math.max(
                0,
                Math.min(hits.length - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1)),
              );
              setCursor(n);
              setLimit((l) => Math.max(l, n + 1));
            }
          }}
        />
        <button type="button" aria-label={t('展开') + label} onClick={() => input.current?.focus()}>
          <ChevronDown size={15} />
        </button>
      </div>
      <button
        type="button"
        className="pw-browse"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (browse) {
            close();
            input.current?.blur();
          } else {
            setBrowse(true);
            input.current?.focus();
            show(true);
          }
        }}
      >
        {t(browse ? '收起' : kind === 'category' ? '浏览类目' : '全部品牌')}
        <ChevronDown size={14} />
      </button>
      {value != null && !!value && (
        <div className="pw-current">
          <span>
            {kind === 'brand' && (
              <i className="pw-brand-mark">{selected?.name.slice(0, 1).toUpperCase()}</i>
            )}
            {selected?.name.split(' / ').join('  ›  ') || '#' + value}
          </span>
          <button
            type="button"
            aria-label={t('清除') + label}
            onClick={() => {
              onChange(undefined);
              close();
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {browse && !query && (
        <div className="pw-index">
          {groups.map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={n === group}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setGroup(group === n ? '' : n);
                setCursor(0);
                setLimit(60);
              }}
            >
              {n}
            </button>
          ))}
        </div>
      )}
      {open && (
        <div
          role="listbox"
          id={id}
          className="pw-results"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 20) setLimit((l) => l + 60);
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {hits.slice(0, limit).map((o, i) => (
            <button
              type="button"
              tabIndex={-1}
              id={id + '-' + i}
              role="option"
              key={o.id}
              aria-selected={value === o.id}
              data-current={i === cursor}
              onClick={() => choose(o)}
            >
              <span>{o.name}</span>
              {value === o.id && <Check size={16} />}
            </button>
          ))}
          {!hits.length && <small>{t('未找到匹配项')}</small>}
        </div>
      )}
      {!value && !open && suggested.length > 0 && (
        <footer>
          {suggested.map((o) => (
            <button type="button" key={o.id} title={o.name} onClick={() => choose(o)}>
              {leaf(o.name)}
            </button>
          ))}
        </footer>
      )}
    </div>
  );
}
