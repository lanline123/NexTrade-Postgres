'use client';

/**
 * PC 头部共享数据层（顶部工具栏整改 P0-2，设计稿见审计报告 §5.1）。
 *
 * 背景：头部逐页挂载（114 页各自挂 PcHeader），用户信息 / 未读消息 /
 * 购物车数 / 导航 / 站点配置此前在 TopBar、PcMine、PcCartEntry、
 * GlobalSideTools、PcSearchBox 等组件里各自 fetch，单页同接口重复 2–4 次，
 * 且 token 只在挂载瞬间快照一次——跨标签登录、cookie 回填 localStorage
 * 时顶栏永久停留旧状态，购物车角标多入口还可互相不一致。
 *
 * 本模块是模块级单例 store（仿原版 Pinia commonStore/userStore 语义）：
 * - 状态单源：authHint / user / msgUnread / cartCount+cartItems / nav / base，
 *   全部头部入口读同一份，角标天然同步；
 * - ensureHeaderData 按资源去重（inflight 合并 + 已加载标志），组件只声明
 *   自己真正要展示的数据（开关门控在调用方），未登录不发私有请求；
 * - token 读取 cookie 优先、localStorage 兜底（cookie 有而 localStorage 无时
 *   回填），并监听 storage（跨标签）与 auth-changed（页内登录/退出/切号）
 *   事件重新评估，代次计数防切号旧响应覆盖；
 * - pc-cart-change 事件统一走 refreshCart 单源刷新；
 * - 失败与空数据区分：HTTP 非 2xx 或业务 code≠0 视为失败，保留上次值
 *   不塌栏，3 秒后下次 ensure 可重试；401/403 视为登录失效，清登录态占位；
 * - SSR：getServerSnapshot 恒为初始态（未登录占位与服务端 HTML 一致），
 *   客户端快照在 hydration 后同步切换到 token 判定的 authHint，
 *   已登录用户首帧后即显「会员」占位，不再闪「你好,请登录」。
 */

import { hasGuestCart, shopFetch } from '@/lib/guest';
import { useSyncExternalStore } from 'react';
import { readHeaderBootstrap } from '@/lib/header-bootstrap';
import type { PcNavSeed } from '@/lib/nav-seed';

export interface HeaderNavData {
  mainNav: Array<Record<string, any>>;
  topBarNav: Array<Record<string, any>>;
  sidebarNav: Array<Record<string, any>>;
}

export interface HeaderStoreState {
  /** 客户端已知存在登录 token（首帧占位判定，不等用户信息请求） */
  authHint: boolean;
  user: Record<string, any> | null;
  /** 用户信息请求已完成（成功或明确未登录/失效）；失败重试中为 false */
  userLoaded: boolean;
  msgUnread: number;
  cartCount: number;
  cartItems: Array<Record<string, any>>;
  cartLoaded: boolean;
  nav: HeaderNavData | null;
  base: Record<string, any> | null;
}

const INITIAL_STATE: HeaderStoreState = {
  authHint: false,
  user: null,
  userLoaded: false,
  msgUnread: 0,
  cartCount: 0,
  cartItems: [],
  cartLoaded: false,
  nav: null,
  base: null,
};

let state: HeaderStoreState = INITIAL_STATE;
const listeners = new Set<() => void>();

function setState(patch: Partial<HeaderStoreState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): HeaderStoreState {
  ensureClientInit();
  return state;
}

function getServerSnapshot(): HeaderStoreState {
  return INITIAL_STATE;
}

/** 订阅头部共享状态（全部入口同一份）。 */
export function useHeaderStore(): HeaderStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * 装修开关解析（P0-1）：与后台实际下发形态对齐——现网开关为数字 0/1，
 * 但配置 JSON 里 null/"" 普遍存在（config/base 实测），原版 `?? 1` 口径
 * 为「缺失/空 = 开」。此前 Number() 解析使 null/false/"" 判关，
 * showBenefitBar=null 会整条顶栏消失。现统一：null/undefined/"" → 默认开；
 * 0/"0"/false → 关；1/"1"/true → 开；其余数值按非零判。
 */
export function readHeaderSwitch(value: unknown, fallback = true): boolean {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value !== 0 : fallback;
  const text = String(value).trim().toLowerCase();
  if (!text) return fallback;
  if (text === '0' || text === 'false') return false;
  if (text === '1' || text === 'true') return true;
  const number = Number(text);
  return Number.isFinite(number) ? number !== 0 : fallback;
}

/* ------------------------------------------------------------------ */
/* token：cookie 优先、localStorage 兜底                                */
/* ------------------------------------------------------------------ */

