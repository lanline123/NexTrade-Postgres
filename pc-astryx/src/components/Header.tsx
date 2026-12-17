'use client';

/**
 * PC 头部视觉壳（线1 差距补齐）：结构/数值对齐现 PC 单形态头部
 * （pc-semi PcHeaderTopBar + PcHeaderSimple，2026-12-11 单形态裁定）：
 *   顶栏 benefit bar（40px：地区 / 你好请登录+注册 / 公告轮播 /
 *     购物车 / 会员中心▾ / 站内消息 / 我的订单 / 站点导航▾）
 *   主行（logo 160 槽 / 分类▾ / 搜索框+主导航 / 我的 / 购物车）
 * 显隐开关、顶栏底色/字色、logo 尺寸对齐、分割线形态全部读后台装修
 * pcHeader 配置（home/home/pcIndex 的 pageModule.pcHeader，与现 PC 同源），
 * 不再写死「客服/商家入驻/全部商品分类/店铺街/秒杀/拼团」一条假导航。
 * 链接只指向 pc-astryx 已有路由（/login、/member/order、/chat 等）；
 * 现 PC 有而 pc2 无的页（消息中心/足迹/优惠券列表等）入口保留视觉、
 * 落到最接近的已有页，缺口登记在差距清单未修项。
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, getToken, setToken } from '@/lib/api';
import { categoryHref } from '@/lib/seo-canonical';

export interface HeaderNavItem { name: string; href: string; children?: HeaderNavItem[] }
export interface HeaderProps {
  siteName: string;
  logo: string;
  /** 后台装修 pcHeader 原始配置（开关/颜色/logo 尺寸/公告） */
  config: Record<string, any> | null;
  mainNav: HeaderNavItem[];
  topNav: HeaderNavItem[];
  shopRegClosed: boolean;
}

/** 开关读法对齐 pc-semi readHeaderSwitch：缺失=开，0/false=关 */
function sw(value: unknown, fallback = true): boolean {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value !== 0 : fallback;
  const text = String(value).trim().toLowerCase();
  if (!text) return fallback;
  if (text === '0' || text === 'false') return false;
  if (text === '1' || text === 'true') return true;
  const num = Number(text);
  return Number.isFinite(num) ? num !== 0 : fallback;
}
function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

