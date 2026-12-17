import { productHref } from '@/lib/link';

/**
* AI 智能客服（PC 客服页）数据类型与解析
*
* 对照 v6 `view/Tigshop-Pc/app/utils/aiChat.ts`（接口约定 1.x/3.1/9.x）：
* 卡片 kind、字段名、extend 键与原版逐项一致，后端下发同形 payload 即可
* 直接渲染；不认识的 kind / 字段缺失时不画卡片、只显示文本（原版 1.4.2）。
*
* 我方后端现状（main b478ed3 核实）：AI 自动接待消息 extend 仅
* `{"ai":true}`，尚无 card / canFeedback / aiName / aiAvatar 下发，
* 也无 `im/ai/session|feedback|handoff|leaveMessage|continueBot` 端点
* （转人工与退款/取消代办走既有 `ai/kefu/*`）。本层对缺字段全防御，
* 后端补齐下发后零前端改动生效。缺口清单见本线 REPORT。
*/

export interface AiQuestion {
questionId: number | null;
question: string;
}

export interface AiWelcomeCard {
kind: 'welcome';
version: number;
greeting: string;
text: string;
questions: AiQuestion[];
foldCount: number;
}

export interface AiOrder {
orderId: number;
orderSn: string;
orderSnTail: string;
picUrl: string;
productName: string;
productNum: number;
totalAmount: string;
orderStatus: number | null;
orderStatusName: string;
addTimeText: string;
productType?: number;
}

export interface AiPickOrderCard {
kind: 'pickOrder';
version: number;
title: string;
rangeText: string;
orders: AiOrder[];
}

export interface AiLogisticsCard {
kind: 'logistics';
version: number;
orderId: number;
orderSnTail: string;
statusText: string;
companyName: string;
trackingNoMasked: string;
traces: { time: string; text: string}[];
link: AiLink | null;
}

export interface AiAfterSalesCard {
kind: 'afterSales';
version: number;
aftersaleId: number;
orderId: number;
typeText: string;
refundAmount: string | null;
product: { picUrl: string; productName: string; reasonText: string};
steps: { text: string; done: boolean}[];
returnShipping: { companyName: string; trackingNoMasked: string} | null;
link: AiLink | null;
}

export interface AiActionEntryCard {
kind: 'actionEntry';
version: number;
order: AiOrder;
buttons: { type: string; text: string; primary: boolean; link: AiLink}[];
}

export type AiAgentConfirmStatus = 'pending' | 'done' | 'dismissed' | 'expired' | 'fallback';

export interface AiAgentConfirmCard {
kind: 'agentConfirm';
version: number;
confirmId: string;
action: 'cancelOrder' | 'refund';
order: AiOrder;
refundAmount: string | null;
status: AiAgentConfirmStatus;
resultText: string;
confirmText: string;
dismissText: string;
fallbackButtons: AiActionEntryCard['buttons'];
}

export type AiAgentDecision = 'confirm' | 'dismiss';

export interface AiQueueCard {
kind: 'queue';
version: number;
queueAhead: number;
}

export interface AiAgentJoinedCard {
kind: 'agentJoined';
version: number;
text: string;
servant: { adminId: number; name: string; avatar: string};
via: string;
}

export type AiOfflineState = 'pending' | 'leftMessage' | 'continued' | 'expired';

export interface AiOfflineCard {
kind: 'offline';
version: number;
title: string;
desc: string;
state: AiOfflineState;
stateText: string;
buttons: { type: 'leaveMessage' | 'continueBot'; text: string; primary: boolean}[];
}

export type AiGuessContext =
| { type: 'product'; product: { productId: number; picUrl: string; productName: string; priceText: string; tag: string}}
| { type: 'order'; order: { orderId: number; orderSn: string; orderSnTail: string; picUrl: string; productName: string; orderStatus: number | null; orderStatusName: string}};

export interface AiGuessCard {
kind: 'guess';
version: number;
greeting: string;
context: AiGuessContext | null;
questions: AiQuestion[];
}

