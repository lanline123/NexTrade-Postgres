// AI 客服逻辑（照抄原产物 imKefu chunk）
export const AI_NAME = "小T";

export function customerName(customer: any, fallback = "客户"): string {
    const nickname = String(customer?.nickname ?? "").trim();
    if (nickname) return nickname;
    return String(customer?.username ?? "").trim() || fallback;
}

export function isAiMessage(message: any): boolean {
    return !!message && Number(message.type) === 2 && Number(message.senderType) === 1;
}

export function aiNamePrefix(name?: string): string {
    return `${String(name ?? "").trim() || AI_NAME}：`;
}

export function parseExtend(message: any): Record<string, any> {
    const extend = message?.extend;
    if (!extend) return {};
    if (typeof extend === "object") return extend;
    if (typeof extend === "string") {
        try {
            const parsed = JSON.parse(extend);
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
            return {};
        }
    }
    return {};
}

export function aiNameOf(message: any): string {
    return String(parseExtend(message).aiName ?? "").trim() || AI_NAME;
}
export function aiAvatarOf(message: any): string {
    return String(parseExtend(message).aiAvatar ?? "").trim();
}
export function isAiServing(conversation: any): boolean {
    return !!conversation && Number(conversation.aiStatus) === 1 && Number(conversation.lastServantId) === 0;
}
export function isQueueCard(message: any): boolean {
    if (!message || Number(message.type) !== 3) return false;
    return parseExtend(message).card?.kind === "queue";
}
export function isSystemCard(message: any): boolean {
    if (!message || Number(message.type) !== 3) return false;
    const kind = parseExtend(message).card?.kind;
    return kind === "agentJoined" || kind === "queue";
}
export function isAiOrSystem(message: any): boolean {
    return isSystemCard(message) || isAiMessage(message);
}

export function agentJoinedText(message: any, myAdminId: number): string | null {
    if (!message || Number(message.type) !== 3) return null;
    const card = parseExtend(message).card;
    if (!card || card.kind !== "agentJoined") return null;
    const who = myAdminId > 0 && Number(card.servant?.adminId) === myAdminId ? "你" : `${String(card.servant?.name ?? "").trim() || "客服"} `;
    if (card.via === "handoff") return `${String(card.aiName ?? "").trim() || AI_NAME}已转人工，${who}已接入`;
    if (card.via === "takeover") return `${who}已接入`;
    return null;
}

export function firstDataItem(payload: any, type: any): any {
    if (!payload || payload.type !== type || !Array.isArray(payload.data) || payload.data.length === 0) return null;
    const item = payload.data[0];
    return item && typeof item === "object" ? item : null;
}

function compareByLastUpdate(a: any, b: any): number {
    const left = String(a.lastUpdateTime || "");
    const right = String(b.lastUpdateTime || "");
    return left === right ? 0 : left < right ? 1 : -1;
}

export function applyConversationEvent(list: any[], event: any): any[] {
    const conversationId = Number(event.conversationId);
    const filtered = list.filter((item) => Number(item.conversationId ?? item.id) !== conversationId);
    if (event.action === "remove") return filtered;
    if (event.item) return [...filtered, event.item].sort(compareByLastUpdate);
    return list;
}

export function transferTitle(conversation?: any): string {
    const name = String(conversation?.aiName ?? "").trim();
    return name ? `${name} 转接` : `${AI_NAME} 转接`;
}

export const handoffReasonMap: Record<string, string> = {
    user: "买家要求转人工",
    confirm: "要人工确认的事",
    miss: "连续答不上",
    emotion: "情绪激烈",
    keyword: "命中转人工关键词",
    safety: "回答没通过内容安全检查",
    limit: "达到接待上限",
    error: "模型超时或出错",
    scope: "问到没开放的查询",
    guard: "多次要求改设定",
    unavailable: "AI 服务不可用"
};

export function handoffReasonText(code: any): string {
    const value = String(code ?? "").trim();
    return value ? handoffReasonMap[value] || value : "";
}

export function hasHandoffReason(conversation: any): boolean {
    return !!conversation && String(conversation.aiHandoffReason ?? "").trim() !== "";
}

