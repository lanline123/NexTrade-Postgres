/**
 * 频道栏配色与渐变工具（自 Java uniapp hooks/useDecorateChannel.ts 等价移植）：
 * 首页频道栏颜色 → 频道栏底边颜色 / 下方 220rpx 渐变带背景，供首焦轮播A2「跟随频道栏」使用。
 * 纯函数，不依赖运行时。
 */
export interface ChannelBarEdge {
    /** 底边中点的颜色：底边是一个颜色时就是它，否则用来垫底 */
    color: string;
    /** 底边从左到右的横向渐变；底边是一个颜色（角度 0 / 180）时为空串 */
    gradient: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function parseColor(color: string): [number, number, number] | null {
    const c = (color || "").trim();
    let m = c.match(/^#([0-9a-f]{3})$/i);
    if (m) return m[1].split("").map((x) => parseInt(x + x, 16)) as [number, number, number];
    m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as [number, number, number];
    m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    return null;
}

/** 去掉透明度，转成 #rrggbb；频道栏上是白字，必须是实色。解析不了原样返回 */
export function solidColor(color: string): string {
    const rgb = parseColor(color);
    return rgb ? "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("") : color;
}

/** 颜色向白色混合 ratio（0–1）；解析不了原样返回 */
export function mixWhite(color: string, ratio: number): string {
    const rgb = parseColor(color);
    if (!rgb) return color;
    return "#" + rgb.map((v) => Math.round(v + (255 - v) * ratio).toString(16).padStart(2, "0")).join("");
}

/** 颜色 a 向颜色 b 混合 ratio（0–1），得到 #rrggbb；任一解析不了返回 a */
export function mixColor(a: string, b: string, ratio: number): string {
    const ra = parseColor(a);
    const rb = parseColor(b);
    if (!ra || !rb) return a;
    const t = Math.min(1, Math.max(0, ratio));
    return "#" + ra.map((v, i) => Math.round(v + (rb[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

/** 同色、透明度 alpha（0–1）；解析不了时返回 transparent */
export function withAlpha(color: string, alpha: number): string {
    const rgb = parseColor(color);
    return rgb ? `rgba(${rgb.join(", ")}, ${round2(Math.min(1, Math.max(0, alpha)))})` : "transparent";
}

export function toTransparent(color: string): string {
    return withAlpha(color, 0);
}

/** 频道栏渐变的结束色：自定义了结束色时用它（按实色），否则为起始色浅 30% */
export function channelBarEnd(color: string, color2?: string): string {
    return color2 ? solidColor(color2) : mixWhite(color, 0.3);
}

function gradientPos(angle: number, width: number, height: number) {
    const rad = (angle * Math.PI) / 180;
    const sin = Math.sin(rad);
    const cos = Math.cos(rad);
    const len = Math.abs(width * sin) + Math.abs(height * cos);
    return { sin, cos, len, at: (x: number, y: number) => (len ? ((x - width / 2) * sin - (y - height / 2) * cos) / len + 0.5 : 1) };
}

/**
 * 频道栏（宽 width、高 height，按 angle 从起始色 color 渐变到结束色 light）底边那一行的颜色。
 * 频道栏下面接着画的部分从这一行往下延伸，斜着渐变时也不出接缝。
 */
export function channelBarEdge(color: string, light: string, angle: number, width: number, height: number): ChannelBarEdge {
    const { sin, cos, len, at } = gradientPos(angle, width, height);
    const mid = mixColor(color, light, at(width / 2, height));
    if (Math.abs(sin) < 1e-3 || !width) return { color: mid, gradient: "" };
    const pctAt = (t: number) => round2(((width / 2 + ((t - 0.5) * len + (height / 2) * cos) / sin) / width) * 100);
    const p0 = pctAt(0);
    const p1 = pctAt(1);
    const stops = p0 <= p1 ? `${color} ${p0}%, ${light} ${p1}%` : `${light} ${p1}%, ${color} ${p0}%`;
    return { color: mid, gradient: `linear-gradient(90deg, ${stops})` };
}

/** 频道栏下方接着往下 fade 长度淡出的背景（同 Java channelFadeBackground） */
export function channelFadeBackground(edge: ChannelBarEdge, fade: string, pageBg: string): string {
    if (!edge.gradient) return `linear-gradient(180deg, ${edge.color} 0, ${toTransparent(edge.color)} ${fade}) no-repeat`;
    const bg = solidColor(pageBg);
    return `linear-gradient(180deg, ${toTransparent(bg)} 0, ${bg} ${fade}) 0 0 / 100% ${fade} no-repeat, ${edge.gradient} 0 0 / 100% ${fade} no-repeat`;
}

/** 频道栏渐变角度默认值：从上到下 */
export const CHANNEL_GRADIENT_ANGLE_DEFAULT = 180;

/** 渐变角度取 0–360 的整数；没设置或不是数字时用默认值 */
export function normalizeGradientAngle(raw: unknown): number {
    if (raw === undefined || raw === null || raw === "") return CHANNEL_GRADIENT_ANGLE_DEFAULT;
    const n = Math.round(Number(raw));
    return Number.isFinite(n) ? Math.min(360, Math.max(0, n)) : CHANNEL_GRADIENT_ANGLE_DEFAULT;
}
