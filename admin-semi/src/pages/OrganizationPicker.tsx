import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { IconApps, IconArrowRight, IconBriefcase, IconClose, IconExit, IconHome, IconMapPin, IconRefresh, IconSearch } from '@douyinfe/semi-icons';
import { apiGet, apiPost, setToken } from '../api';
import { useI18n } from '../i18n';
import './organization-picker.css';

interface Shop {
  shopId: number;
  shopTitle: string;
  shopType?: number;
  shopLogo?: string;
}
interface Memberships {
  userinfo?: { adminId?: number; username?: string; adminType?: string; avatar?: string };
  shop?: { records?: Shop[]; list?: Shop[] };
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

export default function OrganizationPicker({ account, adminType, onBack, onSuccess }: Props) {
  const { t } = useI18n();
  const [memberships, setMemberships] = useState<Memberships>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [recent, setRecent] = useState('');
  const [pending, setPending] = useState('');
  const [failure, setFailure] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const busy = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    heading.current?.focus();
    setLoadFailed(false);
    apiGet<Memberships>('/merchant/shop/myShop', { sortField: 'lastLoginTime' })
      .then(data => {
        if (!active) return;
        if (!data) throw new Error();
        const id = data.userinfo?.adminId;
        setRecent(id ? localStorage.getItem('nt:lastOrg:' + id) || '' : '');
        setMemberships(data);
      })
      .catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [reload]);

  const user = memberships?.userinfo;
  const username = user?.username || account;
  const type = user?.adminType || adminType;
  const loading = !memberships && !loadFailed;
  const choices: Choice[] = [];
  if (type === 'admin') {
    choices.push({ key: 'admin', kind: 'admin', title: t('管理后台'), subtitle: t('平台运营与管理') });
  } else if (type === 'vendor' || type === 'suppliers') {
    choices.push({ key: 'vendor', kind: 'vendor', title: t('供应商后台'), subtitle: username });
  }
  const shops = memberships?.shop?.records ?? memberships?.shop?.list ?? [];
  for (const shop of shops) {
    const kind = shop.shopType === 2 ? 'store' : shop.shopType === 3 ? 'pickup' : 'shop';
    const label = kind === 'store' ? t('门店') : kind === 'pickup' ? t('自提点') : t('店铺');
    choices.push({
      key: 'shop:' + shop.shopId, kind, shop,
      title: shop.shopTitle || label + ' ' + shop.shopId,
      subtitle: label + '  ·  ID ' + shop.shopId,
    });
  }
  // 只给当前账号仍有权访问的组织排序，不从浏览器恢复任何身份或权限。
  const previous = choices.findIndex(item => item.key === recent);
  if (previous > 0) choices.unshift(...choices.splice(previous, 1));
  const query = keyword.trim().toLocaleLowerCase();
  const results = choices.filter(item => !query ||
    (item.title + ' ' + item.subtitle).toLocaleLowerCase().includes(query));
  const single = choices.length === 1;

  const enter = async (item: Choice) => {
    if (busy.current) return;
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
      if (user?.adminId) localStorage.setItem('nt:lastOrg:' + user.adminId, item.key);
      localStorage.setItem('lastOpenTime', String(Math.floor(Date.now() / 1000)));
      onSuccess();
    } catch (err) {
      busy.current = false;
      setPending('');
      setFailure(err instanceof Error ? err.message : t('无法进入该组织，请重试'));
    }
  };

  const reset = () => {
    setKeyword('');
    setFailure('');
    search.current?.focus();
    if (list.current) list.current.scrollTop = 0;
  };
  const onKeys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing || busy.current) return;
    const inSearch = e.target === search.current;
    if (e.target !== heading.current && !inSearch && !list.current?.contains(e.target as Node)) return;
    if (e.key === '/' && !inSearch && search.current && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      search.current.focus();
      return;
    }
    if (e.key === 'Escape' && keyword) { e.preventDefault(); reset(); return; }
    if ((inSearch || (single && e.target === heading.current)) && e.key === 'Enter' && results.length && !loading) {
      e.preventDefault();
      void enter(results[0]);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('.org-entry') || []);
    if (!rows.length) return;
    e.preventDefault();
    const current = rows.indexOf(e.target as HTMLButtonElement);
    if (current === 0 && e.key === 'ArrowUp' && search.current) return search.current.focus();
    const next = e.key === 'ArrowDown' ? Math.min(current + 1, rows.length - 1) : current < 0 ? rows.length - 1 : Math.max(current - 1, 0);
    rows[next].focus();
  };

  return (
    <section className="nt-access-form org-picker" aria-labelledby="nt-org-title" onKeyDown={onKeys}>
      <div className="org-account">
        <span className="org-avatar" aria-hidden="true">
          {user?.avatar && !avatarFailed ? <img src={user.avatar} alt="" onError={() => setAvatarFailed(true)} /> :
            Array.from(username)[0]?.toUpperCase()}
        </span>
        <strong title={username}>{username}</strong>
        <button type="button" disabled={!!pending} onClick={onBack}><IconExit />{t('切换账号')}</button>
      </div>
      <h1 id="nt-org-title" ref={heading} tabIndex={-1}>{t('选择进入的组织')}</h1>
      {loadFailed && (
        <div className="org-notice" role="alert">
          {t('组织列表加载失败')}
          <button type="button" disabled={!!pending} onClick={() => setReload(n => n + 1)}><IconRefresh />{t('重试')}</button>
        </div>
      )}
      {loading ? <div className="org-skeleton" role="status" aria-label={t('加载中')} /> : (
        <div aria-busy={!!pending}>
          {!single && choices.length > 0 && (
            <div className="nt-control org-search">
              <IconSearch />
              <input ref={search} type="text" autoComplete="off" value={keyword} disabled={!!pending}
                placeholder={t('搜索组织名称或 ID')} aria-label={t('搜索组织名称或 ID')}
                onChange={event => {
                  setKeyword(event.target.value);
                  setFailure('');
                  if (list.current) list.current.scrollTop = 0;
                }} />
              {keyword && <button type="button" onClick={reset} disabled={!!pending} aria-label={t('清空搜索')}><IconClose /></button>}
              <span aria-live="polite">{results.length} / {choices.length}</span>
            </div>
          )}
          <div className={'org-results' + (single ? ' org-results--single' : '')} ref={list}>
            {results.map(item => (
              <button type="button" key={item.key} className="org-entry" disabled={!!pending}
                aria-busy={pending === item.key} onClick={() => void enter(item)}>
                <OrganizationIcon item={item} />
                <span className="org-copy">
                  <span className="org-name">
                    <strong title={item.title}>{item.title}</strong>
                    {!single && item.key === recent && <small>{t('上次进入')}</small>}
                  </span>
                  <span className="org-meta">{item.subtitle}</span>
                </span>
                <span className="org-enter">
                  {pending === item.key ? <span className="nt-spinner" aria-label={t('正在进入')} role="status" /> :
                    <>{single && t('进入')}<IconArrowRight /></>}
                </span>
              </button>
            ))}
          </div>
          {!results.length && !loadFailed && (
            <div className="org-empty" role="status">
              {query ? <><IconSearch />{t('暂无搜索结果')}<button type="button" onClick={reset}>{t('清空搜索')}</button></> :
                <><IconBriefcase />{t('暂无可用组织，请联系管理员')}</>}
            </div>
          )}
          {failure && <div className="nt-access-error" role="alert">{failure}</div>}
        </div>
      )}
    </section>
  );
}
