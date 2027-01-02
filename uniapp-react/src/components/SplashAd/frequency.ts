import { splashPlatform } from "./platform";

const memory = new Map<string, number>();

export function splashFrequency(hours: number, userId?: string | number) {
    if (splashPlatform() !== "h5" || !hours) return;
    const key = "splash:shownAt:" + (userId ? "user:" + userId : "guest");
    return {
        blocked() {
            let last = memory.get(key);
            try { last = Number(window.localStorage.getItem(key)) || last; } catch { /* 当前会话内计次 */ }
            if (!last) return false;
            const elapsed = Date.now() - last;
            return elapsed >= 0 && elapsed < hours * 3600000;
        },
        record() {
            const now = Date.now();
            memory.set(key, now);
            try { window.localStorage.setItem(key, String(now)); } catch { /* 当前会话内计次 */ }
        }
    };
}
