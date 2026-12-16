import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type KeyboardEvent, type MouseEvent, type WheelEvent } from 'react';
import { pageTitles } from '../config/adminMenu';
import { useI18n } from '../i18n';
import type { PageKey } from './AdminLayout';
import './PageTabs.css';

/** 已打开的后台页面。key 对应 ?page=，search 保存该页最近一次的完整查询条件。 */
interface AdminPageTab {
  key: string;
  search: string;
  closable: boolean;
}

interface ContextMenuState {
  x: number;
  y: number;
  key: string;
}

const HOME_KEY = 'dashboard';
/** 仅当前浏览器标签页会话有效：刷新保留，不同浏览器标签页互不影响（同 Java Admin store/tabs）。 */
const STORAGE_KEY = 'nextrade-admin-page-tabs-v1';
const EDGE_GAP = 24;

const normalizeSearch = (value: string): string => {
  if (!value || value === '?') return '';
  return value.startsWith('?') ? value : `?${value}`;
};

const homeTab = (): AdminPageTab => ({ key: HOME_KEY, search: '', closable: false });

function normalizeTabs(input: unknown): AdminPageTab[] {
  const raw = Array.isArray(input) ? input : [];
  const seen = new Set<string>();
  const tabs: AdminPageTab[] = [homeTab()];
  seen.add(HOME_KEY);
  raw.forEach((item: any) => {
    const key = typeof item?.key === 'string' ? item.key.trim() : '';
    if (!key || seen.has(key)) return;
    seen.add(key);
    tabs.push({
      key,
      search: key === HOME_KEY ? '' : normalizeSearch(String(item?.search || '')),
      closable: key !== HOME_KEY,
    });
  });
  return tabs;
}

function loadTabs(): AdminPageTab[] {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    return normalizeTabs(parsed?.tabs);
  } catch {
    return [homeTab()];
  }
}

function upsertTab(tabs: AdminPageTab[], key: string, search: string): AdminPageTab[] {
  const normalized = normalizeSearch(search);
  const index = tabs.findIndex((item) => item.key === key);
  if (index === -1) return [...tabs, { key, search: key === HOME_KEY ? '' : normalized, closable: key !== HOME_KEY }];
  const nextSearch = key === HOME_KEY ? '' : normalized;
  if (tabs[index].search === nextSearch) return tabs;
  const next = tabs.slice();
  next[index] = { ...next[index], search: nextSearch };
  return next;
}

/**
 * Admin 横向页面标签栏（对齐 Java Admin layouts/base/lib/pageTabs.vue）。
 *
 * - 首页固定第一位、不可关闭；访问过的页面自动加入，标题取当前语言；
 * - 点击切换并恢复该页最后查询条件；关闭当前标签时优先进入右侧标签，无则左侧；
 * - 右键菜单：关闭其他 / 关闭到左侧 / 关闭到右侧 / 刷新当前页；
 * - 可拖拽排序（首页固定）；滚轮横向滚动；选中标签自动滚入可见区域；
 * - 状态存 sessionStorage，刷新页面保留。
 */