/* ---------- 内嵌图标（无图标库依赖，形态对齐 IconPark 15/20px 线性图标） ---------- */
function Ico({ d, size = 15 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICO = {
  pin: 'M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  check: 'M4 12.5l5 5L20 6.5',
  cart: 'M3 4h2l2.4 12.2a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 8H6 M9.5 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M17.5 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  msg: 'M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12z',
  bill: 'M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z M9.5 8h5 M9.5 12h5',
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z M4.5 20.5a7.5 7.5 0 0 1 15 0',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M15.5 15.5L21 21',
};
function Arrow() {
  return (
    <span className="pc2-top-arrow" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 9l7 7 7-7" /></svg>
    </span>
  );
}

/* ---------- 公告轮播：单组多条竖向滚动（停 3s / 移 .4s / 步长 40） ---------- */
interface Notice { title: string; desc: string; pic: string; href: string }
function NoticeCarousel({ notices, titleColor, descColor }: { notices: Notice[]; titleColor: string; descColor: string }) {
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const count = notices.length;
  useEffect(() => {
    if (count <= 1) return;
    const timer = window.setInterval(() => setIndex((i) => i + 1), 3400);
    return () => window.clearInterval(timer);
  }, [count]);
  useEffect(() => {
    if (index !== count) return;
    const timer = window.setTimeout(() => { setAnimate(false); setIndex(0); }, 420);
    return () => window.clearTimeout(timer);
  }, [index, count]);
  useEffect(() => {
    if (animate) return;
    const raf = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(raf);
  }, [animate]);
  const items = count > 1 ? [...notices, notices[0]] : notices;
  return (
    <div className="pc2-notice-carousel">
      <div className="pc2-notice-track" style={{ transform: `translateY(${-index * 40}px)`, transition: animate ? 'transform .4s linear' : 'none' }}>
        {items.map((n, i) => (
          <a key={i} className="pc2-notice-item" href={n.href || undefined} onClick={n.href ? undefined : (e) => e.preventDefault()}>
            {n.pic ? <img className="pc2-notice-ico" src={n.pic} alt="" /> : <span className="pc2-notice-ico"><Ico d={ICO.check} size={14} /></span>}
            <span className="pc2-notice-txt">
              <span className="pc2-notice-title" style={{ color: titleColor }}>{n.title}</span>
              {n.desc ? <span className="pc2-notice-desc" style={{ color: descColor }}>{n.desc}</span> : null}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

/* ---------- 全部分类下拉（hover 300ms 展 / 150ms 关，楼层+二级） ---------- */
interface CatFloor { id: string; names: { name: string; href: string }[]; seconds: { name: string; href: string; pic: string }[] }
function mapFloors(raw: any): CatFloor[] {
  const list: any[] = Array.isArray(raw?.catFloor) ? raw.catFloor : [];
  return list
    .map((floor, idx) => {
      const catList: any[] = Array.isArray(floor.catList) ? floor.catList : [];
      const first = catList.find((c) => (c.categoryId ?? c.id) && (c.categoryName ?? c.name) !== '-');
      const namesRaw: any[] = Array.isArray(floor.catFloorNames) ? floor.catFloorNames : [];
      const names = (namesRaw.length ? namesRaw.map((n) => String(n.categoryTitleName ?? '').trim()) : catList.map((c) => String(c.categoryName ?? c.name ?? '').trim()))
        .filter((n) => n && n !== '-')
        .map((name) => ({ name, href: categoryHref(first || {}) || '/category' }));
      const seconds: CatFloor['seconds'] = [];
      for (const cat of catList) {
        const kids: any[] = Array.isArray(cat.children) ? cat.children : [];
        const rows = kids.length ? kids : [cat];
        for (const row of rows) {
          const name = String(row.categoryName ?? row.name ?? '').trim();
          if (!name || name === '-') continue;
          seconds.push({ name, href: categoryHref(row) || '/category', pic: String(row.categoryPic || row.pic || '') });
        }
      }
      return { id: `${floor.catFloorId ?? 'floor'}-${idx}`, names, seconds };
    })
    .filter((f) => f.names.length > 0);
}

function CategoryMenu() {
  const [floors, setFloors] = useState<CatFloor[]>([]);
  const [visible, setVisible] = useState(false);
  const [activeId, setActiveId] = useState('');
  const showTimer = useRef<number | null>(null);
  const leaveTimer = useRef<number | null>(null);
  useEffect(() => {
    let alive = true;
    apiGet<any>('common/pc/getCatFloor')
      .then((data) => { if (alive) { const mapped = mapFloors(data); setFloors(mapped); setActiveId(mapped[0]?.id ?? ''); } })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const enter = () => {
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    if (visible || showTimer.current) return;
    showTimer.current = window.setTimeout(() => { setVisible(true); showTimer.current = null; }, 300);
  };
  const leave = () => {
    if (showTimer.current) { window.clearTimeout(showTimer.current); showTimer.current = null; }
    leaveTimer.current = window.setTimeout(() => setVisible(false), 150);
  };
  const active = floors.find((f) => f.id === activeId) || floors[0];
  return (
    <div className="pc2-catnav" onMouseEnter={enter} onMouseLeave={leave}>
      <div className="pc2-catnav-trigger">
        <Link href="/category" className="pc2-catnav-content">
          <Ico d={ICO.menu} size={14} />
          <span className="pc2-catnav-txt">分类</span>
          <span style={{ marginLeft: 4, display: 'inline-flex', transform: visible ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }}><Arrow /></span>
        </Link>
      </div>
      {visible ? (
        <div className="pc2-catnav-dropdown">
          {floors.length === 0 ? <div className="pc2-catnav-empty">暂无分类数据</div> : (
            <div className="pc2-catnav-pop">
              <div className="pc2-catnav-left">
                {floors.map((floor) => (
                  <div key={floor.id} className={`pc2-catnav-item${active?.id === floor.id ? ' is-active' : ''}`} onMouseEnter={() => setActiveId(floor.id)}>
                    {floor.names.map((n, i) => (
                      <span key={i} style={{ display: 'inline-flex', alignItems: 'center' }}>
                        <Link href={n.href}>{n.name}</Link>
                        {i < floor.names.length - 1 ? <span className="pc2-catnav-sep">/</span> : null}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
              <div className="pc2-catnav-right">
                {active ? (
                  <>
                    <div className="pc2-catnav-title">{active.names.map((n) => n.name).join('、')}</div>
                    <div className="pc2-catnav-seconds">
                      {active.seconds.map((s, i) => (
                        <Link key={i} href={s.href} className="pc2-catnav-second">
                          {s.pic ? <img src={s.pic} alt="" /> : null}
                          <span>{s.name}</span>
                        </Link>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 搜索框 + 建议（search/searchGuess/index，同现 PC） ---------- */
function SearchBox({ accent }: { accent: string }) {
  const router = useRouter();
  const [kw, setKw] = useState('');
  const [guess, setGuess] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const submit = useCallback((value: string) => {
    setOpen(false);
    router.push(`/search?keyword=${encodeURIComponent(value.trim())}`);
  }, [router]);
  const onChange = (value: string) => {
    setKw(value);
    if (timer.current) window.clearTimeout(timer.current);
    if (!value.trim()) { setGuess([]); setOpen(false); return; }
    timer.current = window.setTimeout(() => {
      apiGet<any>('search/searchGuess/index', { keyword: value.trim() })
        .then((data) => {
          const list: any[] = Array.isArray(data) ? data : data?.records || data?.list || [];
          const words = list.map((x) => String(x?.keyword ?? x?.name ?? x ?? '')).filter(Boolean).slice(0, 10);
          setGuess(words);
          setOpen(words.length > 0);
        })
        .catch(() => undefined);
    }, 250);
  };
  return (
    <form
      className="pc2-search"
      style={accent ? ({ '--pc2-search-accent': accent } as React.CSSProperties) : undefined}
      onSubmit={(e) => { e.preventDefault(); submit(kw); }}
      onBlur={() => window.setTimeout(() => setOpen(false), 150)}
    >
      <input value={kw} onChange={(e) => onChange(e.target.value)} onFocus={() => guess.length && setOpen(true)} placeholder="请输入关键词" aria-label="搜索" />
      <button type="submit" className="pc2-search-submit" aria-label="搜索" title="搜索"><Ico d={ICO.search} size={20} /></button>
      {open ? (
        <div className="pc2-search-guess">
          {guess.map((word, i) => (
            <button key={i} type="button" onMouseDown={(e) => { e.preventDefault(); submit(word); }}>{word}</button>
          ))}
        </div>
      ) : null}
    </form>
  );
}

/* ---------- 顶栏下拉菜单（会员中心 / 站点导航共用） ---------- */
function TopMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const enter = () => { if (timer.current) window.clearTimeout(timer.current); setOpen(true); };
  const leave = () => { timer.current = window.setTimeout(() => setOpen(false), 120); };
  return (
    <div className={`pc2-top-menu${open ? ' is-open' : ''}`} onMouseEnter={enter} onMouseLeave={leave}>
      <span className="pc2-top-link">{label}<Arrow /></span>
      {open ? <div className="pc2-top-pop">{children}</div> : null}
    </div>
  );
}

const FALLBACK_MAIN_NAV: HeaderNavItem[] = [
  { name: '首页', href: '/' },
  { name: '全部商品', href: '/search' },
  { name: '回收业务', href: '/search?keyword=回收' },
  { name: '工程服务', href: '/search?keyword=工程' },
  { name: '资讯中心', href: '/article' },
  { name: '拍卖', href: '/auction' },
  { name: '领券中心', href: '/coupon/list' },
  { name: '积分兑换', href: '/exchange' },
];

export default function Header({ siteName, logo, config, mainNav, topNav, shopRegClosed }: HeaderProps) {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const cfg = config || {};
  const [logged, setLogged] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [regions, setRegions] = useState<{ id: string; name: string }[]>([]);
  const [regionName, setRegionName] = useState('全国');
  const [regionOpen, setRegionOpen] = useState(false);
  const [mineOpen, setMineOpen] = useState(false);
  const mineTimer = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => setLogged(Boolean(getToken()));
    sync();
    window.addEventListener('pc2-auth-change', sync);
    return () => window.removeEventListener('pc2-auth-change', sync);
  }, []);
  useEffect(() => {
    if (!logged) { setCartCount(0); return; }
    apiGet<any>('cart/cart/list')
      .then((data) => {
        // 形状同购物车页：data.cartList[].carts[].quantity
        const groups: any[] = Array.isArray(data?.cartList) ? data.cartList : [];
        const count = groups.reduce((sum, group) => {
          const items: any[] = Array.isArray(group?.carts) ? group.carts : [];
          return sum + items.reduce((s, it) => s + (Number(it?.quantity ?? it?.num ?? 1) || 0), 0);
        }, 0);
        setCartCount(count);
      })
      .catch(() => undefined);
  }, [logged, pathname]);

  const showBenefitBar = sw(cfg.showBenefitBar);
  const showTopMenuBar = sw(cfg.showTopMenuBar);
  const showTopRegion = sw(cfg.showTopRegion);
  const showTopMemberName = sw(cfg.showTopMemberName);
  const showTopUserMenu = sw(cfg.showTopUserMenu);
  const showTopCart = sw(cfg.topMenuCartShow ?? cfg.showTopMenuCart);
  const showMemberCenter = showTopMenuBar && showTopUserMenu && sw(cfg.showTopMemberCenter);
  const showMessage = showTopMenuBar && showTopUserMenu && sw(cfg.showTopMessage);
  const showOrders = showTopMenuBar && showTopUserMenu && sw(cfg.showTopOrders);
  const siteNav = topNav.filter((n) => n.name && n.name !== '帮助中心');
  const helpNav = topNav.find((n) => n.name === '帮助中心');
  const showSiteNav = sw(cfg.showTopSiteNav) && siteNav.length > 0;
  const noticeGroups: Notice[][] = (Array.isArray(cfg.benefitNoticeGroups) ? cfg.benefitNoticeGroups : [])
    .map((g: any) => (Array.isArray(g?.notices) ? g.notices : [])
      .map((n: any) => ({
        title: str(n?.picTitle), desc: str(n?.picDesc),
        pic: str(n?.picUrl || n?.picThumb),
        href: str(typeof n?.picLink === 'string' ? n.picLink : n?.picLink?.link),
      }))
      .filter((n: Notice) => n.title || n.desc || n.pic))
    .filter((g: Notice[]) => g.length > 0);
  const showLeft = showTopRegion || showTopMemberName;
  const showRight = showTopCart || showMemberCenter || showMessage || showOrders || showSiteNav || Boolean(helpNav) || showTopMenuBar;
  const showTopBar = showBenefitBar && (showLeft || showRight || noticeGroups.length > 0);
  const topText = str(cfg.topMenuTextColor, '#ffffffd6');
  const topHover = str(cfg.topMenuTextHoverColor, '#ffffff');
  const noticeTitleColor = str(cfg.benefitTitleColor || cfg.topMenuTextColor, '#ffffff');
  const noticeDescColor = str(cfg.benefitDescColor || cfg.topMenuTextColor, '#ffffffcc');

  const memberCenterItems: { name: string; href: string }[] = (() => {
    const raw: any[] = Array.isArray(cfg.memberCenterItems) ? cfg.memberCenterItems : [];
    const mapped = raw.map((item) => ({
      name: str(item?.picTitle || item?.title),
      href: str(typeof item?.picLink === 'string' ? item.picLink : item?.picLink?.link, '/member/order'),
    })).filter((i) => i.name);
    // pc2 已有页映射：足迹/优惠券列表页未建，落到最接近的已有会员页（差距清单登记）
    const fix = (href: string) => href.includes('coupon') ? '/member/coupon' : href.includes('browsing') ? '/member/order' : href.startsWith('/member') ? '/member/order' : href;
    const items = mapped.map((i) => ({ name: i.name, href: fix(i.href) }));
    return items.length ? items : [
      { name: '我的足迹', href: '/member/order' },
      { name: '我的优惠券', href: '/member/coupon' },
    ];
  })();

  const loadRegions = () => {
    if (regions.length) return;
    apiGet<any>('sys/region/getProvinceList')
      .then((data) => {
        const rows: any[] = Array.isArray(data) ? data : data?.records || [];
        setRegions(rows.map((r) => ({ id: String(r.regionId ?? r.id ?? ''), name: String(r.regionName ?? r.name ?? '') })).filter((r) => r.id && r.name));
      })
      .catch(() => undefined);
  };

  const isHome = pathname === '/';
  const showCategory = sw(cfg.showCategory) && (!isHome || sw(cfg.showHomeCategory));
  const showMainNav = sw(cfg.showMainNav);
  const showRightCart = sw(cfg.rightCartShow);
  const logoWidth = Number(cfg.logoWidth) || 160;
  const logoHeight = Number(cfg.logoHeight) || 49;
  const logoAlign = Number(cfg.logoAlign) || 1;
  const dividerRaw = cfg.bottomDividerType;
  const divider = dividerRaw === undefined || dividerRaw === null ? 'border'
    : Number(dividerRaw) === 1 ? 'shadow' : Number(dividerRaw) === 2 ? 'border' : 'none';
  const searchAccent = Number(cfg.searchColorType ?? 1) === 2 ? str(cfg.searchColor, '#1a1a1a') : '';
  const navItems = mainNav.length ? mainNav : FALLBACK_MAIN_NAV;
  const cartPic = str(cfg.cartPic?.picUrl || cfg.cartPic?.picThumb);

  const logout = () => { setToken(null); setMineOpen(false); router.push('/'); };

  return (
    <>
      {showTopBar ? (
        <div className="pc2-benefit" style={str(cfg.benefitBarBackgroundColor) ? { backgroundColor: str(cfg.benefitBarBackgroundColor) } : undefined}>
          <div className="pc2-wrap">
            <div
              className={`pc2-benefit-in${!showLeft && noticeGroups.length === 0 ? ' pc2-benefit-in--only-right' : ''}`}
              style={{ color: topText, '--pc2-top-hover': topHover } as React.CSSProperties}
            >
              {showLeft ? (
                <div className="pc2-benefit-left">
                  {showTopRegion ? (
                    <div
                      className="pc2-top-menu"
                      onMouseEnter={() => { setRegionOpen(true); loadRegions(); }}
                      onMouseLeave={() => setRegionOpen(false)}
                    >
                      <span className="pc2-top-link"><Ico d={ICO.pin} size={14} /><span className="pc2-top-name">{regionName}</span></span>
                      {regionOpen && regions.length ? (
                        <div className="pc2-top-pop pc2-region-pop">
                          <div className="pc2-region-list">
                            {regions.map((r) => (
                              <span
                                key={r.id}
                                className={`pc2-region-item${r.name === regionName ? ' is-selected' : ''}`}
                                onClick={() => {
                                  setRegionName(r.name);
                                  document.cookie = `userProvinceId=${r.id}; path=/; max-age=31536000; SameSite=Lax`;
                                  setRegionOpen(false);
                                }}
                              >{r.name}</span>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {showTopMemberName ? (
                    logged ? (
                      <Link href="/member/order" className="pc2-top-link"><span className="pc2-top-name">会员</span></Link>
                    ) : (
                      <>
                        <Link href="/login" className="pc2-top-link">你好,请登录</Link>
                        {!shopRegClosed ? (
                          <>
                            <span className="pc2-top-sep" />
                            <Link href="/login" className="pc2-top-link">注册</Link>
                          </>
                        ) : null}
                      </>
                    )
                  ) : null}
                </div>
              ) : null}
              {noticeGroups.length ? (
                <div className="pc2-benefit-center">
                  {noticeGroups.map((group, i) => (
                    <NoticeCarousel key={i} notices={group} titleColor={noticeTitleColor} descColor={noticeDescColor} />
                  ))}
                </div>
              ) : null}
              {showRight ? (
                <div className="pc2-benefit-right">
                  {showTopCart ? (
                    <Link href="/cart" className="pc2-top-link">
                      <span className="pc2-ico-wrap"><Ico d={ICO.cart} />{cartCount > 0 ? <span className="pc2-cart-badge">{cartCount > 99 ? '99+' : cartCount}</span> : null}</span>
                      <span>购物车</span>
                    </Link>
                  ) : null}
                  {showMemberCenter ? (
                    <TopMenu label="会员中心">
                      {memberCenterItems.map((item, i) => <Link key={i} href={item.href}>{item.name}</Link>)}
                    </TopMenu>
                  ) : null}
                  {showMessage ? (
                    <Link href="/chat" className="pc2-top-link"><Ico d={ICO.msg} /><span>站内消息</span></Link>
                  ) : null}
                  {showOrders ? (
                    <Link href="/member/order" className="pc2-top-link"><Ico d={ICO.bill} /><span>我的订单</span></Link>
                  ) : null}
                  {helpNav ? <Link href="/help" className="pc2-top-link">{helpNav.name}</Link> : null}
                  {showSiteNav ? (
                    siteNav.map((nav, i) => (
                      nav.children?.length ? (
                        <TopMenu key={i} label={nav.name}>
                          {nav.children.map((child, j) => <Link key={j} href={child.href}>{child.name}</Link>)}
                        </TopMenu>
                      ) : (
                        <Link key={i} href={nav.href} className="pc2-top-link">{nav.name}</Link>
                      )
                    ))
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <header className={`pc2-header pc2-header-divider--${divider}`}>
        <div className="pc2-wrap pc2-header-main">
          <div className="pc2-header-grid">
            <div className="pc2-header-left">
              <div className={`pc2-logo-slot${showCategory ? '' : ' pc2-logo-slot--wide'}`}>
                <div className={`pc2-logo-area${logoAlign === 2 ? ' pc2-logo-area--center' : logoAlign === 3 ? ' pc2-logo-area--right' : ''}`}>
                  <Link href="/" className="pc2-logo-link" aria-label={siteName}>
                    {logo ? (
                      <img src={logo} style={{ width: logoWidth, height: logoHeight, objectFit: 'contain' }} alt={siteName} />
                    ) : (
                      <span className="pc2-logo-text">{siteName}</span>
                    )}
                  </Link>
                </div>
              </div>
              {showCategory ? <CategoryMenu /> : null}
            </div>
            <div className="pc2-header-center">
              <div className="pc2-search-nav">
                <SearchBox accent={searchAccent} />
                {showMainNav ? (
                  <ul className="pc2-subnav">
                    {navItems.map((item, i) => (
                      <li key={i}><Link href={item.href} className={pathname === item.href ? 'is-active' : undefined}>{item.name}</Link></li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
            <div className="pc2-header-right">
              <div
                className="pc2-head-entry"
                onMouseEnter={() => { if (mineTimer.current) window.clearTimeout(mineTimer.current); if (logged) setMineOpen(true); }}
                onMouseLeave={() => { mineTimer.current = window.setTimeout(() => setMineOpen(false), 300); }}
              >
                <Link href={logged ? '/member/order' : '/login'} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Ico d={ICO.user} size={20} />
                  <span>{logged ? '我的' : '登录'}</span>
                  {logged ? <Arrow /> : null}
                </Link>
                {logged && mineOpen ? (
                  <div className="pc2-mine-pop">
                    <Link href="/member/order">我的订单</Link>
                    <Link href="/member/address">收货地址</Link>
                    <Link href="/member/coupon">我的优惠券</Link>
                    <button type="button" className="is-logout" onClick={logout}>退出登录</button>
                  </div>
                ) : null}
              </div>
              {showRightCart ? (
                <Link href="/cart" className="pc2-head-entry">
                  <span className="pc2-ico-wrap">
                    {cartPic ? <img src={cartPic} alt="" style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: 4 }} /> : <Ico d={ICO.cart} size={20} />}
                    {cartCount > 0 ? <span className="pc2-cart-badge" style={{ top: -7, left: cartPic ? 28 : 9 }}>{cartCount > 99 ? '99+' : cartCount}</span> : null}
                  </span>
                  <span>购物车</span>
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
