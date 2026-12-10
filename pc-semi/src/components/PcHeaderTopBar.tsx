'use client';

/**
 * PC 头部顶部条（源码：PcHeaderTopBarRuntime.vue）
 *
 * 结构与源码逐段对齐：
 * .benefit-bar-wrap > .pc-header-container > .benefit-bar(--simple/--only-right)
 *   ├ .benefit-bar__left：地区选择 / 会员入口（简约风）
 *   ├ .benefit-bar__content：跨境风优惠提示（benefitNoticeGroups，静态每组首条）
 *   └ .benefit-bar__right：购物车 / 会员中心 / 消息与订单 / 站点导航
 *
 * 源码使用 el-popover 与图标字体；React 版用 hover 状态 + 绝对定位卡片、
 * IconPark 图标渲染，保留源码类名与开关口径（showBenefitBar/showTopMenuBar/...）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import PcHeaderNoticeCarousel from '@/components/PcHeaderNoticeCarousel';
import PcSmartLink from '@/components/PcSmartLink';
import AuthBadge from '@/components/AuthBadge';
import { formatPrice } from '@/lib/currency';
import PcLocaleSelect from '@/components/PcLocaleSelect';
import { useRegionSeed } from '@/components/RegionSeedProvider';
import { usePcNavSeed } from '@/components/PcNavSeedProvider';
import { normalizeLocale } from '@/i18n';
import {
  countryDisplayNameEn,
  deriveRegionPathInfo,
  type RegionPathInfo,
  type RegionPathRow,
} from '@/lib/region-seed';
import Local from '@icon-park/react/es/icons/Local';
import {
  ensureHeaderData,
  notifyHeaderAuthChanged,
  readHeaderSwitch,
  seedHeaderBase,
  seedHeaderNav,
  useHeaderStore,
} from '@/lib/header-store';

/** B2B 部署开关（默认关）：=1 时顶栏显示企业认证标识（对齐旧版 isB2B()） */
const IS_B2B_AUTH = process.env.NEXT_PUBLIC_PC_IS_B2B === '1';

interface Region {
  regionId: number | string;
  regionName: string;
}

interface NavItem {
  id?: number;
  title?: string;
  link?: any;
  children?: NavItem[];
}

interface NoticeItem {
  picId?: number | string;
  picThumb?: string;
  picUrl?: string;
  picTitle?: string;
  picDesc?: string;
  picLink?: { link?: string };
}

interface NoticeGroup {
  notices?: NoticeItem[];
}

interface MemberCenterItem {
  picTitle?: string;
  title?: string;
  picLink?: { link?: string };
  link?: string;
}

function readString(value: unknown, fallback: string): string {
  const text = String(value ?? '');
  return text ? text : fallback;
}

function noticePic(notice?: NoticeItem | null): string {
  return notice?.picUrl || notice?.picThumb || '';
}

function noticeTitle(notice?: NoticeItem | null): string {
  return String(notice?.picTitle || '');
}

function noticeDesc(notice?: NoticeItem | null): string {
  return String(notice?.picDesc || '');
}

function noticeLink(notice?: NoticeItem | null): string {
  return String(notice?.picLink?.link || '');
}

function hasNoticeContent(notice?: NoticeItem | null): boolean {
  return Boolean(noticePic(notice) || noticeTitle(notice) || noticeDesc(notice));
}

function navHref(link: any): string {
  if (!link) return '';
  if (typeof link === 'string') return link;
  return link.link || link.appLink || '';
}

