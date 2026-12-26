import { useEffect, useMemo, useRef, useState } from 'react';
import { Spin } from '@douyinfe/semi-ui';
import { IconClose, IconSearch } from '@douyinfe/semi-icons';
import { apiGet } from '../api';
import type { NavGroup } from '../config/adminMenu';
import { useI18n } from '../i18n';
import {
  buildSearchCatalog,
  searchCatalog,
  type GroupedSearchResults,
  type SearchResultItem,
} from '../search/catalog';
import { SEARCH_ANCHOR_PARAM, SEARCH_FALLBACK_PARAM, SEARCH_TAB_PARAM } from '../search/navigation';

/**
 * 功能检索（页面 / 页签 / 设置项三级直达）。
 *
 * 对齐 v6.0.1 admin 全局查找：本地目录（可见菜单 + 登记表）三组结果、
 * ↑↓/Enter 键盘导航、设置项锚点定位闪烁；后端 searchMenu 结果并入
 * 页面组补隐藏页（权限由后端过滤）。Ctrl+K 唤起为我方增量（v6 无）。
 * 【原版有·v6.0.1】检索形态；【原版有·我方改口径】Ctrl+K。
 */

interface MenuSearchResult {
  authorityId: number;
  authorityName: string;
  authorityNames: string[];
  authoritySn: string;
  routeLink?: string;
}

const ALIAS: Record<string, string> = {
  product: 'products',
  productManage: 'products',
  order: 'orders',
  orderManage: 'orders',
  member: 'members',
  memberManage: 'members',
  contentManage: 'content',
  coupon: 'couponManage',
  groupon: 'grouponPromotionManage',
  seckill: 'seckillManage',
};

const GROUP_TITLES: Array<{ kind: keyof GroupedSearchResults; title: string }> = [
  { kind: 'page', title: '页面' },
  { kind: 'tab', title: '页签' },
  { kind: 'setting', title: '设置项' },
];