export default function PageTabs({ page, onPageChange }: { page: PageKey; onPageChange: (page: PageKey, params?: Record<string, string>) => void }) {
  const { t } = useI18n();
  const [tabs, setTabs] = useState<AdminPageTab[]>(() => upsertTab(loadTabs(), page, window.location.search));
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [drag, setDragState] = useState<{ from: number; to: number } | null>(null);
  const dragRef = useRef<{ from: number; to: number } | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef(new Map<string, HTMLDivElement>());

  const setDrag = (value: { from: number; to: number } | null) => {
    dragRef.current = value;
    setDragState(value);
  };

  const titleOf = (key: string) => t(pageTitles[key] || key);

  const scrollToTab = (key: string) => {
    requestAnimationFrame(() => {
      let attempts = 0;
      const ensureVisible = () => {
        const wrapper = wrapperRef.current;
        const tabEl = tabRefs.current.get(key);
        if (!wrapper || !tabEl) {
          if (attempts++ < 10) requestAnimationFrame(ensureVisible);
          return;
        }
        const tabRect = tabEl.getBoundingClientRect();
        const wrapperRect = wrapper.getBoundingClientRect();
        const leftOverflow = tabRect.left - wrapperRect.left - EDGE_GAP;
        const rightOverflow = tabRect.right - wrapperRect.right + EDGE_GAP;
        if (leftOverflow < 0) wrapper.scrollLeft += leftOverflow;
        else if (rightOverflow > 0) wrapper.scrollLeft += rightOverflow;
        if (attempts++ < 10 && (leftOverflow < 0 || rightOverflow > 0)) requestAnimationFrame(ensureVisible);
      };
      requestAnimationFrame(ensureVisible);
    });
  };

  // 页面切换 / 同页查询参数变化（AdminLayout openPage 会派发 popstate）都同步到当前标签。
  useEffect(() => {
    const sync = () => setTabs((prev) => upsertTab(prev, page, window.location.search));
    sync();
    scrollToTab(page);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [page]);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ tabs, activeTab: page }));
    } catch {
      // 隐私模式/配额满时仅本次内存会话生效
    }
  }, [tabs, page]);

  // 右键菜单：点击外部、Esc、页面滚动/缩放时关闭。
  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = (event: Event) => {
      const target = event.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest('.admin-tabs-context-menu')) return;
      setContextMenu(null);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    const onResize = () => setContextMenu(null);
    window.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onResize);
    return () => {
      window.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onResize);
    };
  }, [contextMenu]);

  const activateTab = (tab: AdminPageTab) => {
    setContextMenu(null);
    if (tab.key === page) return;
    try {
      const url = new URL(window.location.href);
      url.search = tab.search || '';
      if (!url.searchParams.get('page')) url.searchParams.set('page', tab.key);
      window.history.replaceState(null, '', url);
    } catch {
      // URL 恢复失败仍调用页面切换，由 App 写入当前页
    }
    onPageChange(tab.key);
  };

  const handleClose = (event: MouseEvent, tab: AdminPageTab) => {
    event.stopPropagation();
    if (!tab.closable) return;
    setContextMenu(null);
    const index = tabs.findIndex((item) => item.key === tab.key);
    if (index === -1) return;
    const remaining = tabs.filter((item) => item.key !== tab.key);
    setTabs(remaining);
    if (tab.key === page) {
      const next = remaining[index] || remaining[index - 1];
      if (next) activateTab(next);
    }
  };

  const canCloseLeft = (key: string) => {
    const index = tabs.findIndex((item) => item.key === key);
    return index > 0 && tabs.slice(0, index).some((item) => item.closable);
  };
  const canCloseRight = (key: string) => {
    const index = tabs.findIndex((item) => item.key === key);
    return index >= 0 && index < tabs.length - 1;
  };
  const closeTabs = (type: 'other' | 'left' | 'right', tab: AdminPageTab) => {
    const index = tabs.findIndex((item) => item.key === tab.key);
    if (index === -1) return;
    let remaining: AdminPageTab[];
    if (type === 'other') remaining = tabs.filter((item) => !item.closable || item.key === tab.key);
    else if (type === 'left') remaining = tabs.filter((item, i) => i >= index || !item.closable);
    else remaining = tabs.filter((item, i) => i <= index || !item.closable);
    setTabs(remaining);
    setContextMenu(null);
    if (!remaining.some((item) => item.key === page)) activateTab(tab);
  };

  /** 重新加载指定标签：直接整页导航到该标签最后一次地址。 */
  const refreshTab = (tab: AdminPageTab) => {
    setContextMenu(null);
    const url = new URL(window.location.href);
    url.search = tab.search || '';
    if (!url.searchParams.get('page')) url.searchParams.set('page', tab.key);
    window.location.assign(url.toString());
  };

  const previewTabs = useMemo(() => {
    if (!drag || drag.from === drag.to) return tabs;
    const list = tabs.slice();
    const [moved] = list.splice(drag.from, 1);
    list.splice(drag.to, 0, moved);
    return list;
  }, [tabs, drag]);

  const draggingKey = drag ? tabs[drag.from]?.key || '' : '';

  const handleDragStart = (tab: AdminPageTab, event: ReactDragEvent<HTMLDivElement>) => {
    if (!tab.closable) {
      event.preventDefault();
      return;
    }
    const index = tabs.findIndex((item) => item.key === tab.key);
    if (index <= 0) return;
    setContextMenu(null);
    setDrag({ from: index, to: index });
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', tab.key);
    }
  };

  const handleDragOver = (previewIndex: number, event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const current = dragRef.current;
    if (!current) return;
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const item = previewTabs[previewIndex];
    if (!item) return;
    const target = tabs.findIndex((tab) => tab.key === item.key);
    if (target === current.from) return;
    const to = Math.max(1, target);
    if (to !== current.to) setDrag({ from: current.from, to });
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const current = dragRef.current;
    if (current && current.from !== current.to) {
      const from = current.from;
      const to = current.to;
      setTabs((prev) => {
        if (from <= 0 || from >= prev.length) return prev;
        const next = prev.slice();
        const [moved] = next.splice(from, 1);
        next.splice(Math.max(1, Math.min(to, next.length)), 0, moved);
        return next;
      });
    }
    setDrag(null);
  };

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    const wrapper = wrapperRef.current;
    if (!wrapper || wrapper.scrollWidth <= wrapper.clientWidth) return;
    event.preventDefault();
    wrapper.scrollLeft += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  };

  const openContextMenu = (event: MouseEvent, key: string) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 176;
    const menuHeight = 176;
    setContextMenu({
      key,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
    });
  };

  const menuTab = contextMenu ? tabs.find((item) => item.key === contextMenu.key) : undefined;

  return (
    <div className="admin-page-tabs" aria-label={t('页面标签')}>
      <div ref={wrapperRef} className="admin-tabs-wrapper" onWheel={handleWheel} onScroll={() => setContextMenu(null)}>
        <div className="admin-tabs-container" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
          {previewTabs.map((tab, index) => {
            const active = page === tab.key;
            const label = titleOf(tab.key);
            const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                activateTab(tab);
              }
            };
            return (
              <div
                key={tab.key}
                ref={(el) => {
                  if (el) tabRefs.current.set(tab.key, el);
                  else tabRefs.current.delete(tab.key);
                }}
                className={`admin-tab-item${active ? ' is-active' : ''}${draggingKey === tab.key ? ' is-dragging' : ''}`}
                draggable={tab.closable}
                onDragStart={(event) => handleDragStart(tab, event)}
                onDragOver={(event) => handleDragOver(index, event)}
                onDragEnd={() => setDrag(null)}
                onContextMenu={(event) => openContextMenu(event, tab.key)}
              >
                <div
                  className="admin-tab-content"
                  role="tab"
                  aria-selected={active}
                  tabIndex={0}
                  title={label}
                  onClick={() => activateTab(tab)}
                  onKeyDown={onTabKeyDown}
                >
                  {tab.closable ? (
                    <svg aria-hidden="true" className="admin-tab-drag-icon" viewBox="0 0 12 12" width="12" height="12">
                      {[2.5, 6, 9.5].flatMap((y) => [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.15" fill="currentColor" />))}
                    </svg>
                  ) : (
                    <span className="admin-tab-home-icon">
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="13" height="13">
                        <path fill="currentColor" d="M12 2.6 2.4 11.2a1 1 0 0 0 .66 1.75H5v7.15A1.9 1.9 0 0 0 6.9 22H9.7v-6.4a1 1 0 0 1 1-1h2.6a1 1 0 0 1 1 1V22h2.8a1.9 1.9 0 0 0 1.9-1.9v-7.15h1.94a1 1 0 0 0 .66-1.75L12 2.6Z" />
                      </svg>
                    </span>
                  )}
                  <span className="admin-tab-title">{label}</span>
                  {tab.closable ? (
                    <button
                      type="button"
                      className="admin-tab-close"
                      title={t('关闭')}
                      aria-label={`${t('关闭')} ${label}`}
                      onClick={(event) => handleClose(event, tab)}
                    >
                      <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12">
                        <path fill="currentColor" d="m6.7 6 4.1-4.1a.5.5 0 0 0-.7-.7L6 5.3 1.9 1.2a.5.5 0 0 0-.7.7L5.3 6 1.2 10.1a.5.5 0 0 0 .7.7L6 6.7l4.1 4.1a.5.5 0 0 0 .7-.7L6.7 6Z" />
                      </svg>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {contextMenu && menuTab ? (
        <div className="admin-tabs-context-menu" role="menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
          <button type="button" role="menuitem" onClick={() => closeTabs('other', menuTab)}>{t('关闭其他')}</button>
          <button type="button" role="menuitem" disabled={!canCloseLeft(menuTab.key)} onClick={() => closeTabs('left', menuTab)}>{t('关闭到左侧')}</button>
          <button type="button" role="menuitem" disabled={!canCloseRight(menuTab.key)} onClick={() => closeTabs('right', menuTab)}>{t('关闭到右侧')}</button>
          <button type="button" role="menuitem" onClick={() => refreshTab(menuTab)}>{t('刷新当前页')}</button>
        </div>
      ) : null}
    </div>
  );
}