export function shouldNotify(conversation: any, context: { foreground: boolean; servantStatus: number; shopId?: any; myAdminId: number }): boolean {
    if (!conversation || !context.foreground) return false;
    if (Number(context.servantStatus) === 3) return false;
    if (context.shopId && conversation.shopId !== undefined && conversation.shopId !== null && Number(conversation.shopId) !== Number(context.shopId)) return false;
    const assigned = Number(conversation.assignedServantId) || 0;
    return assigned === 0 || assigned === context.myAdminId;
}

export interface AiSummaryView {
    visible: boolean;
    status: string;
    rows: { label: string; value: string }[];
    tip: string;
}

export function aiSummaryView(summary: any): AiSummaryView {
    const status = summary?.status || "none";
    if (!summary || !["ready", "generating", "failed"].includes(status)) {
        return { visible: false, status: "none", rows: [], tip: "" };
    }
    const text = (value: any) => String(value ?? "").trim();
    if (status === "ready") {
        return {
            visible: true,
            status,
            rows: [
                { label: "原因", value: text(summary.reason) || handoffReasonText(summary.reasonCode) },
                { label: "买家诉求", value: text(summary.demand) },
                { label: "尚未解决", value: text(summary.unresolved) },
                { label: "建议处理", value: text(summary.suggestion) }
            ].filter((row) => row.value),
            tip: ""
        };
    }
    if (status === "failed") {
        return {
            visible: true,
            status,
            rows: [
                { label: "原因", value: text(summary.reason) || handoffReasonText(summary.reasonCode) },
                { label: "买家诉求", value: text(summary.demand) }
            ].filter((row) => row.value),
            tip: "摘要生成失败"
        };
    }
    const reason = handoffReasonText(summary.reasonCode);
    return { visible: true, status, rows: reason ? [{ label: "原因", value: reason }] : [], tip: "摘要生成中…" };
}

export function servantName(conversation: any, myAdminId: number, fallback = "客服"): string {
    if (!conversation) return fallback;
    const servantId = Number(conversation.servant?.adminId || conversation.servantId) || 0;
    if (myAdminId > 0 && servantId === myAdminId) return "我";
    return String(conversation.servant?.name ?? "").trim() || String(conversation.servant?.username ?? "").trim() || fallback;
}

const sourcePrefix: Record<string, string> = {
    faq: "问答（",
    shopData: "店铺资料（",
    order: "订单 ",
    aftersale: "售后 ",
    assets: "资产（",
    product: "商品（",
    image: "图片（",
    handoff: "转人工："
};
const sourceSuffix: Record<string, string> = { faq: "）", shopData: "）", assets: "）", product: "）", image: "）" };

export function aiSourceText(sources: any[]): string {
    const groups: { type: string; titles: string[] }[] = [];
    for (const source of sources || []) {
        const type = String(source?.type ?? "");
        if (!type || type === "none") continue;
        const title = source?.deleted ? "已删除" : String(source?.title ?? "").replace(/\s*·\s*/g, " ").trim();
        if (!title) continue;
        const last = groups[groups.length - 1];
        if (last && last.type === type) last.titles.push(title);
        else groups.push({ type, titles: [title] });
    }
    return groups.map((group) => (sourcePrefix[group.type] ?? "") + group.titles.join("、") + (sourceSuffix[group.type] ?? "")).join("；");
}

export function canAiSuggest(suggest: any, conversation: any, myAdminId: number): boolean {
    if (!suggest?.suggest || !conversation || myAdminId <= 0) return false;
    return Number(conversation.lastServantId) === myAdminId && Number(conversation.status) === 1 && !isAiServing(conversation);
}

export function dedupeRecent(values: any[]): string[] {
    const list = values.map((value) => String(value ?? "").trim()).filter((value) => !!value);
    return list.filter((value, index) => list.lastIndexOf(value) === index).slice(-5);
}

export function aiSuggestDraft(suggest: any): string {
    if (!suggest) return "";
    const draft = String(suggest.draft ?? "");
    return suggest.status === "ready" && draft.trim() ? draft : "没有合适的建议";
}

export function collapseWhitespace(value: any): string {
    return String(value ?? "").replace(/[ \t]*(\r?\n)+[ \t]*/g, " ").trim();
}