export interface AiCoupon {
couponId: number;
name: string;
valueType: 'amount' | 'discount';
value: string;
expireText: string;
link: AiLink | null;
}

export interface AiAssetsCard {
kind: 'assets';
version: number;
coupons: AiCoupon[] | null;
points: number | null;
balance: string | null;
rankName: string | null;
}

export interface AiProductItem {
productId: number;
picUrl: string;
productName: string;
brief: string;
priceText: string;
badge: string | null;
link: AiLink | null;
}

export interface AiProductsCard {
kind: 'products';
version: number;
title: string;
items: AiProductItem[];
}

export type AiCardData =
| AiWelcomeCard
| AiGuessCard
| AiPickOrderCard
| AiLogisticsCard
| AiAfterSalesCard
| AiActionEntryCard
| AiAgentConfirmCard
| AiAssetsCard
| AiProductsCard
| AiQueueCard
| AiAgentJoinedCard
| AiOfflineCard;

export interface AiLink {
type: string;
orderId?: number;
aftersaleId?: number;
productId?: number;
productSn?: string;
seoIdentification?: string;
seoLink?: string;
couponId?: number;
path?: string;
[key: string]: unknown;
}

export type AiFeedbackValue = 'up' | 'down';

/** extend 解析结果（原版 1.3）；`ai` 为我方后端现行标记（{"ai":true}） */
export interface AiExtend {
ai?: boolean;
aiName?: string;
aiAvatar?: string;
welcome?: boolean;
canFeedback?: boolean;
feedback?: AiFeedbackValue | null;
card?: AiCardData;
}

const isObject = (v: unknown): v is Record<string, any> =>
!!v && typeof v === 'object' &&!Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string'? v: v == null? '': String(v));
const num = (v: unknown): number => {
const n = Number(v);
return Number.isFinite(n)? n: 0;
};
const numOrNull = (v: unknown): number | null => (v == null || v === ''? null: num(v));

function parseQuestion(v: unknown): AiQuestion | null {
if (!isObject(v) ||!str(v.question)) return null;
return { questionId: numOrNull(v.questionId), question: str(v.question)};
}

function parseQuestions(v: unknown): AiQuestion[] {
return Array.isArray(v)? v.map(parseQuestion).filter((q): q is AiQuestion =>!!q): [];
}

function parseLink(v: unknown): AiLink | null {
if (!isObject(v) ||!str(v.type)) return null;
return {
...(v as AiLink),
type: str(v.type),
orderId: num(v.orderId) || undefined,
aftersaleId: num(v.aftersaleId) || undefined,
productId: num(v.productId) || undefined,
couponId: num(v.couponId) || undefined,
};
}

function parseOrder(v: unknown): AiOrder | null {
if (!isObject(v) ||!num(v.orderId)) return null;
return {
orderId: num(v.orderId),
orderSn: str(v.orderSn),
orderSnTail: str(v.orderSnTail) || str(v.orderSn).slice(-4),
picUrl: str(v.picUrl),
productName: str(v.productName),
productNum: num(v.productNum),
totalAmount: str(v.totalAmount),
orderStatus: numOrNull(v.orderStatus),
orderStatusName: str(v.orderStatusName),
addTimeText: str(v.addTimeText),
productType: v.productType == null? undefined: num(v.productType),
};
}

function parseEntryButtons(v: unknown): AiActionEntryCard['buttons'] {
if (!Array.isArray(v)) return [];
return v
.filter(isObject)
.map((b) => ({
type: str(b.type),
text: str(b.text),
primary: b.primary!== false,
link: parseLink(b.link) || { type: ''},
}))
.filter((b) => b.text);
}

