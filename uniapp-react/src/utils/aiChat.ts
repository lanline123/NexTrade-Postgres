import type {
    AiActionEntryCard,
    AiAfterSalesCard,
    AiAgentConfirmCard,
    AiAgentConfirmStatus,
    AiAssetsCard,
    AiAssetsCoupon,
    AiCard,
    AiCardOrder,
    AiCardUpdateEvent,
    AiAction,
    AiFeedback,
    AiGuessCard,
    AiGuessContext,
    AiHandoffCard,
    AiLink,
    AiLogisticsCard,
    AiMessageAction,
    AiOfflineState,
    AiOrderQueryCard,
    AiPickOrderCard,
    AiProductsCard,
    AiProductsItem,
    AiQuickEntry,
    AiReception,
    AiReceptionState,
    AiSession,
    AiTypingEvent,
    AiWelcomeCard,
    AiWelcomeQuestion,
    ImMessage
} from "@/types/im/aiKefu";

export type { AiFeedback } from "@/types/im/aiKefu";

type AnyRecord = Record<string, any>;
const isRecord = (value: unknown): value is AnyRecord => !!value && typeof value === "object" && !Array.isArray(value);
const str = (value: unknown) => (typeof value === "string" ? value : "");
const RECEPTION_STATES: AiReceptionState[] = ["bot", "queue", "human", "offline", "waiting", "none"];

/** extend 可能是 JSON 字符串或对象；解析失败按空对象（接口约定 1.1） */
export function parseExtend(message: { extend?: unknown } | null | undefined): AnyRecord {
    const raw = message?.extend;
    if (isRecord(raw)) return raw;
    if (typeof raw !== "string" || !raw) return {};
    try {
        const value = JSON.parse(raw);
        return isRecord(value) ? value : {};
    } catch {
        return {};
    }
}

export function normalizeReception(raw: unknown): AiReception {
    const value = isRecord(raw) ? raw : {};
    const state = RECEPTION_STATES.includes(value.state) ? (value.state as AiReceptionState) : "none";
    const servant = isRecord(value.servant)
        ? { adminId: Number(value.servant.adminId) || 0, name: str(value.servant.name), avatar: str(value.servant.avatar) }
        : null;
    return { state, queueAhead: Math.max(0, Number(value.queueAhead) || 0), servant };
}

function normalizeQuickEntry(raw: unknown): AiQuickEntry | null {
    if (!isRecord(raw) || !str(raw.code) || !str(raw.text) || !isRecord(raw.action)) return null;
    const action = raw.action;
    const base = { code: raw.code as string, preset: raw.preset === true, text: raw.text as string };
    if (action.type === "send" && str(action.sendText)) return { ...base, action: { type: "send", sendText: action.sendText } };
    if (action.type === "handoff") return { ...base, action: { type: "handoff" } };
    if (action.type === "link" && isRecord(action.link) && str(action.link.type)) return { ...base, action: { type: "link", link: action.link as AiLink } };
    return null;
}

export function emptyAiSession(): AiSession {
    return {
        conversationId: null,
        aiEnabled: false,
        bot: { name: "", avatar: "" },
        greeting: "",
        welcomeMessage: null,
        quickEntries: [],
        serviceTime: { show: false, humanHours: "" },
        reception: { state: "none", queueAhead: 0, servant: null },
        capabilities: { voiceInput: false, imageSend: true, imageUnderstand: false }
    };
}

/** 进店信息兜底：缺字段、类型不对时按“不是小T接待”处理，页面不直接读接口原始字段 */
export function normalizeAiSession(raw: unknown): AiSession {
    const session = emptyAiSession();
    if (!isRecord(raw)) return session;
    const conversationId = Number(raw.conversationId);
    session.conversationId = Number.isSafeInteger(conversationId) && conversationId > 0 ? conversationId : null;
    session.aiEnabled = raw.aiEnabled === true;
    if (isRecord(raw.bot)) session.bot = { name: str(raw.bot.name), avatar: str(raw.bot.avatar) };
    session.greeting = str(raw.greeting);
    session.welcomeMessage = isRecord(raw.welcomeMessage) && Number(raw.welcomeMessage.id) > 0 ? (raw.welcomeMessage as ImMessage) : null;
    session.quickEntries =
        session.aiEnabled && Array.isArray(raw.quickEntries) ? raw.quickEntries.map(normalizeQuickEntry).filter((item): item is AiQuickEntry => !!item) : [];
    if (isRecord(raw.serviceTime))
        session.serviceTime = { show: session.aiEnabled && raw.serviceTime.show === true, humanHours: str(raw.serviceTime.humanHours) };
    session.reception = normalizeReception(raw.reception);
    if (isRecord(raw.capabilities)) {
        session.capabilities = {
            voiceInput: raw.capabilities.voiceInput === true,
            imageSend: raw.capabilities.imageSend !== false,
            imageUnderstand: raw.capabilities.imageUnderstand === true
        };
    }
    return session;
}

