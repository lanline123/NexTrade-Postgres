import { apiGet } from './api';
import type { NavGroup } from './config/adminMenu';

/**
 * 平台经营/资金模式（原版有·v6.0.1）：config 表 biz_code=platformModeSettings，
 * 后台读 GET /setting/config/platformModeSettings、
 * 写 POST /setting/config/savePlatformMode。
 * 值 { mode: 'operate'|'govern', fundMode: 'store_balance'|'headquarters', version }，
 * 缺失/非法归一化为 operate + store_balance（默认，现行行为）。
 * 与后端 services::system::platform_mode 同表同口径。
 */

export type PlatformMode = 'operate' | 'govern';
export type FundMode = 'store_balance' | 'headquarters';

export interface PlatformModeSettings {
  mode: PlatformMode;
  fundMode: FundMode;
  version: number;
}

export const PLATFORM_MODE_CACHE_KEY = 'admin_platform_mode';

export const DEFAULT_PLATFORM_MODE: PlatformModeSettings = {
  mode: 'operate',
  fundMode: 'store_balance',
  version: 0,
};

export function normalizePlatformMode(raw: unknown): PlatformModeSettings {
  const obj = (raw ?? {}) as Record<string, unknown>;
  return {
    mode: obj.mode === 'govern' ? 'govern' : 'operate',
    fundMode: obj.fundMode === 'headquarters' ? 'headquarters' : 'store_balance',
    version: typeof obj.version === 'number' && obj.version >= 0 ? obj.version : 0,
  };
}

export function getCachedPlatformMode(): PlatformModeSettings {
  try {
    const raw = localStorage.getItem(PLATFORM_MODE_CACHE_KEY);
    return raw ? normalizePlatformMode(JSON.parse(raw)) : DEFAULT_PLATFORM_MODE;
  } catch {
    return DEFAULT_PLATFORM_MODE;
  }
}

export function cachePlatformMode(settings: PlatformModeSettings) {
  try {
    localStorage.setItem(PLATFORM_MODE_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // localStorage 不可用时忽略，门控退回默认 operate
  }
}

/** 拉取后台 platformMode 配置并缓存；失败返回缓存值（默认不隐藏任何菜单）。 */
export async function fetchPlatformMode(): Promise<PlatformModeSettings> {
  try {
    const data = await apiGet<Record<string, any>>('/setting/config/platformModeSettings');
    const settings = normalizePlatformMode(data);
    cachePlatformMode(settings);
    return settings;
  } catch {
    return getCachedPlatformMode();
  }
}

/**
 * 治理模式隐藏菜单（照 v6 GovernModeRegistry.HIDDEN_MENUS 映射我方 key，
 * 与后端 GOVERN_HIDDEN_MENUS 同表）。只读面（READ_ONLY）前端暂不做
 * 控件级禁用，后端写拦截由 R3 govern_guard 承担。
 */
export const GOVERN_HIDDEN_MENUS = new Set([
  'productGroupManage',
  'stockWarningManage',
  'enquiryManage',
  'deliverManage',
  'proxyShoppingManage',
  'cycleBuyManage',
  'wholesaleProductManage',
  'kefuSetting',
  'kefuAccessSetting',
  'shippingTplManage',
  'logisticsCompanyConfigManage',
  'baseReceiptManage',
]);

/**
 * 治理专属菜单（照 v6 GOVERN_ONLY_MENUS，与后端同表）：经营模式
 * 隐藏、治理模式显形。商品概览已补齐（productOverviewManage），纳入治理显形表。
 */
export const GOVERN_ONLY_MENUS = new Set(['productAuditManage', 'productOverviewManage']);

/** 治理菜单门控（仅渲染层，不拦 ?page= 直达，与 systemMode 同口径；
 * 直达由后端治理平台门 403 兜底）。 */
export function filterNavGroupsByPlatformMode(
  groups: NavGroup[],
  settings: PlatformModeSettings,
): NavGroup[] {
  const hidden = settings.mode === 'govern' ? GOVERN_HIDDEN_MENUS : GOVERN_ONLY_MENUS;
  const prune = (items: NavGroup['items']): NavGroup['items'] =>
    items
      .filter((item) => !hidden.has(item.key))
      .map((item) => ({
        ...item,
        children: item.children
          ? item.children.filter((child) => !hidden.has(child.key))
          : item.children,
      }));
  return groups
    .filter((group) => !hidden.has(group.key))
    .map((group) => ({ ...group, items: prune(group.items) }));
}
