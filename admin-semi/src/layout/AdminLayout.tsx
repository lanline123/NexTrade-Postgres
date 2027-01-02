import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Avatar, Badge, Button, Dropdown, Input, Popover } from '@douyinfe/semi-ui';
import AdminGlyph from '../components/AdminGlyph';
// 语言切换图标：IconPark 的 Translate（outline），对齐跨境版 LocaleSwitcher 的纯图标形态。
// 深度导入单个图标文件（而非 import { Translate } from '@icon-park/react'），
// 避免把整包 2000+ 图标的入口一起拉进依赖图，打包体积更可控。
import Translate from '@icon-park/react/es/icons/Translate';
import { navGroups, pageTitles } from '../config/adminMenu';
import { navGroupsForRole } from '../config/selfServiceMenu';
import {
  fetchSystemMode,
  filterNavGroupsBySystemMode,
  getCachedSystemMode,
  type SystemMode,
} from '../systemMode';
import {
  fetchPlatformMode,
  filterNavGroupsByPlatformMode,
  getCachedPlatformMode,
  type PlatformModeSettings,
} from '../platformMode';
import {
  fetchFederationSettings,
  filterNavGroupsByFederation,
  getCachedFederationSettings,
  type FederationSettings,
} from '../federation';
import {
  fetchLicenseStatus,
  filterNavGroupsByLicense,
  getCachedLicenseStatus,
  type LicenseStatus,
} from '../license';
import MenuSearch from '../components/MenuSearch';
import { consumeSearchAnchorFromUrl } from '../search/navigation';
import type { MsgAccountKind } from '../components/AdminMessageCenter';
import LicensedBadge from '../components/LicensedBadge';
import PageTabs from './PageTabs';
import './navigation.css';

// 首屏治理（2026-12-10）：消息中心面板、店铺选择弹窗、语音播报（含首页引导条）
// 改 React.lazy 按需加载，不再进入口首屏静态图。消息中心点铃铛打开时才需要
// （未读计数走壳内 SSE + fetchUnreadSummary，与面板组件无关）；店铺弹窗点
// 「切换组织」才打开；语音播报常驻顶栏但只在 SSE 增量事件时出声/弹窗，渲染
// 即触发装载、事件到达前必然就绪。三者的打开路径、数据与行为不变，仅代码
// 装载时机后移。类型导入保持静态（编译期擦除，不产生运行时依赖）。
const AdminMessageCenter = lazy(() => import('../components/AdminMessageCenter'));
const SelectShopModal = lazy(() => import('../components/SelectShopModal'));
const VoiceBroadcast = lazy(() => import('../components/VoiceBroadcast'));
const VoiceBroadcastTip = lazy(() => import('../components/VoiceBroadcastTip'));
import { useI18n } from '../i18n';
import { translatedLocales } from '../i18n/config';
import { fetchUnreadSummary, startAdminMsgStream } from '../sse';
import { usePendingApprovalCount } from '../hooks/usePendingApprovalCount';
import { useUnrepliedInquiryCount } from '../hooks/useUnrepliedInquiryCount';
import { dispatchVoiceDeltas, loadVoiceSettings } from '../voice';
import { resolveMallUrl } from '../mall';

export type PageKey = string;

/** 计数亮红 pill（复用消息中心的 .admin-msg-num 样式：#fa4350 红底白字胶囊，>99 显示 99+）；AI 待审批与商品询价未回复共用 */
function ApprovalPill({ count }: { count: number }) {
  if (count <= 0) return null;
  return <em className="admin-msg-num">{count > 99 ? '99+' : count}</em>;
}

/**
 * 隐藏框架页标题的页面集合（特例）：素材中心按用户口径（2026-11-21）去掉左上角
 * 「素材中心」标题——.page-heading 行只承载标题本身，整行不渲染；其余页面不受影响。
 * 后续若有页面同需隐藏标题，往本集合加 key 即可，不要另起判定。
 */
const HIDE_PAGE_TITLE_PAGES = new Set<string>(['aftersalesManage', 'auctionItemManage', 'auctionSessionManage', 'auctionDepositManage', 'products', 'productInventoryLogManage', 'kitchenBoard', 'eCardManage', 'invoiceSettingManage', 'buyStyleSettings', 'systemMode', 'federationSettings', 'priceDisplaySettings', 'fontSettings', 'siteClone', 'accountManage', 'authorityManage', 'dashboard', 'pos0', 'materialCenter', 'pcDecorateManage', 'mobileDecorateManage', 'mobileNavManage', 'mobileSplashAdManage', 'mobileSplashAdManage2', 'proxyHallManage', 'proxyShoppingManage', 'kefuHistoryList', 'kefuAccessSetting', 'aiMcpSettings', 'aiGuideSettings']);

// v3：恢复用户原有的完整定制菜单树（原 19 组，2026-12-16 订单/商品并入商城后 17 组），新版 Java 新增项只做增量并入；重置上一版误删入口产生的临时顺序。
const NAV_ORDER_KEY = 'admin_nav_order_v3';
/**
 * 侧栏折叠持久化（照 v6 收起偏好存 localStorage 口径）：
 * 唯一 key/一处读写，刷新/重登保持上次形态。
 */
const SIDEBAR_COLLAPSED_KEY = 'admin_sidebar_collapsed_v1';

function loadSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}
const defaultOrder = [
  'panel',
  'data',
  'pos',
  'organize',
  'live',
  'promotion',
  'supplyChain',
  'customerService',
  'decorate',
  'salesman',
  'content',
  'finance',
  'user',
  'authority',
  'wholesale',
  'setting',
  'ai',
];

