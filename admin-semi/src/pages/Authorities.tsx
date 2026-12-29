import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Dropdown, Popover, Toast } from '@douyinfe/semi-ui';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  Copy,
  Ellipsis,
  FileText,
  Folder,
  Gift,
  Monitor,
  Package,
  PanelsTopLeft,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Shapes,
  Tags,
  MessageSquare,
  ShoppingBag,
  Settings,
  Shield,
  Store,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import { useSearchTab } from '../search/navigation';
import { confirmDelete } from '../framework/confirm';
import { ListPager } from '../framework/ListControls';
import AuthorityEditor from './AuthorityEditor';
import {
  type Authority,
  type Sort,
  detail,
  directory,
  indexDirectory,
  validationError,
} from './authorityDirectory';
import './authorities.css';

type Field = 'authorityName' | 'authoritySn' | 'sortOrder' | 'isShow';
type Edit = { id: number; field: Field; value: string };
type Undo = { row: Authority; field: Field };
const report = (error: unknown) =>
  Toast.error(error instanceof Error ? error.message : String(error));

const iconRules: [RegExp, typeof Folder][] = [
  [/分类|category/i, Shapes],
  [/品牌|brand/i, Tags],
  [/评价|comment/i, MessageSquare],
  [/商品列表|productManage/i, ShoppingBag],
  [/商品|product/i, Package],
  [/订单|order/i, ClipboardList],
  [/会员|用户|member/i, Users],
  [/营销|促销|promotion/i, Gift],
  [/财务|finance/i, Wallet],
  [/装修|decorate/i, PanelsTopLeft],
  [/权限|authority/i, Shield],
  [/设置|setting/i, Settings],
  [/店铺|shop/i, Store],
];
function Icon({ row }: { row: Authority }) {
  const I =
    iconRules.find(([pattern]) => pattern.test(row.authorityName + ' ' + row.authoritySn))?.[1] ??
    (row.parentId ? FileText : Folder);
  const icon = row.authorityIco?.replace(/^icon-/, '');
  return (
    <span
      className={'ico tone' + (row.parentId ? 'Sub' : row.authorityId % 6)}
      title={row.authorityIco}
    >
      {icon && /^[\w-]+$/.test(icon) ? (
        <i className={'custom-icon lyecs-defined-iconfont icon-' + icon}>
          <I />
        </i>
      ) : (
        <I />
      )}
    </span>
  );
}

export default function Authorities() {
  const [system, setSystem] = useState(() =>
    new URLSearchParams(window.location.search).get('tab') === 'shop' ? 'shop' : 'admin',
  );
  useSearchTab(setSystem, ['admin', 'shop']);
  return <AuthorityList key={system} system={system} switchSystem={setSystem} />;
}