/**
 * 聊天区要画的消息：从商品进来的“发送宝贝”待发卡片（本地 messageType = product）只在不是小T接待时显示（11.10 第 3 条）。
 * 小T接待时开场的猜你想问已带这件商品；人工接待、排队或店铺没开小T时照常显示。进店信息还没回来（loaded = false）时先不画
 */
export function visibleChatMessages<T extends { messageType?: string }>(list: T[], session: AiSession, loaded: boolean): T[] {
    const showPending = loaded && !(session.aiEnabled && session.reception.state === "bot");
    return showPending ? list : list.filter((item) => item.messageType !== "product");
}

export const isBotMessage = (message: { type?: number; senderType?: number }) => message.type === 2 && message.senderType === 1;

export interface AiMetadata {
    aiName?: string;
    aiAvatar?: string;
    welcome?: boolean;
    canFeedback?: boolean;
    feedback?: AiFeedback;
}
/** 小T消息上买家端用得到的 extend 键（1.3）；basis、handoff 不读 */
export function aiMetadata(message: { extend?: unknown }): AiMetadata {
    const value = parseExtend(message);
    const result: AiMetadata = {};
    if (str(value.aiName)) result.aiName = value.aiName;
    if (str(value.aiAvatar)) result.aiAvatar = value.aiAvatar;
    if (value.welcome === true) result.welcome = true;
    if (value.canFeedback === true) result.canFeedback = true;
    if (value.feedback === "up" || value.feedback === "down") result.feedback = value.feedback;
    return result;
}

/**
 * 欢迎卡片（1.5.1）。欢迎语为空（text 为空串）时只列常见问题；常见问题也没有时 text、questions 都为空，页面只画开场问候。
 * 连开场问候也没有、或不是欢迎卡片时返回 null，页面退回只显示 content.content
 */
export function welcomeCardOf(message: ImMessage): AiWelcomeCard | null {
    if (!isBotMessage(message)) return null;
    const card = parseExtend(message).card;
    if (!isRecord(card) || card.kind !== "welcome") return null;
    const questions: AiWelcomeQuestion[] = (Array.isArray(card.questions) ? card.questions : [])
        .filter((item: unknown) => isRecord(item) && str(item.question))
        .slice(0, 5)
        .map((item: AnyRecord) => ({ questionId: Number.isSafeInteger(item.questionId) ? item.questionId : null, question: item.question }));
    // 欢迎语为空时 content.content 是开场问候（给一期客户端兜底），不能当欢迎语；只有旧数据没有 text 字段时才退回 content.content
    const text = typeof card.text === "string" ? card.text.trim() : str(message.content?.content);
    if (!text && !questions.length && !str(card.greeting)) return null;
    const foldCount = Number.isSafeInteger(card.foldCount) && card.foldCount > 0 ? card.foldCount : 3;
    return { kind: "welcome", version: Number(card.version) || 1, greeting: str(card.greeting), text, questions, foldCount };
}

/** 人工客服头像：后台默认头像存的是后台本地图片的相对路径（如 ../assets/avatar/1.jpeg），买家端取不到，按没有头像处理 */
export function usableAvatar(avatar?: unknown): string {
    const value = str(avatar).trim();
    return /^\.{1,2}\//.test(value) ? "" : value;
}

