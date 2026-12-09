/**
 * 参考数据共享层（2026-12-09 切页流畅度第二包 B 项）。
 *
 * 学原版 tigshop 的做法（Pinia region/menu store：全局只拉一次 + 稳定项
 * localStorage 持久化）：低频变更的参考数据（物流公司、商品分类/品牌等）
 * 不再由每个页面挂载时各自重拉，而是走本层——会话内只拉一次、多页共享
 * 同一个结果；标 persist 的稳定项落 localStorage，新会话判空才拉（本地
 * 有值直接用，不发请求）。
 *
 * 只缓存参考数据，不缓存订单/商品等列表业务数据（那些每次进页照旧重拉）。
 *
 * 失效：写请求成功后由 api.ts 调用 invalidateRefDataForApi，按路径前缀
 * 失效（见 MUTATION_RULES）——在物流公司/分类/品牌等设置页保存、删除、
 * 同步后，本层与 localStorage 里的对应项一并清掉，下次读取重新拉取。
 * 缓存按登录上下文（adminType + shopId，与 api.ts 的 getContextHeaders
 * 同源）分键，切换店铺/角色不会串数据。
 */

interface RefEntry {
  promise: Promise<unknown>;
}

const memory = new Map<string, RefEntry>();
const LS_PREFIX = 'refdata:';

function contextKey(): string {
  const adminType = localStorage.getItem('adminType') || 'admin';
  const shopId = localStorage.getItem('shopId') || '';
  return `${adminType}:${shopId}`;
}

export interface RefDataOptions {
  /** 稳定项落 localStorage 持久化（跨会话判空才拉）。默认 false。 */
  persist?: boolean;
}

export function getRefData<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: RefDataOptions,
): Promise<T> {
  const scoped = `${contextKey()}:${key}`;
  const existing = memory.get(scoped);
  if (existing) return existing.promise as Promise<T>;

  if (options?.persist) {
    try {
      const raw = localStorage.getItem(`${LS_PREFIX}${scoped}`);
      if (raw) {
        const value = JSON.parse(raw) as T;
        memory.set(scoped, { promise: Promise.resolve(value) });
        return Promise.resolve(value);
      }
    } catch {
      // 持久化内容损坏时回落到正常拉取
    }
  }

  const entry: RefEntry = { promise: Promise.resolve() };
  entry.promise = fetcher()
    .then((value) => {
      // 期间已被失效则不再回写持久化，避免刚清掉又把旧值存回去
      if (options?.persist && memory.get(scoped) === entry) {
        try {
          localStorage.setItem(`${LS_PREFIX}${scoped}`, JSON.stringify(value));
        } catch {
          // 存储配额满等情况静默放弃持久化，会话内缓存仍然有效
        }
      }
      return value;
    })
    .catch((error) => {
      // 拉取失败不缓存，后续调用可重试
      if (memory.get(scoped) === entry) memory.delete(scoped);
      throw error;
    });
  memory.set(scoped, entry);
  return entry.promise as Promise<T>;
}

export function invalidateRefData(key: string): void {
  for (const scoped of Array.from(memory.keys())) {
    if (scoped.endsWith(`:${key}`)) memory.delete(scoped);
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const stored = localStorage.key(i);
      if (stored && stored.startsWith(LS_PREFIX) && stored.endsWith(`:${key}`)) {
        localStorage.removeItem(stored);
      }
    }
  } catch {
    // localStorage 不可用时仅清内存层
  }
}

/**
 * 写接口路径 → 参考数据失效映射（api.ts 在 POST/PUT/DELETE 成功后调用）。
 * 只覆盖已迁入本层的参考数据对应的管理端写路径；列表读路径（以 /list
 * 结尾）即使走 POST 也不算写操作，排除在外。
 */
const MUTATION_RULES: Array<{ prefix: string; keys: string[] }> = [
  { prefix: '/setting/logisticsCompany/', keys: ['logisticsCompanies'] },
  { prefix: '/product/category/', keys: ['catAndBrand'] },
  { prefix: '/product/brand/', keys: ['catAndBrand'] },
];

export function invalidateRefDataForApi(path: string): void {
  const clean = path.split('?')[0];
  if (clean.endsWith('/list')) return;
  for (const rule of MUTATION_RULES) {
    if (clean.startsWith(rule.prefix)) {
      rule.keys.forEach((key) => invalidateRefData(key));
    }
  }
}
