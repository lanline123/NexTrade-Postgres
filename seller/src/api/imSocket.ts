import request, { cancelRequest } from "@/utils/request";
import { TOKEN_KEY } from "@/utils/storage";
import { useConfigStore } from "@/store/config";
import { WebSocketClient } from "@/utils/websocket";

// AI 客服接口
export const getAiSummary = (params: any) => request({ noSkipLogin: true, url: "im/aiKefu/summary", method: "get", params });
export const getAiAssistStatus = () => request({ noSkipLogin: true, url: "im/aiKefu/assist/status", method: "get" });
export const getAiAvatar = async (): Promise<string> => {
    try {
        const data = await request({ noSkipLogin: true, url: "im/aiKefu/config/detail", method: "get" });
        return String(data?.aiAvatar ?? "").trim();
    } catch {
        return "";
    }
};
const AI_SUGGEST_KEY = "aiAssistSuggest";
export const getAiAssistSuggest = (data: any) =>
    request({ noSkipLogin: true, url: "im/aiKefu/assist/suggest", method: "post", data, cancelPrevious: true, requestKey: AI_SUGGEST_KEY });
export const cancelAiAssistSuggest = () => cancelRequest(AI_SUGGEST_KEY);

// IM WebSocket：先取 ws-ticket 再建连，指数退避重连（上限 5 次、间隔封顶 16s）
const messageSubscribers = new Set<Function>();
const reconnectSubscribers = new Set<Function>();
let socket: WebSocketClient | null = null;
let currentToken = "";
let generation = 0;
let connecting = false;
let hasOpened = false;
let retryCount = 0;
let retryTimer: any = null;

function isJsonString(value: any): boolean {
    if (typeof value !== "string") return false;
    try {
        const parsed = JSON.parse(value);
        const type = Object.prototype.toString.call(parsed);
        return type === "[object Object]" || type === "[object Array]";
    } catch {
        return false;
    }
}

function dispatchMessage(event: any) {
    if (!event || !isJsonString(event.data)) return;
    let data: any;
    try {
        data = JSON.parse(event.data);
    } catch {
        return;
    }
    messageSubscribers.forEach((subscriber) => {
        try {
            subscriber(data);
        } catch {}
    });
}

function clearRetryTimer() {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
}

function scheduleRetry(gen: number) {
    if (gen !== generation) return;
    retryCount++;
    if (retryCount > 5) {
        connecting = false;
        return;
    }
    connecting = true;
    clearRetryTimer();
    retryTimer = setTimeout(() => connect(gen), Math.min(1000 * 2 ** (retryCount - 1), 16000));
}

async function connect(gen: number) {
    connecting = true;
    let ticket = "";
    try {
        const data = await request({ noSkipLogin: true, url: "im/auth/ws-ticket", method: "post" });
        ticket = String(data?.ticket ?? "");
    } catch {}
    if (gen !== generation) return;
    if (!ticket) return scheduleRetry(gen);
    const wsBase = location.origin ? location.origin.replace(/^http:/, "ws:").replace(/^https:/, "wss:") + "/ws" : "";
    if (!wsBase) {
        connecting = false;
        return;
    }
    const platform = useConfigStore().XClientType || "h5";
    const client = new WebSocketClient(`${wsBase}?ticket=${encodeURIComponent(ticket)}&platform=${platform}`, { autoReconnect: false });
    socket = client;
    connecting = false;
    client.onmessage(dispatchMessage);
    client.onopen(() => {
        if (gen !== generation) return;
        retryCount = 0;
        if (hasOpened) {
            reconnectSubscribers.forEach((subscriber) => {
                try {
                    subscriber();
                } catch {}
            });
        }
        hasOpened = true;
    });
    client.onclose(() => {
        if (gen === generation && socket === client) {
            socket = null;
            client.close();
            scheduleRetry(gen);
        }
    });
    client.connect();
}

function ensureConnected() {
    const tokenValue = uni.getStorageSync(TOKEN_KEY);
    if (!tokenValue) return;
    if ((socket || connecting) && currentToken === tokenValue) return;
    clearRetryTimer();
    if (socket) {
        socket.close();
        socket = null;
    }
    if (currentToken !== tokenValue) hasOpened = false;
    currentToken = tokenValue;
    generation++;
    retryCount = 0;
    connect(generation);
}

export function subscribeImMessage(subscriber: Function) {
    ensureConnected();
    messageSubscribers.add(subscriber);
}
export function unsubscribeImMessage(subscriber: Function) {
    messageSubscribers.delete(subscriber);
}
export function onImReconnect(subscriber: Function) {
    reconnectSubscribers.add(subscriber);
}
export function offImReconnect(subscriber: Function) {
    reconnectSubscribers.delete(subscriber);
}