function loadNavOrder(): string[] {
  const allKeys = navGroups.map((group) => group.key);
  let stored: string[] = [];
  try {
    const raw = localStorage.getItem(NAV_ORDER_KEY);
    stored = raw ? JSON.parse(raw) : [];
  } catch {
    stored = [];
  }
  const valid = stored.filter((key) => allKeys.includes(key));
  // 新增一级组（如「数据」）按 defaultOrder 的相对位置插入存量顺序，
  // 而不是一律追加到末尾；用户已拖拽的相对顺序保持不变。
  const merged = [...valid];
  defaultOrder.forEach((key, index) => {
    if (merged.includes(key) || !allKeys.includes(key)) return;
    let insertAt = merged.length;
    for (let i = index - 1; i >= 0; i -= 1) {
      const prev = merged.indexOf(defaultOrder[i]);
      if (prev >= 0) { insertAt = prev + 1; break; }
    }
    merged.splice(insertAt, 0, key);
  });
  return merged;
}

interface AdminLayoutProps {
  page: PageKey;
  layout?: string;
  logo?: string;
  /** 前台商城地址，由 App 从全局设置（pcDomain/h5Domain/clientDefaultUse）解析后传入。 */
  mallUrl?: string;
  onPageChange: (page: PageKey, params?: Record<string, string>) => void;
  onLogout: () => void;
  children: ReactNode;
}

