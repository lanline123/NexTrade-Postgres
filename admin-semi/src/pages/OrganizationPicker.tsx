import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, ArrowRightLeft, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, LayoutGrid, List, MapPin, Pin, RefreshCw, Search, ShoppingBag, Star, Store, X } from 'lucide-react';
import OrganizationScene from './OrganizationScene';
import { apiGet, apiPost, setToken } from '../api';
import { useI18n } from '../i18n';
import { organizationOrder, organizationPreferences, recordOrganization, saveOrganizationPreferences, type OrganizationPreferences } from './organizationPreferences';
import './organization-picker.css';

interface Shop {
  shopId: number;
  shopTitle: string;
  shopType?: number;
  shopLogo?: string;
}
interface Memberships {
  userinfo?: { adminId?: number; username?: string; adminType?: string; avatar?: string };
  shopTypes?: number[];
  shop?: { records?: Shop[]; list?: Shop[]; total?: number };
}
interface Choice {
  key: string;
  title: string;
  subtitle: string;
  kind: 'admin' | 'shop' | 'store' | 'pickup' | 'vendor';
  shop?: Shop;
}
interface Props {
  account: string;
  logo?: string;
  adminId?: number;
  adminType: string;
  onBack: () => void;
  onSuccess: () => void;
}

function OrganizationIcon({ item, logo }: { item: Choice; logo?: string }) {
  const [failed, setFailed] = useState(false);
  const Icon = { admin: LayoutGrid, shop: ShoppingBag, store: Store, pickup: MapPin, vendor: Building2 }[item.kind];
  return (
    <span className={'org-icon org-icon--' + item.kind + (logo && !failed ? ' has-logo' : '')} aria-hidden="true">
      {logo && !failed ? <img loading="lazy" src={logo} alt="" onError={() => setFailed(true)} /> : <Icon />}
    </span>
  );
}