export default function PcHeaderTopBar({
  config = {},
  styleType = 2,
  isWhite = true,
  wide = false,
  baseConfig = null,
}: {
  config?: Record<string, any>;
  styleType?: 1 | 2;
  isWhite?: boolean;
  wide?: boolean;
  /** 服务端预取的站点配置（shopRegClosed），避免顶部条再等一次客户端请求 */
  baseConfig?: Record<string, any> | null;
}) {
  const { t, i18n } = useTranslation();
  // 服务端地区种子（RootLayout 按 Cookie/IP 预解析）：SSR 首屏即真实定位，
  // 客户端 effect 只在无种子时才回退到浏览器侧定位。
  const regionSeed = useRegionSeed();
  const [regions, setRegions] = useState<Region[]>(() => regionSeed?.provinces ?? []);
  const [regionId, setRegionId] = useState<string>(() => regionSeed?.regionId ?? '');
  // 定位文案的路径派生（省份/国家/国家代码）：种子已在服务端经 getRegionPath
  // 派生，首屏即终态；客户端仅在地区被重新解析/手动切换时才补拉路径。
  const [regionPath, setRegionPath] = useState<RegionPathInfo>(() => ({
    provinceName: regionSeed?.provinceName ?? null,
    countryName: regionSeed?.countryName ?? null,
    countryCode: regionSeed?.countryCode ?? null,
  }));
  const [regionOpen, setRegionOpen] = useState(false);
  // 头部共享数据层（P0-2）：用户/消息/购物车/站点导航/base 单源去重，
  // 不再各入口各自 fetch；站点导航种子 SSR 定稿注入 store。
  const headerStore = useHeaderStore();
  const navSeed = usePcNavSeed();
  const user = headerStore.user;
  const siteNav = (headerStore.nav?.topBarNav ?? navSeed?.topBarNav ?? []) as NavItem[];
  const cartCount = headerStore.cartCount;
  const msgUnread = headerStore.msgUnread;
  const effectiveBase = baseConfig ?? headerStore.base;
  const shopRegClosed = Number(effectiveBase?.shopRegClosed ?? 0);
  const adminDomain = String(effectiveBase?.adminDomain || '');
  /** 旧版 commonStore.closeAuth：后台「认证开关」，缺省视为开启（=1） */
  const closeAuth = Number(effectiveBase?.closeAuth ?? 1);
  const [openMenu, setOpenMenu] = useState<'user' | 'member' | 'site' | null>(null);
  const hoverTimer = useRef<number | null>(null);

  const showBenefitBar = readHeaderSwitch(config.showBenefitBar);
  const showTopMenuBar = readHeaderSwitch(config.showTopMenuBar);
  const showTopRegion = readHeaderSwitch(config.showTopRegion);
  const showTopUserMenu = readHeaderSwitch(config.showTopUserMenu);
  const showTopMemberCenterEnabled = readHeaderSwitch(config.showTopMemberCenter);
  const showTopMemberName = readHeaderSwitch(config.showTopMemberName);
  const showTopMessage = readHeaderSwitch(config.showTopMessage);
  const showTopOrders = readHeaderSwitch(config.showTopOrders);
  const showTopSiteNav = readHeaderSwitch(config.showTopSiteNav);
  const showTopMenuCart = readHeaderSwitch(config.topMenuCartShow);

  /** 已为哪个 regionId 拉过路径派生（种子覆盖的 id 初始即记账，避免重复请求）。 */
  const regionPathForRef = useRef<string>(regionSeed?.regionId ?? '');
  /** 按 regionId 补拉 getRegionPath 并派生省份/国家（种子未覆盖时才发请求）。 */
  const refreshRegionPath = (id: string) => {
    if (!id || regionPathForRef.current === id) return;
    regionPathForRef.current = id;
    fetch(`/api/sys/region/getRegionPath?regionId=${encodeURIComponent(id)}`)
      .then((response) => response.json())
      .then((json) => {
        const rows = (Array.isArray(json?.data) ? json.data : []) as RegionPathRow[];
        if (rows.length) setRegionPath(deriveRegionPathInfo(rows));
      })
      .catch(() => undefined);
  };

  // 请求门控（P0-1）：只声明真正要展示的数据——开关关掉/风格不渲染时
  // 不发对应私有请求（此前 styleType=2 也照发消息请求、benefitBar=0 全发）。
  const needUser =
    showBenefitBar &&
    styleType === 1 &&
    (showTopMemberName || (showTopMenuBar && showTopUserMenu && (showTopMessage || showTopOrders)));
  const needMsg = showBenefitBar && styleType === 1 && showTopMenuBar && showTopUserMenu && showTopMessage;
  const needCart = showBenefitBar && showTopMenuCart;
  const needNav = showBenefitBar && showTopSiteNav;

  useEffect(() => {
    seedHeaderNav(navSeed);
    seedHeaderBase(baseConfig);
    ensureHeaderData({ user: needUser, msg: needMsg, cart: needCart, nav: needNav, base: !baseConfig });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needUser, needMsg, needCart, needNav]);

  useEffect(() => {

    const cookieId = document.cookie.match(/(?:^|; )userProvinceId=([^;]+)/)?.[1] || '';
    const fetchProvinceList = () =>
      fetch('/api/sys/region/getProvinceList')
        .then((response) => response.json())
        .then((json) => setRegions(Array.isArray(json?.data) ? json.data : []))
        .catch(() => undefined);
    if (cookieId && regionSeed?.cookieInvalid) {
      // 服务端种子判定手动选择 Cookie 无效（0/地区表无此行）：清值自愈，
      // 本次按种子（IP 定位/全国）显示，不再被无效值永久锁住
      document.cookie = 'userProvinceId=; path=/; max-age=0; SameSite=Lax';
    }
    if (cookieId && !regionSeed?.cookieInvalid) {
      // 手动选择过的省份（Cookie）优先级最高，与服务端种子口径一致
      setRegionId(cookieId);
      if (!regionSeed?.provinces?.length) void fetchProvinceList();
      // 种子未覆盖该 Cookie 地区时（如种子按 IP 解析到了别处），补拉其路径派生
      if (regionSeed?.regionId !== cookieId) refreshRegionPath(cookieId);
      if (!regionSeed) {
        // 无种子时客户端自行校验 Cookie：地区表无此行（路径为空且不在
        // 省份列表）则清值并回落 IP 定位，避免无效值永久锁「全国」
        Promise.all([
          fetch('/api/sys/region/getProvinceList').then((response) => response.json()),
          fetch(`/api/sys/region/getRegionPath?regionId=${encodeURIComponent(cookieId)}`).then((response) =>
            response.json(),
          ),
        ])
          .then(([regionJson, pathJson]) => {
            const list = Array.isArray(regionJson?.data) ? regionJson.data : [];
            setRegions(list);
            const rows = Array.isArray(pathJson?.data) ? pathJson.data : [];
            const inList = list.some((item: Region) => String(item.regionId) === cookieId);
            if (!rows.length && !inList) {
              document.cookie = 'userProvinceId=; path=/; max-age=0; SameSite=Lax';
              setRegionId('');
              fetch('/api/sys/region/getUserRegion')
                .then((response) => response.json())
                .then((json) => {
                  const row = (json?.data ?? null) as RegionPathRow | null;
                  if (row?.regionId !== undefined && row?.regionId !== null) {
                    setRegionId(String(row.regionId));
                    refreshRegionPath(String(row.regionId));
                  }
                })
                .catch(() => undefined);
            }
          })
          .catch(() => undefined);
      }
    } else if (regionSeed?.regionId) {
      // 服务端已在加载前按 IP 解析，列表亦已种子化，无需再请求
      if (!regionSeed.provinces?.length) void fetchProvinceList();
    } else {
      // 无有效 Cookie：种子 pendingLocate 时省份列表已种子化、首帧显「全国」，
      // 这里只补 IP 定位（getUserRegion）更新文案，不再重拉省份列表；
      // 无种子时保持原双拉。定位失败显「全国」，不兜底北京（地区修复口径）。
      Promise.all([
        regionSeed?.provinces?.length
          ? Promise.resolve(null)
          : fetch('/api/sys/region/getProvinceList').then((response) => response.json()),
        fetch('/api/sys/region/getUserRegion').then((response) => response.json()),
      ])
        .then(([regionJson, userRegionJson]) => {
          if (regionJson) setRegions(Array.isArray(regionJson?.data) ? regionJson.data : []);
          // 定位失败后端返 data:null（未定位，显「全国」），不再兜底北京
          const row = (userRegionJson?.data ?? null) as RegionPathRow | null;
          const id = row?.regionId;
          if (id !== undefined && id !== null) {
            setRegionId(String(id));
            if (Number(row?.level) === 1 || Number(id) === 0) {
              // 定位直接命中国家行（国外访客）：行本身即国家，免再拉路径
              regionPathForRef.current = String(id);
              setRegionPath({
                provinceName: null,
                countryName: row?.regionName ? String(row.regionName) : null,
                countryCode: row?.standardCode ? String(row.standardCode).trim().toUpperCase() : null,
              });
            } else {
              refreshRegionPath(String(id));
            }
          }
        })
        .catch(() => undefined);
    }

  }, []);

  useEffect(() => {
    return () => {
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    };
  }, []);

  const regionDisplayText = useMemo(() => {
    const selected = regions.find((item) => String(item.regionId) === regionId);
    // 不再回退装修配置的 topRegionText（那是写死的默认文案，不是访客定位）：
    // 列表未命中时用种子名（IP 定位可能是城市级），再无则「全国」。
    const seedName = regionSeed && regionId && regionSeed.regionId === regionId ? regionSeed.regionName : null;
    // 定位文案语言口径（用户 2026-11-21 定）：中文只显示省份、非中文只显示
    // 国家英文名。省份/国家均由地区路径派生（种子或补拉），不拼字符串切割。
    const isZh = normalizeLocale(i18n.language).toLowerCase().startsWith('zh');
    if (isZh) {
      return String(regionPath.provinceName || selected?.regionName || seedName || regionPath.countryName || t('全国'));
    }
    return String(countryDisplayNameEn(regionPath) || selected?.regionName || seedName || t('全国'));
  }, [regions, regionId, regionSeed, regionPath, t, i18n.language]);

  const memberCenterItems: Array<{ title: string; link: string }> = useMemo(() => {
    const configured = config.memberCenterItems;
    if (Array.isArray(configured)) {
      const mapped = configured
        .map((item: MemberCenterItem) => {
          const link = item?.picLink?.link || item?.link || '';
          const isCouponLink = String(link).replace(/\/$/, '') === '/member/coupon/list';
          return {
            title: isCouponLink ? t('我的优惠券') : item?.picTitle || item?.title || '',
            link,
          };
        })
        .filter((item) => item.title);
      if (mapped.length) return mapped;
    }
    return [
      { title: t('我的足迹'), link: '/member/browsinghistory/list' },
      { title: t('我的优惠券'), link: '/member/coupon/list' },
    ];
  }, [config.memberCenterItems, t]);

  const effectiveShowTopSiteNav = showTopSiteNav && siteNav.length > 0;
  const userDisplayName = String(user?.nickname || user?.dimUsername || t('会员'));
  const userAvatar = String(user?.avatar || '');

  const benefitNoticeGroups: NoticeGroup[] = useMemo(() => {
    const raw = Array.isArray(config.benefitNoticeGroups) ? (config.benefitNoticeGroups as NoticeGroup[]) : [];
    return raw
      .map((group) => ({ ...group, notices: (Array.isArray(group?.notices) ? group.notices : []).filter(hasNoticeContent) }))
      .filter((group) => (group.notices?.length ?? 0) > 0);
  }, [config.benefitNoticeGroups]);

  const showBenefitContent = styleType === 2 && showBenefitBar && benefitNoticeGroups.length > 0;
  const showTopMemberEntry = styleType === 1 && showTopMemberName;
  const showTopUserLinks =
    styleType === 1 && showTopMenuBar && showTopUserMenu && (showTopMessage || showTopOrders);
  const showTopMemberCenter = styleType === 1 && showTopMenuBar && showTopUserMenu && showTopMemberCenterEnabled;
  const showStripLeft = styleType === 1 && (showTopRegion || showTopMemberEntry);
  // 语言/货币切换常驻顶部条右侧（随顶部菜单开关），保证任何页面最顶部可切换
  const showStripRight =
    styleType === 2
      ? effectiveShowTopSiteNav || showTopMenuCart || showTopMenuBar
      : effectiveShowTopSiteNav || showTopMenuCart || showTopMemberCenter || showTopUserLinks || showTopMenuBar;
  const showTopBar = showBenefitBar && (showStripLeft || showStripRight || showBenefitContent);
  const isBenefitBarOnlyRight = showStripRight && !showStripLeft && !showBenefitContent;

  /* 顶部条与首页模块共用同一套宽度口径（--pc-home-*，见 globals.scss :root）：
     1920 视口下内容区 198~1722。原先 wide 分支的 1760/80 会让内容区偏离，
     这里统一收敛；wide 仅保留给地区选择器的 .wide 类名（视觉缩进）。 */
  const containerStyle: React.CSSProperties = {
    maxWidth: 'var(--pc-home-max-width, 1600px)',
    minWidth: 'var(--pc-home-min-width, 0px)',
    width: '100%',
    margin: '0 auto',
    paddingLeft: 'var(--pc-home-padding-x, 38px)',
    paddingRight: 'var(--pc-home-padding-x, 38px)',
  };
  const wrapStyle: React.CSSProperties = config.benefitBarBackgroundColor
    ? { backgroundColor: String(config.benefitBarBackgroundColor) }
    : {};
  const topMenuTextStyle: React.CSSProperties = {
    color: readString(config.topMenuTextColor, '#ffffffd6'),
    ['--pc-header-top-menu-hover-color' as string]: readString(config.topMenuTextHoverColor, '#ffffff'),
  };
  const benefitTitleStyle: React.CSSProperties = {
    color: readString(config.benefitTitleColor || config.topMenuTextColor, '#ffffff'),
  };
  const benefitDescStyle: React.CSSProperties = {
    color: readString(config.benefitDescColor || config.topMenuTextColor, '#ffffffcc'),
  };

  const selectRegion = (region: Region) => {
    setRegionId(String(region.regionId));
    document.cookie = `userProvinceId=${region.regionId}; path=/; max-age=31536000; SameSite=Lax`;
    setRegionOpen(false);
    // 手动选的是省份：路径派生同步刷新（非中文口径要回到其所属国家）
    refreshRegionPath(String(region.regionId));
  };

  const logout = () => {
    localStorage.removeItem('accessToken');
    document.cookie = 'accessToken=; path=/; max-age=0';
    notifyHeaderAuthChanged();
    window.location.href = '/';
  };

  const scheduleClose = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpenMenu(null), 120);
  };
  const cancelClose = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
  };

  if (!showTopBar) return null;

  return (
    <div
      className={`benefit-bar-wrap${styleType === 1 ? ' benefit-bar-wrap--simple' : ''}`}
      style={wrapStyle}
    >
      <div className="pc-header-container" style={containerStyle}>
        <div
          className={`benefit-bar${styleType === 1 ? ' benefit-bar--simple' : ''}${
            isBenefitBarOnlyRight ? ' benefit-bar--only-right' : ''
          }`}
        >
          {/* 左侧：地区 / 会员入口（简约风） */}
          {showStripLeft ? (
            <div className="benefit-bar__left" style={topMenuTextStyle}>
              {showTopRegion ? (
                <div
                  className={`benefit-bar__location${regionOpen ? ' is-active' : ''}${wide ? ' wide' : ''}`}
                  style={topMenuTextStyle}
                  onMouseEnter={() => setRegionOpen(true)}
                  onMouseLeave={() => setRegionOpen(false)}
                >
                  {/* 地区图标用 IconPark <Local/>（用户 2026-11-18 定：前台与编辑器统一 IconPark 口径）。
                      此前用 iconfont-pc 的 icon-dizhi 字形；更早曾因与 ::before 字形叠加成双图标移除过 Local，
                      现 ::before 已不存在，恢复 Local 并去掉字体字形，避免双图标。 */}
                  <Local size={14} className="benefit-bar__location-ico" />
                  <span className="benefit-bar__region">{regionDisplayText}</span>
                  {regionOpen && regions.length > 0 ? (
                    <div
                      className="region-dropdown"
                      onMouseEnter={() => setRegionOpen(true)}
                      onMouseLeave={() => setRegionOpen(false)}
                    >
                      <div className="region-dropdown__list">
                        {regions.map((region) => (
                          <a
                            key={region.regionId}
                            className={`region-dropdown__item${String(region.regionId) === regionId ? ' selected' : ''}`}
                            onClick={() => selectRegion(region)}
                          >
                            {region.regionName}
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* 企业认证标识（对齐旧版 TopBar：isB2B() && closeAuth===1 时显示，点击去认证页） */}
              {IS_B2B_AUTH && closeAuth === 1 ? (
                <Link className="top-auth-item" href="/member/usercertification/info">
                  <AuthBadge verified={Number(user?.isCompanyAuth) > 0} height={17} />
                </Link>
              ) : null}

              {showTopMemberEntry ? (
                user || (headerStore.authHint && !headerStore.userLoaded) ? (
                  <div
                    className="top-link-item top-link-item--menu"
                    onMouseEnter={() => {
                      cancelClose();
                      setOpenMenu('user');
                    }}
                    onMouseLeave={scheduleClose}
                  >
                    <div className="top-link top-link--nav" style={topMenuTextStyle}>
                      <Link className="top-link__name" href="/member/">
                        {userDisplayName}
                      </Link>
                      <span className="pc-icon pc-icon--arrow top-bar-nav__arrow" aria-hidden="true" />
                    </div>
                    {openMenu === 'user' ? (
                      <div className="pc-header-popover pc-header-popover--member">
                        <div className="top-member-dropdown">
                          <div className="top-member-dropdown__profile">
                            <div className="top-member-dropdown__avatar-wrap">
                              {userAvatar ? (
                                <img className="top-member-dropdown__avatar" src={userAvatar} alt="" />
                              ) : (
                                <span className="top-member-dropdown__avatar top-member-dropdown__avatar--placeholder">
                                  {userDisplayName.slice(0, 1)}
                                </span>
                              )}
                            </div>
                            <div className="top-member-dropdown__main">
                              <div className="top-member-dropdown__name" title={userDisplayName}>
                                {userDisplayName}
                              </div>
                              {/* 余额 / 优惠券 / 修改资料（对齐旧版 TopBar 顶栏用户下拉） */}
                              <div className="top-member-dropdown__links">
                                <Link href="/member/account/detail">
                                  {t('我的余额')}：{formatPrice(user?.balance)}
                                </Link>
                                <Link href="/member/coupon/list">{t('我的优惠券')}</Link>
                                <Link href="/member/profile/info">{t('修改个人资料')}</Link>
                              </div>
                              <div className="top-member-dropdown__actions">
                                <Link href="/member">{t('账号管理')}</Link>
                                <span className="top-member-dropdown__divider" />
                                <a onClick={logout}>{t('退出')}</a>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="top-link-item top-link-item--auth">
                    <Link className="top-link" href="/member/login">
                      {t('你好,请登录')}
                    </Link>
                    {shopRegClosed === 0 ? (
                      <>
                        <span className="top-link-sep" />
                        <Link className="top-link" href="/member/register">
                          {t('注册')}
                        </Link>
                      </>
                    ) : null}
                  </div>
                )
              ) : null}
            </div>
          ) : null}

          {/* 中间：跨境风优惠提示（每组多条时竖向滚动切换，对齐源码 .pc-carousel） */}
          {showBenefitContent ? (
            <div className="benefit-bar__content" style={topMenuTextStyle}>
              {benefitNoticeGroups.map((group, groupIndex) => (
                <div className="tag-wrap" key={groupIndex}>
                  <PcHeaderNoticeCarousel
                    notices={(group.notices || []).map((item) => ({
                      pic: noticePic(item),
                      title: noticeTitle(item),
                      desc: noticeDesc(item),
                      href: noticeLink(item),
                    }))}
                    titleColor={benefitTitleStyle.color as string}
                    descColor={benefitDescStyle.color as string}
                  />
                </div>
              ))}
            </div>
          ) : null}

          {/* 右侧：购物车 / 消息与订单 / 站点导航 */}
          {showStripRight ? (
            <div className="benefit-bar__right" style={topMenuTextStyle}>
              {showTopMenuCart ? (
                <Link href="/cart/" className="top-link top-link--cart">
                  <span className="top-link__cart-ico">
                    <span className="pc-icon pc-icon--cart top-link__ico" aria-hidden="true" />
                    {cartCount > 0 ? <span className="top-link__badge">{cartCount > 99 ? '99+' : cartCount}</span> : null}
                  </span>
                  <span className="top-link__txt">{t('购物车')}</span>
                </Link>
              ) : null}

              {showTopMemberCenter ? (
                <div
                  className="top-site-nav-wrap top-member-center"
                  onMouseEnter={() => {
                    cancelClose();
                    setOpenMenu('member');
                  }}
                  onMouseLeave={scheduleClose}
                >
                  <a className="top-link top-link--nav">
                    <span className="top-bar-nav__name">{t('会员中心')}</span>
                    <span className="pc-icon pc-icon--arrow top-bar-nav__arrow" aria-hidden="true" />
                  </a>
                  {openMenu === 'member' ? (
                    <div className="pc-header-popover">
                      <div className="top-site-nav__dropdown">
                        {memberCenterItems.map((item, itemIndex) => (
                          <Link key={itemIndex} href={item.link || '#'}>
                            {item.title}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {showTopUserLinks ? (
                <div className="top-links">
                  {showTopMessage ? (
                    <Link className="top-link top-link--icon" href="/member/usermessage/list/">
                      <span className="iconfont-pc icon-xiaoxi" />
                      <span>
                        {t('站内消息')}
                        {msgUnread > 0 ? `(${msgUnread})` : ''}
                      </span>
                    </Link>
                  ) : null}
                  {showTopOrders ? (
                    <Link className="top-link top-link--icon" href="/member/order/list/">
                      <span className="iconfont-pc icon-dingdan" />
                      <span>{t('我的订单')}</span>
                    </Link>
                  ) : null}
                  {/* 商户后台（对齐旧版 TopBar：hasShop 用户显示，跳 adminDomain/admin） */}
                  {user && Number(user.hasShop) === 1 ? (
                    <a
                      className="top-link top-link--icon"
                      onClick={() => {
                        const domain = adminDomain || window.location.origin;
                        window.open(`${domain.replace(/\/$/, '')}/admin`, '_blank');
                      }}
                    >
                      <span className="top-bar-nav__name">{t('商户后台')}</span>
                    </a>
                  ) : null}
                </div>
              ) : null}

              {effectiveShowTopSiteNav ? (
                <div
                  className="top-site-nav-wrap"
                  onMouseEnter={() => {
                    cancelClose();
                    setOpenMenu('site');
                  }}
                  onMouseLeave={scheduleClose}
                >
                  <a className="top-link top-link--nav">
                    <span className="top-bar-nav__name">{t('站点导航')}</span>
                    <span className="pc-icon pc-icon--arrow top-bar-nav__arrow" aria-hidden="true" />
                  </a>
                  {openMenu === 'site' ? (
                    <div className="pc-header-popover">
                      <div className="top-site-nav__dropdown">
                        {siteNav.map((nav) => (
                          <SiteNavNode key={nav.id ?? nav.title} nav={nav} />
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* 语言 / 货币切换（页面最顶部）：拆成两个独立入口并排（对齐原版双入口形态）；
                  语言切换仍联动货币，货币也可单独更改，选项来自后台配置 */}
              <PcLocaleSelect isWhite={isWhite} langLabelMode="localeCode" showCurrency={false} className="top-locale-select" />
              <PcLocaleSelect isWhite={isWhite} showLang={false} className="top-currency-select" />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** 站点导航节点：有子级时平铺子级链接（对齐源码 CommonLink 列表） */
function SiteNavNode({ nav }: { nav: NavItem }) {
  const children = Array.isArray(nav.children) ? nav.children : [];
  if (children.length) {
    return (
      <>
        {children.map((child) => (
          <PcSmartLink key={child.id ?? child.title} href={navHref(child.link)}>
            {child.title}
          </PcSmartLink>
        ))}
      </>
    );
  }
  return <PcSmartLink href={navHref(nav.link)}>{nav.title}</PcSmartLink>;
}