/** 小T、人工客服、买家各用谁的名称和头像（1.2）。小T头像只来自 AI 客服设置，为空时页面只画主题色圆底 */
export function senderProfile(message: ImMessage, session: AiSession, shopLogo = ""): { name: string; avatar: string } {
    if (message.type === 1) return { name: "", avatar: str(message.user?.avatar) };
    if (isBotMessage(message)) {
        const meta = aiMetadata(message);
        return { name: meta.aiName || session.bot.name, avatar: meta.aiAvatar || session.bot.avatar };
    }
    // 人工客服显示 servant.name，为空时用账号 username（1.2、Q2）；头像为空或取不到时用店铺 logo
    return { name: str(message.servant?.name) || str(message.servant?.username), avatar: usableAvatar(message.servant?.avatar) || shopLogo };
}

/** 券的“去使用”（11.9）：同“我的优惠券”的立即使用，打开按这张券筛选的商品列表；没有券 ID 返回空串 */
export function couponUseUrl(couponId: unknown, couponName = ""): string {
    if (!Number.isSafeInteger(couponId) || (couponId as number) <= 0) return "";
    return "/pages/search/result?couponInfo=" + encodeURIComponent(JSON.stringify({ couponId, couponName }));
}

/** 跳转目标（1.4.4）映射到 H5 路由；不认识的返回空串，不跳转。H5 没有单独的物流页，物流轨迹在订单详情里 */
export function aiLinkUrl(link: AiLink | null | undefined, formatPage: (value: any) => string = () => ""): string {
    if (!link) return "";
    switch (link.type) {
        case "orderDetail":
            return link.orderId ? `/pages/user/order/info?id=${link.orderId}` : "";
        case "orderLogistics":
            return link.orderId ? `/pages/user/order/info?id=${link.orderId}` : "";
        case "aftersaleApply":
            return link.orderId ? `/pages/user/afterSale/edit?orderId=${link.orderId}` : "";
        case "aftersaleDetail":
            return link.aftersaleId ? `/pages/user/afterSale/info?id=${link.aftersaleId}` : "";
        case "product":
            return link.productId ? `/pages/product/index?id=${link.productId}` : "";
        case "couponCenter":
            return "/pages/coupon/index";
        case "coupon":
            return couponUseUrl(link.couponId);
        case "page":
            // 后台链接选择器选出的对象，交给装修链接格式化；本端打不开的返回空串，不跳
            return isRecord(link.url) ? formatPage(link.url) : str(link.url);
        default:
            return "";
    }
}

/** 小T气泡里的按钮（1.4.3）；字段不全、类型不认识的按钮不画 */
export function messageActionsOf(message: ImMessage): AiMessageAction[] {
    if (!isBotMessage(message)) return [];
    const raw = parseExtend(message).actions;
    if (!Array.isArray(raw)) return [];
    const actions: AiMessageAction[] = [];
    for (const item of raw) {
        if (!isRecord(item) || !str(item.text)) continue;
        const base = { text: item.text as string, primary: item.primary === true };
        if (item.type === "handoff") actions.push({ ...base, type: "handoff" });
        else if (item.type === "send" && str(item.sendText)) actions.push({ ...base, type: "send", sendText: item.sendText });
        else if (item.type === "link" && isRecord(item.link) && str(item.link.type)) actions.push({ ...base, type: "link", link: item.link as AiLink });
    }
    return actions;
}

/* ---------- 订单类卡片（1.5.3 选择订单、1.5.4 物流、1.5.5 售后进度、1.5.8 办理入口） ---------- */
// 卡片数据原样显示（1.4.1）；必需字段缺失时返回 null，页面退回只显示 content.content（1.4.2）
const positiveId = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : 0);
const amountText = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : "");
const linkOf = (value: unknown): AiLink | null => (isRecord(value) && str(value.type) ? (value as AiLink) : null);

function cardOrderOf(raw: unknown): AiCardOrder | null {
    if (!isRecord(raw) || !positiveId(raw.orderId) || !str(raw.productName)) return null;
    const order: AiCardOrder = {
        orderId: raw.orderId,
        orderSn: str(raw.orderSn),
        orderSnTail: str(raw.orderSnTail),
        picUrl: str(raw.picUrl),
        productName: raw.productName,
        totalAmount: amountText(raw.totalAmount),
        orderStatus: Number.isSafeInteger(raw.orderStatus) ? raw.orderStatus : -1,
        orderStatusName: str(raw.orderStatusName)
    };
    if (Number.isSafeInteger(raw.productNum)) order.productNum = raw.productNum;
    if (str(raw.addTimeText)) order.addTimeText = raw.addTimeText;
    return order;
}