function readCookieToken(): string {
  if (typeof document === 'undefined') return '';
  const raw = document.cookie.match(/(?:^|; )accessToken=([^;]+)/)?.[1] || '';
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function readToken(): string {
  if (typeof window === 'undefined') return '';
  const cookieToken = readCookieToken();
  let localToken = '';
  try {
    localToken = localStorage.getItem('accessToken') || '';
  } catch {
    localToken = '';
  }
  const token = cookieToken || localToken;
  // cookie 有而 localStorage 无（MemberAuthGuard 回填时序不保证）：先回填，
  // 保证后续业务请求与头部判定读到同一 token。
  if (cookieToken && cookieToken !== localToken) {
    try {
      localStorage.setItem('accessToken', cookieToken);
    } catch {
      /* 隐私模式等写失败不阻塞 */
    }
  }
  return token;
}

let currentToken = '';
/** 代次：登录/退出/切号时递增，旧代次的在途响应直接丢弃。 */
let generation = 0;
let clientInited = false;

type Resource = 'user' | 'msg' | 'cart' | 'nav' | 'base';
const inflight: Partial<Record<Resource, Promise<void>>> = {};
const loaded: Partial<Record<Resource, boolean>> = {};
const failedAt: Partial<Record<Resource, number>> = {};
/** 组件声明过需要的数据：auth 变化时按此集合自动补发/刷新。 */
const wanted = new Set<Resource>();
let cartRefreshQueued = false;

const RETRY_AFTER_MS = 3000;

class HeaderFetchError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function fetchData(path: string, token?: string): Promise<any> {
  const response = await fetch(path, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const json: any = await response.json().catch(() => null);
  if (!response.ok || (json && json.code !== undefined && json.code !== 0)) {
    throw new HeaderFetchError(response.status, String(json?.msg || json?.message || `HTTP ${response.status}`));
  }
  return json?.data ?? null;
}

function isAuthFailure(error: unknown): boolean {
  return error instanceof HeaderFetchError && (error.status === 401 || error.status === 403);
}

/** 登录失效：清占位与私有数据，不动 token 存储（业务页守卫自行处理跳转）。 */
function clearAuthState() {
  setState({ authHint: false, user: null, userLoaded: true, msgUnread: 0, cartCount: 0, cartItems: [], cartLoaded: false });
  loaded.user = true;
  loaded.msg = true;
  loaded.cart = true;
}

function runResource(resource: Resource, force = false): Promise<void> {
  if (inflight[resource]) {
    if (force && resource === 'cart') cartRefreshQueued = true;
    return inflight[resource] as Promise<void>;
  }
  if (!force && loaded[resource]) return Promise.resolve();
  if (!force && failedAt[resource] && Date.now() - (failedAt[resource] as number) < RETRY_AFTER_MS) {
    return Promise.resolve();
  }
  const token = currentToken;
  const gen = generation;
  const isCurrent = () => gen === generation;

  const task = (async () => {
    try {
      if (resource === 'user') {
        const data = await fetchData('/api/user/user/detail', token);
        if (!isCurrent()) return;
        loaded.user = true;
        delete failedAt.user;
        setState({ user: data && typeof data === 'object' ? data : null, userLoaded: true, authHint: Boolean(token) });
      } else if (resource === 'msg') {
        const data = await fetchData('/api/user/message/list?page=1&unread=1', token);
        if (!isCurrent()) return;
        const total = data?.total;
        const count = typeof total === 'object' && total !== null ? Number(total.total ?? 0) : Number(total ?? 0);
        loaded.msg = true;
        delete failedAt.msg;
        setState({ msgUnread: Number.isFinite(count) ? count : 0 });
      } else if (resource === 'cart') {
        const data = token ? await fetchData('/api/cart/cart/list', token)
          : (await (await shopFetch('/api/cart/cart/list')).json()).data;
        if (!isCurrent()) return;
        const groups = Array.isArray(data?.cartList) ? data.cartList : [];
        const items: Array<Record<string, any>> = [];
        groups.forEach((group: any) => {
          (Array.isArray(group?.carts) ? group.carts : []).forEach((item: any) => items.push(item));
        });
        loaded.cart = true;
        delete failedAt.cart;
        setState({
          cartCount: Number(data?.total?.totalCount ?? items.length) || 0,
          cartItems: items,
          cartLoaded: true,
        });
      } else if (resource === 'nav') {
        const data = await fetchData('/api/common/pc/getNav');
        if (!isCurrent()) return;
        loaded.nav = true;
        delete failedAt.nav;
        setState({
          nav: {
            mainNav: Array.isArray(data?.mainNav) ? data.mainNav : [],
            topBarNav: Array.isArray(data?.topBarNav) ? data.topBarNav : [],
            sidebarNav: Array.isArray(data?.sidebarNav) ? data.sidebarNav : [],
          },
        });
      } else if (resource === 'base') {
        const data = await fetchData('/api/common/config/base');
        if (!isCurrent()) return;
        loaded.base = true;
        delete failedAt.base;
        setState({ base: data && typeof data === 'object' ? data : null });
      }
    } catch (error) {
      if (!isCurrent()) return;
      failedAt[resource] = Date.now();
      if ((resource === 'user' || resource === 'msg' || resource === 'cart') && isAuthFailure(error)) {
        clearAuthState();
      }
      // 其余失败保留上次值不塌栏，下次 ensure（3 秒后）重试。
    } finally {
      delete inflight[resource];
      if (resource === 'cart' && cartRefreshQueued) {
        cartRefreshQueued = false;
        void runResource('cart', true);
      }
    }
  })();
  inflight[resource] = task;
  return task;
}

export interface HeaderDataNeeds {
  user?: boolean;
  msg?: boolean;
  cart?: boolean;
  nav?: boolean;
  base?: boolean;
}

/**
 * 声明头部数据需求（调用方按开关/风格门控，只声明真正要展示的）。
 * 同资源全局只发一次；未登录不发私有请求（user/msg/cart）。
 */
export function ensureHeaderData(needs: HeaderDataNeeds) {
  if (typeof window === 'undefined') return;
  ensureClientInit();
  (Object.keys(needs) as Resource[]).forEach((resource) => {
    if (!needs[resource]) return;
    wanted.add(resource);
    if ((resource === 'user' || resource === 'msg' || (resource === 'cart' && !hasGuestCart())) && !currentToken) return;
    void runResource(resource);
  });
}

/** 购物车变更后单源刷新（pc-cart-change 事件与入口删除后共用）。 */
export function refreshHeaderCart() {
  if (typeof window === 'undefined') return;
  ensureClientInit();
  if (!currentToken && !hasGuestCart()) return;
  wanted.add('cart');
  void runResource('cart', true);
}

/** 服务端导航种子注入 store（已取到更新数据时不覆盖）。 */
export function seedHeaderNav(seed: PcNavSeed | null | undefined) {
  if (!seed || loaded.nav || state.nav) return;
  loaded.nav = true;
  setState({
    nav: {
      mainNav: seed.mainNav ?? [],
      topBarNav: seed.topBarNav ?? [],
      sidebarNav: seed.sidebarNav ?? [],
    },
  });
}

/** 服务端 base 配置注入 store（bootstrap props 通道）。 */
export function seedHeaderBase(base: Record<string, any> | null | undefined) {
  if (!base || loaded.base || state.base) return;
  loaded.base = true;
  setState({ base });
}

/**
 * 页内登录/退出/切号后派发：store 重新评估 token 并按已声明需求补发。
 * 登录页等写入 token 的地方调用 notifyHeaderAuthChanged()。
 */
export function notifyHeaderAuthChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('auth-changed'));
}

