import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { IconStar, IconStarStroked, IconChevronLeft, IconChevronRight, IconTick, IconApps, IconArrowRight, IconBriefcase, IconClose, IconExit, IconHome, IconMapPin, IconRefresh, IconSearch } from '@douyinfe/semi-icons';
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
  adminId?: number;
  adminType: string;
  onBack: () => void;
  onSuccess: () => void;
}

function OrganizationIcon({ item }: { item: Choice }) {
  const [failed, setFailed] = useState(false);
  const Icon = { admin: IconApps, shop: IconBriefcase, store: IconHome, pickup: IconMapPin, vendor: IconBriefcase }[item.kind];
  const logo = item.shop?.shopLogo;
  return (
    <span className={'org-icon org-icon--' + item.kind} aria-hidden="true">
      {logo && !failed ? <img src={logo} alt="" onError={() => setFailed(true)} /> : <Icon />}
    </span>
  );
}

export default function OrganizationPicker({ account, adminId, adminType, onBack, onSuccess }: Props) {
  const { t } = useI18n();
  const [memberships, setMemberships] = useState<Memberships>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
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
  const order = organizationOrder(prefs, tab);
  const orderIds = order.filter(key => key.startsWith('shop:')).map(key => key.slice(5)).join(',');
  const only = tab !== 'all';
  const requestKey = JSON.stringify([term, category, tab, page, orderIds, reload]);
  const loading = !loadFailed && (requestKey !== loadedKey || keyword.trim() !== term);
  const pageSize = 12;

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
        setPrefs(organizationPreferences(id));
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
  }, [requestKey, term, category, page, orderIds, only, accountId, keyword]);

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
  const large = overall >= 7;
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
      setPage(1);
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
    if (e.target !== heading.current && !inSearch && !list.current?.contains(e.target as Node)) return;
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
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('.org-entry') || []);
    if (!rows.length) return;
    const current = rows.indexOf(e.target as HTMLButtonElement);
    const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    if (current < 0 && (horizontal || (!inSearch && e.target !== heading.current))) return;
    e.preventDefault();
    const columns = rows.length > 1 && rows[0].offsetTop === rows[1].offsetTop ? 2 : 1;
    if (current >= 0 && current < columns && e.key === 'ArrowUp' && search.current) return search.current.focus();
    const step = horizontal ? 1 : columns;
    const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight';
    const next = current < 0 ? (forward ? 0 : rows.length - 1) : current + (forward ? step : -step);
    rows[Math.min(rows.length - 1, Math.max(0, next))].focus();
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

  return (
    <section className={'nt-access-form org-picker' + (overall > 1 ? ' org-multi' : '') + (large ? ' org-wide' : '')}
      aria-labelledby="nt-org-title" onKeyDown={onKeys} onPointerDownCapture={stopTimer}
      onClickCapture={cancelAuto} onWheelCapture={cancelAuto} onTouchMoveCapture={cancelAuto}>
      <div className="org-account">
        <span className="org-avatar" aria-hidden="true">
          {user?.avatar && !avatarFailed ? <img src={user.avatar} alt="" onError={() => setAvatarFailed(true)} /> :
            Array.from(username)[0]?.toUpperCase()}
        </span>
        <strong title={username}>{username}</strong>
        <button type="button" disabled={!!pending} onClick={onBack}><IconExit />{t('切换账号')}</button>
      </div>
      <div className="org-heading">
        <h1 id="nt-org-title" ref={heading} tabIndex={-1}>{t('选择进入的组织')}</h1>
        {overall > 1 && <span className="org-count">{overall}</span>}
      </div>
      {autoSeconds > 0 && preferred && <div className="org-auto" role="status">
        <span>{t('{seconds} 秒后进入 {name}', { seconds: autoSeconds, name: preferred.title })}</span>
        <button type="button" onClick={cancelAuto}>{t('取消')}</button>
      </div>}
      {overall > 1 && (
        <div className="org-toolbar">
          <div className="nt-control org-search">
            <IconSearch />
            <input ref={search} type="text" autoComplete="off" value={keyword} disabled={!!pending}
              placeholder={t('搜索组织名称或 ID')} aria-label={t('搜索组织名称或 ID')}
              onChange={event => { filterChanged(); setKeyword(event.target.value); }} />
            {keyword && <button type="button" onClick={reset} disabled={!!pending} aria-label={t('清空搜索')}><IconClose /></button>}
          </div>
          {large && <select disabled={!!pending} value={category} aria-label={t('组织类型')}
            onChange={e => { filterChanged(); setCategory(e.target.value); }}>
            <option value="all">{t('全部类型')}</option>
            {base && <option value="0">{base.title}</option>}
            {memberships?.shopTypes?.map(kind => <option key={kind} value={kind}>{shopLabel(kind)}</option>)}
          </select>}
          <div className="org-views" role="group" aria-label={t('筛选组织')}>
            {(['all', 'favorites', 'recent'] as const).map(view => (
              <button key={view} type="button" disabled={!!pending} aria-pressed={tab === view}
                onClick={() => { filterChanged(); setTab(view); }}>
                {view === 'all' ? t('全部') : view === 'favorites' ? t('我的收藏') : t('最近访问')}
              </button>
            ))}
            <span aria-live="polite">{!loading && !loadFailed && t('共 {count} 个', { count: matches })}</span>
          </div>
        </div>
      )}
      {loadFailed && (
        <div className="org-notice" role="alert">
          {t('组织列表加载失败')}
          <button type="button" disabled={!!pending} onClick={() => setReload(n => n + 1)}><IconRefresh />{t('重试')}</button>
        </div>
      )}
      {loading ? <div className="org-skeleton" role="status" aria-label={t('加载中')} /> : (
        <div className="org-body" aria-busy={!!pending}>
          <div className={'org-results' + (single ? ' org-results--single' : '')} ref={list}>
            {(loadFailed ? results.filter(item => !item.shop && !memberships) : results).map(item => {
              const favorite = prefs.favorites.includes(item.key);
              const isDefault = prefs.preferred === item.key;
              const starLabel = favorite ? t('取消收藏') : t('加入收藏');
              const pinLabel = isDefault ? t('取消默认组织') : t('设为默认组织');
              return <div key={item.key} className={'org-tile' + (isDefault ? ' is-default' : '')}>
                <button type="button" className="org-entry" disabled={!!pending}
                  aria-busy={pending === item.key} onClick={() => void enter(item)}>
                  <OrganizationIcon item={item} />
                  <span className="org-copy">
                    <span className="org-name"><strong title={item.title}>{item.title}</strong></span>
                    <span className="org-meta">{item.subtitle}</span>
                  </span>
                  <span className="org-enter">
                    {pending === item.key ? <span className="nt-spinner" aria-label={t('正在进入')} role="status" /> :
                      <>{single && t('进入')}<IconArrowRight /></>}
                  </span>
                </button>
                {accountId && (!single || isDefault) && !loadFailed && <div className="org-actions">
                  <button type="button" disabled={!!pending} aria-pressed={favorite} title={starLabel}
                    aria-label={starLabel + ' ' + item.title} onClick={() => updatePrefs({ ...prefs,
                      favorites: favorite ? prefs.favorites.filter(k => k !== item.key) : [item.key, ...prefs.favorites] })}>
                    {favorite ? <IconStar /> : <IconStarStroked />}
                  </button>
                  {item.key === prefs.recent[0] && !isDefault && <small>{t('上次进入')}</small>}
                  <button type="button" disabled={!!pending} aria-pressed={isDefault} title={pinLabel}
                    aria-label={pinLabel + ' ' + item.title}
                    onClick={() => updatePrefs({ ...prefs, preferred: isDefault ? '' : item.key })}>
                    {isDefault && <IconTick />}{isDefault ? t('默认组织') : t('设为默认')}
                  </button>
                </div>}
              </div>;
            })}
          </div>
          {!results.length && !loadFailed && (
            <div className="org-empty" role="status">
              {overall > 0 ? <><IconSearch />{tab === 'favorites' && !term ? t('暂无收藏') :
                tab === 'recent' && !term ? t('暂无访问记录') : t('暂无搜索结果')}
                <button type="button" onClick={() => { reset(); setTab('all'); setCategory('all'); }}>{t('查看全部组织')}</button></> :
                <><IconBriefcase />{t('暂无可用组织，请联系管理员')}</>}
            </div>
          )}
          {pages > 1 && !loadFailed && <div className="org-pages">
            <button type="button" disabled={!!pending || page <= 1} onClick={() => setPage(page - 1)}><IconChevronLeft />{t('上一页')}</button>
            <span>
              {pages > 5 ? <input type="number" min={1} max={pages} defaultValue={page} key={page}
                aria-label={t('页码')} disabled={!!pending}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                onBlur={e => {
                  const value = e.currentTarget.valueAsNumber;
                  if (Number.isInteger(value) && value >= 1 && value <= pages) setPage(value);
                  else e.currentTarget.value = String(page);
                }} /> : page} / {pages}
            </span>
            <button type="button" disabled={!!pending || page >= pages} onClick={() => setPage(page + 1)}>{t('下一页')}<IconChevronRight /></button>
          </div>}
          {failure && <div className="nt-access-error" role="alert">{failure}</div>}
          {preferred && !autoSeconds && !pending && !loadFailed && <p className="org-tip">{t('下次在此浏览器登录时，将自动进入默认组织，可在倒计时期间取消。')}</p>}
        </div>
      )}
    </section>
  );
}