function pickOrderCardOf(card: AnyRecord): AiPickOrderCard | null {
    const orders = (Array.isArray(card.orders) ? card.orders : []).map(cardOrderOf).filter((item): item is AiCardOrder => !!item);
    if (!str(card.title) || !orders.length) return null;
    // 约定最多 3 单
    return { kind: "pickOrder", version: Number(card.version) || 1, title: card.title, rangeText: str(card.rangeText), orders: orders.slice(0, 3) };
}

function logisticsCardOf(card: AnyRecord): AiLogisticsCard | null {
    if (!str(card.statusText)) return null;
    const traces = (Array.isArray(card.traces) ? card.traces : [])
        .filter((item: unknown) => isRecord(item) && str(item.text))
        .slice(0, 3)
        .map((item: AnyRecord) => ({ time: str(item.time), text: item.text as string }));
    return {
        kind: "logistics",
        version: Number(card.version) || 1,
        orderId: positiveId(card.orderId),
        orderSn: str(card.orderSn),
        orderSnTail: str(card.orderSnTail),
        statusText: card.statusText,
        companyName: str(card.companyName),
        trackingNoMasked: str(card.trackingNoMasked),
        traces,
        link: linkOf(card.link)
    };
}

function afterSalesCardOf(card: AnyRecord): AiAfterSalesCard | null {
    const product = isRecord(card.product) ? card.product : null;
    if (!str(card.typeText) || !product || !str(product.productName)) return null;
    const steps = (Array.isArray(card.steps) ? card.steps : [])
        .filter((item: unknown) => isRecord(item) && str(item.text))
        .map((item: AnyRecord) => ({ text: item.text as string, done: item.done === true }));
    const shipping = isRecord(card.returnShipping) ? card.returnShipping : null;
    return {
        kind: "afterSales",
        version: Number(card.version) || 1,
        aftersaleId: positiveId(card.aftersaleId),
        orderId: positiveId(card.orderId),
        typeText: card.typeText,
        refundAmount: amountText(card.refundAmount) || null,
        product: { picUrl: str(product.picUrl), productName: product.productName, reasonText: str(product.reasonText) },
        steps,
        returnShipping: shipping ? { companyName: str(shipping.companyName), trackingNoMasked: str(shipping.trackingNoMasked) } : null,
        link: linkOf(card.link)
    };
}

// 1.5.8 入口按钮：缺文字或跳转目标的不画；primary 同 1.4.3，修订 5 才加，没有这个字段的旧数据按实心主按钮画
function entryButtonsOf(raw: unknown): AiActionEntryCard["buttons"] {
    return (Array.isArray(raw) ? raw : [])
        .filter((item: unknown) => isRecord(item) && str(item.text) && linkOf(item.link))
        .map((item: AnyRecord) => ({ type: str(item.type), text: item.text as string, primary: item.primary !== false, link: item.link as AiLink }));
}

function actionEntryCardOf(card: AnyRecord): AiActionEntryCard | null {
    const order = cardOrderOf(card.order);
    if (!order) return null;
    return { kind: "actionEntry", version: Number(card.version) || 1, order, buttons: entryButtonsOf(card.buttons) };
}

const AGENT_STATUSES: AiAgentConfirmStatus[] = ["pending", "done", "dismissed", "expired", "fallback"];
// 代办确认（1.5.9）：缺代办单号、订单，或 action、status 不认识时不画卡片；按钮文字缺省用约定里的“确认取消 / 确认申请”“再想想”
function agentConfirmCardOf(card: AnyRecord): AiAgentConfirmCard | null {
    const order = cardOrderOf(card.order);
    const action = card.action;
    if (!order || !str(card.confirmId) || (action !== "cancelOrder" && action !== "refund") || !AGENT_STATUSES.includes(card.status)) return null;
    return {
        kind: "agentConfirm",
        version: Number(card.version) || 1,
        confirmId: card.confirmId,
        action,
        order,
        refundAmount: amountText(card.refundAmount) || null,
        status: card.status,
        resultText: str(card.resultText),
        confirmText: str(card.confirmText) || (action === "refund" ? "确认申请" : "确认取消"),
        dismissText: str(card.dismissText) || "再想想",
        fallbackButtons: entryButtonsOf(card.fallbackButtons)
    };
}