/** 卡片解析：kind 不认识或关键字段缺失返回 undefined（只显示文本，原版 1.4.2） */
export function parseAiCard(v: unknown): AiCardData | undefined {
if (!isObject(v)) return undefined;
const version = num(v.version) || 1;
switch (str(v.kind)) {
case 'welcome':
return {
kind: 'welcome', version,
greeting: str(v.greeting), text: str(v.text),
questions: parseQuestions(v.questions),
foldCount: Math.max(1, num(v.foldCount) || 3),
};
case 'guess': {
let context: AiGuessContext | null = null;
if (isObject(v.context) && v.context.type === 'product' && isObject(v.context.product)) {
const p = v.context.product;
context = { type: 'product', product: { productId: num(p.productId), picUrl: str(p.picUrl), productName: str(p.productName), priceText: str(p.priceText), tag: str(p.tag)}};
} else if (isObject(v.context) && v.context.type === 'order' && isObject(v.context.order)) {
const o = v.context.order;
context = { type: 'order', order: { orderId: num(o.orderId), orderSn: str(o.orderSn), orderSnTail: str(o.orderSnTail) || str(o.orderSn).slice(-4), picUrl: str(o.picUrl), productName: str(o.productName), orderStatus: numOrNull(o.orderStatus), orderStatusName: str(o.orderStatusName)}};
}
return { kind: 'guess', version, greeting: str(v.greeting), context, questions: parseQuestions(v.questions)};
}
case 'pickOrder': {
const orders = Array.isArray(v.orders)? v.orders.map(parseOrder).filter((o): o is AiOrder =>!!o): [];
if (!orders.length) return undefined;
return { kind: 'pickOrder', version, title: str(v.title), rangeText: str(v.rangeText), orders: orders.slice(0, 3)};
}
case 'logistics':
return {
kind: 'logistics', version,
orderId: num(v.orderId), orderSnTail: str(v.orderSnTail),
statusText: str(v.statusText), companyName: str(v.companyName),
trackingNoMasked: str(v.trackingNoMasked),
traces: Array.isArray(v.traces)
? v.traces.filter(isObject).map((t) => ({ time: str(t.time), text: str(t.text)})).filter((t) => t.text)
: [],
link: parseLink(v.link),
};
case 'afterSales': {
const p = isObject(v.product)? v.product: {};
const rs = isObject(v.returnShipping)? v.returnShipping: null;
return {
kind: 'afterSales', version,
aftersaleId: num(v.aftersaleId), orderId: num(v.orderId),
typeText: str(v.typeText),
refundAmount: v.refundAmount == null? null: str(v.refundAmount),
product: { picUrl: str(p.picUrl), productName: str(p.productName), reasonText: str(p.reasonText)},
steps: Array.isArray(v.steps)
? v.steps.filter(isObject).map((s) => ({ text: str(s.text), done: s.done === true})).filter((s) => s.text)
: [],
returnShipping: rs? { companyName: str(rs.companyName), trackingNoMasked: str(rs.trackingNoMasked)}: null,
link: parseLink(v.link),
};
}
case 'actionEntry': {
const order = parseOrder(v.order);
if (!order) return undefined;
return { kind: 'actionEntry', version, order, buttons: parseEntryButtons(v.buttons)};
}
case 'agentConfirm': {
const order = parseOrder(v.order);
if (!order ||!str(v.confirmId)) return undefined;
const status = (['pending', 'done', 'dismissed', 'expired', 'fallback'] as const).includes(v.status)
? (v.status as AiAgentConfirmStatus): 'pending';
return {
kind: 'agentConfirm', version,
confirmId: str(v.confirmId),
action: v.action === 'cancelOrder'? 'cancelOrder': 'refund',
order,
refundAmount: v.refundAmount == null? null: str(v.refundAmount),
status,
resultText: str(v.resultText),
confirmText: str(v.confirmText) || '确认',
dismissText: str(v.dismissText) || '再想想',
fallbackButtons: parseEntryButtons(v.fallbackButtons),
};
}
case 'assets':
return {
kind: 'assets', version,
coupons: Array.isArray(v.coupons)
? v.coupons.filter(isObject).map((c) => ({
couponId: num(c.couponId), name: str(c.name),
valueType: c.valueType === 'discount'? 'discount' as const: 'amount' as const,
value: str(c.value), expireText: str(c.expireText), link: parseLink(c.link),
}))
: null,
points: numOrNull(v.points),
balance: v.balance == null? null: str(v.balance),
rankName: v.rankName == null? null: str(v.rankName),
};
case 'products': {
const items = Array.isArray(v.items)
? v.items.filter(isObject).map((i) => ({
productId: num(i.productId), picUrl: str(i.picUrl), productName: str(i.productName),
brief: str(i.brief), priceText: str(i.priceText),
badge: i.badge == null? null: str(i.badge), link: parseLink(i.link),
})).filter((i) => i.productId)
: [];
if (!items.length) return undefined;
return { kind: 'products', version, title: str(v.title), items: items.slice(0, 3)};
}
case 'queue':
return { kind: 'queue', version, queueAhead: num(v.queueAhead)};
case 'agentJoined': {
const s = isObject(v.servant)? v.servant: {};
return {
kind: 'agentJoined', version, text: str(v.text),
servant: { adminId: num(s.adminId), name: str(s.name), avatar: str(s.avatar)},
via: str(v.via),
};
}
case 'offline': {
const state = (['pending', 'leftMessage', 'continued', 'expired'] as const).includes(v.state)
? (v.state as AiOfflineState): 'pending';
return {
kind: 'offline', version,
title: str(v.title), desc: str(v.desc), state, stateText: str(v.stateText),
buttons: Array.isArray(v.buttons)
? v.buttons.filter(isObject)
.map((b) => ({
type: b.type === 'continueBot'? 'continueBot' as const: 'leaveMessage' as const,
text: str(b.text), primary: b.primary === true,
}))
.filter((b) => b.text)
: [],
};
}
default:
return undefined;
}
}

