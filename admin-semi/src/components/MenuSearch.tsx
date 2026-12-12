import { useEffect, useMemo, useRef, useState } from 'react';
import { Empty, Input, Spin } from '@douyinfe/semi-ui';
import { IconSearch } from '@douyinfe/semi-icons';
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
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [remote, setRemote] = useState<MenuSearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const timer = useRef<number | null>(null);
  const blurTimer = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const composingRef = useRef(false);

  const catalog = useMemo(() => buildSearchCatalog(groups), [groups]);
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

  const flat = useMemo(
    () => [...grouped.page, ...remoteItems, ...grouped.tab, ...grouped.setting],
    [grouped, remoteItems],
  );
  const hasResults = flat.length > 0;

  useEffect(() => {
    setActiveIndex(0);
  }, [keyword, flat.length]);

  // Ctrl+K / Cmd+K 唤起（我方增量，v6 无全局快捷键）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        const input = rootRef.current?.querySelector<HTMLInputElement>('input');
        input?.focus();
        input?.select();
        if (keyword.trim()) setVisible(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keyword]);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    };
  }, []);

  const search = (value: string) => {
    setKeyword(value);
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (!value.trim()) {
      setVisible(false);
      setRemote([]);
      return;
    }
    setVisible(true);
    timer.current = window.setTimeout(async () => {
      setLoading(true);
      try {
        const result = await apiGet<MenuSearchResult[]>('/panel/panel/searchMenu', {
          keyword: value.trim(),
        });
        setRemote(Array.isArray(result) ? result : []);
      } catch {
        setRemote([]);
      } finally {
        setLoading(false);
      }
    }, 220);
  };

  const pick = (item: SearchResultItem) => {
    setVisible(false);
    setKeyword('');
    setRemote([]);
    const params: Record<string, string> = {};
    if (item.tab) params[SEARCH_TAB_PARAM] = item.tab;
    if (item.anchor) params[SEARCH_ANCHOR_PARAM] = item.anchor;
    if (item.fallbackAnchor) params[SEARCH_FALLBACK_PARAM] = item.fallbackAnchor;
    onNavigate(item.page, Object.keys(params).length ? params : undefined);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (composingRef.current) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!hasResults) return;
      event.preventDefault();
      setVisible(true);
      setActiveIndex((prev) => {
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        return (prev + delta + flat.length) % flat.length;
      });
    } else if (event.key === 'Enter') {
      const item = flat[activeIndex] || flat[0];
      if (item) pick(item);
    } else if (event.key === 'Escape') {
      setVisible(false);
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
          return (
            <button
              type="button"
              key={item.id}
              className={`topbar-menu-search__item${index === activeIndex ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseDown={() => pick(item)}
            >
              <span className="topbar-menu-search__item-title">{t(item.title)}</span>
              <span className="topbar-menu-search__item-trail">
                {item.trail.map((seg) => t(seg)).join(' / ')}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="topbar-menu-search" ref={rootRef}>
      <Input
        prefix={<IconSearch />}
        value={keyword}
        placeholder={t('在这里查找功能，一键直达')}
        onChange={search}
        onKeyDown={onKeyDown}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
        }}
        onFocus={() => {
          if (keyword.trim()) setVisible(true);
        }}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setVisible(false), 160);
        }}
      />
      {visible && (
        <div className="topbar-menu-search__panel" onMouseDown={(event) => event.preventDefault()}>
          {hasResults ? (
            <>
              {renderGroup('page', GROUP_TITLES[0].title, [...grouped.page, ...remoteItems])}
              {renderGroup('tab', GROUP_TITLES[1].title, grouped.tab)}
              {renderGroup('setting', GROUP_TITLES[2].title, grouped.setting)}
            </>
          ) : loading ? (
            <div className="topbar-menu-search__state">
              <Spin size="small" />
            </div>
          ) : (
            <Empty description={t('没有找到相关功能')} style={{ padding: 16 }} />
          )}
        </div>
      )}
    </div>
  );
}
