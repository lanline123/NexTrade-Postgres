// 值格式化标准函数（审计 C §7 第一批复用清单：MoneyText / DateTimeText 的函数层，PR-ui-05）。
//
// 语义逐字收敛自各页面原有的本地实现，迁移只换定义位置、不改输出：
// - formatMoney          ← AftersalesOrders/CreditPages/DeliverOrders/OverseasExtraPages/
//                          ProxyShopping/ShopFundsPages 原本地 money()
// - formatMoneyOrDash    ← selfService 资产页（CapitalPages/index）原本地 money()
// - formatDateTimeSec    ← AiMcpApprovals/AiMcpLogs/Content/ProductGroups 原本地 formatTime()
// - formatDateTimeMinute ← MarketingDistribution/RechargeGiftRecords 原本地 formatTime()
//
// 注意：i18n/format.ts 的 Intl 口径与上述页面口径输出不同，不可混用。

/** 金额：`¥` + 两位小数；空值（null/undefined/''）按 0 处理。 */
export function formatMoney(value: unknown): string {
  return `¥${Number(value || 0).toFixed(2)}`;
}

/** 金额（严格版）：非有限数显示 '--'，有限数同 formatMoney。 */
export function formatMoneyOrDash(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? `¥${n.toFixed(2)}` : '--';
}

/** 秒级时间戳 → 本地时间字符串（zh-CN、24 小时制）；空值显示 '-'。 */
export function formatDateTimeSec(sec?: number | null): string {
  if (!sec) return '-';
  return new Date(sec * 1000).toLocaleString('zh-CN', { hour12: false });
}

/** 秒级时间戳 → 'YYYY-MM-DD HH:mm'（手工补零）；空值显示 '-'。 */
export function formatDateTimeMinute(seconds?: number | null): string {
  if (!seconds) return '-';
  const date = new Date(seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 列表中带千分位的人民币金额，未知值与零金额分开展示。 */
const groupedAmount = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function formatListAmount(value: unknown): string {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—';
  return '¥' + groupedAmount.format(Number(value));
}

/** 日期筛选参数按本地日历格式化，避免转成 UTC 后跨天。 */
export function dateParam(value: unknown): string {
  if (typeof value === 'string') return value.slice(0, 10);
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return '';
  return [value.getFullYear(), value.getMonth() + 1, value.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}
