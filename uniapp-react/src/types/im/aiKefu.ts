/**
 * 智能客服（小T）买家端接口类型，字段与《AI 客服重构 · 前端对接文档》一致。
 * 页面只用这里的类型；解析和兜底在 src/utils/aiChat.ts。
 */

/** 当前接待状态（3.1 reception.state） */
export type AiReceptionState = "bot" | "queue" | "human" | "offline" | "waiting" | "none";

export interface AiReceptionServant {
    adminId: number;
    name: string;
    avatar: string;
}

export interface AiReception {
    state: AiReceptionState;
    /** 排队时前面几人，其他状态为 0 */
    queueAhead: number;
    servant: AiReceptionServant | null;
}

/** 跳转目标（1.4.4），各端自己映射路由 */
export interface AiLink {
    type: "orderDetail" | "orderLogistics" | "aftersaleApply" | "aftersaleDetail" | "product" | "couponCenter" | "coupon" | "page" | string;
    orderId?: number;
    aftersaleId?: number;
    productId?: number;
    couponId?: number;
    /** type = page：后台链接选择器（SelectLink）选出的对象，原样下发 */
    url?: unknown;
}

export type AiQuickEntryAction = { type: "send"; sendText: string } | { type: "handoff" } | { type: "link"; link: AiLink };