/**
 * 11.2 代办确认返回 409 时，data.card 是消息里当前的卡片（过期 expired，已处理 done、dismissed、fallback），直接换上、不另外提示；
 * 也认旧写法 data 本身就是卡片。读不到卡片（data.card 为 null）返回 null，页面提示后端的 message
 */
export function agentConfirmConflictCard(error: unknown): AnyRecord | null {
    if (!isRecord(error) || Number(error.code) !== 409 || !isRecord(error.data)) return null;
    const card = isRecord(error.data.card) ? error.data.card : error.data;
    return card.kind === "agentConfirm" ? card : null;
}

/** 小T消息上的订单类卡片；不是这几种 kind、或字段不全时返回 null */
export function orderCardOf(message: ImMessage): AiOrderQueryCard | null {
    if (!isBotMessage(message)) return null;
    const card = parseExtend(message).card;
    if (!isRecord(card)) return null;
    switch (card.kind) {
        case "pickOrder":
            return pickOrderCardOf(card);
        case "logistics":
            return logisticsCardOf(card);
        case "afterSales":
            return afterSalesCardOf(card);
        case "actionEntry":
            return actionEntryCardOf(card);
        case "agentConfirm":
            return agentConfirmCardOf(card);
        default:
            return null;
    }
}

/* ---------- 我的资产（1.5.6） ---------- */
function assetsCouponOf(raw: unknown): AiAssetsCoupon | null {
    if (!isRecord(raw) || !str(raw.name) || (raw.valueType !== "amount" && raw.valueType !== "discount")) return null;
    const value = amountText(raw.value);
    if (!value) return null;
    return { couponId: positiveId(raw.couponId), name: raw.name, valueType: raw.valueType, value, expireText: str(raw.expireText), link: linkOf(raw.link) };
}

/**
 * 我的资产卡片；查询范围没勾的项为 null。券和三格都没有可显示的返回 null，只显示文字（Q58）
 */
export function assetsCardOf(message: ImMessage): AiAssetsCard | null {
    if (!isBotMessage(message)) return null;
    const card = parseExtend(message).card;
    if (!isRecord(card) || card.kind !== "assets") return null;
    // 最多 5 张（后端最多给 5 张，和“您有 N 张”对上），快到期的在前（后端已排好）
    const coupons = (Array.isArray(card.coupons) ? card.coupons : [])
        .map(assetsCouponOf)
        .filter((item): item is AiAssetsCoupon => !!item)
        .slice(0, 5);
    const points = Number.isSafeInteger(card.points) ? (card.points as number) : null;
    const balance = amountText(card.balance) || null;
    const rankName = str(card.rankName) || null;
    if (!coupons.length && points === null && balance === null && rankName === null) return null;
    return { kind: "assets", version: Number(card.version) || 1, coupons, points, balance, rankName };
}

/** 资产卡片券行的“去使用”：coupon 链接带上券名，打开和“我的优惠券”一样的商品列表；本端打不开返回空串，不显示按钮（1.4.3） */
export function assetsCouponUrl(coupon: AiAssetsCoupon): string {
    if (coupon.link?.type === "coupon") return couponUseUrl(coupon.link.couponId, coupon.name);
    return aiLinkUrl(coupon.link);
}

/** 积分加千分位：1260 → "1,260"（原型 H2） */
export const pointsText = (points: number) => String(points).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/* ---------- 猜你想问（1.5.2）、商品推荐（1.5.7），11.10 ---------- */
function guessContextOf(raw: unknown): AiGuessContext | null {
    if (!isRecord(raw)) return null;
    const product = raw.product;
    if (raw.type === "product" && isRecord(product) && positiveId(product.productId) && str(product.productName)) {
        return {
            type: "product",
            product: {
                productId: product.productId,
                picUrl: str(product.picUrl),
                productName: product.productName,
                priceText: amountText(product.priceText),
                tag: str(product.tag)
            }
        };
    }
    const order = raw.order;
    if (raw.type === "order" && isRecord(order) && positiveId(order.orderId) && str(order.productName)) {
        return {
            type: "order",
            order: {
                orderId: order.orderId,
                orderSn: str(order.orderSn),
                orderSnTail: str(order.orderSnTail),
                picUrl: str(order.picUrl),
                productName: order.productName,
                orderStatusName: str(order.orderStatusName)
            }
        };
    }
    return null;
}

