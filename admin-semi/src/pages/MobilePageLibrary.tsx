import { useEffect, useState, type ReactNode } from 'react';
import { Button, Checkbox, Dropdown, Input, Popconfirm, Spin, Tooltip } from '@douyinfe/semi-ui';
import {
  IconArrowDown, IconArrowUp, IconHome, IconGridView, IconUser, IconGift, IconLock, IconText, IconSearch, IconBox,
  IconChevronDown, IconShoppingBag, IconCopy, IconDelete, IconEdit, IconRefresh, IconPlus, IconTemplate, IconFile,
} from '@douyinfe/semi-icons';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import { ListPager } from '../framework/ListControls';
import './MobilePageLibrary.css';

const icons = {
  all: IconFile, home: IconHome, classify: IconGridView, user: IconUser, activity: IconGift, login: IconLock,
  searchBox: IconText, search: IconSearch, productDetail: IconBox, shop: IconShoppingBag,
};

export function PageCategories({ tabs, current, onSelect }: {
  tabs: { key: string; label: string }[];
  current: string;
  onSelect: (key: string) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const active = tabs.find(tab => tab.key === current) ?? tabs[0];
  const CurrentIcon = icons[active.key as keyof typeof icons] || IconFile;
  return <nav className="mpl-nav" aria-label={t('页面类型')}>
    <button className="mpl-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <CurrentIcon />{t(active.label)}<span>{expanded ? t('收起') : t('切换页面类型')}</span><IconChevronDown />
    </button>
    <div className="mpl-categories" data-expanded={expanded}>
    {tabs.map(({ key, label }) => {
      const Icon = icons[key as keyof typeof icons] || IconFile;
      return <button key={key} type="button" aria-pressed={key === current}
        onClick={event => {
          onSelect(key);
          setExpanded(false);
          event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }}><Icon />{t(label)}</button>;
    })}
    </div>
  </nav>;
}

export type PageRow = {
  pageType?: number;
  decorateId: number;
  decorateTitle?: string;
  shopId?: number;
  shopName?: string;
  bingdingH5Name?: string;
  isHome?: number;
  status?: number;
  updateTime?: string | number;
};
type Props = {
  decorateType: number;
  pageType?: number;
  shopId?: number;
  excludeShopId?: number;
  defaultName: string;
  hideCreate?: boolean;
  refreshKey: number;
  formatTime: (value: PageRow['updateTime']) => string;
  pc?: {
    importLink: () => void;
    typeLabel: (type?: number) => string;
    title: (row: PageRow) => ReactNode;
    more: (row: PageRow) => ReactNode;
  };
  onEdit: (id?: number) => void;
  onImport: () => void;
  onCopy: (row: PageRow) => Promise<void>;
  onDefault?: (row: PageRow) => Promise<void>;
  onSwitch: (row: PageRow) => void;
  onRemove: (row: PageRow) => Promise<void>;
  onBatch: (rows: PageRow[], clear: () => void) => Promise<void>;
};
const isDefault = (row: PageRow) => Number(row.isHome) === 1;

export function PageLibrary(props: Props) {
  const { decorateType, pageType, shopId, excludeShopId, refreshKey, hideCreate } = props;
  const { t } = useI18n();
  const { pc } = props;
  const [order, setOrder] = useState<'' | 'asc' | 'desc'>('');
  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState(-1);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<PageRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (input.trim() === keyword) return;
    const timer = setTimeout(() => { setKeyword(input.trim()); setPage(1); }, 280);
    return () => clearTimeout(timer);
  }, [input, keyword]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setSelected([]);
    apiGet<{ records?: PageRow[]; list?: PageRow[]; total?: number } | PageRow[]>('/decorate/decorate/list', {
      decorateType, page, size,
      ...(pageType !== undefined ? { pageType } : {}),
      ...(order ? { sortField: 'updateTime', sortOrder: order } : {}),
      ...(shopId !== undefined ? { shopId } : {}),
      ...(excludeShopId !== undefined ? { excludeShopId } : {}),
      ...(status >= 0 ? { status } : {}),
      ...(keyword ? { keyword } : {}),
    }).then(data => {
      if (!active) return;
      const items = Array.isArray(data) ? data : data.records ?? data.list ?? [];
      const count = Array.isArray(data) ? data.length : Number(data.total ?? items.length);
      if (page > 1 && !items.length && count <= (page - 1) * size) {
        setPage(Math.max(1, Math.ceil(count / size)));
        return;
      }
      setRows(items);
      setTotal(count);
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : t('加载失败'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [decorateType, pageType, shopId, excludeShopId, keyword, status, order, page, size, reload, refreshKey]);

  const available = rows.filter(row => !isDefault(row));
  const checked = available.filter(row => selected.includes(row.decorateId));
  const filtered = keyword !== '' || status >= 0;
  const clear = () => setSelected([]);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await action(); } finally { setBusy(false); }
  };
  const sortTime = pc && <button className="mpl-time-sort" aria-label={t('按更新时间排序')}
    title={t('按更新时间排序')} onClick={() => { setOrder(order === '' ? 'desc' : order === 'desc' ? 'asc' : ''); setPage(1); }}>
    {t('更新时间')}{order === 'asc' ? <IconArrowUp /> : <IconArrowDown style={{ opacity: order ? 1 : .45 }} />}
  </button>;
  const create = <Button theme="solid" icon={<IconPlus />} onClick={() => props.onEdit()}>{t('新建页面')}</Button>;
  const selectAll = <Checkbox aria-label={t('全选本页可删除的页面')} disabled={!available.length || busy || loading}
    checked={!!checked.length && checked.length === available.length}
    indeterminate={!!checked.length && checked.length < available.length}
    onChange={e => setSelected(e.target.checked ? available.map(row => row.decorateId) : [])} />;

  return <section className="mpl-library" aria-label={t('页面管理')}>
    <div className="mpl-tools">
      <div className="mpl-filter" role="group" aria-label={t('发布状态')}>
        {[[-1, t('全部')], [1, t('已发布')], [0, t('草稿')]].map(([value, label]) =>
          <button key={value} aria-pressed={status === value} onClick={() => { setStatus(Number(value)); setPage(1); }}>{label}</button>)}
      </div>
      <Input className="mpl-search" prefix={<IconSearch />} showClear placeholder={t('搜索页面名称或店铺')}
        aria-label={t('搜索页面名称或店铺')} value={input} onChange={setInput}
        onEnterPress={() => { setKeyword(input.trim()); setPage(1); }} />
      <Tooltip content={t('刷新')}><Button aria-label={t('刷新')} type="tertiary" theme="borderless"
        icon={<IconRefresh />} loading={loading} onClick={() => setReload(n => n + 1)} /></Tooltip>
      {!hideCreate && <div className="mpl-create">
        {pc ? <Dropdown trigger="click" position="bottomRight" render={<Dropdown.Menu>
          <Dropdown.Item onClick={props.onImport}>{t('从模板导入')}</Dropdown.Item>
          <Dropdown.Item onClick={pc.importLink}>{t('从分享链接导入')}</Dropdown.Item>
        </Dropdown.Menu>}>
          <Button theme="outline" type="tertiary" icon={<IconTemplate />}>{t('导入页面')} <IconChevronDown /></Button>
        </Dropdown> : <Button theme="outline" type="tertiary" icon={<IconTemplate />} onClick={props.onImport}>{t('从模板导入')}</Button>}
        {create}
      </div>}
    </div>
    {error ? <div className="mpl-empty" role="alert">{error}<Button onClick={() => setReload(n => n + 1)}>{t('重新加载')}</Button></div>
      : <Spin spinning={loading || busy}>
        {rows.length > 0 ? <>
          {checked.length ? <div className="mpl-selection">
            {selectAll}<strong>{t('已选择')} {checked.length} {t('项')}</strong>
            <Button size="small" theme="borderless" onClick={clear}>{t('取消选择')}</Button>
            <Popconfirm title={t('确认删除选中的 {count} 个页面？', { count: checked.length })}
              onConfirm={() => run(() => props.onBatch(checked, clear))}>
              <Button size="small" type="danger" icon={<IconDelete />}>{t('批量删除')}</Button>
            </Popconfirm>
          </div> : <div className="mpl-row mpl-head">
            {selectAll}<span className="mpl-col-name">{t('页面名称')}</span><span className="mpl-all">{t('全选本页')}</span><span>{pc ? t('页面类型') : t('店铺')}</span><span>{t('发布状态')}</span>
            {sortTime || <span>{t('更新时间')}</span>}<span>{t('操作')}</span>
          </div>}
          {rows.map(row => {
            const id = row.decorateId;
            const name = row.decorateTitle || row.bingdingH5Name || props.defaultName;
            const owner = pc ? pc.typeLabel(row.pageType) : row.shopName || (Number(row.shopId) === 0 ? t('平台') : row.shopId ? t('店铺') + ' ' + row.shopId : '--');
            const home = isDefault(row);
            const published = Number(row.status) === 1;
            const chosen = selected.includes(id);
            const edit = () => props.onEdit(id);
            return <article className="mpl-row mpl-item" key={id} data-selected={chosen} data-default={home}>
              <Checkbox checked={chosen} disabled={home || busy || loading} aria-label={t('选择') + ' ' + name}
                onChange={e => setSelected(e.target.checked ? [...selected, id] : selected.filter(v => v !== id))} />
              <div className="mpl-identity">
                <div className="mpl-symbol" aria-hidden="true"><i /><i /><i /></div>
                <div className="mpl-info">
                  <div className="mpl-name">{pc ? pc.title(row) : <button title={name} onClick={edit}>{name}</button>}
                    {home && <span>{pc && (row.pageType ?? 1) === 1 ? t('当前首页') : t('默认页')}</span>}</div>
                  <small title={row.bingdingH5Name}>ID {id}{!pc && pageType === 1 && row.bingdingH5Name && ' · ' + t('绑定H5页面') + ' ' + row.bingdingH5Name}</small>
                </div>
              </div>
              <span className="mpl-owner" title={owner}>{owner}</span>
              <span className="mpl-state" data-live={published}>{published ? t('已发布') : t('草稿')}</span>
              <time title={props.formatTime(row.updateTime)}>{props.formatTime(row.updateTime).slice(0, 16)}</time>
              <div className="mpl-actions">
                <Button size="small" icon={<IconEdit />} onClick={edit}>{t('装修')}</Button>
                {home ? (row.pageType ?? pageType) !== 3 && <Button theme="borderless" type="tertiary" size="small" onClick={() => props.onSwitch(row)}>{t('更换默认页')}</Button>
                  : props.onDefault && <Popconfirm title={t('确定将「{name}」设为默认页？', { name })} onConfirm={() => run(() => props.onDefault!(row))}>
                    <Button theme="borderless" type="tertiary" size="small">{t('设为默认')}</Button>
                  </Popconfirm>}
                <Tooltip content={t('复制')}><Button theme="borderless" type="tertiary" size="small" icon={<IconCopy />}
                  aria-label={t('复制')} onClick={() => run(() => props.onCopy(row))} /></Tooltip>
                {pc?.more(row)}
                {!home && <Popconfirm title={t('确定删除「{name}」？', { name })} onConfirm={() => run(() => props.onRemove(row))}>
                  <Button theme="borderless" className="mpl-delete" type="tertiary" size="small" title={t('删除')} aria-label={t('删除')} icon={<IconDelete />} />
                </Popconfirm>}
              </div>
            </article>;
          })}
          <ListPager page={page} total={total} pageSize={size} onChange={setPage} onSizeChange={n => { setSize(n); setPage(1); }} />
        </> : <div className="mpl-empty">
          {!loading && <><IconFile size="extra-large" />
            <strong>{filtered ? t('没有匹配的页面') : t('暂无页面')}</strong>
            {filtered ? <Button onClick={() => { setStatus(-1); setKeyword(''); setInput(''); setPage(1); }}>{t('清空筛选')}</Button>
              : !hideCreate && create}</>}
        </div>}
      </Spin>}
  </section>;
}