/** 输入框上方的快捷入口（3.1 quickEntries[]） */
export interface AiQuickEntry {
    /** 预置 order / logistics / aftersale / handoff；自定义 custom_{id} */
    code: string;
    /** 预置入口文字由前端翻译，自定义入口原样显示 */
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

/** 欢迎卡片（1.5.1）；text 为空时不画欢迎语，text、questions 都为空时只画开场问候 */
export interface AiWelcomeCard {
    kind: "welcome";
    version: number;
    greeting: string;
    text: string;
    questions: AiWelcomeQuestion[];
    foldCount: number;
}

export type AiFeedback = "up" | "down";

/** 气泡里的按钮（1.4.3）：link 打开页面、send 发一句话、handoff 转人工 */
export type AiMessageAction =
    | { type: "link"; text: string; primary: boolean; link: AiLink }
    | { type: "send"; text: string; primary: boolean; sendText: string }
    | { type: "handoff"; text: string; primary: boolean };

/** 正在回复事件（2.2 aiTyping） */
export interface AiTypingEvent {
    conversationId: number;
    shopId: number;
    state: "start" | "end";
    /** end 时：sent 已发出、discarded 作废、error 出错 */
    reason: "sent" | "discarded" | "error" | null;
    messageId: number | null;
    replyTo: number | null;
}

/** 卡片里的一单（1.5.3 orders[]、1.5.8 order）；orderStatusName 原样显示，不按 orderStatus 自己翻译（0.6） */
export interface AiCardOrder {
    orderId: number;
    orderSn: string;
    orderSnTail: string;
    picUrl: string;
    productName: string;
    productNum?: number;
    /** 金额字符串（"189.00"），前端只加货币符号 */
    totalAmount: string;
    orderStatus: number;
    orderStatusName: string;
    addTimeText?: string;
}

/** 选择订单（1.5.3） */
export interface AiPickOrderCard {
    kind: "pickOrder";
    version: number;
    title: string;
    rangeText: string;
    orders: AiCardOrder[];
}

/** 物流（1.5.4） */
export interface AiLogisticsCard {
    kind: "logistics";
    version: number;
    orderId: number;
    orderSn: string;
    orderSnTail: string;
    statusText: string;
    companyName: string;
    trackingNoMasked: string;
    /** 最近 3 条，新的在前 */
    traces: { time: string; text: string }[];
    link: AiLink | null;
}

/** 售后进度（1.5.5） */
export interface AiAfterSalesCard {
    kind: "afterSales";
    version: number;
    aftersaleId: number;
    orderId: number;
    typeText: string;
    /** 换货为 null */
    refundAmount: string | null;
    product: { picUrl: string; productName: string; reasonText: string };
    steps: { text: string; done: boolean }[];
    returnShipping: { companyName: string; trackingNoMasked: string } | null;
    link: AiLink | null;
}

/** 办理入口（1.5.8）：cancelOrder 去取消、applyAftersale 申请售后 */
export interface AiActionEntryCard {
    kind: "actionEntry";
    version: number;
    order: AiCardOrder;
    /** primary 同 1.4.3：true 主题色实心，false 主题色描边；只有一个按钮时为 true */
    buttons: { type: string; text: string; primary: boolean; link: AiLink }[];
}

/** 代办确认的状态（1.5.9）：pending 待确认、done 已提交、dismissed 再想想、expired 已失效、fallback 订单状态变了改给入口 */
export type AiAgentConfirmStatus = "pending" | "done" | "dismissed" | "expired" | "fallback";

/** 代办确认（1.5.9）：cancelOrder 取消待付款订单、refund 申请退款（未发货） */
export interface AiAgentConfirmCard {
    kind: "agentConfirm";
    version: number;
    confirmId: string;
    action: "cancelOrder" | "refund";
    order: AiCardOrder;
    /** 不在卡片上单独显示，小T那句话里已写明金额 */
    refundAmount: string | null;
    status: AiAgentConfirmStatus;
    /** 结果区文字，后端给什么显示什么；pending、fallback 为空 */
    resultText: string;
    confirmText: string;
    dismissText: string;
    /** status = fallback 时的入口按钮，结构同 1.5.8 buttons */
    fallbackButtons: AiActionEntryCard["buttons"];
}

/** 代办确认的决定（J01 11.2）：confirm 确认；dismiss 再想想 */
export type AiAgentDecision = "confirm" | "dismiss";

export interface AiAgentConfirmParams {
    shopId: number;
    conversationId: number;
    messageId: number;
    confirmId: string;
    decision: AiAgentDecision;
}

/** 订单类卡片：选择订单、物流、售后进度、办理入口、代办确认 */
export type AiOrderQueryCard = AiPickOrderCard | AiLogisticsCard | AiAfterSalesCard | AiActionEntryCard | AiAgentConfirmCard;

/** 我的资产里的一张券（1.5.6 coupons[]） */
export interface AiAssetsCoupon {
    couponId: number;
    /** “满 199 减 20” */
    name: string;
    /** amount 金额券、discount 折扣券 */
    valueType: "amount" | "discount";
    /** "20" 或 "9.5"，原样显示 */
    value: string;
    /** “12-31 到期” */
    expireText: string;
    link: AiLink | null;
}

/** 我的资产（1.5.6）：查询范围没勾的项为 null，不显示；coupons 为空不画券这一块 */
export interface AiAssetsCard {
    kind: "assets";
    version: number;
    /** 最多 5 张；null 或 [] 都不画券 */
    coupons: AiAssetsCoupon[];
    points: number | null;
    balance: string | null;
    rankName: string | null;
}

/** 猜你想问上面一行：正在看的商品（1.5.2 context.product） */
export interface AiGuessProduct {
    productId: number;
    picUrl: string;
    productName: string;
    /** 商品页当前价，如 "189.00"，原样显示 */
    priceText: string;
    /** “正在看” */
    tag: string;
}

/** 猜你想问上面一行：这一单（1.5.2 context.order） */
export interface AiGuessOrder {
    orderId: number;
    orderSn: string;
    orderSnTail: string;
    picUrl: string;
    productName: string;
    orderStatusName: string;
}

export type AiGuessContext = { type: "product"; product: AiGuessProduct } | { type: "order"; order: AiGuessOrder };

/**
 * 猜你想问（1.5.2、11.10）：welcome 为 true 时是开场（画开场问候 + 卡片）；
 * 为 false 是买家对话中发商品、订单卡片后小T回的，不画开场问候，只画卡片
 */
export interface AiGuessCard {
    kind: "guess";
    version: number;
    welcome: boolean;
    greeting: string;
    /** 字段不全时为 null，只画“猜你想问”和问题 */
    context: AiGuessContext | null;
    /** 最多 3 个 */
    questions: AiWelcomeQuestion[];
}

/** 商品推荐的一行（1.5.7 items[]），名称、价格、图、角标都来自商品查询，原样显示 */
export interface AiProductsItem {
    productId: number;
    picUrl: string;
    productName: string;
    /** 一句卖点，如“网面透气 · 缓震中底” */
    brief: string;
    priceText: string;
    /** 图上角标，如“42 码有货”；null 不画 */
    badge: string | null;
    link: AiLink;
}

/** 商品推荐（1.5.7）：标题 + 最多 3 行商品，点一行打开商品详情 */
export interface AiProductsCard {
    kind: "products";
    version: number;
    title: string;
    items: AiProductsItem[];
}

/** 转接中（1.5.10）：系统消息，居中一行；排队人数变化用 receptionState 更新最近一条 */
export interface AiQueueCard {
    kind: "queue";
    version: number;
    queueAhead: number;
}

/** 客服接入（1.5.11）：系统消息，居中卡片 */
export interface AiAgentJoinedCard {
    kind: "agentJoined";
    version: number;
    /** 给买家看的一句，如“您好，客服周敏很高兴为您服务！” */
    text: string;
    servant: AiReceptionServant;
    /** handoff 小T转人工后接上；takeover 客服主动接入；queue 普通排队接上 */
    via: string;
}

/** 没人在线卡片的状态（1.5.12）：pending 待选、leftMessage 已留言、continued 继续问小T、expired 本次接待已结束 */
export type AiOfflineState = "pending" | "leftMessage" | "continued" | "expired";

/** 没人在线（1.5.12）：小T消息，居中卡片，留言、继续问小T */
export interface AiOfflineCard {
    kind: "offline";
    version: number;
    title: string;
    desc: string;
    state: AiOfflineState;
    /** 非 pending 时按钮区显示的文字，可能为空 */
    stateText: string;
    buttons: { type: "leaveMessage" | "continueBot"; text: string; primary: boolean }[];
}

/** 转人工相关卡片：转接中、客服接入、没人在线 */
export type AiHandoffCard = AiQueueCard | AiAgentJoinedCard | AiOfflineCard;

/** 卡片状态变化（2.2 aiCardUpdate） */
export interface AiCardUpdateEvent {
    conversationId: number;
    shopId: number;
    messageId: number;
    card: Record<string, any>;
}

/** 买家点卡片、快捷入口时随消息带上的动作（1.6） */
export type AiAction =
    | { type: "question"; questionId: number | null; cardMessageId: number | null; productId?: number; orderId?: number }
    | { type: "quickEntry"; entryCode: string }
    | { type: "pickOrder"; orderId: number; cardMessageId: number }
    | { type: "button"; cardMessageId: number };

/** IM 消息信封（1.1），只列买家端用到的字段 */
export interface ImMessage {
    id: number;
    conversationId: number;
    shopId: number;
    userId?: number;
    servantId?: number;
    /** 1 买家；2 店铺一侧（小T或人工客服）；3 系统 */
    type: number;
    /** 0 普通；1 小T */
    senderType?: number;
    messageType: string;
    content: Record<string, any>;
    extend?: unknown;
    sendTime: string;
    isRead?: number;
    user?: { userId?: number; username?: string; nickname?: string; avatar?: string };
    /** name 是对买家显示的客服名称，为空时用 username（1.2、Q2） */
    servant?: { adminId?: number; username?: string; name?: string; avatar?: string };
}

/** 进店信息（3.1 GET /im/ai/session） */
export interface AiSession {
    conversationId: number | null;
    aiEnabled: boolean;
    bot: AiBot;
    greeting: string;
    welcomeMessage: ImMessage | null;
    quickEntries: AiQuickEntry[];
    serviceTime: AiServiceTime;
    reception: AiReception;
    capabilities: AiCapabilities;
}

export interface AiSessionParams {
    shopId: number;
    conversationId?: number;
    productId?: number;
    orderId?: number;
}

export interface AiHandoffParams {
    shopId: number;
    conversationId: number;
    source?: "quickEntry" | "button";
    sourceMessageId?: number;
}

/** 留言（9.4）、继续问小T（9.5）：点的是哪张没人在线卡片 */
export interface AiOfflineChoiceParams {
    shopId: number;
    conversationId: number;
    cardMessageId: number;
}

/** 发消息（9.2） */
export interface ImSendParams {
    shopId: number;
    conversationId?: number;
    content: Record<string, any>;
    productId?: number;
    orderId?: number;
    aiAction?: AiAction;
}

/** 语音输入取票（J01 9.1 POST /im/ai/asr/ticket） */
export interface AiAsrTicketParams {
    shopId: number;
}

/** 取票返回（J01 9.1，后端 AiAsrService.Ticket） */
export interface AiAsrTicket {
    /** 一次性票，60 秒内连识别连接，用过作废 */
    ticket: string;
    /** 识别连接的相对路径 /ws/asr，按 api 域名拼 wss:// */
    url: string;
    /** 最长说话秒数，60 */
    maxSeconds: number;
    /** 推荐采样率 16000 */
    sampleRate: number;
    /** 支持的音频格式：pcm、mp3、aac、opus、wav */
    formats: string[];
}

/**
 * 识别连接推回的事件（J01 9.2）：partial 的 text 是到目前为止的整句；
 * final 的 reason：stop 买家松开、limit 到 60 秒自动结束；
 * error 的 code：tooShort、noSpeech、unavailable、timeout、failed
 */
export type AiAsrEvent =
    | { type: "ready" }
    | { type: "partial"; text: string }
    | { type: "final"; text: string; durationMs: number; reason: "stop" | "limit" }
    | { type: "error"; code: string; message: string };

/** AI 卡片联合（页面渲染用） */
export type AiCard =
    | AiWelcomeCard
    | AiGuessCard
    | AiOrderQueryCard
    | AiAssetsCard
    | AiProductsCard
    | AiHandoffCard;

/** 按住说话遮罩的视图态（整段转写版） */
export interface VoiceView {
    phase: "idle" | "recording" | "waiting";
    cancel: boolean;
    text: string;
    remain: number | null;
}
