/**
* 智能客服买家端类型：自 v6 view/uniapp types/im/aiKefu.d.ts
* 平移（字段与接口约定一致），仅去掉我方后端暂无下发的会话级字段说明。
* 解析与兜底在 src/utils/aiChat.ts。
*/

export type AiReceptionState = "bot" | "queue" | "human" | "offline" | "waiting" | "none";

export interface AiReceptionServant {
    adminId: number;
    name: string;
    avatar: string;
}

export interface AiReception {
    state: AiReceptionState;
    queueAhead: number;
    servant: AiReceptionServant | null;
}

export interface AiLink {
    type: "orderDetail" | "orderLogistics" | "aftersaleApply" | "aftersaleDetail" | "product" | "couponCenter" | "coupon" | "page" | string;
    orderId?: number;
    aftersaleId?: number;
    productId?: number;
    couponId?: number;
    url?: unknown;
}

export type AiQuickEntryAction = { type: "send"; sendText: string} | { type: "handoff"} | { type: "link"; link: AiLink} | { type: "orderPicker"};

export interface AiQuickEntry {
    code: string;
    preset: boolean;
    text: string;
    action: AiQuickEntryAction;
}

export interface AiServiceTime {
    show: boolean;
    humanHours: string;
}

export interface AiCapabilities {
    voiceInput: boolean;
    imageSend: boolean;
    imageUnderstand: boolean;
}

export interface AiBot {
    name: string;
    avatar: string;
}

export interface AiWelcomeQuestion {
    questionId: number | null;
    question: string;
}

export interface AiWelcomeCard {
    kind: "welcome";
    version: number;
    greeting: string;
    text: string;
    questions: AiWelcomeQuestion[];
    foldCount: number;
}

export type AiFeedback = "up" | "down";

export type AiMessageAction =
| { type: "link"; text: string; primary: boolean; link: AiLink}
| { type: "send"; text: string; primary: boolean; sendText: string}
| { type: "handoff"; text: string; primary: boolean};

export interface AiCardOrder {
    orderId: number;
    orderSn: string;
    orderSnTail: string;
    picUrl: string;
    productName: string;
    productNum?: number;
    totalAmount: string;
    orderStatus: number;
    orderStatusName: string;
    addTimeText?: string;
}

export interface AiPickOrderCard {
    kind: "pickOrder";
    version: number;
    title: string;
    rangeText: string;
    orders: AiCardOrder[];
}

export interface AiLogisticsCard {
    kind: "logistics";
    version: number;
    orderId: number;
    orderSn: string;
    orderSnTail: string;
    statusText: string;
    companyName: string;
    trackingNoMasked: string;
    traces: { time: string; text: string}[];
    link: AiLink | null;
}

export interface AiAfterSalesCard {
    kind: "afterSales";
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
    kind: "actionEntry";
    version: number;
    order: AiCardOrder;
    buttons: { type: string; text: string; primary: boolean; link: AiLink}[];
}

export type AiAgentConfirmStatus = "pending" | "done" | "dismissed" | "expired" | "fallback";

export interface AiAgentConfirmCard {
    kind: "agentConfirm";
    version: number;
    confirmId: string;
    action: "cancelOrder" | "refund";
    order: AiCardOrder;
    refundAmount: string | null;
    status: AiAgentConfirmStatus;
    resultText: string;
    confirmText: string;
    dismissText: string;
    fallbackButtons: AiActionEntryCard["buttons"];
}

export type AiAgentDecision = "confirm" | "dismiss";

export type AiOrderQueryCard = AiPickOrderCard | AiLogisticsCard | AiAfterSalesCard | AiActionEntryCard | AiAgentConfirmCard;

export interface AiAssetsCoupon {
    couponId: number;
    name: string;
    valueType: "amount" | "discount";
    value: string;
    expireText: string;
    link: AiLink | null;
}

export interface AiAssetsCard {
    kind: "assets";
    version: number;
    coupons: AiAssetsCoupon[];
    points: number | null;
    balance: string | null;
    rankName: string | null;
}

export interface AiGuessProduct {
    productId: number;
    picUrl: string;
    productName: string;
    priceText: string;
    tag: string;
}

export interface AiGuessOrder {
    orderId: number;
    orderSn: string;
    orderSnTail: string;
    picUrl: string;
    productName: string;
    orderStatusName: string;
}

export type AiGuessContext = { type: "product"; product: AiGuessProduct} | { type: "order"; order: AiGuessOrder};

export interface AiGuessCard {
    kind: "guess";
    version: number;
    welcome: boolean;
    greeting: string;
    context: AiGuessContext | null;
    questions: AiWelcomeQuestion[];
}

export interface AiProductsItem {
    productId: number;
    picUrl: string;
    productName: string;
    brief: string;
    priceText: string;
    badge: string | null;
    link: AiLink;
}

export interface AiProductsCard {
    kind: "products";
    version: number;
    title: string;
    items: AiProductsItem[];
}

export interface AiQueueCard {
    kind: "queue";
    version: number;
    queueAhead: number;
}

export interface AiAgentJoinedCard {
    kind: "agentJoined";
    version: number;
    text: string;
    servant: AiReceptionServant;
    via: string;
}

export type AiOfflineState = "pending" | "leftMessage" | "continued" | "expired";

export interface AiOfflineCard {
    kind: "offline";
    version: number;
    title: string;
    desc: string;
    state: AiOfflineState;
    stateText: string;
    buttons: { type: "leaveMessage" | "continueBot"; text: string; primary: boolean}[];
}

export type AiHandoffCard = AiQueueCard | AiAgentJoinedCard | AiOfflineCard;

export type AiCard =
| AiWelcomeCard
| AiGuessCard
| AiOrderQueryCard
| AiAssetsCard
| AiProductsCard
| AiHandoffCard;

/** 按住说话遮罩的视图态（v6 utils/aiVoice VoiceView 的整段转写版） */
export interface VoiceView {
    phase: "idle" | "recording" | "waiting";
    cancel: boolean;
    text: string;
    remain: number | null;
}
