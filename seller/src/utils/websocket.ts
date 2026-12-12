// WebSocket 连接层（照抄原产物 promptTone chunk 内嵌的 WS 类）
class Logger {
    static console = true;
    log(...args: any[]) {
        if (Logger.console) console.log(...args);
    }
    closeConsole() {
        Logger.console = false;
    }
}

class EventEmitter extends Logger {
    listeners: Record<string, Function[]> = {};
    addEventListener(type: string, listener: Function) {
        if (!this.listeners[type]) this.listeners[type] = [];
        if (this.listeners[type].indexOf(listener) === -1) this.listeners[type].push(listener);
    }
    removeEventListener(type: string) {
        this.listeners[type] = [];
    }
    dispatchEvent(type: string, event: any) {
        const listeners = this.listeners[type] || [];
        if (listeners.length !== 0) listeners.forEach((listener) => listener.call(this, event));
    }
}

export class WebSocketClient extends EventEmitter {
    url = "";
    socket: UniApp.SocketTask | null = null;
    reconnectAttempts = 0;
    maxReconnectAttempts = 5;
    reconnectInterval = 1000;
    heartbeatInterval = 15000;
    heartbeatTimer: any;
    stopWs = false;
    autoReconnect = true;

    constructor(url: string, options: { autoReconnect?: boolean } = {}) {
        super();
        this.url = url;
        if (options.autoReconnect === false) this.autoReconnect = false;
    }
    onopen(listener: Function) {
        this.addEventListener("open", listener);
    }
    onmessage(listener: Function) {
        this.addEventListener("message", listener);
    }
    onclose(listener: Function) {
        this.addEventListener("close", listener);
    }
    onerror(listener: Function) {
        this.addEventListener("error", listener);
    }
    send(data: any) {
        if (this.socket) this.socket.send(data);
    }
    connect() {
        if (this.reconnectAttempts === 0) this.log("WebSocket", `初始化连接中...          ${this.url}`);
        if (this.socket) return;
        this.socket = uni.connectSocket({ url: this.url, complete: () => {} });
        if (!this.socket) return;
        this.socket.onOpen((event) => {
            this.stopWs = false;
            this.reconnectAttempts = 0;
            this.startHeartbeat();
            this.log("WebSocket", `连接成功,等待服务端数据推送[onopen]...     ${this.url}`);
            this.dispatchEvent("open", event);
        });
        this.socket.onMessage((event) => {
            this.dispatchEvent("message", event);
            this.startHeartbeat();
        });
        this.socket.onClose((event) => {
            if (this.reconnectAttempts === 0) this.log("WebSocket", `连接断开[onclose]...    ${this.url}`);
            if (!this.stopWs && this.autoReconnect) this.handleReconnect();
            this.dispatchEvent("close", event);
        });
        this.socket.onError((event) => {
            if (this.reconnectAttempts === 0) this.log("WebSocket", `连接异常[onerror]...    ${this.url}`);
            this.closeHeartbeat();
            this.dispatchEvent("error", event);
        });
    }
    handleReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            this.log("WebSocket", `尝试重连... (${this.reconnectAttempts}/${this.maxReconnectAttempts})       ${this.url}`);
            setTimeout(() => {
                this.connect();
            }, this.reconnectInterval);
        } else {
            this.closeHeartbeat();
            this.log("WebSocket", `最大重连失败，终止重连: ${this.url}`);
        }
    }
    close() {
        if (this.socket) {
            this.stopWs = true;
            this.socket.close({});
            this.socket = null;
            this.removeEventListener("open");
            this.removeEventListener("message");
            this.removeEventListener("close");
            this.removeEventListener("error");
        }
        this.closeHeartbeat();
    }
    startHeartbeat() {
        if (this.stopWs) return;
        if (this.heartbeatTimer) this.closeHeartbeat();
        this.heartbeatTimer = setInterval(() => {
            if (this.socket) this.socket.send({ data: JSON.stringify({ type: "heartBeat" }) });
        }, this.heartbeatInterval);
    }
    closeHeartbeat() {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = undefined;
    }
}
export default WebSocketClient;