function AuthorityList({
  system,
  switchSystem,
}: {
  system: string;
  switchSystem: (key: string) => void;
}) {
  const { t, locale } = useI18n();
  const [data, setData] = useState<Authority[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, reload] = useState(0);
  const [root, setRoot] = useState(0);
  const [open, setExpanded] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<Sort>({ field: 'sortOrder', direction: 1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [selected, setSelected] = useState<number[]>([]);
  const [editor, setEditor] = useState<Authority | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const view = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const index = useMemo(() => indexDirectory(data, sort), [data, sort]);
  const { byId, path, children, linearize, sorted } = index;
  const keyword = query.trim().toLowerCase();
  const filtering = !!(keyword || status);
  const roots = filtering
    ? sorted.filter(
        (row) =>
          (!root || path(row.parentId).some((item) => item.authorityId === root)) &&
          (!status || String(row.isShow) === status) &&
          (!keyword ||
            [row.authorityName, row.authoritySn].some((value) =>
              value.toLowerCase().includes(keyword),
            )),
      )
    : children(root);
  const current = Math.max(1, Math.min(page, Math.ceil(roots.length / size)));
  const listed = roots.slice((current - 1) * size, current * size);
  const dirs = filtering
    ? []
    : linearize(listed)
        .filter(({ row }) => children(row.authorityId).length)
        .map(({ row }) => row.authorityId);

  const allOpen = dirs.length > 0 && dirs.every((id) => open.has(id));
  const rows = linearize(listed, filtering ? new Set() : open);
  const ids = rows.map(({ row }) => row.authorityId);
  const active = ids.filter((id) => selected.includes(id));

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setFailed(false);
    const loading = isDemo()
      ? Promise.resolve([] as Authority[])
      : directory(system, controller.signal);
    loading
      .then((items) => {
        if (controller.signal.aborted) return;
        if (revision === 0) {
          const initial = indexDirectory(items, { field: 'sortOrder', direction: 1 });
          const first = initial.children(0).find((row) => initial.children(row.authorityId).length);
          if (first) setExpanded(new Set([first.authorityId]));
        }
        setData(items);
        setRoot((id) => (items.some((item) => item.authorityId === id) ? id : 0));
        setLoaded(true);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setFailed(true);
          report(error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [system, revision]);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), 5000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setEdit(null);
      if (
        e.key === '/' &&
        !editor &&
        !e.ctrlKey &&
        !e.metaKey &&
        e.target instanceof Element &&
        !e.target.closest('input,textarea,select,[contenteditable],[role=dialog]')
      ) {
        e.preventDefault();
        search.current?.focus();
      }
    }
    function outside(e: PointerEvent) {
      if (e.target instanceof Element && !e.target.closest('.authority-page .inline'))
        setEdit(null);
    }
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [editor]);

  function reset(next = 1) {
    setSelected([]);
    setPage(next);
    setEdit(null);
    view.current?.scrollTo(0, 0);
  }
  function visit(id: number) {
    setRoot(id);
    setQuery('');
    setStatus('');
    setExpanded(new Set());
    reset();
  }
  function toggle(id: number) {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
    setSelected([]);
  }
  function refresh() {
    setUndo(null);
    setSelected([]);
    setEdit(null);
    reload((n) => n + 1);
  }
  function add(parentId: number) {
    if (isDemo()) return Toast.warning(t('演示模式不支持操作'));
    setEditor({
      authorityId: 0,
      adminType: system,
      authorityName: '',
      authoritySn: '',
      authorityIco: '',
      parentId,
      isShow: 1,
      sortOrder: 0,
      childAuth: [],
    });
  }
  async function editRow(row: Authority) {
    if (busy) return;
    setBusy(true);
    try {
      const item = await detail(row.authorityId);
      setEditor({ ...item, adminType: system });
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  async function patch(row: Authority, field: Field, val: number | string, reverting = false) {
    if (busy || isDemo()) return;
    const next = { ...row, [field]: val };
    if (!reverting && (field === 'authorityName' || field === 'authoritySn')) {
      const problem = validationError(next, data, row);
      if (problem) {
        Toast.warning(t(problem));
        return;
      }
    }
    setBusy(true);
    try {
      await apiPost('/authority/authority/updateField', { id: row.authorityId, field, val });
      setData((items) => items.map((item) => (item.authorityId === row.authorityId ? next : item)));
      setEdit(null);
      setSelected([]);
      setUndo(reverting ? null : { row, field });
      if (reverting) Toast.success(t('已撤销'));
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  function remove(targets: number[], batch = false) {
    const blocked = targets
      .map((id) => byId.get(id)!)
      .find((row) => {
        const items = children(row.authorityId);
        return (
          (row.hasChildren ?? 0) > items.length ||
          items.some((item) => !targets.includes(item.authorityId))
        );
      });
    if (blocked) {
      Toast.warning(
        t('「{name}」下还有未选中的子权限，请先处理子权限。', { name: blocked.authorityName }),
      );
      return;
    }
    confirmDelete({
      title: batch ? t('您确认要批量删除所选数据吗？') : t('确认删除该权限吗？'),
      content: batch
        ? t('将删除选中的 {count} 个权限，删除后不可恢复。', { count: targets.length })
        : t('「{name}」删除后不可恢复，存在子级时将无法删除。', {
            name: byId.get(targets[0])!.authorityName,
          }),
      okText: t('确认删除'),
      onOk: async () => {
        setBusy(true);
        try {
          if (batch) await apiPost('/authority/authority/batch', { ids: targets, type: 'del' });
          else await apiPost('/authority/authority/del', { id: targets[0] });
          Toast.success(t('删除成功'));
          setData((items) => items.filter((item) => !targets.includes(item.authorityId)));
          refresh();
        } catch (error) {
          report(error);
          setBusy(false);
          refresh();
        }
      },
    });
  }
  function inline(row: Authority, field: Exclude<Field, 'isShow'>) {
    const id = row.authorityId;
    const name = field === 'authorityName',
      order = field === 'sortOrder';
    const label = name ? t('权限名称') : order ? t('排序') : t('唯一编码');
    const drill = name && children(id).length > 0;
    const start = () => setEdit({ id, field, value: String(row[field]) });
    if (edit?.id === id && edit.field === field)
      return (
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const value = order ? Number(edit.value) : edit.value.trim();
            if (value === row[field]) setEdit(null);
            else void patch(row, field, value);
          }}
        >
          <input
            autoFocus
            required
            type={order ? 'number' : 'text'}
            min={-32768}
            max={32767}
            maxLength={name ? 30 : 50}
            aria-label={label}
            value={edit.value}
            onChange={(e) => setEdit({ ...edit, value: e.target.value })}
          />
          <button disabled={busy} title={t('保存')}>
            <Check />
          </button>
          <button type="button" title={t('取消')} onClick={() => setEdit(null)}>
            <X />
          </button>
        </form>
      );
    return (
      <span className={'editable ' + (name ? 'name' : order ? 'order' : 'code')}>
        <button
          title={drill ? t('查看下级') : String(row[field])}
          onClick={drill ? () => visit(id) : start}
        >
          {row[field] || (order ? '0' : '—')}
        </button>
        {!order && (
          <button className="pen" aria-label={t('编辑{label}', { label })} onClick={start}>
            <Pencil />
          </button>
        )}
      </span>
    );
  }
  function sortable(field: Sort['field'], label: string) {
    return (
      <button
        onClick={() => {
          setSort({ field, direction: sort.field === field ? -sort.direction : 1 });
          reset();
        }}
      >
        {label}
        {sort.field !== field ? (
          <ArrowUpDown />
        ) : sort.direction === 1 ? (
          <ArrowUp className="blue" />
        ) : (
          <ArrowDown className="blue" />
        )}
      </button>
    );
  }
  return (
    <div className="authority-page" lang={locale}>
      <div className="heading">
        <h1>{t('权限目录')}</h1>
        <div className="segments">
          {['admin', 'shop'].map((key) => (
            <button
              key={key}
              aria-pressed={key === system}
              disabled={busy && loaded}
              onClick={() => switchSystem(key)}
            >
              {key === 'admin' ? <Monitor /> : <Store />}
              {key === 'admin' ? t('管理后台') : t('店铺后台')}
            </button>
          ))}
        </div>
        <button className="primary" disabled={busy} onClick={() => add(root)}>
          <Plus />
          {t('添加权限')}
        </button>
      </div>
      <article>
        {root !== 0 && (
          <div className="trail">
            <button title={t('返回上一级')} onClick={() => visit(byId.get(root)?.parentId ?? 0)}>
              <ArrowLeft />
            </button>
            <button onClick={() => visit(0)}>{t('全部目录')}</button>
            {path(root).map((item) => (
              <Fragment key={item.authorityId}>
                <ChevronRight />
                <button
                  disabled={item.authorityId === root}
                  onClick={() => visit(item.authorityId)}
                >
                  {item.authorityName}
                </button>
              </Fragment>
            ))}
          </div>
        )}
        <div className="tools">
          <div className="search">
            <Search />
            <input
              ref={search}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                reset();
              }}
              placeholder={t('搜索权限名称或唯一编码')}
              aria-label={t('搜索权限')}
            />
            {query ? (
              <button
                title={t('清除')}
                onClick={() => {
                  setQuery('');
                  reset();
                }}
              >
                <X />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <div className="select">
            <select
              aria-label={t('显示状态')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                reset();
              }}
            >
              <option value="">{t('全部状态')}</option>
              <option value="1">{t('已显示')}</option>
              <option value="0">{t('已隐藏')}</option>
            </select>
            <ChevronDown />
          </div>
          {filtering ? (
            <button className="link" onClick={() => visit(root)}>
              {t('清空筛选')}
            </button>
          ) : (
            <button
              className="border grow"
              disabled={!dirs.length}
              onClick={() => {
                setExpanded(new Set(allOpen ? [] : dirs));
                setSelected([]);
              }}
            >
              {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
              {allOpen ? t('收起全部') : t('展开全部')}
            </button>
          )}
          <button className="border refresh" title={t('刷新')} disabled={busy} onClick={refresh}>
            <RefreshCw className={busy ? 'spin' : ''} />
          </button>
        </div>
        {failed && (
          <div className="failure" role="alert">
            {t('权限列表加载失败')}
            <button className="link" onClick={refresh}>
              {t('重试')}
            </button>
          </div>
        )}
        <div className="table" ref={view} aria-busy={busy}>
          <div className="grid labels">
            <div>
              <input
                type="checkbox"
                aria-label={t('全选本页')}
                ref={(el) => {
                  if (el) el.indeterminate = active.length > 0 && active.length < ids.length;
                }}
                checked={ids.length > 0 && active.length === ids.length}
                onChange={(e) => setSelected(e.target.checked ? ids : [])}
              />
            </div>
            <div>{t('权限名称')}</div>
            <div>{t('唯一编码')}</div>
            <div>{t('细分权限')}</div>
            <div>{sortable('isShow', t('显示状态'))}</div>
            <div>{sortable('sortOrder', t('排序'))}</div>
            <div>{t('操作')}</div>
          </div>
          {rows.map(({ row, depth, last }) => {
            const id = row.authorityId;
            const count = children(id).length;
            const unfolded = open.has(id) && !filtering && !!count;
            const rights = row.childAuth;
            const toggleAction = () => toggle(id);
            return (
              <div
                key={id}
                className={[
                  'grid row',
                  active.includes(id) ? 'chosen' : '',
                  depth ? 'sub' : '',
                  unfolded ? 'isopen' : '',
                ].join(' ')}
                style={{ '--d': Math.min(3, depth) } as CSSProperties}
              >
                <div className="check">
                  <input
                    type="checkbox"
                    aria-label={t('选择{name}', { name: row.authorityName })}
                    checked={active.includes(id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked ? [...active, id] : active.filter((a) => a !== id),
                      )
                    }
                  />
                </div>
                <div className="identity">
                  {depth > 0 && <i className={'branch ' + (last ? 'last' : '')} />}
                  {count > 0 && !filtering ? (
                    <button
                      className="arrow"
                      aria-expanded={unfolded}
                      aria-label={(unfolded ? t('收起') : t('展开')) + row.authorityName}
                      onClick={toggleAction}
                    >
                      <ChevronRight />
                    </button>
                  ) : (
                    <span className="spacer" />
                  )}
                  <Icon row={row} />
                  <div className="names">
                    {inline(row, 'authorityName')}
                    {filtering && row.parentId !== root && (
                      <small>
                        {path(row.parentId)
                          .map((a) => a.authorityName)
                          .join(' / ')}
                      </small>
                    )}
                  </div>
                  {count > 0 && (
                    <button
                      className="count"
                      title={t('{count} 个子项', { count })}
                      onClick={filtering ? () => visit(id) : toggleAction}
                    >
                      {count}
                    </button>
                  )}
                </div>
                <div className="sn">{inline(row, 'authoritySn')}</div>
                <div className="rights">
                  {rights.length ? (
                    <Popover
                      trigger="click"
                      position="bottomLeft"
                      content={
                        <div className="authority-rights">
                          <b>{t('细分权限')}</b>
                          {rights.map((item, i) => (
                            <div key={i}>
                              {item.authName}
                              <code>{item.authSn}</code>
                            </div>
                          ))}
                        </div>
                      }
                    >
                      <button aria-label={t('细分权限') + row.authorityName}>
                        {rights.slice(0, 2).map((item, i) => (
                          <span key={i}>{item.authName}</span>
                        ))}
                        {rights.length > 2 && <span>+{rights.length - 2}</span>}
                      </button>
                    </Popover>
                  ) : (
                    <span className="dash">—</span>
                  )}
                </div>
                <div className="show">
                  <button
                    disabled={busy}
                    role="switch"
                    aria-label={t('是否显示') + row.authorityName}
                    aria-checked={row.isShow === 1}
                    className={'switch ' + (row.isShow ? 'on' : '')}
                    onClick={() => patch(row, 'isShow', row.isShow ? 0 : 1)}
                  >
                    <i />
                  </button>
                </div>
                <div className="sort">{inline(row, 'sortOrder')}</div>
                <div className="actions">
                  <button className="link" disabled={busy} onClick={() => editRow(row)}>
                    {t('编辑')}
                  </button>
                  <button className="link" disabled={busy} onClick={() => add(id)}>
                    {t('添加子目录')}
                  </button>
                  <Dropdown
                    trigger="click"
                    position="bottomRight"
                    render={
                      <Dropdown.Menu>
                        <Dropdown.Item
                          icon={<Copy size={15} />}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(row.authoritySn);
                              Toast.success(t('复制成功'));
                            } catch {
                              Toast.error(t('复制失败'));
                            }
                          }}
                        >
                          {t('复制唯一编码')}
                        </Dropdown.Item>
                        <Dropdown.Item
                          type="danger"
                          icon={<Trash2 size={15} />}
                          onClick={() => remove([id])}
                        >
                          {t('删除权限')}
                        </Dropdown.Item>
                      </Dropdown.Menu>
                    }
                  >
                    <button disabled={busy} aria-label={t('更多操作') + row.authorityName}>
                      <Ellipsis />
                    </button>
                  </Dropdown>
                </div>
              </div>
            );
          })}
          {!rows.length && !failed && (
            <div className="empty">
              <SearchX />
              <b>{!loaded ? t('加载中…') : filtering ? t('没有匹配的权限') : t('暂无权限')}</b>
              {filtering && (
                <button className="link" onClick={() => visit(root)}>
                  {t('清空筛选')}
                </button>
              )}
            </div>
          )}
        </div>
        {active.length ? (
          <div className="batch">
            <span>{t('已选择 {count} 项', { count: active.length })}</span>
            <button className="danger" disabled={busy} onClick={() => remove(active, true)}>
              <Trash2 />
              {t('批量删除')}
            </button>
            <button onClick={() => setSelected([])}>{t('取消选择')}</button>
          </div>
        ) : (
          <ListPager
            total={roots.length}
            page={current}
            pageSize={size}
            onChange={reset}
            onSizeChange={(n) => {
              setSize(n);
              reset();
            }}
          />
        )}
      </article>
      {editor && (
        <AuthorityEditor
          record={editor}
          index={index}
          close={() => setEditor(null)}
          saved={(parent) => {
            if (!editor.authorityId || editor.parentId !== parent) visit(parent);
            setEditor(null);
            refresh();
          }}
        />
      )}
      {undo && (
        <div className="undo" role="status">
          <Check />
          {t('修改已保存')}
          <button
            disabled={busy}
            onClick={() => {
              const item = byId.get(undo.row.authorityId);
              if (item) void patch(item, undo.field, undo.row[undo.field], true);
            }}
          >
            {t('撤销')}
          </button>
        </div>
      )}
    </div>
  );
}