/**
 * 猜你想问卡片。extend.welcome 为 true 是开场（画开场问候）；false 是买家发商品、订单卡片后小T回的（不画开场问候，11.10 第 5 条）。
 * 没有可点的问题时返回 null，只显示 content.content（1.4.2）
 */
export function guessCardOf(message: ImMessage): AiGuessCard | null {
    if (!isBotMessage(message)) return null;
    const extend = parseExtend(message);
    const card = extend.card;
    if (!isRecord(card) || card.kind !== "guess") return null;
    const questions = (Array.isArray(card.questions) ? card.questions : [])
        .filter((item: unknown) => isRecord(item) && str(item.question))
        .slice(0, 3)
        .map((item: AnyRecord) => ({ questionId: Number.isSafeInteger(item.questionId) ? item.questionId : null, question: item.question }));
    if (!questions.length) return null;
    const welcome = extend.welcome === true;
    return {
        kind: "guess",
        version: Number(card.version) || 1,
        welcome,
        greeting: welcome ? str(card.greeting) : "",
        context: guessContextOf(card.context),
        questions
    };
}

/** 点猜你想问的问题：aiAction question，另带这张卡片上的商品或这一单（1.6） */
export function guessQuestionAction(card: AiGuessCard, question: { questionId: number | null }, cardMessageId: number | null): AiAction {
    const action: Extract<AiAction, { type: "question" }> = { type: "question", questionId: question.questionId, cardMessageId };
    if (card.context?.type === "product") action.productId = card.context.product.productId;
    if (card.context?.type === "order") action.orderId = card.context.order.orderId;
    return action;
}

function productsItemOf(raw: unknown): AiProductsItem | null {
    if (!isRecord(raw) || !positiveId(raw.productId) || !str(raw.productName)) return null;
    return {
        productId: raw.productId,
        picUrl: str(raw.picUrl),
        productName: raw.productName,
        brief: str(raw.brief),
        priceText: amountText(raw.priceText),
        badge: str(raw.badge) || null,
        // 没给 link 时按这件商品打开详情
        link: linkOf(raw.link) || { type: "product", productId: raw.productId }
    };
}

/** 商品推荐卡片；一款都没有时返回 null，只显示小T那句话（11.10） */
export function productsCardOf(message: ImMessage): AiProductsCard | null {
    if (!isBotMessage(message)) return null;
    const card = parseExtend(message).card;
    if (!isRecord(card) || card.kind !== "products") return null;
    const items = (Array.isArray(card.items) ? card.items : [])
        .map(productsItemOf)
        .filter((item): item is AiProductsItem => !!item)
        .slice(0, 3);
    if (!items.length) return null;
    return { kind: "products", version: Number(card.version) || 1, title: str(card.title), items };
}

/** 价格拆成整数和小数两段（原型小数部分用小字）："189.00" → ["189", ".00"] */
export function splitPrice(priceText: string): [string, string] {
    const index = priceText.indexOf(".");
    return index < 0 ? [priceText, ""] : [priceText.slice(0, index), priceText.slice(index)];
}

/* ---------- 转人工相关卡片（1.5.10 转接中、1.5.11 客服接入、1.5.12 没人在线） ---------- */
const OFFLINE_STATES: AiOfflineState[] = ["pending", "leftMessage", "continued", "expired"];

/**
 * 转人工相关卡片。转接中、客服接入只认系统消息（type=3），没人在线只认小T消息；
 * 不是这几种 kind、或必需字段缺失时返回 null，页面退回只显示 content.content（1.4.2）
 */
