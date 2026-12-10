/**
 * 会员中心左栏配置种子（服务端注水 → 首屏直出）。
 *
 * 背景：左栏「发票申请 / 增票资质」受 common/config/base 的 canInvoice /
 * invoiceAdded 控制、「会员实名认证」受 common/config/authGate 的 closeAuth
 * 控制。此前 MemberNav 挂载后才在浏览器里发这两个请求，首屏先按全关渲染、
 * 请求回来再把 3 项补进去并顶动下方菜单（原版 Nuxt 在 app.vue await 配置
 * 后才渲染，左栏一次出全）。
 *
 * 现行链路：RootLayout 服务端并发预取 base + authGate + systemMode
 * （getHeaderBootstrap，300s 缓存）→ buildMemberNavSeed 归一化 →
 * MemberNavSeedProvider 以 context 把种子传给左栏组件。SSR 首帧与客户端
 * hydration 首帧读到的是同一份 prop 值，天然一致；开关关闭时 3 项首屏即
 * 不出现，开启时首屏即在，不再后补。
 *
 * 注意：不要改回「服务端模块状态注入」——冒烟实证 layout（RSC 图）写入的
 * 模块状态传不到 MemberNav（client 组件 SSR 图）的模块实例，SSR 左栏仍
 * 按全关渲染。context prop 是跨两图唯一可靠通道。
 *
 * getMemberNavSeed 为兜底：无 provider 时（理论上不发生）客户端同步解析
 * header-bootstrap 内联 JSON，服务端返回全关默认。
 */

import type { SystemMode } from '@/lib/system-mode';

export interface MemberNavBaseConfig {
  canInvoice?: number;
  invoiceAdded?: number;
  integralName?: string;
  /** D1146：商品评价总开关（关闭时隐藏「评价晒单」入口） */
  productCommentEnabled?: number;
}

export interface MemberNavSeed {
  config: MemberNavBaseConfig;
  /** 认证总开关：1 开启（会员实名认证入口显示）/ 0 关闭 */
  closeAuth: number;
  /** 系统模式（入口级门控，与左栏开关项同批首帧定稿） */
  systemMode: SystemMode;
}

export const DEFAULT_MEMBER_NAV_SEED: MemberNavSeed = {
  config: {},
  closeAuth: 0,
  systemMode: 'all',
};

/** 把预取原始值归一化为左栏种子（服务端 layout 与客户端兜底共用）。 */
export function buildMemberNavSeed(
  base: unknown,
  authGate: unknown,
  systemMode: unknown,
): MemberNavSeed {
  const rawBase =
    base && typeof base === 'object' ? (base as Record<string, unknown>) : {};
  const rawGate =
    authGate && typeof authGate === 'object' ? (authGate as Record<string, unknown>) : {};
  const rawMode =
    systemMode && typeof systemMode === 'object'
      ? String((systemMode as Record<string, unknown>).mode ?? '').trim()
      : '';
  return {
    config: {
      canInvoice: Number(rawBase.canInvoice ?? 0) === 1 ? 1 : 0,
      invoiceAdded: Number(rawBase.invoiceAdded ?? 0) === 1 ? 1 : 0,
      integralName:
        typeof rawBase.integralName === 'string' && rawBase.integralName
          ? rawBase.integralName
          : undefined,
      productCommentEnabled:
        rawBase.productCommentEnabled === undefined
          ? undefined
          : Number(rawBase.productCommentEnabled) === 1
            ? 1
            : 0,
    },
    closeAuth: Number(rawGate.closeAuth ?? 0) === 1 ? 1 : 0,
    systemMode: rawMode === 'giftcard' || rawMode === 'mall' ? rawMode : 'all',
  };
}

let fallbackSeed: MemberNavSeed | null = null;

/**
 * 兜底种子（无 provider 时）：客户端同步解析 header-bootstrap 内联 JSON
 * （与服务端预取同一份数据）；服务端/缺失时回落全关，与旧客户端请求
 * 失败兜底一致。
 */
export function getMemberNavSeed(): MemberNavSeed {
  if (fallbackSeed) return fallbackSeed;
  if (typeof document === 'undefined') return DEFAULT_MEMBER_NAV_SEED;
  try {
    const raw = document.getElementById('pc-header-bootstrap')?.textContent;
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    fallbackSeed = parsed
      ? buildMemberNavSeed(parsed.base, parsed.authGate, parsed.systemMode)
      : DEFAULT_MEMBER_NAV_SEED;
  } catch {
    fallbackSeed = DEFAULT_MEMBER_NAV_SEED;
  }
  return fallbackSeed;
}