export default function AdminLayout({ page, layout = 'default', logo, mallUrl: mallUrlProp, onPageChange, onLogout, children }: AdminLayoutProps) {
  const { locale, setLocale, t } = useI18n();
  const [desktopCollapsed, setCollapsed] = useState<boolean>(loadSidebarCollapsed);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1100px)').matches);
  const [menuOpen, setMenuOpen] = useState(false);
  const [browseGroup, setBrowseGroup] = useState('');
  const menuDialog = useRef<HTMLDialogElement>(null);
  const collapsed = !compact && desktopCollapsed;
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1100px)');
    const resize = () => {
      setCompact(media.matches);
      setMenuOpen(false);
      setBrowseGroup('');
    };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  /** 对齐 Java pageTopMenu：内容区下滚超过 10px 后顶栏才渐显 header-bg.png。 */
  const [isScrolled, setIsScrolled] = useState(false);
  /** 二级分组展开态（S-E）：缺省全展开（保持现行可见性），箭头钮切换收起/展开 */
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  /** 收起态悬停浮层（S-E）：当前悬停的一级组 key 与浮层顶坐标 */
  const [hoverFlyout, setHoverFlyout] = useState<{ key: string; top: number } | null>(null);
  /** 浮层实测后的视口安全 top：通常贴齐一级项，底部放不下时整体上移，超高时从视口顶部起内部滚动。 */
  const [flyoutTop, setFlyoutTop] = useState(12);
  const flyoutCardRef = useRef<HTMLDivElement | null>(null);
  /** 二级菜单列表容器（切一级组时回顶，见下方 effect） */
  const submenuListRef = useRef<HTMLDivElement | null>(null);
  /** 二级菜单外层容器：非 default 布局下滚动容器是它而非列表，回顶须一并重置 */
  const submenuRef = useRef<HTMLDivElement | null>(null);

  const toggleCollapsed = () => {
    setHoverFlyout(null);
    if (compact) {
      if (menuDialog.current?.open) menuDialog.current.close();
      else {
        menuDialog.current?.showModal();
        setMenuOpen(true);
      }
      return;
    }
    setCollapsed((value) => {
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, value ? '0' : '1');
      } catch {
        // localStorage 不可用时仅本次会话生效
      }
      return !value;
    });
  };

  /**
   * 客服工作台：对齐旧版 customerService.ts（blank: true, targetRouteName: imChart）——
   * 菜单点击在新标签打开全屏 IM 会话页，不在后台框架内切换。
   */
  const openPage = (key: PageKey, params?: Record<string, string>) => {
    menuDialog.current?.close();
    if (key === 'customerService0' || key === 'imWorkbench') {
      window.open(`${window.location.origin}/admin/?page=imWorkbench`, '_blank');
      return;
    }
    if (key === 'kefuH5') {
      window.open(`${window.location.origin}/admin/?page=kefuH5`, '_blank');
      return;
    }
    if (key === page && params) {
      // 同页直达（页签/设置项）：page 状态不变，只更新 URL 参数，
      // 页签 hook 靠 popstate 响应，锚点直接消费定位。
      const url = new URL(window.location.href);
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      window.history.replaceState(null, '', url);
      window.dispatchEvent(new PopStateEvent('popstate'));
      consumeSearchAnchorFromUrl();
      return;
    }
    onPageChange(key, params);
  };

  // 功能检索设置项直达：切页后消费 ?search=<锚点> 定位闪烁（同页跳转
  // page 不变时由下方 effect 依赖 page 触发不到，MenuSearch 跳转同页时
  // URL 已带参，这里再补一次延时消费兜底）。
  useEffect(() => {
    consumeSearchAnchorFromUrl();
  }, [page]);

  const [msgCount, setMsgCount] = useState(0);
  /** AI 审批中心待审批数（一级标题/菜单角标共用；挂载拉一次 + 60 秒轮询，2026-12-10 起不再随切页重拉） */
  const approvalCount = usePendingApprovalCount(page);
  /** 商品询价未回复数（status=0；「商品」一级标题/分组标题/菜单项红标共用，刷新口径同上） */
  const inquiryCount = useUnrepliedInquiryCount(page);
  /** 自增以强制重建 SSE 连接（原版 initSSE：换新的 startTime 必须重连才生效） */
  const [streamEpoch, setStreamEpoch] = useState(0);
  const [messageVisible, setMessageVisible] = useState(false);
  const prevVoiceCount = useRef<Record<string, number> | null>(null);
  const [orderedKeys, setOrderedKeys] = useState<string[]>(loadNavOrder);
  const orderedRef = useRef(orderedKeys);
  const pressTimer = useRef<number | null>(null);
  const dragKeyRef = useRef<string | null>(null);
  const suppressClickRef = useRef(false);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  /**
   * 刷新「新订单」统计基准（对齐原版 MsgCount.vue::markAsRead / handleDialogClose）。
   * 后端 newOrderMsgCount 是 `send_time >= lastOpenTime` 的窗口计数，
   * 不更新这个时间戳的话计数永远不会归零，角标会常驻。
   */
  const writeLastOpenTime = () => {
    try {
      localStorage.setItem('lastOpenTime', String(Math.floor(Date.now() / 1000)));
    } catch {
      // localStorage 不可用时忽略，角标最多不归零
    }
  };

  /** 重连消息 SSE（原版 initSSE）：清空播报基线，避免跨连接误判语音增量 */
  const restartMsgStream = () => {
    prevVoiceCount.current = null;
    setStreamEpoch((value) => value + 1);
  };

  /**
   * 一级菜单宽度随多语言文案自适应（rail 用 max-content）。
   * 顶部栏的 logo 区与左侧留白要跟着让位，这里用 ResizeObserver 实测宽度
   * 写入 CSS 变量 --rail-width，避免顶部栏与侧栏错位。
   */
  const railRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const apply = () => {
      const width = Math.round(el.getBoundingClientRect().width);
      if (width > 0) {
        document.documentElement.style.setProperty('--rail-width', `${width}px`);
      }
    };
    apply();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', apply);
      return () => window.removeEventListener('resize', apply);
    }
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, [collapsed, locale, compact]);

  /**
   * 未读兜底轮询（本项目的补充，原版没有）。
   * 单独一个 effect：不能挂在 streamEpoch 上，否则每次重连都会立刻拉一次 homeSummary，
   * 把「点击消息后刚清零的红点」马上用旧值顶回去。
   */
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void fetchUnreadSummary().then((count) => {
        if (alive && count !== null) setMsgCount(count);
      });
    };
    refresh();
    const pollTimer = window.setInterval(refresh, 30000);
    return () => {
      alive = false;
      window.clearInterval(pollTimer);
    };
  }, []);

  /** 消息计数 SSE（streamEpoch 变化 = 原版 initSSE 重连） */
  useEffect(() => {
    const stop = startAdminMsgStream({
      onCount: (count) => {
        setMsgCount(Number(count.unreadMsgCount) || 0);
        const voiceSettings = loadVoiceSettings();
        dispatchVoiceDeltas(prevVoiceCount.current, count as unknown as Record<string, number>, voiceSettings, (type) => {
          if (voiceSettings.popupEnabled) {
            window.dispatchEvent(new CustomEvent('admin-voice-popup', { detail: type }));
          }
        });
        prevVoiceCount.current = count as unknown as Record<string, number>;
      },
    });
    return () => stop();
  }, [streamEpoch]);

  useEffect(() => {
    orderedRef.current = orderedKeys;
  }, [orderedKeys]);

  /**
   * 系统模式菜单门控（保守版，仅渲染层）：先用本地缓存值渲染，挂载后拉后台
   * systemMode 配置刷新；拉取失败/未配置时为 all，不隐藏任何菜单。
   * mode=mall 隐藏「营销 > 礼品卡」；mode=giftcard 隐藏营销下除礼品卡外的项。
   * 只隐藏菜单入口，不拦 ?page= 直达（存量兜底，见 system-mode-design.md）。
   */
  const [systemMode, setSystemMode] = useState<SystemMode>(() => getCachedSystemMode());
  useEffect(() => {
    let alive = true;
    void fetchSystemMode().then((mode) => {
      if (alive) setSystemMode(mode);
    });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * 万象互联菜单门控（我方新增，仅渲染层）：先用本地缓存值渲染，挂载后拉后台
   * federationSettings 配置刷新；总开关关（默认）时「组织」组下「万象互联」
   * 「商品流通」两栏不出现，开时再按 capabilities/modules 摘子页
   * （见 federation.ts）。不拦 ?page= 直达。
   */
  /** 平台治理模式菜单门控（原版有·v6.0.1，仅渲染层）：govern 隐藏经营菜单。 */
  const [platformMode, setPlatformMode] = useState<PlatformModeSettings>(() =>
    getCachedPlatformMode(),
  );
  useEffect(() => {
    let alive = true;
    const applySavedMode = (event: Event) => {
      alive = false;
      setPlatformMode((event as CustomEvent<PlatformModeSettings>).detail);
    };
    window.addEventListener('admin-platform-mode-saved', applySavedMode);
    void fetchPlatformMode().then((settings) => {
      if (alive) setPlatformMode(settings);
    });
    return () => {
      window.removeEventListener('admin-platform-mode-saved', applySavedMode);
      alive = false;
    };
  }, []);

  const [federationSettings, setFederationSettings] = useState<FederationSettings>(() =>
    getCachedFederationSettings(),
  );
  useEffect(() => {
    let alive = true;
    void fetchFederationSettings().then((settings) => {
      if (alive) setFederationSettings(settings);
    });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * 授权菜单版本控制（我方新增，仅渲染层）：先用本地缓存值渲染，挂载后拉
   * 后端授权状态刷新；档位划分见 license.ts 的 MENU_MIN_TIER 集中映射表
   * （未授权/未知摘平台级菜单、商业版摘万象互联、企业版全开）。状态口
   * 不可达时回落缓存/unknown，绝不锁死其余菜单。不拦 ?page= 直达。
   */
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() =>
    getCachedLicenseStatus(),
  );
  useEffect(() => {
    let alive = true;
    void fetchLicenseStatus().then((status) => {
      if (alive) setLicenseStatus(status);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** 全量菜单（含角色专属组）：商户端/供应商端登录后在平台组后追加自己的自助页面组。 */
  const roleNavGroups = useMemo(() => navGroupsForRole(localStorage.getItem('adminType')), []);
  const visibleNavGroups = useMemo(
    () =>
      filterNavGroupsByLicense(
        filterNavGroupsByFederation(
          filterNavGroupsByPlatformMode(
            filterNavGroupsBySystemMode(roleNavGroups, systemMode),
            platformMode,
          ),
          federationSettings,
        ),
        licenseStatus,
      ),
    [roleNavGroups, systemMode, platformMode, federationSettings, licenseStatus],
  );

  const groups = useMemo(() => {
    const ordered = orderedKeys
      .map((key) => visibleNavGroups.find((group) => group.key === key))
      .filter(Boolean) as typeof navGroups;
    // 角色专属组（shopCapital 等）不在 localStorage 排序里，追加到末尾，
    // 否则会被 loadNavOrder 的平台组 key 过滤掉而永远不显示。
    const extra = visibleNavGroups.filter((group) => !orderedKeys.includes(group.key));
    return [...ordered, ...extra];
  }, [orderedKeys, visibleNavGroups]);

  /**
   * 折叠态二级浮层纵向定位：原实现只把 top 钳在 window.innerHeight-120，
   * 但浮层自身可高达视口高度；一级项靠下时卡片仍从该项顶部向下画，底部被视口裁掉。
   * 这里实测卡片高度后做 collision shift：
   * - 内容不高且下方放得下：top 贴齐一级项；
   * - 下方空间不足：整体上移到能完整容纳的位置（底部留 12px）；
   * - 内容比视口还高：top=60px（不盖住顶部栏），由卡片 max-height + 内部列表滚动承载。
   */
  useLayoutEffect(() => {
    if (!collapsed || !hoverFlyout) return;
    const card = flyoutCardRef.current;
    if (!card) return;
    const calculate = () => {
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const cardHeight = card.getBoundingClientRect().height;
      const top = Math.max(60, Math.min(hoverFlyout.top, viewportHeight - cardHeight - 12));
      setFlyoutTop(Math.round(top));
    };
    calculate();
    window.addEventListener('resize', calculate);
    window.visualViewport?.addEventListener('resize', calculate);
    return () => {
      window.removeEventListener('resize', calculate);
      window.visualViewport?.removeEventListener('resize', calculate);
    };
  }, [collapsed, hoverFlyout, groups]);

  /** 当前账号菜单内真实存在的页面 key 集合（消息中心点击跳转的守卫：目标不在集合内就不跳，避免落到占位页） */
  const navigablePageKeys = useMemo(() => {
    const keys = new Set<string>();
    visibleNavGroups.forEach((group) =>
      group.items.forEach((item) => {
        keys.add(item.key);
        item.children?.forEach((child) => keys.add(child.key));
      }),
    );
    return keys;
  }, [visibleNavGroups]);

  /** 账号维度（消息中心个别跳转目标按维度分流，如保证金预警各自的保证金页） */
  const msgAccountKind: MsgAccountKind =
    localStorage.getItem('adminType') === 'shop'
      ? 'shop'
      : localStorage.getItem('adminType') === 'vendor'
        ? 'vendor'
        : 'platform';

  const activeGroup =
    (compact && browseGroup && groups.find(group => group.key === browseGroup)) ||
    groups.find((group) =>
      group.items.some(
        (item) => item.key === page || item.children?.some((child) => child.key === page),
      ),
    ) || groups[0];

  // 切换一级组时二级栏回顶：列表 DOM 跨组复用、滚动位置会保留且滚动条隐藏，
  // 商城组二级栏合并订单/商品后变长，从滚到底的其他组切过来时首项「概览」
  // 会被顶到可视区上方，看起来像菜单不见了（2026-12-16 用户报告）。
  useEffect(() => {
    // 组内切页也要处理：人在商城组深处（二级栏已滚下）点一级「商城」落到
    // 首项「概览」时 activeGroup 不变、只监听组变化不会回顶，概览仍在
    // 可视区上方（2026-12-16 再次报告）。落到组首项时回顶，其余页把
    // 当前项滚进可视区（nearest，不打扰组内正常浏览位置）。
    const raf = window.requestAnimationFrame(() => {
      const firstItem = activeGroup.items[0];
      const firstKey = firstItem?.children?.[0]?.key || firstItem?.key;
      if (page === firstKey) {
        if (submenuListRef.current) submenuListRef.current.scrollTop = 0;
        if (submenuRef.current) submenuRef.current.scrollTop = 0;
        return;
      }
      submenuListRef.current
        ?.querySelector('.submenu-item.is-active')
        ?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup.key, page, menuOpen, collapsed]);

  const activeParent = activeGroup.items.find(
    (item) => item.key === page || item.children?.some((child) => child.key === page),
  );
  useEffect(() => {
    if (!activeParent?.children?.length) return;
    setCollapsedSections(previous => previous[activeParent.key]
      ? { ...previous, [activeParent.key]: false } : previous);
  }, [activeParent, page, menuOpen]);

  const mallUrl = mallUrlProp || resolveMallUrl();
  /**
   * 「切换组织」显示条件 —— 对齐跨境版 MsgCount.vue 的
   * `v-if="isMerchant() || isS2b2c() || isStore()"`。
   *
   * 跨境版是「多商户 + 供应商 + 非多门店」构建（.env.production:
   * VITE_IS_MERCHANT=1 / VITE_IS_VENDOR=1 / VITE_IS_STORE=0），
   * 即只要版本具备多商户或供应商能力就显示该入口。
   *
   * 原来这里写的是 `adminType !== 'admin'`，会导致平台管理员账号永远看不到
   * 「切换组织」，而这正是需要切组织的场景，属于条件写反。
   * 版本能力默认按跨境版（多商户 + 供应商）视为开启，可用 Vite 变量覆盖。
   */
  const isMerchantBuild = import.meta.env.VITE_IS_MERCHANT ?? '1';
  const isVendorBuild = import.meta.env.VITE_IS_VENDOR ?? '1';
  const isStoreBuild = import.meta.env.VITE_IS_STORE ?? '0';
  const showSwitchOrg =
    isMerchantBuild === '1' || isVendorBuild === '1' || isStoreBuild === '1';

  /**
   * 切换组织弹窗 —— 对齐跨境版 MsgCount.vue 的 `switchShop()`：
   * 点击后打开 SelectShop 弹窗，由弹窗列出「管理后台 / 店铺 / 门店 / 供应商」
   * 供用户选择，选中后写 localStorage 并 reload。
   * （原来这里只是清空 localStorage 直接 reload，等于把用户踢回组织选择页，
   *   与"切换组织"语义不符。）
   */
  const [orgModalVisible, setOrgModalVisible] = useState(false);
  const switchOrganization = () => setOrgModalVisible(true);

  const clearCache = () => {
    localStorage.removeItem('admin_nav_order_v1');
    localStorage.removeItem(SIDEBAR_COLLAPSED_KEY);
    localStorage.removeItem('lastOpenTime');
    window.location.reload();
  };

  /**
   * 打开消息中心（对齐原版 MsgCount.vue::markAsRead）。
   * 1) 立刻把未读角标清零（原版是本地先归零，不等接口）；
   * 2) 把 lastOpenTime 刷新为当前时间；
   * 3) 重连 SSE —— 否则旧连接仍按旧 startTime 推送，5 秒内会把角标顶回非 0。
   */
  const openMessageCenter = () => {
    setMsgCount(0);
    writeLastOpenTime();
    restartMsgStream();
    setMessageVisible(true);
  };

  /**
   * 关闭消息中心（对齐原版 MsgCount.vue::handleDialogClose）。
   * 关闭时再刷一次基准并重连，
   * 让顶部计数按最新基准从服务端重新取一帧。
   */
  const closeMessageCenter = () => {
    setMessageVisible(false);
    writeLastOpenTime();
    restartMsgStream();
  };

  /** 铃铛点击开关消息弹窗（Semi Popover click 触发受控：打开走 openMessageCenter 清零/重连，关闭走 closeMessageCenter） */
  const handleMessageVisibleChange = (visible: boolean) => {
    if (visible) openMessageCenter();
    else closeMessageCenter();
  };

  /** 消息条目点击跳转：目标页对当前账号真实存在才跳（关面板后切页），否则只标已读不跳 */
  const navigateFromMessage = (key: string) => {
    if (!navigablePageKeys.has(key)) return;
    closeMessageCenter();
    openPage(key as PageKey);
  };

  const sidebar = (
      <aside className="sidebar">
        <div
          className={`brand ${collapsed ? 'brand-collapsed' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="返回首页"
          onClick={() => onPageChange('dashboard')}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') onPageChange('dashboard');
          }}
        >
          {logo ? (
            <img className="brand-logo" src={logo} alt="后台 Logo" />
          ) : (
            <span className="brand-mark">W</span>
          )}
          {!collapsed && !logo && (
            <div className="brand-text">
              <div className="brand-name">万物新生</div>
              <div className="brand-sub">{t('运营管理后台')}</div>
            </div>
          )}
        </div>

        <div className="sidebar-body">
          <div className="rail" ref={railRef}>
            {groups.map((group) => {
              const active = activeGroup.key === group.key;
              // 含「审批中心」的分组（AI）汇总待审批角标：只在一级标题文字后
              // 放一个亮红 pill（图标上不再叠 Badge，避免同处两个提醒重复）
              const groupApprovalCount = group.items.some(
                (item) =>
                  item.key === 'aiMcpApprovals' ||
                  item.children?.some((child) => child.key === 'aiMcpApprovals'),
              )
                ? approvalCount
                : 0;
              // 含「商品询价」的分组（商品）汇总未回复红标：一级标题文字后一个 pill，口径同上
              const groupInquiryCount = group.items.some(
                (item) =>
                  item.key === 'enquiryManage' ||
                  item.children?.some((child) => child.key === 'enquiryManage'),
              )
                ? inquiryCount
                : 0;
              // 一级菜单不再包 Tooltip：展开态悬停不显示任何黑底文字提示；
              // 收起态仅由 onMouseEnter 显示完整的子菜单浮层。
              return (
                <button
                    key={group.key}
                    type="button"
                    className={`rail-item ${active ? 'is-active' : ''} ${
                      draggingKey === group.key ? 'is-dragging' : ''
                    }`}
                    aria-current={active ? 'true' : undefined}
                    aria-label={t(group.label)}
                    data-group-key={group.key}
                    onMouseEnter={(event) => {
                      if (!collapsed) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      setHoverFlyout({ key: group.key, top: rect.top });
                    }}
                    onMouseLeave={() => {
                      if (collapsed) setHoverFlyout(null);
                    }}
                    onPointerDown={(event) => {
                      if (compact || event.button !== 0) return;
                      suppressClickRef.current = false;
                      event.currentTarget.setPointerCapture?.(event.pointerId);
                      if (pressTimer.current) window.clearTimeout(pressTimer.current);
                      pressTimer.current = window.setTimeout(() => {
                        dragKeyRef.current = group.key;
                        setDraggingKey(group.key);
                        suppressClickRef.current = true;
                      }, 350);
                    }}
                    onPointerMove={(event) => {
                      if (!dragKeyRef.current) return;
                      event.preventDefault();
                      const target = (
                        document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null
                      )?.closest('[data-group-key]') as HTMLElement | null;
                      const targetKey = target?.dataset.groupKey;
                      if (!targetKey || targetKey === dragKeyRef.current) return;
                      setOrderedKeys((current) => {
                        const from = current.indexOf(dragKeyRef.current as string);
                        const to = current.indexOf(targetKey);
                        if (from < 0 || to < 0 || from === to) return current;
                        const next = [...current];
                        const [moved] = next.splice(from, 1);
                        next.splice(to, 0, moved);
                        orderedRef.current = next;
                        return next;
                      });
                    }}
                    onPointerUp={() => {
                      if (pressTimer.current) window.clearTimeout(pressTimer.current);
                      if (dragKeyRef.current) {
                        localStorage.setItem(NAV_ORDER_KEY, JSON.stringify(orderedRef.current));
                        dragKeyRef.current = null;
                        setDraggingKey(null);
                        window.setTimeout(() => {
                          suppressClickRef.current = false;
                        }, 50);
                      }
                    }}
                    onPointerCancel={() => {
                      if (pressTimer.current) window.clearTimeout(pressTimer.current);
                      dragKeyRef.current = null;
                      setDraggingKey(null);
                    }}
                    onClick={() => {
                      if (compact) {
                        setBrowseGroup(group.key);
                        if (submenuListRef.current) submenuListRef.current.scrollTop = 0;
                        return;
                      }
                      if (suppressClickRef.current) return;
                      // 旧版一级菜单点击按 resolveAccessibleRedirect 落到分组内
                      // 第一个可用页面（跳过 meta.blank 的新标签入口），客服组
                      // 因此落在历史会话列表而不是新开的客服工作台。
                      const first = group.items.find((item) => !item.blank) ?? group.items[0];
                      openPage(first.children?.[0]?.key || first.key);
                    }}
                  >
                    <span className="rail-icon">{group.icon}</span>
                    {!collapsed && (
                      <span
                        className="rail-label"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <span>{t(group.label)}</span>
                        <ApprovalPill count={groupApprovalCount} />
                        <ApprovalPill count={groupInquiryCount} />
                      </span>
                    )}
                </button>
              );
            })}
          </div>

          {!collapsed && (
            <div className="submenu" ref={submenuRef}>
              <div className="submenu-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span>{t(activeGroup.label)}</span>
                  {activeGroup.items.some(
                    (item) =>
                      item.key === 'aiMcpApprovals' ||
                      item.children?.some((child) => child.key === 'aiMcpApprovals'),
                  ) && <ApprovalPill count={approvalCount} />}
                  {activeGroup.items.some(
                    (item) =>
                      item.key === 'enquiryManage' ||
                      item.children?.some((child) => child.key === 'enquiryManage'),
                  ) && <ApprovalPill count={inquiryCount} />}
                </span>
                {/* 卡头收起钮（S-E，照 v6 二级菜单卡头右侧收起按钮） */}
                <button
                  type="button"
                  className="submenu-collapse-btn"
                  title={t('收起菜单')}
                  aria-label={t('收起菜单')}
                  onClick={toggleCollapsed}
                >
                  <AdminGlyph name="chevron-left" />
                </button>
              </div>
              <div className="submenu-list" ref={submenuListRef}>
                {activeGroup.items.map((item) =>
                  item.children?.length ? (
                    <div className="submenu-section" key={item.key}>
                      <div
                        className="submenu-section-title is-clickable"
                      >
                        <button
                          type="button"
                          title={`${t('点击进入')} ${t(item.label)}`}
                          onClick={() => openPage(item.children?.[0]?.key || item.key)}
                          className="submenu-section-label"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                        >
                          {item.icon ? <span className="submenu-icon">{item.icon}</span> : null}
                          <span className="submenu-item-label" title={t(item.label)}>
                            {t(item.label)}
                          </span>
                          {item.children?.some((child) => child.key === 'aiMcpApprovals') && (
                            <ApprovalPill count={approvalCount} />
                          )}
                          {item.children?.some((child) => child.key === 'enquiryManage') && (
                            <ApprovalPill count={inquiryCount} />
                          )}
                        </button>
                        {/* 展开箭头（S-E）：点箭头只切换展开/收起，不触发分组行直达；
                            展开态箭头旋转 90° 朝下，照 v6 展开旋转口径 */}
                        <button
                          type="button"
                          className={`submenu-section-arrow-btn ${
                            collapsedSections[item.key] ? '' : 'is-expanded'
                          }`}
                          aria-label={(collapsedSections[item.key] ? t('展开') : t('收起')) + ' ' + t(item.label)}
                          aria-expanded={!collapsedSections[item.key]}
                          onClick={(event) => {
                            event.stopPropagation();
                            setCollapsedSections((current) => ({
                              ...current,
                              [item.key]: !current[item.key],
                            }));
                          }}
                        >
                          <span className="submenu-section-arrow">›</span>
                        </button>
                      </div>
                      {!collapsedSections[item.key] &&
                        item.children.map((child) => (
                        <button
                          type="button"
                          className={`submenu-item submenu-item-child ${
                            page === child.key ? 'is-active' : ''
                          }`}
                          aria-current={page === child.key ? 'page' : undefined}
                          onClick={() => openPage(child.key)}
                          key={child.key}
                          title={t(child.label)}
                        >
                          {/* 三级项只有文字、无装饰点；单列排布（用户 2026-12-12 更正不做双列），
                              长文案单行截断、title 悬停看全称 */}
                          <span className="submenu-item-label">{t(child.label)}</span>
                          {child.key === 'aiMcpApprovals' && <ApprovalPill count={approvalCount} />}
                          {child.key === 'enquiryManage' && <ApprovalPill count={inquiryCount} />}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={`submenu-item submenu-item-leaf ${page === item.key ? 'is-active' : ''}`}
                      aria-current={page === item.key ? 'page' : undefined}
                      onClick={() => openPage(item.key)}
                      key={item.key}
                      title={t(item.label)}
                    >
                      {item.icon ? <span className="submenu-icon">{item.icon}</span> : null}
                      <span className="submenu-item-label">{t(item.label)}</span>
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
        </div>

        {/* 原版 v6 左侧固定栏底部无「帮助与文档」模块（pageLeftMenu 底部仅 80px 空隔），对齐摘除 */}
      </aside>
  );

  return (
    <div className={`app-shell layout-${layout === 'top' || layout === 'mix' ? layout : 'default'} ${collapsed ? 'is-collapsed' : ''}`}>
      {compact ? (
        <dialog ref={menuDialog} className="nav-dialog" aria-label={t('导航菜单')}
          onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
          onClose={() => { setMenuOpen(false); setBrowseGroup(''); }}>
          {sidebar}
        </dialog>
      ) : sidebar}

      {/* 收起态悬停子菜单浮层（S-E，照 v6 收起图标栏悬停弹出子菜单）：
          渲染在 aside 外，避免 .sidebar overflow:hidden / 半透明 backdrop-filter
          形成包含块裁掉 fixed 浮层；左缘贴图标栏、内层留 8px 透明桥防悬停断裂 */}
      {collapsed &&
        hoverFlyout &&
        (() => {
          const flyoutGroup = groups.find((group) => group.key === hoverFlyout.key);
          if (!flyoutGroup) return null;
          return (
            <div
              key={hoverFlyout.key}
              className="submenu-flyout"
              style={{ top: flyoutTop }}
              onMouseEnter={() => setHoverFlyout(hoverFlyout)}
              onMouseLeave={() => setHoverFlyout(null)}
            >
              <div className="submenu-flyout-card" ref={flyoutCardRef}>
                <div className="submenu-flyout-title">{t(flyoutGroup.label)}</div>
                <div className="submenu-flyout-list">
                  {flyoutGroup.items.map((item) =>
                    item.children?.length ? (
                      <div className="submenu-flyout-section" key={item.key}>
                        <div className="submenu-flyout-section-title">
                          {item.icon ? <span className="submenu-icon">{item.icon}</span> : null}
                          <span className="submenu-item-label" title={t(item.label)}>
                            {t(item.label)}
                          </span>
                        </div>
                        {item.children.map((child) => (
                          <button
                            type="button"
                            className={`submenu-item submenu-item-child ${
                              page === child.key ? 'is-active' : ''
                            }`}
                            onClick={() => {
                              setHoverFlyout(null);
                              openPage(child.key);
                            }}
                            key={child.key}
                            title={t(child.label)}
                          >
                            <span className="submenu-item-label">{t(child.label)}</span>
                            {child.key === 'aiMcpApprovals' && (
                              <ApprovalPill count={approvalCount} />
                            )}
                            {child.key === 'enquiryManage' && (
                              <ApprovalPill count={inquiryCount} />
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={`submenu-item submenu-item-leaf ${
                          page === item.key ? 'is-active' : ''
                        }`}
                        onClick={() => {
                          setHoverFlyout(null);
                          openPage(item.key);
                        }}
                        key={item.key}
                        title={t(item.label)}
                      >
                        {item.icon ? <span className="submenu-icon">{item.icon}</span> : null}
                        <span className="submenu-item-label">{t(item.label)}</span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      <div className="main-shell">
        <header className={`topbar${isScrolled ? ' is-scrolled' : ''}`}>
          <button
            type="button"
            className="topbar-brand"
            aria-label={t('返回首页')}
            onClick={() => onPageChange('dashboard')}
          >
            <img
              src={logo || `${import.meta.env.BASE_URL}admin-assets/admin-light-logo.jpeg`}
              alt="万物新生"
            />
          </button>
          <div className="topbar-left">
            <Button
              icon={<AdminGlyph name="menu" />}
              theme="borderless"
              className="collapse-btn"
              aria-label={compact || collapsed ? t('展开菜单') : t('收起菜单')}
              aria-expanded={compact ? menuOpen : !collapsed}
              onClick={toggleCollapsed}
            />
            <MenuSearch groups={visibleNavGroups} onNavigate={(next, params) => openPage(next as PageKey, params)} />
          </div>

          <div className="topbar-right">
            <LicensedBadge status={licenseStatus} />
            <Popover
              trigger="click"
              visible={messageVisible}
              onVisibleChange={handleMessageVisibleChange}
              position="bottomRight"
              showArrow={false}
              spacing={8}
              className="admin-msg-popover"
              content={
                <Suspense fallback={<div className="admin-msg-center admin-msg-loading">{t('加载中…')}</div>}>
                <AdminMessageCenter
                  visible={messageVisible}
                  onClose={closeMessageCenter}
                  approvalCount={approvalCount}
                  onOpenApprovals={() => {
                    closeMessageCenter();
                    openPage('aiMcpApprovals');
                  }}
                  accountKind={msgAccountKind}
                  onNavigate={navigateFromMessage}
                  onRead={(unread) => {
                    // 传了未读数：只做乐观更新，不去请求（此时服务端可能还没改完，请求会拿回旧值把角标顶回去）
                    // 用 min 取小值：打开消息中心时角标已按原版清零，之后读消息算出的数不应把它顶回去
                    if (typeof unread === 'number') {
                      setMsgCount((current) => Math.min(current, unread));
                      return;
                    }
                    // 不传参：已读接口成功后再按服务端真实值对齐
                    void fetchUnreadSummary().then((count) => {
                      if (count !== null && !messageVisible) setMsgCount(count);
                    });
                  }}
                />
                </Suspense>
              }
            >
              <Badge
                // 对齐原版 `v-if="messageCount > 0"`：Semi 的 Badge 在 count=0 时仍会渲染出「0」，
                // 传 undefined 才是真正不显示。type=danger 红底（默认 primary 蓝，用户令改红）；
                // 只显消息未读数，新订单数字不再标在消息图标上（用户令）
                count={msgCount > 0 ? msgCount : undefined}
                overflowCount={99}
                type="danger"
                className="topbar-msg-badge"
              >
                <button
                  type="button"
                  className="topbar-icon-btn"
                  title={t('消息中心')}
                  aria-label={t('消息中心')}
                  aria-expanded={messageVisible}
                >
                  <AdminGlyph name="bell" size={22} />
                </button>
              </Badge>
            </Popover>
            <Suspense fallback={null}>
              <VoiceBroadcast />
            </Suspense>
            <button
              type="button"
              className="topbar-icon-btn"
              title={t('查看商城')}
              aria-label={t('查看商城')}
              onClick={() => window.open(mallUrl, '_blank', 'noopener')}
            >
              <AdminGlyph name="package" size={22} />
            </button>
            <Dropdown
              position="bottomRight"
              trigger="click"
              render={
                <Dropdown.Menu>
                  {translatedLocales().map((item) => (
                    <Dropdown.Item key={item.code} active={locale === item.code} onClick={() => void setLocale(item.code)}>
                      {item.nativeLabel}
                    </Dropdown.Item>
                  ))}
                </Dropdown.Menu>
              }
            >
              <button
                type="button"
                className="topbar-icon-btn"
                title={t('切换语言')}
                aria-label={t('切换语言')}
              >
                <Translate theme="outline" strokeWidth={3.6} size={22} fill="currentColor" />
              </button>
            </Dropdown>
            <Dropdown
              position="bottomRight"
              trigger="click"
              render={
                <Dropdown.Menu>
                  {/* 图标语义对齐跨境版 MsgCount.vue 的 iconfont-tig：
                      icon-shanghu → IconUserGroup（商户/组织）
                      icon-guanlizhanghao → IconUserSetting（管理账号）
                      icon-qingchuhuancun → IconRefresh（清除缓存）
                      icon-tuichudenglu → IconExit（退出登录） */}
                  {showSwitchOrg && (
                    <Dropdown.Item icon={<AdminGlyph name="users" />} onClick={switchOrganization}>
                      {t('切换组织')}
                    </Dropdown.Item>
                  )}
                  <Dropdown.Item icon={<AdminGlyph name="users" />} onClick={() => onPageChange('accountManage')}>
                    {t('管理账号')}
                  </Dropdown.Item>
                  <Dropdown.Item icon={<AdminGlyph name="refresh" />} onClick={clearCache}>
                    {t('清除缓存')}
                  </Dropdown.Item>
                  <Dropdown.Item icon={<AdminGlyph name="exit" />} onClick={onLogout}>
                    {t('退出登录')}
                  </Dropdown.Item>
                </Dropdown.Menu>
              }
            >
              <button type="button" aria-label={t('管理账号')} className="account topbar-account-btn" title={`admin · ${t('平台管理员')}`}>
                <Avatar color="blue" size="small">管</Avatar>
              </button>
            </Dropdown>
          </div>
        </header>

        <main
          className="page-content"
          onScroll={(event) => setIsScrolled(event.currentTarget.scrollTop > 10)}
        >
          <PageTabs page={page} onPageChange={openPage} />
          {/* 语音播报引导条全站页面显示（原版有：标签栏下方、内容卡上方对齐） */}
          <Suspense fallback={null}>
            <VoiceBroadcastTip />
          </Suspense>
          <div className="page-inner">
            {!HIDE_PAGE_TITLE_PAGES.has(page) && (
              <div className="page-heading">
                <div>
                  <h1 className="page-title">{t(pageTitles[page] || page)}</h1>
                </div>
              </div>
            )}
            {children}
          </div>
        </main>
        <Suspense fallback={null}>
          <SelectShopModal visible={orgModalVisible} onClose={() => setOrgModalVisible(false)} />
        </Suspense>
      </div>
    </div>
  );
}
