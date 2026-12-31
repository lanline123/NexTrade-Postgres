/** The decoration controls presentation only. Prices and activity times come from the current SKU. */
export const pricePresets = {
    subsidy: { name: "绿色补贴", start: "#69b17a", end: "#599f6b", accent: "#498454", button: "#fff2cf", label: "下单享补贴" },
    trade: { name: "橙色换新", start: "#ef813d", end: "#ed642a", accent: "#d95e25", button: "#ffffff", label: "换新补贴" },
    finance: { name: "金色分期", start: "#f5b940", end: "#ec9f37", accent: "#b77516", button: "#ffffff", label: "立即分期购" },
    launch: { name: "定时开售", start: "#f28240", end: "#ed6428", accent: "#d95a24", button: "#ffffff", label: "开售时间" },
    group: { name: "拼团", start: "#fa7052", end: "#ec3545", accent: "#d63036", button: "#ffffff", label: "拼团价" },
    flash: { name: "秒杀", start: "#fa7541", end: "#f04323", accent: "#d83b22", button: "#ffffff", label: "限时秒杀" },
    fullPresale: { name: "全款预售", start: "#2775c9", end: "#4343b2", accent: "#334eac", button: "#f0f6ff", label: "全款预售" },
    depositPresale: { name: "定金预售", start: "#dd4931", end: "#bc2452", accent: "#b52942", button: "#fff2dd", label: "定金预售" },
    discount: { name: "限时折扣", start: "#ff8e42", end: "#e95728", accent: "#d55224", button: "#ffffff", label: "限时折扣" }
};
export type BannerKind = keyof typeof pricePresets;
export const regularKinds = ["subsidy", "trade", "finance", "launch"] as const;
export const activityKinds = ["group", "flash", "discount", "fullPresale", "depositPresale"] as const;
export type ActivityKind = typeof activityKinds[number];
export type RegularKind = typeof regularKinds[number];
export interface BannerStyle {
    start: string;
    end: string;
    color: string;
    accent: string;
    button: string;
    label: string;
    note: string;
    fontSize: number;
    showOriginal: boolean;
    showTimer: boolean;
    action: "sku" | "coupon" | "link" | "label" | "none";
    target?: { link: string; title: string };
    launchAt?: number;
    productIds?: string;
    limited?: boolean;
}
export interface PriceBanners {
    regular?: RegularKind | "plain";
    enabled?: Partial<Record<ActivityKind, boolean>>;
    styles?: Partial<Record<BannerKind, Partial<BannerStyle>>>;
}
export function bannerStyle(kind: BannerKind, config?: PriceBanners): BannerStyle {
    const p = pricePresets[kind];
    const overrides = config?.styles?.[kind];
    return {
        start: p.start, end: p.end, accent: p.accent, button: p.button, label: p.label,
        color: "#ffffff", note: "", showOriginal: true, showTimer: true, action: "label",
        ...overrides, fontSize: Math.max(18, Math.min(34, Number(overrides?.fontSize) || 25))
    };
}

export function activityEnabled(config: PriceBanners | undefined, kind: ActivityKind) {
    return config?.enabled?.[kind] ?? (kind === "fullPresale" || kind === "depositPresale");
}

export function bannerKind(config: PriceBanners | undefined, id: number, activity?: ActivityKind): BannerKind | undefined {
    if (!config) return;
    const kind = activity ? (activityEnabled(config, activity) ? activity : undefined) : config.regular;
    if (!kind || kind === "plain" || !activity && !regularKinds.some(k => k === kind)) return;
    const rule = config.styles?.[kind];
    if (rule?.limited && !String(rule.productIds || "").split(/[,，\s]+/).includes(String(id))) return;
    return kind;
}

export function activityTime(value: unknown): number {
    if (!value) return 0;
    const n = Number(value);
    if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
    const s = String(value).trim();
    return Date.parse(s.replace(/^(\d{4}-\d\d-\d\d) /, "$1T")) || 0;
}

export function timerParts(target: number, now: number) {
    const seconds = Math.max(0, Math.ceil((target - now) / 1000));
    return { days: Math.floor(seconds / 86400), digits: [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
        .map(n => String(n).padStart(2, "0")) };
}