export default function MenuSearch({
  groups,
  onNavigate,
}: {
  /** 当前账号可见菜单（AdminLayout 已做角色/模式/授权过滤） */
  groups: NavGroup[];
  onNavigate: (page: string, params?: Record<string, string>) => void;
}) {
  const { t, locale } = useI18n();
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [remote, setRemote] = useState<MenuSearchResult[]>([]);
  const [activeId, setActiveId] = useState('');
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const composingRef = useRef(false);

  const catalog = useMemo(() => {
    const entries = buildSearchCatalog(groups);
    if (locale === 'zh-CN') return entries;
    return entries.map(item => ({
      ...item, keywords: [...item.keywords, t(item.title), ...item.trail.map(part => t(part))],
    }));
  }, [groups, locale, t]);
  const shortcuts = useMemo(() => ['dashboard', 'products', 'orders', 'members', 'globalSetting']
    .map(page => catalog.find(item => item.id === 'page:' + page))
    .filter((item): item is SearchResultItem => !!item), [catalog]);
  const grouped = useMemo(() => searchCatalog(catalog, keyword), [catalog, keyword]);

  // 后端 searchMenu 补隐藏页：本地目录已有的页面不重复出
  const remoteItems = useMemo<SearchResultItem[]>(() => {
    const localPages = new Set(grouped.page.map((item) => item.page));
    const byKey = new Map(
      catalog.filter((i) => i.kind === 'page').map((i) => [i.id.slice(5), i]),
    );
    const items: SearchResultItem[] = [];
    remote.forEach((item, index) => {
      const page =
        byKey.get(item.authoritySn)?.page || byKey.get(ALIAS[item.authoritySn] || '')?.page || null;
      if (!page || localPages.has(page)) return;
      localPages.add(page);
      items.push({
        id: `remote:${item.authorityId}-${item.authoritySn}`,
        kind: 'page',
        title: item.authorityName,
        trail:
          item.authorityNames && item.authorityNames.length
            ? item.authorityNames
            : [item.authorityName],
        keywords: [],
        page,
        order: 100000 + index,
      });
    });
    return items;
  }, [remote, grouped.page, catalog]);

  const query = keyword.trim();
  const flat = useMemo(
    () => query ? [...grouped.page, ...remoteItems, ...grouped.tab, ...grouped.setting] : shortcuts,
    [query, grouped, remoteItems, shortcuts],
  );
  const activeIndex = Math.max(0, flat.findIndex(item => item.id === activeId));
  const hasResults = flat.length > 0;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || event.isComposing) return;
      const overlays = document.querySelectorAll('dialog[open], .semi-modal-wrap, .semi-sidesheet-wrapper');
      if (Array.from(overlays).some(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
      setVisible(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!visible || !query) return;
    let active = true;
    setLoading(true);
    setFailed(false);
    const timer = window.setTimeout(async () => {
      try {
        const result = await apiGet<MenuSearchResult[]>('/panel/panel/searchMenu', { keyword: query });
        if (active) setRemote(Array.isArray(result) ? result : []);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, visible, retry]);

  const search = (value: string) => {
    setKeyword(value);
    setVisible(true);
    if (value.trim() === query) return;
    setRemote([]);
    setActiveId('');
    setFailed(false);
    setLoading(!!value.trim());
    rootRef.current?.querySelector('.topbar-menu-search__results')?.scrollTo(0, 0);
  };

  const pick = (item: SearchResultItem) => {
    setVisible(false);
    setKeyword('');
    setRemote([]);
    setActiveId('');
    setLoading(false);
    setFailed(false);
    inputRef.current?.blur();
    const params: Record<string, string> = {};
    if (item.tab) params[SEARCH_TAB_PARAM] = item.tab;
    if (item.anchor) params[SEARCH_ANCHOR_PARAM] = item.anchor;
    if (item.fallbackAnchor) params[SEARCH_FALLBACK_PARAM] = item.fallbackAnchor;
    onNavigate(item.page, Object.keys(params).length ? params : undefined);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (composingRef.current || event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setVisible(false);
      inputRef.current?.blur();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!hasResults) return;
      event.preventDefault();
      const next = (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length;
      setActiveId(flat[next].id);
      rootRef.current?.querySelector('#menu-hit-' + next)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && visible && hasResults) {
      event.preventDefault();
      pick(flat[activeIndex]);
    }
  };

  const renderGroup = (
    kind: keyof GroupedSearchResults,
    title: string,
    items: SearchResultItem[],
  ) => {
    if (!items.length) return null;
    return (
      <div className="topbar-menu-search__group" key={kind}>
        <div className="topbar-menu-search__group-title">{t(title)}</div>
        {items.map((item) => {
          const index = flat.indexOf(item);
          const trail = item.trail.slice(0, item.trail[item.trail.length - 1] === item.title ? -1 : undefined);
          return (
            <button
              type="button"
              key={item.id}
              id={'menu-hit-' + index}
              role="option"
              tabIndex={-1}
              aria-selected={index === activeIndex}
              className={`topbar-menu-search__item${index === activeIndex ? ' is-active' : ''}`}
              onMouseMove={() => setActiveId(item.id)}
              onClick={() => pick(item)}
            >
              <span className="topbar-menu-search__item-title">{t(item.title)}</span>
              {!!trail.length && <span className="topbar-menu-search__item-trail">
                {trail.map((seg) => t(seg)).join(' / ')}
              </span>}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="topbar-menu-search" ref={rootRef} data-open={visible || undefined}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setVisible(false); }}>
      <div className="nav-search-input" onClick={event => {
        if (!(event.target as Element).closest('button')) inputRef.current?.focus();
      }}>
        <IconSearch aria-hidden="true" />
        <input ref={inputRef} type="text" role="combobox" autoComplete="off"
          aria-label={t('搜索功能')} aria-autocomplete="list" aria-expanded={visible}
          aria-controls={visible ? 'menu-hits' : undefined}
          aria-activedescendant={visible && hasResults ? 'menu-hit-' + activeIndex : undefined}
          placeholder={t('搜索页面、页签或设置项')} value={keyword}
          onChange={event => search(event.target.value)} onKeyDown={onKeyDown}
          onCompositionStart={() => { composingRef.current = true; }}
          onCompositionEnd={() => { composingRef.current = false; }}
          onFocus={() => setVisible(true)} onClick={() => setVisible(true)} />
        {keyword ? <button type="button" aria-label={t('清空')} onMouseDown={e => e.preventDefault()}
          onClick={() => { search(''); inputRef.current?.focus(); }}><IconClose /></button>
          : <kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>}
        {visible && <button className="nav-search-dismiss" type="button" onMouseDown={e => e.preventDefault()}
          onClick={() => { setVisible(false); inputRef.current?.blur(); }}>{t('取消')}</button>}
      </div>
      {visible && (
        <div className="topbar-menu-search__panel" onMouseDown={event => event.preventDefault()}>
          <div className="topbar-menu-search__results" id="menu-hits" role="listbox" aria-label={t('搜索功能')}>
            {!query ? renderGroup('page', '快捷入口', shortcuts) : <>
              {renderGroup('page', GROUP_TITLES[0].title, [...grouped.page, ...remoteItems])}
              {renderGroup('tab', GROUP_TITLES[1].title, grouped.tab)}
              {renderGroup('setting', GROUP_TITLES[2].title, grouped.setting)}
            </>}
            {!hasResults && !loading && !failed && <div className="topbar-menu-search__state">{t('没有找到相关功能')}</div>}
          </div>
          {failed && <div className="nav-search-failure" role="status">{t('在线搜索失败')}
            <button type="button" onClick={() => { setRetry(n => n + 1); inputRef.current?.focus(); }}>{t('重试')}</button>
          </div>}
          <div className="nav-search-help">
            {loading && <Spin size="small" />}
            <span>↑ ↓ {t('选择')}</span><span>Enter {t('打开')}</span><span>Esc {t('关闭')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