export function handoffCardOf(message: ImMessage): AiHandoffCard | null {
    const card = parseExtend(message).card;
    if (!isRecord(card)) return null;
    const version = Number(card.version) || 1;
    if (card.kind === "queue" && message.type === 3) {
        return { kind: "queue", version, queueAhead: Number.isSafeInteger(card.queueAhead) && card.queueAhead > 0 ? card.queueAhead : 0 };
    }
    if (card.kind === "agentJoined" && message.type === 3) {
        if (!str(card.text)) return null;
        const servant = isRecord(card.servant) ? card.servant : {};
        return {
            kind: "agentJoined",
            version,
            text: card.text,
            servant: { adminId: Number(servant.adminId) || 0, name: str(servant.name), avatar: str(servant.avatar) },
            via: str(card.via)
        };
    }
    if (card.kind === "offline" && isBotMessage(message)) {
        if (!str(card.title) || !OFFLINE_STATES.includes(card.state)) return null;
        const buttons = (Array.isArray(card.buttons) ? card.buttons : [])
            .filter((item: unknown) => isRecord(item) && (item.type === "leaveMessage" || item.type === "continueBot") && str(item.text))
            .map((item: AnyRecord) => ({ type: item.type as "leaveMessage" | "continueBot", text: item.text as string, primary: item.primary === true }));
        return { kind: "offline", version, title: card.title, desc: str(card.desc), state: card.state, stateText: str(card.stateText), buttons };
    }
    return null;
}

/** 转接中那一行的文字（1.5.10）：queueAhead 为 0 时不写人数；返回给 $t 的中文原文和参数 */
export function queueText(queueAhead: number): { text: string; params: number[] } {
    return queueAhead > 0 ? { text: "正在为您转接人工客服，前面还有 {0} 人", params: [queueAhead] } : { text: "正在为您转接人工客服", params: [] };
}

/** 最近一条转接中消息的 ID（1.5.10、Q7：排队人数只更新最近一条）；没有时为 0 */
export function latestQueueMessageId(messages: ImMessage[]): number {
    for (let i = messages.length - 1; i >= 0; i--) {
        const id = Number(messages[i].id);
        if (id > 0 && handoffCardOf(messages[i])?.kind === "queue") return id;
    }
    return 0;
}

/** aiCardUpdate 事件（2.2）；字段不对返回 null，页面忽略 */
export function normalizeCardUpdate(raw: unknown): AiCardUpdateEvent | null {
    if (!isRecord(raw) || !isRecord(raw.card) || !str(raw.card.kind)) return null;
    const messageId = positiveId(Number(raw.messageId));
    const conversationId = Number(raw.conversationId);
    const shopId = Number(raw.shopId);
    if (!messageId || !Number.isSafeInteger(conversationId) || !Number.isSafeInteger(shopId)) return null;
    return { conversationId, shopId, messageId, card: raw.card };
}

/** 卡片状态变化时换掉原消息的 extend.card，保留其他键 */
export function setMessageCard(message: { extend?: unknown }, card: Record<string, any>): void {
    message.extend = { ...parseExtend(message), card };
}

/** 已经转人工（排队、人工接待、没人在线、已留言）后，气泡里的“转人工客服”置灰不可点（1.4.3） */
export const handoffLocked = (reception: AiReception) => ["queue", "human", "offline", "waiting"].includes(reception.state);

/** 输入框上方显示的快捷入口：已经转人工（排队、人工接待、没人在线、已留言）后不显示“转人工” */
export const visibleQuickEntries = (entries: AiQuickEntry[], reception: AiReception) =>
    handoffLocked(reception) ? entries.filter((entry) => entry.action.type !== "handoff") : entries;

/** aiTyping 事件（2.2）；字段不对返回 null，页面忽略 */
export function normalizeTypingEvent(raw: unknown): AiTypingEvent | null {
    if (!isRecord(raw) || (raw.state !== "start" && raw.state !== "end")) return null;
    const conversationId = Number(raw.conversationId);
    const shopId = Number(raw.shopId);
    if (!Number.isSafeInteger(conversationId) || !Number.isSafeInteger(shopId)) return null;
    const id = (value: unknown) => (Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);
    const reason = raw.reason === "sent" || raw.reason === "discarded" || raw.reason === "error" ? raw.reason : null;
    return { conversationId, shopId, state: raw.state, reason, messageId: id(raw.messageId), replyTo: id(raw.replyTo) };
}

