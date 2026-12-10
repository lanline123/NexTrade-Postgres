/**
 * 会员中心左栏配置种子（服务端注水 → 首屏直出）。
 *
 * 背景：左栏「发票申请 / 增票资质」受 common/config/base 的 canInvoice /
 * invoiceAdded 控制、「会员实名认证」受 common/config/authGate 的 closeAuth
 * 控制。此前 MemberNav 挂载后才在浏览器里发这两个请求，首屏先按全关渲染、
 * 请求回来再把 3 项补进去并顶动下方菜单（原版 Nuxt 在 app.vue await 配置
 * 后才渲染，左栏一次出全）。
 *
 * 现行链路与系统模式（system-mode.ts）同构：RootLayout 服务端并发预取
 * base + authGate（getHeaderBootstrap，300s 缓存）→ setMemberNavSeed 注入
 * 服务端模块状态供 SSR 首帧读取 → 同一份数据经 header-bootstrap 内联 JSON
 * 下发，客户端首帧同步解析。两端读到的是同一份值，hydration 首帧一致；
 * 开关关闭时 3 项首屏即不出现，开启时首屏即在，不再后补。
 *
 * 配置为全站级开关（非用户数据），服务端模块状态跨请求共享无串味问题，
 * 与 setSystemModeConfig / setPriceDisplayConfig 同口径。
 */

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
}

const DEFAULT_SEED: MemberNavSeed = { config: {}, closeAuth: 0 };

let seedState: MemberNavSeed = DEFAULT_SEED;
let seedHydrated = false;

function sanitizeSeed(base: unknown, authGate: unknown): MemberNavSeed {
  const rawBase =
    base && typeof base === 'object' ? (base as Record<string, unknown>) : {};
  const rawGate =
    authGate && typeof authGate === 'object' ? (authGate as Record<string, unknown>) : {};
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
  };
}

/** RootLayout 服务端注入（base + authGate 预取结果，SSR 首帧读取）。 */
export function setMemberNavSeed(base: unknown, authGate: unknown): void {
  seedState = sanitizeSeed(base, authGate);
  seedHydrated = true;
}

/**
 * 当前左栏配置种子。服务端返回 layout 注入值；客户端首帧同步解析
 * header-bootstrap 内联 JSON（与服务端同一份数据），保证 hydration 一致。
 * bootstrap 缺失/解析失败时回落全关，与旧客户端请求失败兜底一致。
 */
export function getMemberNavSeed(): MemberNavSeed {
  if (!seedHydrated && typeof document !== 'undefined') {
    seedHydrated = true;
    try {
      const raw = document.getElementById('pc-header-bootstrap')?.textContent;
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      if (parsed) seedState = sanitizeSeed(parsed.base, parsed.authGate);
    } catch {
      /* bootstrap 缺失时保持全关兜底 */
    }
  }
  return seedState;
}
