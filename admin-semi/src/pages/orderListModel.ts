import type { StatusTone } from '../framework/ListControls';
import type { OrderRow } from '../types';

export interface ListOrder extends OrderRow {
  outTradeNo?: string;
  shopId?: number;
  vendorId?: number | null;
  shopName?: string;
  shop?: { shopTitle?: string };
  user?: { username?: string; nickname?: string };
  userAddress?: string;
  orderSource?: string;
  parentOrderId?: number;
  parentOrderSn?: string;
  payTypeId?: number;
  payCode?: string;
  mark?: number;
  buyerNote?: string;
  adminNote?: string;
  shippingFee?: string | number;
  shippingTypeName?: string;
  shippingMethod?: number;
  logisticsName?: string;
  trackingNo?: string;
  cancelRemark?: string;
  offlinePaymentClaimStatusName?: string;
  isDel?: number;
  items?: Array<NonNullable<OrderRow['items']>[number] & { shopId?: number; deliveryQuantity?: number }>;
}

export const orderTabs = [
  { key: '', label: '全部', count: 'allCount' },
  { key: '0', label: '待支付', count: 'pendingCount' },
  { key: '1', label: '待发货', count: 'confirmedCount' },
  { key: '2', label: '已发货', count: 'processingCount' },
  { key: '5', label: '已完成', count: 'completedCount' },
  { key: '3', label: '已关闭', count: 'cancelledCount' },
  { key: '-2', label: '已删除', count: 'deletedCount' },
];

export const marks = [
  { label: '红色', color: '#e34c50' }, { label: '黄色', color: '#eaa419' },
  { label: '绿色', color: '#22ae72' }, { label: '蓝色', color: '#2699ed' },
  { label: '紫色', color: '#8252e2' },
];

export const payTypes = ['在线支付', '现金支付', '线下支付'];
export const paymentNames: Record<string, string> = {
  balance: '余额支付', wechat: '微信支付', alipay: '支付宝', paypal: 'PayPal', applepay: 'Apple Pay',
  cash: '现金支付', offline: '线下支付', huifuWechat: '汇付微信', huifuAlipay: '汇付支付宝',
  lakalaWechat: '拉卡拉微信', lakalaAlipay: '拉卡拉支付宝',
};

export function isPickup(row: ListOrder) {
  return row.isPickup || row.shippingTypeId === 2 || row.shippingMethod === 2;
}

export function canShip(row: ListOrder) {
  return row.orderStatus === 1 && row.availableActions?.deliver && !row.availableActions.vendorOrderRestricted
    && !isPickup(row) && row.shippingTypeId !== 3 && !row.isDel;
}

export function dateParam(value: unknown): string {
  if (typeof value === 'string') return value.slice(0, 10);
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return '';
  return [value.getFullYear(), value.getMonth() + 1, value.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

export function orderNumbers(text: string) {
  return [...new Set(text.split(/[,，、;；\n\r\t]+/).map(s => s.trim()).filter(Boolean))];
}

// 列表与首页使用同一套状态颜色。历史数据中的状态码可能与展示名称不一致。
export function orderStatusTone(status: number, label?: string): StatusTone {
  if (label === '已完成') return 'positive';
  if (label === '已取消' || label === '已关闭') return 'neutral';
  if (status === 0) return 'warning';
  if (status === 1 || status === 2) return 'info';
  return status === 5 ? 'positive' : 'neutral';
}
