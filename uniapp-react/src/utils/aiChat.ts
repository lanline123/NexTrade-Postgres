/**
* AI 客服买家端解析/兜底：对应 v6 utils/aiChat.ts 中
* 移动端消费的部分（链接映射、价格拆分、卡片识别、订单页签）。
* 后端未下发的字段一律兜底为空，不猜数。
*/
import type { AiAssetsCoupon, AiCard, AiFeedback, AiLink} from "@/types/im/aiKefu";

/** 卡片跳转目标 → 本端路由；打不开返回空串（组件据此不画入口） */
export function aiLinkUrl(link: AiLink | null | undefined): string {
    if (!link) return "";
    switch (link.type) {
        case "product":
        return link.productId? `/pages/product/index?id=${link.productId}`: "";
        case "orderDetail":
        return link.orderId? `/pages/user/order/info?id=${link.orderId}`: "";
        case "orderLogistics":
        return link.orderId? `/pages/user/order/info?id=${link.orderId}`: "";
        case "aftersaleApply":
        return link.orderId? `/pages/user/afterSale/edit?id=${link.orderId}`: "";
        case "aftersaleDetail":
        return link.aftersaleId? `/pages/user/afterSale/info?id=${link.aftersaleId}`: "";
        case "couponCenter":
        return "/pages/coupon/index";
        case "coupon":
        return "/pages/coupon/index";
        case "page":
        return typeof link.url === "string" && link.url.startsWith("/pages/")? link.url: "";
        default:
        return "";
    }
}

/** 资产券「去使用」：同我的优惠券入口；无链接不画按钮 */
export function assetsCouponUrl(coupon: AiAssetsCoupon): string {
    return aiLinkUrl(coupon.link) || (coupon.couponId? "/pages/coupon/index": "");
}

/** "189.00" → ["189", ".00"]，价格大字+小字排版 */
export function splitPrice(priceText: string): [string, string] {
    const text = String(priceText || "");
    const dot = text.indexOf(".");
    if (dot < 0) return [text, ""];
    return [text.slice(0, dot), text.slice(dot)];
}

/** 积分千分位 */
export function pointsText(points: number): string {
    return String(Math.trunc(points)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const CARD_KINDS = new Set([
        "welcome",
        "guess",
        "pickOrder",
        "logistics",
        "afterSales",
        "actionEntry",
        "agentConfirm",
        "assets",
        "products",
        "queue",
        "agentJoined",
        "offline"
    ]);

/**
* 从消息 content 识别 AI 卡片：后端接待链把卡片放 content.card
* （或 content 本身即卡片）。识别不了返回 null，走普通气泡。
*/
export function aiCardOf(message: any): AiCard | null {
    const content = message?.content;
    const card = content?.card?? (content?.kind? content: null);
    if (!card || typeof card!== "object" ||!CARD_KINDS.has(card.kind)) return null;
    return card as AiCard;
}

/** 消息 extend 里的 AI 元数据（反馈态/可反馈标记），缺失兜底 */
export function aiMetadata(message: any): { feedback: AiFeedback | null; canFeedback: boolean} {
    let extend = message?.extend;
    if (typeof extend === "string") {
        try {
            extend = JSON.parse(extend);
        } catch {
            extend = null;
        }
    }
    const feedback = extend?.feedback === "up" || extend?.feedback === "down"? extend.feedback: null;
    return { feedback, canFeedback: extend?.canFeedback === true};
}

/** 选择订单弹层状态页签（v6 ORDER_TABS；value 为订单状态，undefined=全部） */
export const ORDER_TABS: { label: string; value?: number}[] = [
    { label: "全部"},
    { label: "待付款", value: 0},
    { label: "待发货", value: 1},
    { label: "待收货", value: 2},
    { label: "已完成", value: 5}
];
