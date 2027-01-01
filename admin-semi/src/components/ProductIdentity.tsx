import { pinyin } from 'pinyin-pro';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import './ProductIdentity.css';
import {
  Tag,
  ListTree,
  ChevronRight,
  Check,
  ChevronDown,
  Plus,
  Search,
  X,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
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

type Option = { id: number; name: string; firstWord?: string; brandLogo?: string };
type Kind = 'category' | 'brand';
type Props = {
  categories: Option[];
  brands: Option[];
  categoryId?: number;
  brandId?: number;
  name: string;
  error?: string;
  onChange: (field: 'categoryId' | 'brandId', id?: number) => void;
};
const key = (kind: Kind) => 'product-editor.recent.' + kind;
function recent(kind: Kind): number[] {
  try {
    const a = JSON.parse(localStorage.getItem(key(kind)) || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}
const norm = (s: string) => s.toLowerCase().replace(/[\s/]+/g, '');
function prepare(options: Option[], cat: boolean) {
  return options.map((o) => {
    const path = cat ? o.name.split(' / ') : [o.name],
      title = path[path.length - 1];
    const py = pinyin(o.name, { toneType: 'none', type: 'array' });
    const letter = (o.firstWord?.trim()[0] || py[0]?.[0] || '#').toUpperCase();
    return {
      ...o,
      path,
      title,
      letter: /^[A-Z]$/.test(letter) ? letter : '#',
      keys: [norm(o.name), norm(py.join('')), norm(py.map((w) => w[0]).join('')), String(o.id)],
    };
  });
}
type Item = ReturnType<typeof prepare>[number];
function Logo({ item }: { item: Item }) {
  const [failed, setFailed] = useState('');
  return item.brandLogo && failed !== item.brandLogo ? (
    <img
      className="idMono"
      src={item.brandLogo}
      alt=""
      onError={() => setFailed(item.brandLogo!)}
    />
  ) : (
    <i className="idMono" data-tone={item.id % 4}>
      {item.title.slice(0, 1).toUpperCase()}
    </i>
  );
}
export function IdentityChoices(props: Props) {
  const { t } = useI18n(),
    root = useRef<HTMLDivElement>(null),
    list = useRef<HTMLElement>(null),
    uid = useId();
  const [active, show] = useState<Kind>(),
    [q, search] = useState(''),
    [pos, cursor] = useState(0),
    [limit, more] = useState(60),
    [path, setPath] = useState<string[]>([]),
    [letter, setLetter] = useState('常用');
  const [history, remember] = useState(() => ({
    category: recent('category'),
    brand: recent('brand'),
  }));
  const cats = useMemo(() => prepare(props.categories, true), [props.categories]),
    brands = useMemo(() => prepare(props.brands, false), [props.brands]);
  const cat = active === 'category',
    items = cat ? cats : brands,
    query = norm(q);
  const selected = cats.find((x) => x.id === props.categoryId),
    brand = brands.find((x) => x.id === props.brandId);
  const common = useMemo(() => {
    function pool(all: Item[], k: Kind) {
      const names = norm(props.name);
      const byId = new Map(all.map((x) => [x.id, x]));
      const previous = history[k].map((id) => byId.get(id)).filter((x): x is Item => !!x);
      const branches = new Set(all.map((x) => x.path.slice(0, -1).join(' / ')));
      const leaves = all.filter((x) => !branches.has(x.name));
      return [
        ...new Set([
          ...previous,
          ...leaves.filter((x) => x.title.length > 1 && names.includes(norm(x.title))),
          ...leaves,
        ]),
      ].slice(0, 9);
    }
    return { category: pool(cats, 'category'), brand: pool(brands, 'brand') };
  }, [history, cats, brands, props.name]);
  const columns = useMemo(() => {
    const cols: { items: Item[]; groups: string[]; current: string }[] = [];
    let level = cats;
    for (let d = 0; level.length; d++) {
      const groups = [...new Set(level.filter((x) => x.path.length > d + 1).map((x) => x.path[d]))];
      const current = groups.includes(path[d]) ? path[d] : groups[0];
      cols.push({ items: level.filter((x) => x.path.length === d + 1), groups, current });
      if (!current) break;
      level = level.filter((x) => x.path.length > d + 1 && x.path[d] === current);
    }
    return cols;
  }, [cats, path]);
  const hits = useMemo(
    () =>
      query
        ? items
            .filter((x) => x.keys.some((k) => k.includes(query)))
            .sort(
              (a, b) =>
                Number(String(b.id) === query) - Number(String(a.id) === query) ||
                Number(norm(b.title).startsWith(query)) - Number(norm(a.title).startsWith(query)),
            )
        : cat
          ? columns[columns.length - 1]?.items || []
          : letter === '常用'
            ? common.brand
            : letter === '全部'
              ? brands
              : brands.filter((x) => x.letter === letter),
    [items, cat, columns, query, letter, common, brands],
  );
  function reset() {
    cursor(0);
    more(60);
  }
  function close() {
    show(undefined);
    search('');
    reset();
    if (root.current?.contains(document.activeElement))
      (document.activeElement as HTMLElement)?.blur();
  }
  function launch(k: Kind) {
    if (active === k) return;
    setPath(selected?.path.slice(0, -1) || []);
    setLetter('常用');
    search('');
    reset();
    show(k);
  }
  function choose(k: Kind, x?: Item) {
    if (x) {
      const ids = [x.id, ...history[k].filter((n) => n !== x.id)].slice(0, 8);
      remember({ ...history, [k]: ids });
      try {
        localStorage.setItem(key(k), JSON.stringify(ids));
      } catch {
        /* optional */
      }
    }
    props.onChange(k === 'category' ? 'categoryId' : 'brandId', x?.id);
    close();
  }
  useEffect(() => {
    if (!active) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    const frame = requestAnimationFrame(() =>
      list.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      cancelAnimationFrame(frame);
    };
  }, [active]);
  useEffect(() => {
    if (active && pos >= 0)
      document.getElementById(uid + '-' + pos)?.scrollIntoView({ block: 'nearest' });
  }, [pos, active, uid, query]);
  function card(k: Kind) {
    const category = k === 'category',
      title = t(category ? '商品类目' : '商品品牌'),
      Icon = category ? ListTree : Tag,
      item = category ? selected : brand,
      opened = active === k,
      value = category ? props.categoryId : props.brandId;
    const focus = () =>
      root.current
        ?.querySelector<HTMLInputElement>('[data-field="' + k + 'Id"] input')
        ?.focus({ preventScroll: true });
    return (
      <section
        className={
          'panel idCard ' + (opened ? 'idActive ' : '') + (category && props.error ? 'bad' : '')
        }
        data-field={k + 'Id'}
        data-invalid={category && !!props.error}
      >
        <div className="idHead">
          <h2>
            <Icon size={18} />
            {title}
            {category && <b>*</b>}
          </h2>
          <button
            type="button"
            className="idBrowse"
            aria-expanded={opened}
            onClick={() => {
              if (opened) return close();
              focus();
              launch(k);
              if (!category) setLetter('全部');
            }}
          >
            {t(opened ? '收起' : category ? '浏览类目' : '全部品牌')}
            <ChevronDown size={14} />
          </button>
        </div>
        <div className="idSearch">
          <Search size={16} />
          <input
            aria-label={t('搜索') + title}
            role="combobox"
            aria-expanded={opened}
            aria-controls={opened ? uid : undefined}
            aria-activedescendant={opened && hits[pos] ? uid + '-' + pos : undefined}
            autoComplete="off"
            placeholder={t(category ? '搜索类目名称、拼音或编号' : '搜索品牌中英文名、拼音或编号')}
            value={opened ? q : ''}
            onFocus={() => launch(k)}
            onClick={() => launch(k)}
            onChange={(e) => {
              search(e.target.value);
              reset();
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' && hits[pos]) {
                e.preventDefault();
                choose(k, hits[pos]);
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const n = Math.max(
                  0,
                  Math.min(hits.length - 1, pos + (e.key === 'ArrowDown' ? 1 : -1)),
                );
                cursor(n);
                more((l) => Math.max(l, n + 1));
              }
            }}
          />
          {opened && q && (
            <button
              type="button"
              aria-label={t('清除搜索')}
              onClick={() => {
                search('');
                reset();
                focus();
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
        {value ? (
          <div className="idSelected">
            <button type="button" className="idCurrent" title={t('更换')} onClick={focus}>
              {!item ? (
                '#' + value
              ) : category ? (
                <span className="idTrail">
                  {item.path.map((part, i) => (
                    <span key={i}>
                      {i > 0 && <ChevronRight size={13} />}
                      {part}
                    </span>
                  ))}
                </span>
              ) : (
                <>
                  <Logo item={item} />
                  <strong>{item.name}</strong>
                </>
              )}
            </button>
            <button
              type="button"
              className="idClear"
              aria-label={t('清除') + title}
              onClick={() => choose(k)}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <div className="idQuick">
            {common[k].slice(0, category ? 3 : 4).map((x) => (
              <button type="button" key={x.id} title={x.name} onClick={() => choose(k, x)}>
                {x.title}
              </button>
            ))}
          </div>
        )}
        {category && props.error && (
          <small role="alert" className="idError">
            {t(props.error)}
          </small>
        )}
      </section>
    );
  }
  function option(x: Item, i: number) {
    const picked = x.id === (cat ? props.categoryId : props.brandId);
    return (
      <button
        type="button"
        className={
          'idOption ' +
          (picked ? 'picked ' : '') +
          ((query || pos > 0) && pos === i ? 'focused' : '')
        }
        role="option"
        aria-selected={picked}
        id={i >= 0 ? uid + '-' + i : undefined}
        key={x.id}
        onClick={() => choose(cat ? 'category' : 'brand', x)}
      >
        {!cat && <Logo item={x} />}
        <span>
          <strong>{x.title}</strong>
          {cat && query && <small>{x.path.slice(0, -1).join(' / ')}</small>}
        </span>
        {picked ? <Check size={16} /> : query ? <small>#{x.id}</small> : null}
      </button>
    );
  }
  const empty = (
    <div className="idEmpty">
      {t(cat ? '没有匹配的类目' : '没有匹配的品牌')}
      {q && (
        <button
          type="button"
          onClick={() => {
            search('');
            reset();
          }}
        >
          {t('清空搜索')}
        </button>
      )}
    </div>
  );
  return (
    <div
      ref={root}
      className="pe-span-3 idGroup"
      data-open={active}
      onKeyDown={(e) => {
        if (active && e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
    >
      {card('category')}
      {card('brand')}
      {active && (
        <section className="panel idList" ref={list}>
          <div className="idHead">
            <h3>{t(query ? '搜索结果' : cat ? '按层级选择' : '按品牌首字母选择')}</h3>
            {query && (
              <small>
                {hits.length} {t('个匹配项')}
              </small>
            )}
            <span style={{ flex: 1 }} />
            {query && <small className="idKey">{t('↑ ↓ 切换　Enter 选中')}</small>}
            <button type="button" aria-label={t('收起选择')} onClick={close}>
              <X size={17} />
            </button>
          </div>
          {!query && !cat && (
            <div className="idLetters">
              {['常用', '全部', ...Array.from(new Set(brands.map((x) => x.letter))).sort()].map(
                (s) => (
                  <button
                    type="button"
                    key={s}
                    aria-pressed={letter === s}
                    onClick={() => {
                      setLetter(s);
                      reset();
                    }}
                  >
                    {t(s)}
                  </button>
                ),
              )}
            </div>
          )}
          {!query && cat ? (
            <div
              className="idTree"
              id={uid}
              role="listbox"
              style={{
                gridTemplateColumns:
                  'repeat(' + Math.max(1, columns.length) + ', minmax(100px,1fr))',
              }}
            >
              {!columns.length && empty}
              {columns.map(({ items, groups, current }, d) => (
                <div
                  key={
                    d +
                    '-' +
                    columns
                      .slice(0, d)
                      .map((c) => c.current)
                      .join('/')
                  }
                >
                  {groups.map((g) => (
                    <button
                      type="button"
                      key={g}
                      aria-pressed={current === g}
                      onClick={() => {
                        setPath([...columns.slice(0, d).map((c) => c.current), g]);
                        reset();
                      }}
                    >
                      {g}
                      <ChevronRight size={14} />
                    </button>
                  ))}
                  {items
                    .filter((x) => !groups.includes(x.title))
                    .map((x, i) => option(x, d === columns.length - 1 ? i : -1))}
                </div>
              ))}
            </div>
          ) : (
            <div
              role="listbox"
              id={uid}
              key={active + letter + query}
              className={'idHits ' + (!cat ? 'idBrands' : '')}
              onScroll={(e) => {
                const el = e.currentTarget;
                if (el.scrollTop + el.clientHeight >= el.scrollHeight - 20) more((n) => n + 60);
              }}
            >
              {hits.length ? hits.slice(0, limit).map(option) : empty}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
