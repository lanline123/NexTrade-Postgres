/**
* 商城首页分频道（商城 / 配送）契约
*
* 对齐 v6 editor/config/channel.ts 口径：
* - 频道是商城首页自己的结构，不是组件：配置存 pageModule.channel，
* 频道一（商城）模块存 moduleList，频道二（配送）模块存
* deliveryModuleList，整页一次保存/发布（不设频道级发布）；
* - 只有门店版（isStore）的移动端商城首页（decorateType=1、pageType=1）
* 能分频道；名称必填、不能同名、最多 4 字，角标最多 4 字；
* - 开启时现有模块归商城频道，配送频道预置首焦轮播A2 + 门店导航；
* - 关闭只置 enabled=0，两频道模块与名称等设置保留，重新开启恢复。
*/
import { isStore} from "./version";

export type ChannelKey = "mall" | "delivery";

export const CHANNEL_NAME_MAX = 4;
export const CHANNEL_BADGE_MAX = 4;
export const CHANNEL_KEYS: ChannelKey[] = ["mall", "delivery"];
export const CHANNEL_GRADIENT_ANGLE_DEFAULT = 180;

export interface ChannelItem {
key: ChannelKey;
name: string;
badge: string;
/** 自定义时的起始色（渐变深色端） */
color: string;
/** 自定义时的结束色；不填时为起始色浅 30% */
color2: string;
}

export interface ChannelConfig {
enabled: 0 | 1;
/** 1 文字 / 2 胶囊 */
style: 1 | 2;
/** 0 上次看的 / 1 频道一 / 2 频道二 */
first: 0 | 1 | 2;
/** 1 跟随主题风格 / 2 自定义 */
colorType: 1 | 2;
/** 频道栏渐变角度（180 从上到下 / 90 从左到右 / 135 斜向） */
gradientAngle: number;
list: ChannelItem[];
}

export function createChannelConfig(): ChannelConfig {
return {
enabled: 1,
style: 1,
first: 0,
colorType: 1,
gradientAngle: CHANNEL_GRADIENT_ANGLE_DEFAULT,
list: [
{ key: "mall", name: "商城", badge: "", color: "", color2: ""},
{ key: "delivery", name: "配送", badge: "附近", color: "", color2: ""}
]
};
}

export function normalizeGradientAngle(raw: unknown): number {
if (raw === undefined || raw === null || raw === "") return CHANNEL_GRADIENT_ANGLE_DEFAULT;
const n = Math.round(Number(raw));
return Number.isFinite(n)? Math.min(360, Math.max(0, n)): CHANNEL_GRADIENT_ANGLE_DEFAULT;
}

/** 补齐频道配置缺省值（旧数据或部分字段缺失时）；无配置返回 enabled=0 的默认形 */
export function normalizeChannelConfig(raw?: Partial<ChannelConfig> | null): ChannelConfig {
const def = createChannelConfig();
const list = CHANNEL_KEYS.map((key, i) => ({
...def.list[i],
...(raw?.list?.find((c) => c?.key === key)?? raw?.list?.[i]?? {}),
key
}));
return {
enabled: Number(raw?.enabled) === 1? 1: 0,
style: Number(raw?.style) === 2? 2: 1,
first: ([0, 1, 2].includes(Number(raw?.first))? Number(raw?.first): 0) as 0 | 1 | 2,
colorType: Number(raw?.colorType) === 2? 2: 1,
gradientAngle: normalizeGradientAngle(raw?.gradientAngle),
list
};
}

/** 只有门店版的移动端商城首页能分频道（v6 canUseChannel 同口径） */
export function canUseChannel(decorateType: number, pageType: number): boolean {
return decorateType === 1 && pageType === 1 && isStore();
}

/** 保存前校验：启用时两频道名称必填、不能同名、长度上限（后端同口径复核） */
export function validateChannelNames(channel: ChannelConfig): string | null {
if (channel.enabled!== 1) return null;
const names = channel.list.map((c) => (c.name || "").trim());
if (!names[0] ||!names[1]) return "请输入频道名称";
if (names[0] === names[1]) return "两个频道名称不能相同";
if (names.some((n) => [...n].length > CHANNEL_NAME_MAX)) return `频道名称最多 ${CHANNEL_NAME_MAX} 个字`;
if (channel.list.some((c) => [...(c.badge || "")].length > CHANNEL_BADGE_MAX)) {
return `频道角标最多 ${CHANNEL_BADGE_MAX} 个字`;
}
return null;
}
