import { createContext } from 'react';

export const KitchenContext = createContext({
  detail: false,
  shopId: 0,
  version: 0,
  switchView: (_v: boolean) => {},
  sync: () => {},
  report: (_itemId: number) => {},
  canCancel: (_orderId: number): boolean => false,
  command: (_orderId: number, _cancel: boolean) => {},
});
export interface Line {
  paidOrder: boolean;
  mixed: boolean;
  batch: boolean;
  active: boolean;
  shopId: number;
  itemId: number;
  orderId: number;
  orderSn: string;
  productId: number;
  skuId: number;
  dish: string;
  name: string;
  picture: string;
  station: string;
  note: string;
  extras: string;
  sku: string;
  grams: number | null;
  quantity: number;
  completed: number;
  worker: string | null;
  urgent: boolean;
  paid: number;
  status: number;
}
export interface Data {
  shopId: number;
  shops: number[];
  revision: number;
  lines: Line[];
  inventory: Record<string, { amount: number; since: number; itemId: number }>;
  settings: Partial<Settings>;
  logs: { worker: string; text: string; time: string; undoable: boolean }[];
}
export const defaults = {
  auto: true,
  confirm: true,
  stock: true,
  match: true,
  edit: true,
  undo: true,
  ship: false,
  strategy: 0,
  priority: [0, 1, 2],
  policy: 0,
};
export type Settings = typeof defaults;
export type Plan = Record<number, number>;
export const strategies = ['智能优先', '先到先得', '催菜优先', '整单优先', '自定义顺序'];
export const rules = ['已催菜', '配齐整单', '等待最久'];
export const policies = ['自动分配，剩余暂存', '超出部分全部暂存', '每次询问'];
export function weight(g: number | null, n: number) {
  if (!g) return '未设净重';
  const v = g * n;
  return v >= 1000 ? v / 1000 + ' kg' : v + ' g';
}
export function spec(raw: string) {
  if (!raw) return '';
  try {
    const a = JSON.parse(raw);
    if (Array.isArray(a))
      return a
        .map((v) => (typeof v === 'string' ? v : (v?.value ?? v?.attrValue ?? JSON.stringify(v))))
        .join(' · ');
  } catch {}
  return raw;
}
export function description(l: Line) {
  return [spec(l.sku), spec(l.extras), l.note].filter(Boolean).join(' · ') || '默认规格';
}
export function dishes(data: Data) {
  const entries = new Map<string, Line>();
  for (const l of data.lines) if (l.batch !== false && (!entries.has(l.dish) || l.active)) entries.set(l.dish, l);
  return Array.from(entries.values());
}
export function demand(data: Data, dish: string, pref: Settings, singleItem?: number) {
  const remaining = data.lines.filter((l) => l.active && l.status !== 2 && l.completed < l.quantity);
  const count = new Map<number, number>();
  for (const l of remaining) count.set(l.orderId, (count.get(l.orderId) || 0) + 1);
  const priority = [[0, 1, 2], [2], [0, 2], [1, 2], pref.priority][pref.strategy] ?? [0, 1, 2];
  return remaining
    .filter((l) => l.dish === dish && (singleItem === undefined ? l.batch !== false : l.itemId === singleItem))
    .map((l) => ({
      ...l,
      key: l.itemId,
      need: l.quantity - l.completed,
      ready: count.get(l.orderId) === 1,
      mins: Math.max(0, Math.floor((Date.now() / 1000 - l.paid) / 60)),
    }))
    .sort((a, b) => {
      for (const r of priority) {
        const diff = [+b.urgent - +a.urgent, +b.ready - +a.ready, a.paid - b.paid][r];
        if (diff) return diff;
      }
      return a.itemId - b.itemId;
    });
}
export type Row = ReturnType<typeof demand>[number];
export function auto(rows: Row[], count: number) {
  const plan: Plan = {};
  for (const r of rows) {
    plan[r.key] = Math.min(count, r.need);
    count -= plan[r.key];
  }
  return plan;
}
export function allocations(rows: Row[], plan: Plan) {
  return rows
    .filter((r) => plan[r.key] > 0)
    .map((r) => ({ orderId: r.orderId, itemId: r.key, amount: plan[r.key] }));
}
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