/**
 * 正在回复的显示开关（2.2）：start 显示，人工接待中忽略；end、小T发来消息、接待状态不再是 bot 时由页面调 hide；
 * 30 秒没收到结束也自动隐藏。连发合并时后端先推 end discarded 再推 start，始终只有一个三点气泡。
 */
export function createAiTyping(onChange: (visible: boolean) => void, timeoutMs = 30000) {
    let visible = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = () => {
        if (timer) clearTimeout(timer);
        timer = null;
    };
    const hide = () => {
        clear();
        if (!visible) return;
        visible = false;
        onChange(false);
    };
    const show = (reception: AiReception) => {
        if (reception.state === "human") return hide();
        clear();
        timer = setTimeout(hide, timeoutMs);
        if (visible) return;
        visible = true;
        onChange(true);
    };
    return { show, hide, isVisible: () => visible };
}

const parseTime = (value: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value || "");
    return match ? new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5]) : null;
};
/** 第一条消息、或与上一条间隔 5 分钟以上时显示时间 */
export function showChatTime(current: { sendTime?: string }, previous?: { sendTime?: string }): boolean {
    const now = parseTime(current.sendTime || "");
    if (!now) return false;
    const before = previous ? parseTime(previous.sendTime || "") : null;
    return !before || now.getTime() - before.getTime() >= 5 * 60 * 1000;
}
/** 今天 HH:mm；今年 MM-DD HH:mm；更早 YYYY-MM-DD HH:mm */
export function formatChatTime(sendTime: string, today: Date = new Date()): string {
    const time = parseTime(sendTime);
    if (!time) return sendTime || "";
    const hm = sendTime.slice(11, 16);
    if (time.getFullYear() !== today.getFullYear()) return `${sendTime.slice(0, 10)} ${hm}`;
    if (time.getMonth() === today.getMonth() && time.getDate() === today.getDate()) return hm;
    return `${sendTime.slice(5, 10)} ${hm}`;
}

/** 历史加载与实时推送可能包含同一条消息，保留实时状态和本地卡片/发送占位。 */
export function mergeImHistory<T extends { id?: number | string; messageType?: string }>(history: T[], current: T[]): T[] {
    const merged: T[] = [];
    const positions = new Map<string, number>();
    for (const message of [...history, ...current]) {
        const id = Number(message.id);
        const key = Number.isSafeInteger(id) && id > 0 && message.messageType !== "product" && message.messageType !== "order" ? String(id) : null;
        const index = key == null ? undefined : positions.get(key);
        if (index != null) merged[index] = { ...merged[index], ...message };
        else {
            if (key != null) positions.set(key, merged.length);
            merged.push(message);
        }
    }
    const saved: T[] = [],
        local: T[] = [];
    for (const message of merged) {
        if (Number.isSafeInteger(Number(message.id)) && Number(message.id) > 0 && !["product", "order"].includes(message.messageType || ""))
            saved.push(message);
        else local.push(message);
    }
    return [...saved.sort((a, b) => Number(a.id) - Number(b.id)), ...local];
}
/** 选择订单页签：orderStatus 0待付款 1待发货 2待收货 5已完成，undefined 为全部 */
export const ORDER_TABS: { label: string; value?: number }[] = [
    { label: "全部" },
    { label: "待付款", value: 0 },
    { label: "待发货", value: 1 },
    { label: "待收货", value: 2 },
    { label: "已完成", value: 5 }
];
/** 保存服务端确认的反馈，并保留消息的其他元数据。 */
export function setAiFeedback(message: { extend?: unknown }, feedback: AiFeedback): void {
    message.extend = { ...parseExtend(message), feedback };
}

/* ---------- 我方既有兼容导出（其他页面/组件在用） ---------- */
/** 从消息 content 识别 AI 卡片（旧口径：卡片可能落在 content.card 或 content 本身） */
export function aiCardOf(message: any): AiCard | null {
    const content = message?.content;
    const card = content?.card ?? (content?.kind ? content : null);
    if (!card || typeof card !== "object") return null;
    const kinds = ["welcome", "guess", "pickOrder", "logistics", "afterSales", "actionEntry", "agentConfirm", "assets", "products", "queue", "agentJoined", "offline"];
    return kinds.includes(card.kind) ? (card as AiCard) : null;
}