/** extend 可能是 JSON 字符串或对象（原版 1.1），解析失败按空对象处理 */
export function rawExtend(message: { extend?: unknown}): Record<string, any> {
try {
const value = typeof message.extend === 'string'? JSON.parse(message.extend): message.extend;
return isObject(value)? value: {};
} catch {
return {};
}
}

export function aiExtend(message: { extend?: unknown}): AiExtend {
const value = rawExtend(message);
const result: AiExtend = {};
if (value.ai === true) result.ai = true;
if (str(value.aiName)) result.aiName = str(value.aiName);
if (str(value.aiAvatar)) result.aiAvatar = str(value.aiAvatar);
if (value.welcome === true) result.welcome = true;
if (value.canFeedback === true) result.canFeedback = true;
if (value.feedback === 'up' || value.feedback === 'down') result.feedback = value.feedback;
const card = parseAiCard(value.card);
if (card) result.card = card;
return result;
}

/** AI 发出的消息：我方 extend.ai 标记，或原版 senderType 口径（type=2 且 senderType=1 为客服侧，再以 extend 区分 AI） */
export function isAiMessage(message: { extend?: unknown}): boolean {
const ext = aiExtend(message);
return ext.ai === true ||!!ext.card || ext.canFeedback === true;
}

/**
* 卡片跳转映射到我方 PC 路由（原版 1.4.4 aiLinkUrl 的我方落位）：
* 本端打不开的类型返回空串，入口不显示。
*/
export function aiLinkUrl(link: AiLink | null): string {
if (!link) return '';
switch (link.type) {
case 'couponCenter':
return '/coupon';
case 'coupon':
return link.couponId? `/search?couponId=${link.couponId}`: '';
case 'orderDetail':
case 'orderLogistics':
return link.orderId? `/member/order/info?id=${link.orderId}`: '';
case 'aftersaleApply':
return link.orderId? `/member/aftersales?orderId=${link.orderId}`: '';
case 'aftersaleDetail':
return link.aftersaleId? `/member/aftersales?id=${link.aftersaleId}`: '';
case 'product':
return productHref(link);
case 'page':
// 链接选择器 path 只放行站内相对路径，防外链注入
return typeof link.path === 'string' && link.path.startsWith('/') &&!link.path.startsWith('//')
? link.path: '';
default:
return '';
}
}