export default function OrganizationPicker({ account, logo, adminId, adminType, onBack, onSuccess }: Props) {
  const { t } = useI18n();
  const [memberships, setMemberships] = useState<Memberships>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [tab, setTab] = useState<'all' | 'favorites' | 'recent'>('all');
  const [category, setCategory] = useState('all');
  const [total, setTotal] = useState(0);
  const [accountId, setAccountId] = useState(adminId);
  const [prefs, setPrefs] = useState(() => organizationPreferences(adminId));
  const [autoSeconds, setAutoSeconds] = useState(0);
  const autoChecked = useRef(false);
  const autoTimer = useRef<number | undefined>(undefined);
  const [pending, setPending] = useState('');
  const [failure, setFailure] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const busy = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [loadedKey, setLoadedKey] = useState('');
  // 在“全部”中收藏或设默认时保持卡片位置，避免鼠标下方的组织突然改变。
  const [initialPrefs, setInitialPrefs] = useState(prefs);
  const order = organizationOrder(tab === 'all' ? initialPrefs : prefs, tab);
  const orderIds = order.filter(key => key.startsWith('shop:')).map(key => key.slice(5)).join(',');
  const only = tab !== 'all';
  const requestKey = JSON.stringify([term, category, tab, page, pageSize, orderIds, reload]);
  const loading = !loadFailed && (requestKey !== loadedKey || keyword.trim() !== term);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(keyword.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    if (keyword.trim() !== term) return;
    let active = true;
    setLoadFailed(false);
    apiGet<Memberships>('/merchant/shop/myShop', {
      organizationPicker: true, page, size: pageSize, keyword: term || undefined,
      shopType: category === 'all' ? undefined : Number(category),
      organizationOrder: orderIds || undefined, organizationOnly: only,
    }).then(data => {
      if (!active) return;
      if (!data?.shop) throw new Error();
      const id = data.userinfo?.adminId;
      if (id && id !== accountId) {
        setAccountId(id);
        const saved = organizationPreferences(id);
        setPrefs(saved);
        setInitialPrefs(saved);
      }
      const count = data.shop.total ?? data.shop.records?.length ?? data.shop.list?.length ?? 0;
      const last = Math.max(1, Math.ceil(count / pageSize));
      if (page > last) { setPage(last); return; }
      setMemberships(data);
      if (!term && !only && category === 'all') setTotal(count);
      setLoadedKey(requestKey);
      if (list.current) list.current.scrollTop = 0;
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [requestKey, term, category, page, pageSize, orderIds, only, accountId, keyword]);

  const user = memberships?.userinfo;
  const username = user?.username || account;
  const type = user?.adminType || adminType;
  const base: Choice | undefined = type === 'admin'
    ? { key: 'admin', kind: 'admin', title: t('管理后台'), subtitle: t('平台运营与管理') }
    : type === 'vendor' || type === 'suppliers'
      ? { key: 'vendor', kind: 'vendor', title: t('供应商后台'), subtitle: username }
      : undefined;
  const overall = total + Number(!!base);
  const single = overall === 1;
  const hasTypes = (memberships?.shopTypes?.length ?? 0) + Number(!!base) > 1;
  const baseMatch = base && (category === 'all' || category === '0') && (!only || order.includes(base.key)) &&
    (base.title + ' ' + base.subtitle).toLocaleLowerCase().includes(term.toLocaleLowerCase());
  const shops = memberships?.shop?.records ?? memberships?.shop?.list ?? [];
  const matchedShops = category === '0' ? 0 : Number(memberships?.shop?.total ?? shops.length);
  const pages = Math.max(1, Math.ceil(matchedShops / pageSize));
  const matches = matchedShops + Number(!!baseMatch);
  const results: Choice[] = [];
  if (base && baseMatch && page === 1) results.push(base);
  const shopLabel = (kind: number) => kind === 2 ? t('门店') : kind === 3 ? t('自提点') : t('店铺');
  if (category !== '0') for (const shop of shops) {
    const kind = shop.shopType === 2 ? 'store' : shop.shopType === 3 ? 'pickup' : 'shop';
    const label = shopLabel(shop.shopType ?? 1);
    results.push({ key: 'shop:' + shop.shopId, kind, shop, title: shop.shopTitle || label + ' ' + shop.shopId,
      subtitle: label + '  ·  ID ' + shop.shopId });
  }
  const rank = (key: string) => {
    const position = order.indexOf(key);
    return position < 0 ? order.length : position;
  };
  results.sort((a, b) => rank(a.key) - rank(b.key));

  const stopTimer = () => {
    autoChecked.current = true;
    window.clearTimeout(autoTimer.current);
  };
  const cancelAuto = () => { stopTimer(); setAutoSeconds(0); };
  const updatePrefs = (next: OrganizationPreferences) => {
    cancelAuto();
    if (!accountId) return;
    try {
      saveOrganizationPreferences(accountId, next);
      setPrefs(next);
      setFailure('');
    } catch { setFailure(t('无法保存组织偏好，请检查浏览器存储设置')); }
  };
  const filterChanged = () => {
    cancelAuto();
    setPage(1);
    setFailure('');
    setLoadFailed(false);
  };

  const enter = async (item: Choice) => {
    if (busy.current) return;
    cancelAuto();
    busy.current = true;
    setPending(item.key);
    setFailure('');
    try {
      if (item.shop) {
        // 后端对店铺、门店、自提点统一按 shop 校验绑定并换发店铺令牌。
        const shop = item.shop;
        const result = await apiPost<{ accessToken?: string; shopId?: number; authorities?: string[] }>(
          '/merchant/shop/choose', { adminType: 'shop', id: String(shop.shopId) },
        );
        if (!result?.accessToken || (result.shopId != null && Number(result.shopId) !== Number(shop.shopId))) {
          throw new Error(t('无法进入该组织，请重试'));
        }
        setToken(result.accessToken);
        localStorage.setItem('adminType', 'shop');
        localStorage.setItem('shopId', String(shop.shopId));
        localStorage.setItem('shopType', String(shop.shopType ?? 1));
        localStorage.setItem('shopTitle', shop.shopTitle || '');
        localStorage.setItem('admin_shop_view', '1');
        if (Array.isArray(result.authorities)) localStorage.setItem('admin_authorities', JSON.stringify(result.authorities));
      } else {
        // 登录响应已签发平台或供应商本身的令牌。
        localStorage.setItem('adminType', item.kind);
      }
      if (accountId) recordOrganization(accountId, item.key);
      localStorage.setItem('lastOpenTime', String(Math.floor(Date.now() / 1000)));
      onSuccess();
    } catch (err) {
      busy.current = false;
      setPending('');
      setFailure(err instanceof Error ? err.message : t('无法进入该组织，请重试'));
    }
  };

  const reset = () => {
    filterChanged();
    setKeyword('');
    setTerm('');
    search.current?.focus();
    if (list.current) list.current.scrollTop = 0;
  };
  const onKeys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing || busy.current) return;
    cancelAuto();
    const inSearch = e.target === search.current;
    if (e.target instanceof HTMLSelectElement || (e.target instanceof HTMLInputElement && !inSearch)) return;
    if (e.key === '/' && !inSearch && search.current && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      search.current.focus();
      return;
    }
    if (e.key === 'Escape' && keyword) { e.preventDefault(); reset(); return; }
    if ((inSearch || (single && e.target === heading.current)) && e.key === 'Enter' && results.length && !loading && !loadFailed) {
      e.preventDefault();
      void enter(results[0]);
      return;
    }
    if (loading || loadFailed || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('.org-entry') || []);
    if (!rows.length) return;
    const current = rows.indexOf(e.target as HTMLButtonElement);
    const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    if (current < 0 && (horizontal || (!inSearch && e.target !== heading.current))) return;
    e.preventDefault();
    const firstTop = rows[0].getBoundingClientRect().top;
    const secondRow = rows.findIndex(row => row.getBoundingClientRect().top > firstTop + 1);
    const columns = secondRow < 0 ? rows.length : secondRow;
    if (current >= 0 && current < columns && e.key === 'ArrowUp' && search.current) return search.current.focus();
    const step = horizontal ? 1 : columns;
    const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight';
    const next = current < 0 ? (forward ? 0 : rows.length - 1) : current + (forward ? step : -step);
    const target = rows[Math.min(rows.length - 1, Math.max(0, next))];
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  };

  const preferred = results.find(item => item.key === prefs.preferred);
  useEffect(() => {
    if (autoChecked.current || loading || loadFailed || !memberships) return;
    autoChecked.current = true;
    if (preferred) setAutoSeconds(3);
  }, [loading, loadFailed, memberships, preferred]);

  useEffect(() => {
    if (!autoSeconds || !preferred || pending || loading || loadFailed) return;
    autoTimer.current = window.setTimeout(() => {
      if (autoSeconds === 1) void enter(preferred);
      else setAutoSeconds(autoSeconds - 1);
    }, 1000);
    return () => window.clearTimeout(autoTimer.current);
  }, [autoSeconds, preferred, pending, loading, loadFailed]);

  const blocked = !!pending || loading;
  const displayed = loadFailed ? results.filter(item => !item.shop && !memberships) : results;
  return (
    <section className="org-picker" aria-labelledby="nt-org-title" onKeyDown={onKeys}
      onPointerDownCapture={stopTimer} onClickCapture={cancelAuto} onWheelCapture={cancelAuto} onTouchMoveCapture={cancelAuto}>
      <div className="org-heading">
        <div>
          <h1 id="nt-org-title" ref={heading} tabIndex={-1}>{t('选择进入的组织')}</h1>
          <div className="org-account">
            <span className="org-avatar" aria-hidden="true">
              {user?.avatar && !avatarFailed ? <img src={user.avatar} alt="" onError={() => setAvatarFailed(true)} /> :
                Array.from(username)[0]?.toUpperCase()}
            </span>
            <strong title={username}>{username}</strong>
            <button type="button" disabled={!!pending} onClick={onBack}><ArrowRightLeft />{t('切换账号')}</button>
          </div>
        </div>
        <OrganizationScene />
      </div>

      {overall > 1 && (
        <div className="org-toolbar">
          <div className="org-views" role="group" aria-label={t('筛选组织')}>
            {(['all', 'favorites', 'recent'] as const).map(value => (
              <button key={value} type="button" disabled={!!pending} aria-pressed={tab === value}
                onClick={() => { filterChanged(); setTab(value); }}>
                {value === 'all' ? <><LayoutGrid />{t('全部')}<span>{overall}</span></> :
                  value === 'favorites' ? <><Star />{t('我的收藏')}</> : <><Clock3 />{t('最近访问')}</>}
              </button>
            ))}
          </div>
          <div className="nt-control org-search">
            <Search />
            <input ref={search} type="text" autoComplete="off" value={keyword} disabled={!!pending}
              placeholder={t('搜索组织名称或 ID')} aria-label={t('搜索组织名称或 ID')} aria-keyshortcuts="/"
              onChange={event => { filterChanged(); setKeyword(event.target.value); }} />
            {keyword ? <button type="button" onClick={reset} disabled={!!pending} aria-label={t('清空搜索')}><X /></button> :
              <kbd aria-hidden="true">/</kbd>}
          </div>
          {hasTypes && <div className="org-select">
            <select disabled={!!pending} value={category} aria-label={t('组织类型')}
              onChange={e => { filterChanged(); setCategory(e.target.value); }}>
              <option value="all">{t('全部类型')}</option>
              {base && <option value="0">{base.title}</option>}
              {memberships?.shopTypes?.map(kind => <option key={kind} value={kind}>{shopLabel(kind)}</option>)}
            </select>
            <ChevronDown />
          </div>}
          <div className="org-layout" role="group" aria-label={t('显示方式')}>
            {(['grid', 'list'] as const).map(mode => {
              const label = mode === 'grid' ? t('网格视图') : t('列表视图');
              return <button key={mode} type="button" disabled={!!pending} aria-pressed={view === mode}
                aria-label={label} title={label} onClick={() => setView(mode)}>
                {mode === 'grid' ? <LayoutGrid /> : <List />}
              </button>;
            })}
          </div>
        </div>
      )}
      {autoSeconds > 0 && preferred && <div className="org-auto" role="status">
        <Clock3 /><span>{t('{seconds} 秒后进入 {name}', { seconds: autoSeconds, name: preferred.title })}</span>
        <button type="button" onClick={cancelAuto}>{t('取消')}</button>
      </div>}
      {loadFailed && <div className="org-notice" role="alert">
        {t('组织列表加载失败')}
        <button type="button" disabled={!!pending} onClick={() => setReload(n => n + 1)}><RefreshCw />{t('重试')}</button>
      </div>}
      {failure && <div className="nt-access-error" role="alert">{failure}</div>}
      <div className="org-body" ref={list} aria-busy={blocked}>
        <div className={'org-results org-results--' + (single && !loading ? 'single' : view)} data-loading={loading}>
          {loading && !memberships ? Array.from({ length: 4 }, (_, i) =>
            <div key={i} className="org-skeleton" role="status" aria-label={t('加载中')} />) : displayed.map(item => {
            const favorite = prefs.favorites.includes(item.key);
            const isDefault = prefs.preferred === item.key;
            const starLabel = favorite ? t('取消收藏') : t('加入收藏');
            const pinLabel = isDefault ? t('取消默认组织') : t('设为默认组织');
            const image = item.kind === 'admin' ? logo : item.shop?.shopLogo;
            return <div key={item.key} className={'org-tile' + (isDefault ? ' is-default' : '')}>
              <button type="button" className="org-entry" disabled={blocked}
                aria-busy={pending === item.key} onClick={() => void enter(item)}>
                <OrganizationIcon item={item} logo={image} key={image} />
                <span className="org-copy">
                  <strong title={item.title}>{item.title}</strong>
                  <span className="org-meta">
                    <span>{item.subtitle}</span>
                    {isDefault ? <small><Check />{t('默认组织')}</small> :
                      item.key === prefs.recent[0] && <small>{t('上次进入')}</small>}
                  </span>
                </span>
                <span className="org-enter">
                  {pending === item.key ? <span className="nt-spinner" aria-label={t('正在进入')} role="status" /> :
                    <>{single && t('进入')}<ArrowRight /></>}
                </span>
              </button>
              {accountId && (!single || isDefault) && !loadFailed && <div className="org-actions">
                <button type="button" disabled={blocked} aria-pressed={isDefault} title={pinLabel}
                  aria-label={pinLabel + ' ' + item.title}
                  onClick={() => updatePrefs({ ...prefs, preferred: isDefault ? '' : item.key })}>
                  <Pin /><span>{isDefault ? t('取消默认组织') : t('设为默认')}</span>
                </button>
                <button type="button" disabled={blocked} aria-pressed={favorite} title={starLabel}
                  aria-label={starLabel + ' ' + item.title} onClick={() => updatePrefs({ ...prefs,
                    favorites: favorite ? prefs.favorites.filter(k => k !== item.key) : [item.key, ...prefs.favorites] })}>
                  <Star fill={favorite ? 'currentColor' : 'none'} />
                </button>
              </div>}
            </div>;
          })}
        </div>
        {!results.length && !loadFailed && !loading && (
          <div className="org-empty" role="status">
            {overall > 0 ? <>{tab === 'favorites' && !term && category === 'all' ? <><Star />{t('暂无收藏')}</> :
              tab === 'recent' && !term && category === 'all' ? <><Clock3 />{t('暂无访问记录')}</> : <><Search />{t('暂无搜索结果')}</>}
              <button type="button" onClick={() => { reset(); setTab('all'); setCategory('all'); }}>{t('查看全部组织')}</button></> :
              <><Building2 />{t('暂无可用组织，请联系管理员')}</>}
          </div>
        )}
      </div>
      {overall > 1 && !loadFailed && <div className="org-pages">
        <span aria-live="polite">{loading ? t('加载中') : t('共 {count} 个', { count: matches })}</span>
        {total > 12 && <div className="org-select">
          <select disabled={!!pending} value={pageSize} aria-label={t('每页条数')}
            onChange={e => { filterChanged(); setPageSize(Number(e.target.value)); }}>
            {[12, 24, 48].map(size => <option key={size} value={size}>{t('{size} 条/页', { size })}</option>)}
          </select>
          <ChevronDown />
        </div>}
        {pages > 1 && <>
          <button type="button" disabled={blocked || page <= 1} onClick={() => setPage(page - 1)} aria-label={t('上一页')}><ChevronLeft /></button>
          <span>
            {pages > 5 ? <input type="number" min={1} max={pages} defaultValue={page} key={page}
              aria-label={t('页码')} disabled={blocked}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              onBlur={e => {
                const value = e.currentTarget.valueAsNumber;
                if (Number.isInteger(value) && value >= 1 && value <= pages) setPage(value);
                else e.currentTarget.value = String(page);
              }} /> : page} / {pages}
          </span>
          <button type="button" disabled={blocked || page >= pages} onClick={() => setPage(page + 1)} aria-label={t('下一页')}><ChevronRight /></button>
        </>}
      </div>}
      {preferred && !autoSeconds && !pending && !loadFailed && <p className="org-tip">{t('下次在此浏览器登录时，将自动进入默认组织，可在倒计时期间取消。')}</p>}
    </section>
  );
}
