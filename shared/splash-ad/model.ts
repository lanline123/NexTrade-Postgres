/** openAdvertising is stored as a JSON object. Read the single-ad format until the first edit. */
export interface SplashLink {
    path?: string;
    link?: string;
    appLink?: string;
    name?: string;
    id?: number | string;
    data?: Record<string, unknown>;
    [key: string]: unknown;
}

export interface SplashItem {
    type: "image" | "video";
    url: string;
    enabled: boolean;
    redirectType: number;
    redirectUrl: SplashLink;
    showButton: boolean;
    buttonText: string;
}

export interface SplashConfig {
    state: number;
    platforms: Record<"h5" | "android" | "ios" | "weapp", boolean>;
    maxWaitTime: number;
    h5IntervalHours: number;
    logoUrl: string;
    defaultImg: string;
    ads: SplashItem[];
}

const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

function mediaUrl(raw: unknown): string {
    if (Array.isArray(raw)) return mediaUrl(raw[0]);
    const item = record(raw);
    return text(raw) || text(item.picUrl) || text(item.videoUrl) || text(item.url);
}

function linkValue(raw: unknown): SplashLink {
    if (typeof raw !== "string") return record(raw);
    const url = raw.trim();
    if (url.startsWith("{")) {
        try { return record(JSON.parse(url)); } catch { return {}; }
    }
    return url ? { path: "custom", name: url, link: url, appLink: url } : {};
}

export function splashItem(raw: unknown = {}): SplashItem {
    const item = record(raw);
    return {
        type: item.type === "video" ? "video" : "image",
        url: mediaUrl(item.url),
        enabled: item.enabled !== false && Number(item.enabled) !== 0,
        redirectType: Number(item.redirectType) === 1 ? 1 : 0,
        redirectUrl: linkValue(item.redirectUrl),
        showButton: item.showButton !== false && Number(item.showButton) !== 0,
        buttonText: text(item.buttonText)
    };
}

export function splashConfig(raw: unknown): SplashConfig {
    if (typeof raw === "string") {
        try { raw = JSON.parse(raw); } catch { raw = {}; }
    }
    const data = record(raw);
    const platforms = record(data.platforms);
    // Missing switches preserve the display scope of existing ads.
    const enabled = (key: string) => platforms[key] === undefined || Number(platforms[key]) === 1;
    const seconds = Number(data.maxWaitTime);
    const hours = Number(data.h5IntervalHours ?? 5);
    const video = Number(data.materialType) === 1;
    const oldUrl = mediaUrl(video ? data.materialVideo : data.materialImg);
    return {
        state: Number(data.state) === 1 ? 1 : 0,
        platforms: {
            h5: enabled("h5"),
            android: enabled("android"),
            ios: enabled("ios"),
            weapp: enabled("weapp")
        },
        maxWaitTime: Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 5,
        h5IntervalHours: Number.isSafeInteger(hours) && hours >= 0 ? hours : 5,
        logoUrl: mediaUrl(data.logoUrl),
        defaultImg: mediaUrl(data.defaultImg),
        ads: Array.isArray(data.ads) ? data.ads.map(splashItem) : oldUrl ? [
            splashItem({ type: video ? "video" : "image", url: oldUrl, redirectType: data.redirectType,
                redirectUrl: data.redirectUrl, showButton: false })
        ] : []
    };
}

export function splashPayload(config: SplashConfig) {
    const data = splashConfig(config);
    const first = data.ads.find(ad => ad.enabled && ad.url);
    // Maintain the original read contract for clients released before the multi-ad editor.
    return {
        ...data,
        materialType: first?.type === "video" ? 1 : 0,
        materialImg: first ? (first.type === "image" ? first.url : "") : data.defaultImg,
        materialVideo: first?.type === "video" ? [{ videoUrl: first.url }] : [],
        redirectType: first?.redirectType ?? 0,
        redirectUrl: first?.redirectType ? first.redirectUrl : {}
    };
}

export function chooseSplash(config: SplashConfig, previous: string): SplashItem | undefined {
    if (!config.state) return;
    const active = config.ads.filter(item => item.enabled && item.url);
    const fresh = active.filter(item => item.url !== previous);
    const pool = fresh.length ? fresh : active;
    return pool[Math.floor(Math.random() * pool.length)];
}