function handleAuthChange() {
  const nextToken = readToken();
  if (nextToken === currentToken) {
    // token 未变（如同标签重复派发）：仅补齐尚未加载的需求。
    wanted.forEach((resource) => {
      if ((resource === 'user' || resource === 'msg' || (resource === 'cart' && !hasGuestCart())) && !currentToken) return;
      void runResource(resource);
    });
    return;
  }
  currentToken = nextToken;
  generation += 1;
  delete loaded.user;
  delete loaded.msg;
  delete loaded.cart;
  delete failedAt.user;
  delete failedAt.msg;
  delete failedAt.cart;
  setState({
    authHint: Boolean(nextToken),
    user: null,
    userLoaded: false,
    msgUnread: 0,
    cartCount: 0,
    cartItems: [],
    cartLoaded: false,
  });
  if (!nextToken) {
    setState({ userLoaded: true });
    return;
  }
  wanted.forEach((resource) => {
    if (resource === 'user' || resource === 'msg' || resource === 'cart') void runResource(resource);
  });
}

function ensureClientInit() {
  if (clientInited || typeof window === 'undefined') return;
  clientInited = true;
  currentToken = readToken();
  if (currentToken && !state.authHint) {
    // 直接赋值而非 setState：此刻可能正处在 useSyncExternalStore 快照读取中，
    // 同步通知订阅者会触发渲染期更新告警；快照返回的即是新状态。
    state = { ...state, authHint: true };
  }
  // bootstrap 内联 JSON 里的 base 配置同步可用，头部不再为它发客户端请求。
  const bootstrapBase = readHeaderBootstrap()?.base;
  if (bootstrapBase && !state.base) {
    loaded.base = true;
    state = { ...state, base: bootstrapBase };
  }
  window.addEventListener('storage', (event) => {
    if (event.key === 'accessToken' || event.key === null) handleAuthChange();
  });
  window.addEventListener('auth-changed', handleAuthChange);
  window.addEventListener('pc-cart-change', () => refreshHeaderCart());
}
